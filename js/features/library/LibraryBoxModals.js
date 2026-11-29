/**
 * LibraryBoxModals.js
 * Box reference scrubbing and Add-Songs-to-Box modal flows extracted from LibraryModals.
 */

import { escapeHtml, safeImageUrl } from '../../modules/safe-html.js';
import { getCachedLibraryOrder, setCachedLibraryOrder } from './HomeGridRenderer.js';
import { appEditLibraryContext } from '../../shared/AppContext.js';

let currentBoxIdForAdd = null;
let currentVinylBoxesArray = null;

const EMPTY_SONGS_HTML = '<div style="padding: 20px; text-align: center; color: var(--text-secondary);">No other songs available to add.</div>';

/**
 * Removes a deleted song ID from all cached vinyl boxes and the home library order.
 *
 * @param {string} songId
 * @param {object} deps
 */
export function scrubDeletedSongFromBoxes(songId, { getCachedVinylBoxes, setCachedVinylBoxes }) {
    if (!songId) return;

    const boxes = getCachedVinylBoxes ? getCachedVinylBoxes() : null;
    if (Array.isArray(boxes)) {
        let boxesChanged = false;
        const cleanedBoxes = boxes.map((box) => {
            if (Array.isArray(box.songIds) && box.songIds.includes(songId)) {
                boxesChanged = true;
                return { ...box, songIds: box.songIds.filter((id) => id !== songId) };
            }
            return box;
        });
        if (boxesChanged) {
            if (setCachedVinylBoxes) setCachedVinylBoxes(cleanedBoxes);
            if (appEditLibraryContext.syncBoxes) {
                appEditLibraryContext.syncBoxes([...cleanedBoxes]);
            }
        }
    }

    const currentOrder = getCachedLibraryOrder();
    if (Array.isArray(currentOrder) && currentOrder.includes(songId)) {
        setCachedLibraryOrder(currentOrder.filter((id) => id !== songId));
    }
}

/**
 * Binds the cancel button for the Add Songs to Box modal.
 */
export function bindBoxModalEvents() {
    document.getElementById('btn-cancel-add-songs').addEventListener('click', () => {
        document.getElementById('add-songs-to-box-modal').classList.add('hidden');
        currentBoxIdForAdd = null;
        currentVinylBoxesArray = null;
    });
}

function createAddSongItem(song, list, { setCachedVinylBoxes, saveLibraryToDB, renderSongGrid }) {
    const item = document.createElement('div');
    item.className = 'add-song-item';
    item.innerHTML = `
        <img src="${escapeHtml(safeImageUrl(song.cover, 'assets/images/cover.png'))}" alt="Cover">
        <div class="add-song-info">
            <div class="title">${escapeHtml(song.title)}</div>
            <div class="artist">${escapeHtml(song.artist)}</div>
        </div>
        <button type="button" class="add-song-quick-btn glass-icon-btn primary" title="Add to Box" aria-label="Add ${escapeHtml(song.title)} to box">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
        </button>
    `;

    item.addEventListener('click', () => {
        if (!currentBoxIdForAdd || !currentVinylBoxesArray) return;
        const box = currentVinylBoxesArray.find((b) => b.id === currentBoxIdForAdd);
        if (box) {
            if (!box.songIds) box.songIds = [];
            box.songIds.push(song.id);

            setCachedVinylBoxes(currentVinylBoxesArray);
            if (saveLibraryToDB) saveLibraryToDB();

            renderSongGrid();
            if (appEditLibraryContext.syncBoxes) {
                appEditLibraryContext.syncBoxes([...currentVinylBoxesArray]);
            }
        }

        item.remove();
        if (list.children.length === 0) {
            list.innerHTML = EMPTY_SONGS_HTML;
        }
    });

    return item;
}

/**
 * Opens the "Add Songs to Box" modal for the given box.
 *
 * @param {object} box
 * @param {object[]} vinylBoxesArray
 * @param {object} deps
 */
export function openAddSongsModalFlow(box, vinylBoxesArray, deps) {
    currentBoxIdForAdd = box.id;
    currentVinylBoxesArray = vinylBoxesArray;

    const modal = document.getElementById('add-songs-to-box-modal');
    const list = document.getElementById('add-songs-list');
    list.innerHTML = '';

    const playlist = deps.getPlaylist();
    const boxSongIds = new Set(box.songIds || []);
    const availableSongs = playlist.filter((song) => !boxSongIds.has(song.id));

    if (availableSongs.length === 0) {
        list.innerHTML = EMPTY_SONGS_HTML;
    } else {
        availableSongs.forEach((song) => {
            list.appendChild(createAddSongItem(song, list, deps));
        });
    }

    modal.classList.remove('hidden');
}
