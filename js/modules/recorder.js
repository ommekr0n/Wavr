/**
 * Recorder Module for Wavr
 * Manages screen recording modes, MediaRecorder API, pre-roll timer, and file saving.
 */
import {
    captureDisplayStream,
    createConfiguredRecorder,
    stopMediaStreamTracks
} from './recorder-streams.js';

function toggleNormalView() {
    if (!document.getElementById('nostalgia-view')?.classList.contains('hidden')) {
        document.getElementById('btn-exit-nostalgia')?.click();
    }
    const btnExitCine = document.getElementById('btn-exit-cinematic');
    const btnExitAngel = document.getElementById('btn-exit-angelic');
    if (btnExitCine && !document.getElementById('cinematic-view').classList.contains('hidden')) btnExitCine.click();
    if (btnExitAngel && !document.getElementById('angelic-view').classList.contains('hidden')) btnExitAngel.click();

    const homeView = document.getElementById('home-view');
    const playerView = document.getElementById('player-view');
    if (homeView && playerView) {
        homeView.classList.add('hidden');
        playerView.classList.remove('hidden');
        playerView.classList.add('player-active');
    }
}

function enterOverlayMode(buttonId) {
    const homeView = document.getElementById('home-view');
    const playerView = document.getElementById('player-view');
    if (homeView && playerView && playerView.classList.contains('hidden')) {
        homeView.classList.add('hidden');
        playerView.classList.remove('hidden');
    }
    document.getElementById(buttonId)?.click();
}

export const recordingModeRegistry = {
    normal: { id: 'normal', label: 'Normal Player', setup: toggleNormalView, teardown: () => {} },
    cinematic: {
        id: 'cinematic',
        label: 'Cinematic Mode',
        setup: () => enterOverlayMode('btn-cinematic'),
        teardown: () => document.getElementById('btn-exit-cinematic')?.click()
    },
    nostalgia: {
        id: 'nostalgia',
        label: 'Nostalgia Mode',
        setup: () => {
            document.getElementById('home-view')?.classList.add('hidden');
            document.getElementById('player-view')?.classList.add('player-active');
            document.getElementById('btn-nostalgia')?.click();
        },
        teardown: () => document.getElementById('btn-exit-nostalgia')?.click()
    },
    angelic: {
        id: 'angelic',
        label: 'Angelic Mode',
        setup: () => enterOverlayMode('btn-angelic'),
        teardown: () => document.getElementById('btn-exit-angelic')?.click()
    }
};

export function registerRecordingMode(modeConfig) {
    if (modeConfig && modeConfig.id) {
        recordingModeRegistry[modeConfig.id] = modeConfig;
    }
}

let mediaRecorder = null;
let recordedChunks = [];
let activeStream = null;
let isStarting = false;
let preRollTimeout = null;
let onAudioEndedHandler = null;
let currentModeId = 'normal';
let wasFullscreenBefore = false;
let initialViewState = 'home';
let recordedTrack = null;

function captureInitialViewState() {
    const checks = [
        ['nostalgia-view', 'nostalgia'],
        ['cinematic-view', 'cinematic'],
        ['angelic-view', 'angelic'],
        ['player-view', 'player'],
        ['edit-library-view', 'edit-library']
    ];
    for (const [id, stateName] of checks) {
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) return stateName;
    }
    return 'home';
}

function restoreInitialViewState(audioElement) {
    const viewIds = ['home-view', 'edit-library-view', 'player-view', 'cinematic-view', 'angelic-view', 'nostalgia-view'];
    viewIds.forEach((id) => document.getElementById(id)?.classList.add('hidden'));

    if (initialViewState === 'nostalgia') {
        document.getElementById('btn-nostalgia')?.click();
    } else if (initialViewState === 'cinematic') {
        document.getElementById('btn-cinematic')?.click();
    } else if (initialViewState === 'angelic') {
        document.getElementById('btn-angelic')?.click();
    } else if (initialViewState === 'player') {
        const playerView = document.getElementById('player-view');
        if (playerView) {
            playerView.classList.remove('hidden');
            playerView.classList.add('player-active');
        }
    } else if (initialViewState === 'edit-library') {
        document.getElementById('edit-library-view')?.classList.remove('hidden');
    } else {
        document.getElementById('home-view')?.classList.remove('hidden');
        const miniPlayer = document.getElementById('mini-player');
        if (miniPlayer && audioElement && audioElement.src) miniPlayer.classList.remove('hidden');
    }
}

async function exitRecordingFullscreen() {
    if (!wasFullscreenBefore && document.fullscreenElement) {
        try {
            await document.exitFullscreen();
        } catch {
            // ignore
        }
    }
}

function resetPlaybackBeforeRecording({ pauseAudio, resetPlaybackState }) {
    if (resetPlaybackState) {
        resetPlaybackState();
        return;
    }
    if (pauseAudio) pauseAudio();
    const audioElement = document.getElementById('audio-player');
    if (audioElement) audioElement.currentTime = 0;
}

