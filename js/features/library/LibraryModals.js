/**
 * LibraryModals.js
 * Facade for track delete/edit modals, Add-Songs delegation, and window.appMainContext bridge.
 */

import { SupabaseService } from '../../services/SupabaseService.js';
import { removeLibraryTrackFromQueue } from './LibraryQueueMaintenance.js';
import { scrubDeletedSongFromBoxes, bindBoxModalEvents, openAddSongsModalFlow } from './LibraryBoxModals.js';
import { readEditFormPayload, validateEditTrackInputs, verifyEditTrackSignatures, bindEditLrcButtons, applyLocalTrackEdits } from './TrackEditValidation.js';
import { appMainContext } from '../../shared/AppContext.js';

let trackToDeleteIndex = null;
let trackToEditIndex = null;
let editLrcCtrl = null;

let _renderSongGrid, _getPlaylist, _saveLibraryToDB, _parseLyrics;
let _getCachedVinylBoxes, _setCachedVinylBoxes, _getCurrentTrackIndex;
let _pauseAudio, _loadTrack, _updateMiniPlayerUI, _getIsPlaying, _playAudio;
let _showToast, _clearPlayback, _resetMediaGate;

function notifyEditError(msg) {
    if (_showToast) _showToast(msg, 'error');
    else alert(msg);
}

async function handleConfirmDelete() {
    try {
        if (trackToDeleteIndex === null) return;
        const idx = parseInt(trackToDeleteIndex);
        const playlist = _getPlaylist();
        const song = playlist ? playlist[idx] : null;
        if (SupabaseService.isConfigured() && song && song.id) {
            try { await SupabaseService.deleteTrack(song.id); } catch (sErr) { console.warn('Supabase cloud track delete error:', sErr); }
        }

        if (playlist[idx].url && playlist[idx].url.startsWith('blob:')) URL.revokeObjectURL(playlist[idx].url);
        if (playlist[idx].cover && playlist[idx].cover.startsWith('blob:')) URL.revokeObjectURL(playlist[idx].cover);
        playlist.splice(idx, 1);

        if (song && song.id) scrubDeletedSongFromBoxes(song.id, { getCachedVinylBoxes: _getCachedVinylBoxes, setCachedVinylBoxes: _setCachedVinylBoxes });
        removeLibraryTrackFromQueue(song, { pauseAudio: _pauseAudio, loadTrack: _loadTrack, updateMiniPlayerUI: _updateMiniPlayerUI, clearPlayback: _clearPlayback, resetMediaGate: _resetMediaGate });

        _renderSongGrid();
        await _saveLibraryToDB();
        document.dispatchEvent(new CustomEvent('wavr:libraryChanged'));
        document.getElementById('delete-modal').classList.add('hidden');
        trackToDeleteIndex = null;
    } catch (error) {
        console.error('Delete error: ', error);
        alert('Lỗi khi xóa bài hát: ' + error.message);
    }
}

async function syncEditedTrackToCloud(song, idx, { audioFile, coverFile }, tempUrls, setEditStage) {
    if (!SupabaseService.isConfigured() || !song || !song.id) return;
    try {
        const currentUser = await SupabaseService.getCurrentUser();
        if (!currentUser) return;

        let updatedAudioUrl = song.url;
        let updatedCoverUrl = song.cover;
        if (audioFile || coverFile) setEditStage('Uploading media...');

        if (audioFile) {
            const fileNameSanitized = audioFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
            updatedAudioUrl = await SupabaseService.uploadMediaFile(audioFile, `tracks/${Date.now()}_${fileNameSanitized}`);
            const resolvedAudioUrl = await SupabaseService.resolveMediaUrl(updatedAudioUrl);
            const tempAudioBlobUrl = tempUrls.audio;
            song.url = resolvedAudioUrl;
            if (_getCurrentTrackIndex() === idx) {
                const wasPlaying = _getIsPlaying();
                _loadTrack(idx);
                if (wasPlaying) _playAudio();
            }
            if (tempAudioBlobUrl && resolvedAudioUrl !== tempAudioBlobUrl) {
                URL.revokeObjectURL(tempAudioBlobUrl);
                tempUrls.audio = null;
            }
        }

        if (coverFile) {
            updatedCoverUrl = await SupabaseService.uploadMediaFile(coverFile, `covers/${Date.now()}.webp`);
            const resolvedCoverUrl = await SupabaseService.resolveMediaUrl(updatedCoverUrl);
            const tempCoverBlobUrl = tempUrls.cover;
            if (tempCoverBlobUrl && resolvedCoverUrl !== tempCoverBlobUrl) {
                URL.revokeObjectURL(tempCoverBlobUrl);
                tempUrls.cover = null;
            }
            song.cover = resolvedCoverUrl;
        }

        setEditStage('Saving changes...');
        await SupabaseService.updateTrack(song.id, {
            title: song.title, artist: song.artist, audioUrl: updatedAudioUrl, coverUrl: updatedCoverUrl,
            lrcText: song.lyrics || '', fileSize: audioFile ? audioFile.size : song.fileSize,
            isEnhanced: Boolean(song.lyrics && song.lyrics.includes('<'))
        });
        if (_showToast) _showToast('Track updated in Personal Cloud Vault!');
    } catch (cloudErr) {
        console.error('Supabase cloud track update error:', cloudErr);
        if (_showToast) _showToast('Cloud update error: ' + cloudErr.message, 'error');
    }
}

