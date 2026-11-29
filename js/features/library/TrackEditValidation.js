/**
 * TrackEditValidation.js
 * Edit-track file validation, magic-byte verification, and LRCLIB picker helpers.
 */

import { searchLRCLIB, autoSelectBestMatch, openLrcPickerModal } from '../../modules/lrc-fetcher.js';
import { censorLrcText } from '../../modules/profanity-filter.js';
import { verifyAudioFileSignature, verifyImageFileSignature } from '../../modules/file-signature.js';
import {
    ALLOWED_AUDIO_EXTS,
    ALLOWED_IMAGE_EXTS,
    ALLOWED_LRC_EXTS,
    MAX_EDIT_AUDIO_BYTES,
    MAX_COVER_IMAGE_BYTES,
    MAX_LRC_BYTES,
    getFileExtension,
    readTextFile
} from '../../modules/media-constraints.js';

/**
 * Reads the Edit Track modal form values and files.
 *
 * @returns {object}
 */
export function readEditFormPayload() {
    return {
        newTitle: document.getElementById('edit-title').value.trim(),
        newArtist: document.getElementById('edit-artist').value.trim(),
        audioFile: document.getElementById('edit-audio').files[0],
        lrcFile: document.getElementById('edit-lrc').files[0],
        coverFile: document.getElementById('edit-cover').files[0]
    };
}

/**
 * Validates metadata fields, formats, and file sizes for track edits.
 *
 * @param {object} params
 * @returns {boolean}
 */
export function validateEditTrackInputs({ newTitle, newArtist, audioFile, coverFile, lrcFile, notifyError }) {
    if (!newTitle || !newArtist) {
        alert('Please fill in Title and Artist fields.');
        return false;
    }

    if (audioFile) {
        const audioExt = getFileExtension(audioFile.name);
        const validAudioMime = audioFile.type ? audioFile.type.startsWith('audio/') : false;
        const validAudioExt = ALLOWED_AUDIO_EXTS.includes(audioExt);
        if ((audioFile.type && !validAudioMime) || (!validAudioMime && !validAudioExt)) {
            notifyError(`Invalid audio format (${audioExt}). Only MP3, FLAC, WAV, OGG, M4A, AAC allowed.`);
            return false;
        }
        if (audioFile.size > MAX_EDIT_AUDIO_BYTES) {
            notifyError(`Audio file too large (${(audioFile.size / 1024 / 1024).toFixed(1)}MB). Max 100MB allowed.`);
            return false;
        }
    }

    if (coverFile) {
        const coverExt = getFileExtension(coverFile.name);
        const validCoverMime = coverFile.type ? (coverFile.type.startsWith('image/') && coverFile.type !== 'image/svg+xml') : false;
        const validCoverExt = ALLOWED_IMAGE_EXTS.includes(coverExt);
        if ((coverFile.type && !validCoverMime) || (!validCoverMime && !validCoverExt)) {
            notifyError('Invalid cover image format. Only PNG, JPG, WEBP, GIF allowed.');
            return false;
        }
        if (coverFile.size > MAX_COVER_IMAGE_BYTES) {
            notifyError(`Cover image too large (${(coverFile.size / 1024 / 1024).toFixed(1)}MB). Max 15MB allowed.`);
            return false;
        }
    }

    if (lrcFile) {
        const lrcExt = getFileExtension(lrcFile.name);
        if (!ALLOWED_LRC_EXTS.includes(lrcExt)) {
            notifyError(`Invalid lyrics format (${lrcExt}). Only .lrc or .txt allowed.`);
            return false;
        }
        if (lrcFile.size > MAX_LRC_BYTES) {
            notifyError(`Lyrics file too large (${(lrcFile.size / 1024 / 1024).toFixed(1)}MB). Max 2MB allowed.`);
            return false;
        }
    }

    return true;
}

/**
 * Verifies binary magic-byte signatures for replacement audio and cover files.
 *
 * @param {object} params
 * @returns {Promise<boolean>}
 */
export async function verifyEditTrackSignatures({ audioFile, coverFile, notifyError }) {
    if (audioFile) {
        const audioSig = await verifyAudioFileSignature(audioFile);
        if (!audioSig.valid) {
            notifyError(`Invalid audio file signature (${audioSig.reason || 'Corrupted or spoofed file'}).`);
            return false;
        }
    }
    if (coverFile) {
        const coverSig = await verifyImageFileSignature(coverFile);
        if (!coverSig.valid) {
            notifyError(`Invalid cover image signature (${coverSig.reason || 'Corrupted or spoofed file'}).`);
            return false;
        }
    }
    return true;
}

async function fetchEditLrclibResults(button, busyLabel, idleLabel, statusText, statusEl, showToast) {
    const title = document.getElementById('edit-title').value.trim();
    const artist = document.getElementById('edit-artist').value.trim();

    if (!title) {
        if (showToast) showToast('Please enter Track Title first.');
        return null;
    }

    button.disabled = true;
    button.innerHTML = busyLabel;
    if (statusEl) {
        statusEl.textContent = statusText;
        statusEl.style.color = 'var(--accent-color)';
    }

    const results = await searchLRCLIB(title, artist);
    button.disabled = false;
    button.innerHTML = idleLabel;
    return results;
}

