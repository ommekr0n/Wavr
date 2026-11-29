/**
 * MediaGatewayClient.js
 * Handles Cloudflare R2 Media Gateway uploads, signed URL fetches,
 * batch signing, TTL freshness checks, network retries, and cleanup.
 */
import { createPrivateMediaResolver, mediaUrlNeedsRefresh, privateMediaPath, privateMediaUri } from '../features/vault/PrivateMediaUrls.js';
import { setMediaUrlResolver } from '../features/vault/MediaUrlAccess.js';

export const R2_URI_PREFIX = 'r2://';
export const MEDIA_WORKER_URL = (import.meta.env?.VITE_MEDIA_WORKER_URL || 'https://wavr-media-gateway.vinhvy-vn.workers.dev').replace(/\/$/, '');

const TRANSIENT_STATUS_CODES = new Set([502, 503, 504]);
const SIGNED_URL_TTL_BUFFER_MS = 120_000;

export async function withNetworkRetry(fn, retries = 2, delayMs = 60) {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const result = await fn();
            if (result && typeof result.status === 'number' && TRANSIENT_STATUS_CODES.has(result.status) && attempt < retries) {
                await new Promise(r => setTimeout(r, delayMs * (attempt + 1)));
                continue;
            }
            return result;
        } catch (err) {
            lastError = err;
            const status = err?.status || err?.statusCode;
            const isTransient = !status || TRANSIENT_STATUS_CODES.has(status) || /network|fetch|timeout|502|503|504/i.test(String(err?.message || err));
            if (!isTransient || attempt >= retries) throw err;
            await new Promise(r => setTimeout(r, delayMs * (attempt + 1)));
        }
    }
    throw lastError;
}

export function encodeMediaPath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
}

