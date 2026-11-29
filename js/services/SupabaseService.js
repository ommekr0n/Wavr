/**
 * SupabaseService.js
 * Facade for authentication, private track CRUD, and delegation to
 * MediaGatewayClient and UserPreferencesClient for Wavr Personal Vault.
 */
import { createClient } from '@supabase/supabase-js';
import { createVaultAuthOperations, subscribeToVaultAuth } from '../features/vault/VaultAuthOperations.js';
import { vaultClientAuthOptions } from '../features/vault/VaultClientOptions.js';
import {
    createMediaGatewayClient,
    encodeMediaPath,
    resolveTracksSequentially,
    withNetworkRetry
} from './MediaGatewayClient.js';
import { createUserPreferencesClient } from './UserPreferencesClient.js';

export { withNetworkRetry };

const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || 'https://stbzeroodquuevmrwfyi.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_DTIzsD_0Qwotf4MZWsHs4w_N6uj-UQh';

export const isSupabaseConfigured = Boolean(
    SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.includes('your-supabase-project-id')
);

export const supabase = isSupabaseConfigured
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: vaultClientAuthOptions })
    : null;

const vaultAuth = createVaultAuthOperations(supabase, {
    captchaRequired: Boolean(import.meta.env?.VITE_TURNSTILE_SITE_KEY)
});

const mediaGateway = createMediaGatewayClient({
    getSupabase: () => supabase,
    getCurrentUser: () => SupabaseService.getCurrentUser(),
    getSession: () => SupabaseService.getSession(),
    getRequestMediaWorker: () => (...args) => SupabaseService.requestMediaWorker(...args)
});

const userPreferences = createUserPreferencesClient({
    getSupabase: () => supabase,
    getCurrentUser: () => SupabaseService.getCurrentUser(),
    fetchUserTracks: () => SupabaseService.fetchUserTracks()
});

const defaultResolveMediaUrl = async function resolveMediaUrl(uri) {
    return mediaGateway.resolveMediaUrl(uri);
};

async function requireAuthenticatedUser(service) {
    if (!supabase) throw new Error('Supabase is not configured.');
    const user = await service.getCurrentUser();
    if (!user) throw new Error('User not authenticated.');
    return user;
}

