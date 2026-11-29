/**
 * background-storage.js
 * IndexedDB persistence and DOM layer application for custom background wallpapers.
 */

const DB_NAME = 'wavr_background_db';
const STORE_NAME = 'settings';
const BG_KEY = 'wavr_custom_bg';

function openBackgroundDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export async function getStoredBackground() {
    try {
        const db = await openBackgroundDB();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(BG_KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch (e) {
        console.warn('Failed to read background from IndexedDB:', e);
        return null;
    }
}

export async function setStoredBackground(blob) {
    try {
        const db = await openBackgroundDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const req = tx.objectStore(STORE_NAME).put(blob, BG_KEY);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    } catch (e) {
        console.error('Failed to save background to IndexedDB:', e);
        throw e;
    }
}

export async function removeStoredBackground() {
    if (typeof indexedDB === 'undefined') return;
    try {
        const db = await openBackgroundDB();
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const req = tx.objectStore(STORE_NAME).delete(BG_KEY);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
        });
    } catch (e) {
        console.error('Failed to remove background from IndexedDB:', e);
    }
}

function revokePreviousBlobUrl(bgLayer) {
    if (bgLayer.dataset?.bgUrl && bgLayer.dataset.bgUrl.startsWith('blob:')) {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
            URL.revokeObjectURL(bgLayer.dataset.bgUrl);
        }
        delete bgLayer.dataset.bgUrl;
    }
}

export function applyBackgroundImage(source, doc = typeof document !== 'undefined' ? document : null) {
    const bgLayer = doc?.getElementById('app-custom-bg-layer');
    if (!bgLayer) return;

    if (source) {
        let url = '';
        if (typeof source === 'string') {
            revokePreviousBlobUrl(bgLayer);
            url = source;
            if (bgLayer.dataset) bgLayer.dataset.bgUrl = url;
        } else if (source instanceof Blob) {
            url = URL.createObjectURL(source);
            revokePreviousBlobUrl(bgLayer);
            if (bgLayer.dataset) bgLayer.dataset.bgUrl = url;
        }
        if (bgLayer.style) bgLayer.style.backgroundImage = `url('${url}')`;
        bgLayer.classList?.add('active');
    } else {
        revokePreviousBlobUrl(bgLayer);
        if (bgLayer.style) bgLayer.style.backgroundImage = '';
        bgLayer.classList?.remove('active');
    }
}

export async function clearStoredBackground(doc = typeof document !== 'undefined' ? document : null) {
    applyBackgroundImage(null, doc);
    await removeStoredBackground();
}