export function extractCleanupPaths(track) {
    if (!track) return [];
    const filesToRemove = [];
    for (const rawUrl of [track.audio_url, track.cover_url]) {
        if (!rawUrl) continue;
        if (rawUrl.startsWith(R2_URI_PREFIX)) {
            filesToRemove.push(rawUrl.slice(R2_URI_PREFIX.length));
        } else if (rawUrl.includes('/wavr-media/')) {
            const parts = rawUrl.split('/wavr-media/');
            const cleanPath = parts[1]?.split(/[?#]/)[0];
            if (cleanPath) {
                try {
                    filesToRemove.push(decodeURIComponent(cleanPath));
                } catch {
                    filesToRemove.push(cleanPath);
                }
            }
        }
    }
    return filesToRemove;
}

export function createSignedUrlTtlCache(ttlBufferMs = SIGNED_URL_TTL_BUFFER_MS) {
    const cache = new Map();
    return {
        get(key, now = Date.now()) {
            const entry = cache.get(key);
            if (!entry) return null;
            if (entry.expiresAtMs <= now + ttlBufferMs) {
                cache.delete(key);
                return null;
            }
            return entry.url;
        },
        set(key, url) {
            try {
                const parsed = new URL(url);
                const expSec = Number(parsed.searchParams.get('expires'));
                if (Number.isFinite(expSec) && expSec > 0) {
                    cache.set(key, { url, expiresAtMs: expSec * 1000 });
                }
            } catch {
                // Ignore non-URL entries
            }
        },
        clear() {
            cache.clear();
        }
    };
}

export async function resolveTracksSequentially(rows, resolveUrl) {
    return Promise.all(rows.map(async (track) => {
        let audioUrl = track.audio_url;
        let coverUrl = track.cover_url;
        try {
            audioUrl = await resolveUrl(track.audio_url);
        } catch (resolveErr) {
            console.warn('Failed to resolve track audio URL:', resolveErr);
        }
        try {
            coverUrl = await resolveUrl(track.cover_url);
        } catch (resolveErr) {
            console.warn('Failed to resolve track cover URL:', resolveErr);
        }
        return { ...track, audio_url: audioUrl, cover_url: coverUrl };
    }));
}

export function createMediaGatewayClient({
    getSupabase,
    getCurrentUser,
    getSession,
    getRequestMediaWorker,
    mediaWorkerUrl = MEDIA_WORKER_URL
}) {
    const signedUrlCache = createSignedUrlTtlCache();
    const requestProxy = (...args) => getRequestMediaWorker()(...args);
    const resolvePrivateMedia = createPrivateMediaResolver(mediaWorkerUrl, requestProxy);

    async function resolveMediaUrl(uri) {
        const mediaPath = privateMediaPath(uri, mediaWorkerUrl);
        if (mediaPath && mediaUrlNeedsRefresh(uri, mediaWorkerUrl)) {
            const cached = signedUrlCache.get(mediaPath);
            if (cached) return cached;
        }
        const resolved = await resolvePrivateMedia(uri);
        if (mediaPath && typeof resolved === 'string' && resolved !== uri) {
            signedUrlCache.set(mediaPath, resolved);
        }
        return resolved;
    }
    resolveMediaUrl.batch = (uris) => resolvePrivateMedia.batch(uris);
    setMediaUrlResolver(resolveMediaUrl);

    async function requestMediaWorker(path, options = {}) {
        if (!getSupabase()) throw new Error('Supabase is not configured.');
        const session = await getSession();
        if (!session?.access_token) throw new Error('User not authenticated. Please sign in to your Cloud Vault.');
        const headers = new Headers(options.headers);
        headers.set('Authorization', `Bearer ${session.access_token}`);
        const method = (options.method || 'GET').toUpperCase();
        const isRetryable = method === 'GET' || method === 'HEAD' || path.startsWith('/v1/signed');
        const execFetch = () => fetch(`${mediaWorkerUrl}${path}`, { ...options, headers });
        return isRetryable ? withNetworkRetry(execFetch) : execFetch();
    }

    async function uploadMediaFile(file, path) {
        if (!getSupabase()) throw new Error('Supabase is not configured.');
        const user = await getCurrentUser();
        if (!user) throw new Error('User not authenticated. Please sign in to your Cloud Vault.');

        const fullPath = `${user.id}/${path}`;
        const response = await getRequestMediaWorker()(`/v1/media/${encodeMediaPath(fullPath)}`, {
            method: 'PUT',
            headers: { 'Content-Type': file.type || 'application/octet-stream' },
            body: file
        });
        if (!response.ok) throw new Error('Could not upload media to the private vault.');
        return `${R2_URI_PREFIX}${fullPath}`;
    }

    async function cleanupTrackMedia(track) {
        const filesToRemove = extractCleanupPaths(track);
        if (filesToRemove.length === 0) return;
        await Promise.allSettled(filesToRemove.map(async (path) => {
            try {
                const response = await getRequestMediaWorker()(`/v1/media/${encodeMediaPath(path)}`, { method: 'DELETE' });
                if (!response.ok) console.warn('Cloud media file cleanup failed.');
            } catch (cleanupErr) {
                console.warn('Cloud media file cleanup error:', cleanupErr);
            }
        }));
    }

    async function resolveMediaUrlsBatch(uris, resolveSingleFallback) {
        if (typeof resolvePrivateMedia.batch === 'function') {
            const resolved = await resolvePrivateMedia.batch(uris);
            (uris || []).forEach((uri, idx) => {
                const mediaPath = privateMediaPath(uri, mediaWorkerUrl);
                if (mediaPath && typeof resolved[idx] === 'string' && resolved[idx] !== uri) {
                    signedUrlCache.set(mediaPath, resolved[idx]);
                }
            });
            return resolved;
        }
        return Promise.all((uris || []).map(resolveSingleFallback));
    }

    return {
        requestMediaWorker,
        uploadMediaFile,
        cleanupTrackMedia,
        resolveMediaUrl,
        resolveMediaUrlsBatch,
        clearCache: () => signedUrlCache.clear(),
        hasBatchResolver: () => typeof resolvePrivateMedia.batch === 'function',
        mediaUrlNeedsRefresh: (uri) => mediaUrlNeedsRefresh(uri, mediaWorkerUrl),
        toPrivateMediaUri: (uri) => privateMediaUri(uri, mediaWorkerUrl)
    };
}
