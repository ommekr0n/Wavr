/**
 * TrackViewSync.js
 * Pure UI/view synchronization helpers for player icons, cover art, dynamic palette, and mini-player state.
 */

import { MiniPlayerController } from './MiniPlayerController.js';
import { notifyVisualPalette } from './VisualPaletteEvent.js';
import { extractColorsFromImage, loadImageForColorExtraction } from '../../modules/color-extractor.js';
import { safeImageUrl } from '../../modules/safe-html.js';

const FALLBACK_UI_COLORS = [
    { r: 0, g: 229, b: 255 },
    { r: 120, g: 80, b: 255 },
    { r: 255, g: 0, b: 128 },
    { r: 0, g: 255, b: 180 }
];

export function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function syncVolumeIcon(btnMute, volume) {
    if (!btnMute) return;
    if (volume === 0) {
        btnMute.innerHTML = `<svg id="volume-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
    } else if (volume < 0.5) {
        btnMute.innerHTML = `<svg id="volume-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`;
    } else {
        btnMute.innerHTML = `<svg id="volume-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`;
    }
}

export function syncPlayPauseIcons(repeatMode, isShuffle) {
    const btnRepeat = document.getElementById('btn-repeat');
    if (!btnRepeat) return;
    const iconRepeat = btnRepeat.querySelector('.icon-repeat');
    const iconRepeat1 = btnRepeat.querySelector('.icon-repeat-1');
    const btnShuffle = document.getElementById('btn-shuffle');

    btnRepeat.classList.toggle('active-state', repeatMode !== 0);
    if (iconRepeat) iconRepeat.classList.toggle('hidden', repeatMode === 2);
    if (iconRepeat1) iconRepeat1.classList.toggle('hidden', repeatMode !== 2);

    if (btnShuffle) {
        btnShuffle.classList.toggle('active-state', Boolean(isShuffle));
    }
}

export function syncCoverArtAndGlow(track, { coverImgUrl, songTitleEl, songArtistEl, coverArt, angelicVinylArt }) {
    const safeCover = safeImageUrl(track.cover, coverImgUrl);
    const cssCover = `url("${safeCover.replace(/["\\]/g, '\\$&')}")`;

    songTitleEl.textContent = track.title;
    songArtistEl.textContent = track.artist;
    coverArt.src = safeCover;
    angelicVinylArt.src = safeCover;

    const bgGlow = document.getElementById('player-bg-glow');
    if (bgGlow) bgGlow.style.backgroundImage = cssCover;
    const artGlow = document.querySelector('.am-art-glow');
    if (artGlow) artGlow.style.backgroundImage = cssCover;
    const angelicBg = document.getElementById('angelic-bg');
    if (angelicBg) angelicBg.style.backgroundImage = cssCover;

    return safeCover;
}

export function applyDynamicColorTheme(safeCover, isCurrentVersion) {
    if (!safeCover) return;

    const applyColors = (uiColors) => {
        if (!isCurrentVersion()) return;
        const safeUI = uiColors && uiColors.length >= 4 ? uiColors : FALLBACK_UI_COLORS;
        const rootStyle = document.documentElement.style;
        for (let i = 0; i < 4; i++) {
            rootStyle.setProperty(`--blob-${i + 1}-color`, `rgb(${safeUI[i].r}, ${safeUI[i].g}, ${safeUI[i].b})`);
            rootStyle.setProperty(`--blob-${i + 1}-size`, `${Math.floor(Math.random() * 20 + 30)}vw`);
        }
        notifyVisualPalette();
    };

    loadImageForColorExtraction(safeCover)
        .then((image) => {
            if (!isCurrentVersion()) return;
            extractColorsFromImage(image, applyColors);
        })
        .catch((err) => {
            if (!isCurrentVersion()) return;
            console.warn('Color extraction image load failed, using fallback colors:', err);
            extractColorsFromImage(null, applyColors);
        });
}

export function syncMiniPlayerMetadata({ playbackEngine, getPlaybackSource, PlayerController }) {
    MiniPlayerController.updateUI({ engine: playbackEngine, getPlaybackSource, PlayerController });
}
