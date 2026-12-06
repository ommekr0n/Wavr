/**
 * Wavr - Custom Background Wallpaper & Glass Frost Controller
 * Optional private Supabase cloud sync with an instant local cache.
 */
import { SupabaseService } from '../services/SupabaseService.js';
import { appMainContext } from '../shared/AppContext.js';
import {
    getStoredBackground,
    setStoredBackground,
    removeStoredBackground,
    clearStoredBackground,
    applyBackgroundImage
} from './background-storage.js';
import {
    drawCropPreview,
    openCropModal as openCropperModal,
    setupCropCanvasEvents as setupCropperEvents
} from './background-cropper.js';

export {
    getStoredBackground,
    setStoredBackground,
    clearStoredBackground,
    applyBackgroundImage,
    drawCropPreview
};

function showNotification(message) {
    if (typeof appMainContext.showToast === 'function') {
        appMainContext.showToast(message);
        return;
    }
    let toast = document.getElementById('wavr-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'wavr-toast';
        toast.className = 'wavr-toast';
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2200);
}

async function saveAndApplyBackground(blob) {
    if (!blob) return;
    try {
        await setStoredBackground(blob);
        applyBackgroundImage(blob);

        if (SupabaseService.isConfigured()) {
            const user = await SupabaseService.getCurrentUser();
            if (user) {
                try {
                    const cloudUrl = await SupabaseService.uploadMediaFile(blob, `wallpapers/${Date.now()}.webp`);
                    await SupabaseService.updateUserPreferences({ wallpaper_url: cloudUrl });
                    showNotification('Wallpaper synced to your Cloud Vault!');
                    return;
                } catch (cloudErr) {
                    console.warn('Cloud wallpaper upload failed, fallback to local:', cloudErr);
                }
            }
        }
        showNotification('Wallpaper updated successfully!');
    } catch (e) {
        console.error('Failed to save custom background', e);
        showNotification('Failed to save wallpaper.');
    }
}

function initGlassSliders() {
    const savedBlur = localStorage.getItem('wavr_bg_blur') ?? '16';
    const savedOpacity = localStorage.getItem('wavr_bg_opacity') ?? '35';

    document.documentElement.style.setProperty('--bg-glass-blur', `${savedBlur}px`);
    document.documentElement.style.setProperty('--bg-overlay-opacity', `${savedOpacity / 100}`);

    const rangeBlur = document.getElementById('range-bg-blur');
    const valBlur = document.getElementById('val-bg-blur');
    if (rangeBlur) {
        rangeBlur.value = savedBlur;
        if (valBlur) valBlur.textContent = `${savedBlur}px`;
        rangeBlur.addEventListener('input', (e) => {
            const val = e.target.value;
            if (valBlur) valBlur.textContent = `${val}px`;
            document.documentElement.style.setProperty('--bg-glass-blur', `${val}px`);
            localStorage.setItem('wavr_bg_blur', val);
        });
    }

    const rangeOpacity = document.getElementById('range-bg-opacity');
    const valOpacity = document.getElementById('val-bg-opacity');
    if (rangeOpacity) {
        rangeOpacity.value = savedOpacity;
        if (valOpacity) valOpacity.textContent = `${savedOpacity}%`;
        rangeOpacity.addEventListener('input', (e) => {
            const val = e.target.value;
            if (valOpacity) valOpacity.textContent = `${val}%`;
            document.documentElement.style.setProperty('--bg-overlay-opacity', `${val / 100}`);
            localStorage.setItem('wavr_bg_opacity', val);
        });
    }
}

function initCheckerboardToggle() {
    const savedCheckerboard = localStorage.getItem('wavr_checkerboard_enabled') ?? 'true';
    const btnToggle = document.getElementById('btn-toggle-checkerboard');
    const textToggle = document.getElementById('text-toggle-checkerboard');

    const applyCheckerboardState = (enabled) => {
        document.body.classList.toggle('hide-checkerboard', !enabled);
        if (textToggle) {
            textToggle.textContent = enabled ? 'Hide Checkerboard' : 'Show Checkerboard';
        }
        if (btnToggle) {
            btnToggle.classList.toggle('primary', enabled);
            btnToggle.classList.toggle('neutral', !enabled);
        }
        localStorage.setItem('wavr_checkerboard_enabled', enabled ? 'true' : 'false');
    };

    applyCheckerboardState(savedCheckerboard === 'true');
    if (btnToggle) {
        btnToggle.addEventListener('click', () => {
            applyCheckerboardState(document.body.classList.contains('hide-checkerboard'));
        });
    }
}

function bindWallpaperControls(manager) {
    const fileInput = document.getElementById('input-bg-file');
    const btnChangeBg = document.getElementById('btn-change-bg');
    const btnResetBg = document.getElementById('btn-reset-bg');

    if (btnChangeBg && fileInput) {
        btnChangeBg.addEventListener('click', () => fileInput.click());
    }
    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) manager.processImageFile(file);
            fileInput.value = '';
        });
    }
    if (btnResetBg) {
        btnResetBg.addEventListener('click', async () => {
            try {
                await removeStoredBackground();
                if (SupabaseService.isConfigured()) {
                    await SupabaseService.updateUserPreferences({ wallpaper_url: null });
                }
                applyBackgroundImage(null);
                showNotification('Wallpaper reset to default.');
            } catch (err) {
                console.error('Reset failed', err);
            }
        });
    }
}

export const BackgroundManager = {
    async init() {
        initGlassSliders();
        initCheckerboardToggle();

        await this.syncWallpaperFromCloudOrLocal();
        if (SupabaseService.isConfigured()) {
            SupabaseService.onAuthStateChange(async () => {
                await this.syncWallpaperFromCloudOrLocal();
            });
        }

        bindWallpaperControls(this);
        this.setupCropCanvasEvents();
    },

    async syncWallpaperFromCloudOrLocal() {
        try {
            if (SupabaseService.isConfigured()) {
                const user = await SupabaseService.getCurrentUser();
                if (user) {
                    const prefs = await SupabaseService.getUserPreferences();
                    if (prefs?.wallpaper_url) {
                        const wallpaperUrl = await SupabaseService.resolveMediaUrl(prefs.wallpaper_url);
                        applyBackgroundImage(wallpaperUrl);
                    } else {
                        applyBackgroundImage(null);
                    }
                    return;
                }
            }
            const savedBgBlob = await getStoredBackground();
            if (savedBgBlob) applyBackgroundImage(savedBgBlob);
        } catch (e) {
            console.error('Failed to load background image', e);
        }
    },

    processImageFile(file) {
        if (!file.type.startsWith('image/')) {
            showNotification('Please select a valid image file.');
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => this.openCropModal(img);
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    },

    openCropModal(img) {
        openCropperModal(img);
    },

    setupCropCanvasEvents() {
        setupCropperEvents(saveAndApplyBackground);
    }
};