export const LibraryModals = {
    init(deps) {
        ({
            renderSongGrid: _renderSongGrid, getPlaylist: _getPlaylist, saveLibraryToDB: _saveLibraryToDB,
            parseLyrics: _parseLyrics, getCachedVinylBoxes: _getCachedVinylBoxes, setCachedVinylBoxes: _setCachedVinylBoxes,
            getCurrentTrackIndex: _getCurrentTrackIndex, pauseAudio: _pauseAudio, loadTrack: _loadTrack,
            updateMiniPlayerUI: _updateMiniPlayerUI, getIsPlaying: _getIsPlaying, playAudio: _playAudio,
            showToast: _showToast, clearPlayback: _clearPlayback, resetMediaGate: _resetMediaGate
        } = deps);

        Object.assign(appMainContext, {
            renderSongGrid: _renderSongGrid,
            openAddSongsModal: (box, vinylBoxesArray) => LibraryModals.openAddSongsModal(box, vinylBoxesArray),
            showEditModalBySongId: (songId) => LibraryModals.showEditModalBySongId(songId),
            showDeleteModalBySongId: (songId) => LibraryModals.showDeleteModalBySongId(songId),
            getPlaylist: _getPlaylist,
            updateBoxCache: (boxes, order) => {
                if (boxes !== undefined) _setCachedVinylBoxes(boxes);
                if (order !== undefined) document.dispatchEvent(new CustomEvent('wavr:updateLibraryOrder', { detail: { order } }));
            },
            openPlaylistNameModal: (box, _boxes, cb) => document.dispatchEvent(new CustomEvent('wavr:openEditBox', { detail: { boxId: box.id, cb } }))
        });
    },

    bindEvents() {
        document.getElementById('btn-cancel-delete').addEventListener('click', () => {
            document.getElementById('delete-modal').classList.add('hidden');
            trackToDeleteIndex = null;
        });
        document.getElementById('btn-confirm-delete').addEventListener('click', handleConfirmDelete);

        editLrcCtrl = bindEditLrcButtons(() => _showToast);
        document.getElementById('btn-cancel-edit').addEventListener('click', () => {
            document.getElementById('edit-modal').classList.add('hidden');
            trackToEditIndex = null;
            editLrcCtrl?.clearPendingLrcText();
        });

        const editForm = document.getElementById('edit-form');
        let isEditing = false;
        if (editForm) {
            editForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (isEditing) return;
                if (trackToEditIndex === null) return;

                const idx = parseInt(trackToEditIndex);
                const payload = readEditFormPayload();
                const { audioFile, coverFile } = payload;
                if (!validateEditTrackInputs({ ...payload, notifyError: notifyEditError })) return;

                const submitBtn = editForm.querySelector?.('button[type="submit"], input[type="submit"]');
                const originalBtnText = submitBtn?.textContent || 'Save Changes';
                const setEditStage = (stageText) => { if (submitBtn) submitBtn.textContent = stageText; };
                isEditing = true;
                if (submitBtn) submitBtn.disabled = true;
                setEditStage('Verifying files...');

                const tempUrls = { audio: null, cover: null };
                const song = _getPlaylist()[idx];
                try {
                    if (!(await verifyEditTrackSignatures({ audioFile, coverFile, notifyError: notifyEditError }))) return;
                    await applyLocalTrackEdits(song, idx, { ...payload, pendingLrc: editLrcCtrl?.getPendingLrcText() }, tempUrls, {
                        getCurrentTrackIndex: _getCurrentTrackIndex, getIsPlaying: _getIsPlaying, loadTrack: _loadTrack, playAudio: _playAudio, parseLyrics: _parseLyrics
                    });
                    await syncEditedTrackToCloud(song, idx, { audioFile, coverFile }, tempUrls, setEditStage);

                    setEditStage('Saving changes...');
                    _renderSongGrid();
                    _updateMiniPlayerUI();
                    await _saveLibraryToDB();
                    document.dispatchEvent(new CustomEvent('wavr:libraryChanged'));
                    document.getElementById('edit-modal').classList.add('hidden');
                    trackToEditIndex = null;
                    editLrcCtrl?.clearPendingLrcText();
                } catch (err) {
                    if (tempUrls.audio && song.url !== tempUrls.audio) URL.revokeObjectURL(tempUrls.audio);
                    if (tempUrls.cover && song.cover !== tempUrls.cover) URL.revokeObjectURL(tempUrls.cover);
                    console.error('Edit track error:', err);
                    notifyEditError('Edit failed: ' + (err.message || err));
                } finally {
                    isEditing = false;
                    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalBtnText; }
                }
            });
        }
        bindBoxModalEvents();
    },

    showDeleteModal(index) { trackToDeleteIndex = index; document.getElementById('delete-modal')?.classList.remove('hidden'); },
    showDeleteModalBySongId(songId) {
        const index = _getPlaylist().findIndex((s) => s.id === songId);
        if (index !== -1) LibraryModals.showDeleteModal(index);
    },
    showEditModal(index) {
        trackToEditIndex = index;
        editLrcCtrl?.clearPendingLrcText();
        const song = _getPlaylist()[index];
        if (!song) return;
        document.getElementById('edit-form').reset();
        document.getElementById('edit-title').value = song.title || '';
        document.getElementById('edit-artist').value = song.artist || '';
        document.getElementById('edit-modal').classList.remove('hidden');
        document.querySelectorAll('.context-menu.active').forEach((m) => m.classList.remove('active'));
    },
    showEditModalBySongId(songId) {
        const index = _getPlaylist().findIndex((s) => s.id === songId);
        if (index !== -1) LibraryModals.showEditModal(index);
    },
    openAddSongsModal(box, vinylBoxesArray) {
        openAddSongsModalFlow(box, vinylBoxesArray, { getPlaylist: _getPlaylist, setCachedVinylBoxes: _setCachedVinylBoxes, saveLibraryToDB: _saveLibraryToDB, renderSongGrid: _renderSongGrid });
    }
};
