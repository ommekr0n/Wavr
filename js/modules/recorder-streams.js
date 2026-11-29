/**
 * recorder-streams.js
 * Display media capture, MIME negotiation, MediaRecorder construction,
 * and stream track cleanup helpers for Wavr screen recording.
 */

export const DISPLAY_MEDIA_OPTIONS = {
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'include',
    systemAudio: 'include',
    video: {
        displaySurface: 'browser',
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 60, max: 60 }
    },
    audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
    }
};

const PREFERRED_MIME_TYPES = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
    'video/webm'
];

export async function captureDisplayStream(showToast) {
    try {
        return await navigator.mediaDevices.getDisplayMedia(DISPLAY_MEDIA_OPTIONS);
    } catch (err) {
        console.warn('Advanced displayMedia failed, trying standard fallback:', err);
        try {
            return await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true
            });
        } catch (fallbackErr) {
            console.warn('Display media permission denied or failed:', fallbackErr);
            if (showToast) showToast('Recording cancelled or permission denied.');
            return null;
        }
    }
}

export function selectRecorderMimeType() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
        return '';
    }
    return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

export function createConfiguredRecorder(stream, { onDataAvailable, onStop, onTrackEnded }) {
    const mimeType = selectRecorderMimeType();
    let recorder;
    try {
        const mrOptions = mimeType
            ? { mimeType, videoBitsPerSecond: 12000000 }
            : { videoBitsPerSecond: 12000000 };
        recorder = new MediaRecorder(stream, mrOptions);
    } catch (e) {
        console.warn('MediaRecorder init fallback without bitrates:', e);
        recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = onDataAvailable;
    recorder.onstop = onStop;

    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack && onTrackEnded) {
        videoTrack.onended = onTrackEnded;
    }

    return recorder;
}

export function stopMediaStreamTracks(stream) {
    if (!stream) return null;
    stream.getTracks().forEach((track) => track.stop());
    return null;
}