function schedulePreRollPlayback({ playAudio }) {
    preRollTimeout = setTimeout(() => {
        if (playAudio) playAudio();
        const audioElement = document.getElementById('audio-player');
        if (audioElement) {
            if (onAudioEndedHandler) audioElement.removeEventListener('ended', onAudioEndedHandler);
            onAudioEndedHandler = () => stopRecording();
            audioElement.addEventListener('ended', onAudioEndedHandler);
        }
    }, 4000);
}

export async function startScreenRecording(modeId, options = {}) {
    if (isStarting || activeStream || mediaRecorder?.state === 'recording') return;

    const { showToast, getCurrentTrack } = options;
    if (typeof MediaRecorder === 'undefined') {
        if (showToast) showToast('Screen recording is not supported in this browser.');
        return;
    }

    const modeConfig = recordingModeRegistry[modeId] || recordingModeRegistry.normal;
    currentModeId = modeId;
    wasFullscreenBefore = !!document.fullscreenElement;
    recordedTrack = getCurrentTrack ? getCurrentTrack() : null;
    initialViewState = captureInitialViewState();

    isStarting = true;
    try {
        const stream = await captureDisplayStream(showToast);
        if (!stream) return;
        activeStream = stream;
        recordedChunks = [];
    } finally {
        isStarting = false;
    }

    try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    } catch (e) {
        console.warn('Fullscreen request failed:', e);
    }

    document.body.classList.add('is-recording');
    if (modeConfig.setup) modeConfig.setup();

    try {
        mediaRecorder = createConfiguredRecorder(activeStream, {
            onDataAvailable: (e) => {
                if (e.data && e.data.size > 0) recordedChunks.push(e.data);
            },
            onStop: () => finishRecording(options),
            onTrackEnded: () => stopRecording()
        });
        resetPlaybackBeforeRecording(options);
        mediaRecorder.start(1000); // 1000ms timeslice batching prevents main-thread 60fps stutter.
    } catch (err) {
        console.error('Failed to start MediaRecorder:', err);
        activeStream = stopMediaStreamTracks(activeStream);
        mediaRecorder = null;
        recordedChunks = [];
        document.body.classList.remove('is-recording');
        if (modeConfig.teardown) {
            modeConfig.teardown();
        }
        await exitRecordingFullscreen();
        if (showToast) showToast('Failed to start screen recording.');
        return;
    }

    if (showToast) showToast('Recording started! Music starts in 4 seconds...');
    schedulePreRollPlayback(options);
}

export function stopRecording() {
    if (preRollTimeout) {
        clearTimeout(preRollTimeout);
        preRollTimeout = null;
    }

    if (onAudioEndedHandler) {
        const audioElement = document.getElementById('audio-player');
        if (audioElement) audioElement.removeEventListener('ended', onAudioEndedHandler);
        onAudioEndedHandler = null;
    }

    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
    }

    activeStream = stopMediaStreamTracks(activeStream);
}

async function saveRecordedBlob(blob, filename, { baseMime, ext, fileDesc }, showToast) {
    if ('showSaveFilePicker' in window) {
        try {
            const handle = await window.showSaveFilePicker({
                suggestedName: filename,
                types: [{ description: fileDesc, accept: { [baseMime]: [ext] } }]
            });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            if (showToast) showToast('Video saved successfully!');
            return;
        } catch (err) {
            if (err.name === 'AbortError') {
                if (showToast) showToast('Save cancelled by user.');
                return;
            }
            console.warn('showSaveFilePicker error, falling back to download link:', err);
        }
    }

    try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(url);
        }, 15000);
        if (showToast) showToast(`Video downloaded: ${filename}`);
    } catch (e) {
        console.error('Download fallback error:', e);
        if (showToast) showToast('Failed to save recorded video.');
    }
}

async function finishRecording(options = {}) {
    const { pauseAudio, showToast, getCurrentTrack } = options;
    document.body.classList.remove('is-recording');

    if (pauseAudio) pauseAudio();
    const audioElement = document.getElementById('audio-player');
    if (audioElement) audioElement.currentTime = 0;

    const modeConfig = recordingModeRegistry[currentModeId];
    if (modeConfig && modeConfig.teardown) {
        modeConfig.teardown();
    }
    restoreInitialViewState(audioElement);
    await exitRecordingFullscreen();

    let blob;
    let baseMime = 'video/webm';
    let ext = '.webm';
    let fileDesc = 'WebM Video File';
    try {
        if (recordedChunks.length === 0) {
            if (showToast) showToast('No video data captured.');
            return;
        }
        const rawMime = mediaRecorder?.mimeType || 'video/webm';
        const parsedBase = rawMime.split(';')[0].trim().toLowerCase();
        if (parsedBase === 'video/mp4') {
            baseMime = 'video/mp4';
            ext = '.mp4';
            fileDesc = 'MP4 Video File';
        } else {
            baseMime = parsedBase || 'video/webm';
        }
        blob = new Blob(recordedChunks, { type: rawMime || baseMime });
    } finally {
        recordedChunks = [];
    }

    const currentTrack = recordedTrack || (getCurrentTrack ? getCurrentTrack() : null);
    const cleanTitle = (currentTrack?.title || 'Track').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_');
    const filename = `Wavr_${cleanTitle || 'Track'}${ext}`;
    await saveRecordedBlob(blob, filename, { baseMime, ext, fileDesc }, showToast);
}