/**
 * Binds Auto-Match and Pick-Version LRCLIB controls inside the Edit Track modal.
 *
 * @param {() => Function|null} getShowToast
 * @returns {{ getPendingLrcText: () => string|null, clearPendingLrcText: () => void }}
 */
export function bindEditLrcButtons(getShowToast) {
    let pendingEditLrcText = null;
    const btnAutoEditLrc = document.getElementById('btn-auto-edit-lrc');
    const btnPickEditLrc = document.getElementById('btn-pick-edit-lrc');
    const editLrcStatus = document.getElementById('edit-lrc-status');

    if (btnAutoEditLrc) {
        btnAutoEditLrc.addEventListener('click', async () => {
            const showToast = getShowToast();
            const results = await fetchEditLrclibResults(
                btnAutoEditLrc, '⚡ Searching...', '⚡ Auto Match',
                '🔍 Connecting to LRCLIB database...', editLrcStatus, showToast
            );
            if (results === null) return;

            const best = autoSelectBestMatch(results);
            if (best && best.syncedLyrics) {
                pendingEditLrcText = best.syncedLyrics;
                if (editLrcStatus) {
                    editLrcStatus.textContent = `✓ Auto-attached: ${best.trackName} (${best.albumName || 'Single'})`;
                    editLrcStatus.style.color = '#4caf50';
                }
                if (showToast) showToast('Lyrics auto-matched and attached from LRCLIB!');
            } else {
                pendingEditLrcText = null;
                if (editLrcStatus) {
                    editLrcStatus.textContent = '❌ No online lyrics found. Please upload .lrc manually.';
                    editLrcStatus.style.color = '#ef5350';
                }
                if (showToast) showToast('No online lyrics found for this song. Please upload a .lrc file manually.');
            }
        });
    }

    if (btnPickEditLrc) {
        btnPickEditLrc.addEventListener('click', async () => {
            const showToast = getShowToast();
            const results = await fetchEditLrclibResults(
                btnPickEditLrc, '📋 Searching...', '📋 Pick Version',
                '🔍 Fetching available versions from LRCLIB...', editLrcStatus, showToast
            );
            if (results === null) return;

            if (!results || results.length === 0) {
                if (editLrcStatus) {
                    editLrcStatus.textContent = '❌ No online lyrics found. Please upload .lrc manually.';
                    editLrcStatus.style.color = '#ef5350';
                }
                if (showToast) showToast('No online lyrics found on LRCLIB.');
                return;
            }

            openLrcPickerModal(results, (selectedItem) => {
                pendingEditLrcText = selectedItem.syncedLyrics;
                if (editLrcStatus) {
                    editLrcStatus.textContent = `✓ Selected version: ${selectedItem.trackName} (${selectedItem.albumName || 'Single'})`;
                    editLrcStatus.style.color = '#4caf50';
                }
                if (showToast) showToast('Selected lyrics version attached successfully!');
            });
        });
    }

    return {
        getPendingLrcText: () => pendingEditLrcText,
        clearPendingLrcText: () => {
            pendingEditLrcText = null;
            if (editLrcStatus) editLrcStatus.textContent = '';
        }
    };
}

/**
 * Applies validated metadata, replacement media blobs, and lyrics locally to a track.
 *
 * @param {object} song
 * @param {number} idx
 * @param {object} payload
 * @param {object} tempUrls
 * @param {object} callbacks
 */
export async function applyLocalTrackEdits(
    song, idx, { newTitle, newArtist, audioFile, coverFile, lrcFile, pendingLrc }, tempUrls,
    { getCurrentTrackIndex, getIsPlaying, loadTrack, playAudio, parseLyrics }
) {
    song.title = newTitle;
    song.artist = newArtist;

    if (audioFile) {
        if (song.url && song.url.startsWith('blob:')) URL.revokeObjectURL(song.url);
        song.audioBlob = audioFile;
        tempUrls.audio = URL.createObjectURL(audioFile);
        song.url = tempUrls.audio;
        if (getCurrentTrackIndex() === idx) {
            const wasPlaying = getIsPlaying();
            loadTrack(idx);
            if (wasPlaying) playAudio();
        }
    }
    if (coverFile) {
        if (song.cover && song.cover.startsWith('blob:')) URL.revokeObjectURL(song.cover);
        song.coverBlob = coverFile;
        tempUrls.cover = URL.createObjectURL(coverFile);
        song.cover = tempUrls.cover;
    }

    if (lrcFile || pendingLrc) {
        song.lyrics = censorLrcText(lrcFile ? await readTextFile(lrcFile) : pendingLrc);
        if (parseLyrics && getCurrentTrackIndex() === idx) parseLyrics(song.lyrics);
    }
}