export const SupabaseService = {
    isConfigured: () => isSupabaseConfigured,
    signUp: (email, password, captchaToken) => vaultAuth.submit(true, email, password, captchaToken),
    signIn: (email, password, captchaToken) => vaultAuth.submit(false, email, password, captchaToken),
    onAuthStateChange: (callback) => subscribeToVaultAuth(supabase, callback),

    async signOut() {
        if (!supabase) return;
        mediaGateway.clearCache();
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
    },

    async getSession() {
        if (!supabase) return null;
        const { data: { session } } = await supabase.auth.getSession();
        return session;
    },

    async getCurrentUser() {
        if (!supabase) return null;
        if (typeof supabase.auth?.getSession === 'function') {
            try {
                const session = (await supabase.auth.getSession())?.data?.session;
                if (session?.user) {
                    const expiresAtMs = session.expires_at ? Number(session.expires_at) * 1000 : Infinity;
                    if (expiresAtMs > Date.now() + 5_000) return session.user;
                }
            } catch {
                // Fall back to auth.getUser()
            }
        }
        if (typeof supabase.auth?.getUser === 'function') {
            const { data: { user } } = await supabase.auth.getUser();
            return user;
        }
        return null;
    },

    // ── Track Quota, Storage & User Preferences ────────────────────────────────
    getUserTrackCount: () => userPreferences.getUserTrackCount(),
    getUserStorageBytes: () => userPreferences.getUserStorageBytes(),
    updateUserPreferences: (prefs) => userPreferences.updateUserPreferences(prefs),
    getUserPreferences: () => userPreferences.getUserPreferences(),

    // ── Media Gateway Delegation ───────────────────────────────────────────────
    uploadMediaFile: (file, path) => mediaGateway.uploadMediaFile(file, path),
    encodeMediaPath: (path) => encodeMediaPath(path),
    requestMediaWorker: (path, options = {}) => mediaGateway.requestMediaWorker(path, options),
    /** Returns a short-lived Worker URL only for media owned by the signed-in user. */
    resolveMediaUrl: defaultResolveMediaUrl,
    resolveMediaUrlsBatch(uris) {
        return mediaGateway.resolveMediaUrlsBatch(uris, u => this.resolveMediaUrl(u));
    },
    mediaUrlNeedsRefresh: (uri) => mediaGateway.mediaUrlNeedsRefresh(uri),

    // ── Private Track CRUD ─────────────────────────────────────────────────────
    async fetchUserTracks() {
        if (!supabase) return [];
        const user = await this.getCurrentUser();
        if (!user) return [];

        const { data, error } = await withNetworkRetry(() =>
            supabase.from('tracks').select('*').order('created_at', { ascending: false })
        );
        if (error) {
            console.error('Error fetching user tracks:', error);
            throw error;
        }
        const rows = data || [];
        if (rows.length === 0) return [];

        if (this.resolveMediaUrl === defaultResolveMediaUrl && mediaGateway.hasBatchResolver()) {
            try {
                const allUris = rows.flatMap(t => [t.audio_url, t.cover_url]);
                const resolved = await mediaGateway.resolveMediaUrlsBatch(allUris, u => this.resolveMediaUrl(u));
                return rows.map((track, idx) => ({
                    ...track,
                    audio_url: resolved[idx * 2] ?? track.audio_url,
                    cover_url: resolved[idx * 2 + 1] ?? track.cover_url
                }));
            } catch {
                // Fall back to per-track resolution so partial failures are isolated
            }
        }
        return resolveTracksSequentially(rows, uri => this.resolveMediaUrl(uri));
    },

    async saveTrack(trackData) {
        const user = await requireAuthenticatedUser(this);
        const trackPayload = {
            user_id: user.id,
            title: trackData.title,
            artist: trackData.artist || 'Unknown Artist',
            album: trackData.album || 'Unknown Album',
            duration: trackData.duration || 0,
            file_size: trackData.fileSize || 0,
            audio_url: mediaGateway.toPrivateMediaUri(trackData.audioUrl),
            cover_url: mediaGateway.toPrivateMediaUri(trackData.coverUrl) || null,
            lrc_text: trackData.lrcText || '',
            waveform_data: trackData.waveformData || null,
            is_enhanced: Boolean(trackData.isEnhanced)
        };
        const { data, error } = await supabase.from('tracks').insert([trackPayload]).select().single();
        if (error) throw error;
        return data;
    },

    async updateTrack(trackId, updates) {
        const user = await requireAuthenticatedUser(this);
        const updatePayload = { updated_at: new Date().toISOString() };
        const fieldMap = [
            ['title', 'title', false], ['artist', 'artist', false], ['album', 'album', false],
            ['audioUrl', 'audio_url', true], ['coverUrl', 'cover_url', true],
            ['lrcText', 'lrc_text', false], ['fileSize', 'file_size', false], ['isEnhanced', 'is_enhanced', false]
        ];
        for (const [srcKey, destKey, isMedia] of fieldMap) {
            if (updates[srcKey] !== undefined) {
                updatePayload[destKey] = isMedia ? mediaGateway.toPrivateMediaUri(updates[srcKey]) : updates[srcKey];
            }
        }
        const { data, error } = await supabase
            .from('tracks').update(updatePayload).eq('id', trackId).eq('user_id', user.id).select().single();
        if (error) throw error;
        return data;
    },

    async deleteTrack(trackId) {
        const user = await requireAuthenticatedUser(this);
        const { data: track, error } = await supabase
            .from('tracks').delete().eq('id', trackId).eq('user_id', user.id)
            .select('audio_url, cover_url').maybeSingle();
        if (error) throw error;
        await mediaGateway.cleanupTrackMedia(track);
    }
};
