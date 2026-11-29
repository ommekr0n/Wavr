/**
 * SongCardDropHandler.js
 * Enables quick drag-and-drop of .lrc lyrics and image cover art directly onto Song Cards or Player View.
 */

import { saveLibraryToDB } from './HomeGridRenderer.js';
import { verifyAudioFileSignature, verifyImageFileSignature } from '../../modules/file-signature.js';
import { MAX_COVER_IMAGE_BYTES } from '../../modules/media-constraints.js';
import { censorLrcText } from '../../modules/profanity-filter.js';

async function applyDroppedLyrics(file, track, isCurrentPlaying, { LyricEngine, lyricsList, angelicTextContainer, cinematicTextContainer, updateProgress, showToast }) {
    const text = censorLrcText(await file.text());
    track.lyrics = text;
    saveLibraryToDB();

    if (isCurrentPlaying) {
        LyricEngine.setLyrics(text);
        LyricEngine.renderLyrics(lyricsList, angelicTextContainer, cinematicTextContainer);
        if (updateProgress) updateProgress();
    }

    showToast(`⚡ Lyrics updated for "${track.title}"`);
}

function updateCoverDOM(trackId, dataUrl, isCurrentPlaying, coverArt) {
    const cardImg = document.querySelector(`.song-card[data-id="${trackId}"] img`);
    if (cardImg) cardImg.src = dataUrl;
    if (!isCurrentPlaying) return;

    if (coverArt) coverArt.src = dataUrl;
    const bgGlow = document.getElementById('player-bg-glow');
    if (bgGlow) bgGlow.style.backgroundImage = `url("${dataUrl}")`;
    const artGlow = document.querySelector('.am-art-glow');
    if (artGlow) artGlow.style.backgroundImage = `url("${dataUrl}")`;
    const angelicVinylArt = document.getElementById('angelic-vinyl-art');
    if (angelicVinylArt) angelicVinylArt.src = dataUrl;
    const angelicBg = document.getElementById('angelic-bg');
    if (angelicBg) angelicBg.style.backgroundImage = `url("${dataUrl}")`;
}

async function applyDroppedCoverImage(file, track, trackId, isCurrentPlaying, { coverArt, showToast }) {
    if (file.size > MAX_COVER_IMAGE_BYTES) {
        showToast(`Image too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Max 15MB allowed!`, 'error');
        return;
    }
    const coverSig = await verifyImageFileSignature(file);
    if (!coverSig.valid) {
        showToast(`Security Shield: Invalid cover image signature (${coverSig.reason || 'Corrupted or spoofed file'}).`, 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        const dataUrl = e.target.result;
        if (track.cover && track.cover.startsWith('blob:')) {
            URL.revokeObjectURL(track.cover);
        }
        track.cover = dataUrl;
        saveLibraryToDB();
        updateCoverDOM(trackId, dataUrl, isCurrentPlaying, coverArt);
        showToast(`🖼️ Cover art updated for "${track.title}"`);
    };
    reader.readAsDataURL(file);
}

async function applyDroppedAudioFile(file, track, isCurrentPlaying, { PlayerController, audio, showToast }) {
    const audioSig = await verifyAudioFileSignature(file);
    if (!audioSig.valid) {
        showToast(`Security Shield: Invalid audio file signature (${audioSig.reason || 'Corrupted or spoofed file'}).`, 'error');
        return;
    }
    if (track.url && track.url.startsWith('blob:')) {
        URL.revokeObjectURL(track.url);
    }
    const audioUrl = URL.createObjectURL(file);
    track.url = audioUrl;
    saveLibraryToDB();

    if (isCurrentPlaying) {
        const wasPlaying = PlayerController.getIsPlaying();
        if (audio) {
            audio.src = audioUrl;
            audio.load();
            if (wasPlaying) audio.play().catch(() => {});
        }
    }

    showToast(`🎵 Audio source updated for "${track.title}"`);
}

function bindGridDropTarget(homeSongGrid, onFilesDropped) {
    if (!homeSongGrid) return;

    homeSongGrid.addEventListener('dragover', (e) => {
        const card = e.target.closest('.song-card:not(.vinyl-box-card)');
        if (!card) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        card.classList.add('song-card-drop-active');
    });

    homeSongGrid.addEventListener('dragleave', (e) => {
        const card = e.target.closest('.song-card:not(.vinyl-box-card)');
        if (card) card.classList.remove('song-card-drop-active');
    });

    homeSongGrid.addEventListener('drop', (e) => {
        const card = e.target.closest('.song-card:not(.vinyl-box-card)');
        if (!card) return;
        e.preventDefault();
        e.stopPropagation();
        card.classList.remove('song-card-drop-active');

        const trackId = card.getAttribute('data-id');
        if (trackId && e.dataTransfer && e.dataTransfer.files) {
            onFilesDropped(e.dataTransfer.files, trackId);
        }
    });
}

function bindPlayerArtDropTarget(playerArtContainer, PlayerController, onFilesDropped) {
    if (!playerArtContainer) return;

    playerArtContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        playerArtContainer.classList.add('player-art-drop-active');
    });

    playerArtContainer.addEventListener('dragleave', () => {
        playerArtContainer.classList.remove('player-art-drop-active');
    });

    playerArtContainer.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        playerArtContainer.classList.remove('player-art-drop-active');

        const currentTrackIndex = PlayerController.getCurrentTrackIndex();
        const currentTrack = PlayerController.getPlaylist()[currentTrackIndex];
        if (currentTrack && e.dataTransfer && e.dataTransfer.files) {
            onFilesDropped(e.dataTransfer.files, currentTrack.id);
        }
    });
}

export function setupSongCardDropHandler({
    PlayerController,
    LyricEngine,
    lyricsList,
    angelicTextContainer,
    cinematicTextContainer,
    showToast,
    updateProgress,
    homeSongGrid,
    audio,
    coverArt
}) {
    async function handleDroppedFilesForTrack(files, trackId) {
        if (!files || files.length === 0) return;
        const playlist = PlayerController.getPlaylist();
        const track = playlist.find((s) => s.id === trackId);
        if (!track) return;

        const currentTrackIndex = PlayerController.getCurrentTrackIndex();
        const isCurrentPlaying = currentTrackIndex !== -1 && playlist[currentTrackIndex]?.id === trackId;

        for (const file of files) {
            const fileName = file.name.toLowerCase();
            if (fileName.endsWith('.lrc') || file.type === 'text/plain') {
                await applyDroppedLyrics(file, track, isCurrentPlaying, {
                    LyricEngine, lyricsList, angelicTextContainer, cinematicTextContainer, updateProgress, showToast
                });
            } else if (file.type.startsWith('image/')) {
                await applyDroppedCoverImage(file, track, trackId, isCurrentPlaying, { coverArt, showToast });
            } else if (
                file.type.startsWith('audio/') ||
                fileName.endsWith('.mp3') || fileName.endsWith('.wav') ||
                fileName.endsWith('.m4a') || fileName.endsWith('.flac')
            ) {
                await applyDroppedAudioFile(file, track, isCurrentPlaying, { PlayerController, audio, showToast });
            }
        }
    }

    bindGridDropTarget(homeSongGrid, handleDroppedFilesForTrack);
    bindPlayerArtDropTarget(document.querySelector('.am-art-container'), PlayerController, handleDroppedFilesForTrack);
}
