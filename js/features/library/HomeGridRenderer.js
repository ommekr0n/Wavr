/**
 * HomeGridRenderer.js
 * Renders home view song cards and vinyl boxes grid.
 * Instant Local Storage & Non-Blocking Background Supabase Sync.
 */
import coverImgUrl from '../../../assets/images/cover.png';
import { PlayerController } from '../player/PlayerController.js';
import { SupabaseService } from '../../services/SupabaseService.js';
import { escapeHtml, safeImageUrl, safeHexColor } from '../../modules/safe-html.js';
import { syncLibraryVisualState } from './LibraryVisualState.js';

let cachedVinylBoxes = [];
let cachedLibraryOrder = [];
let _cloudSyncTimeout = null;

// Initialize immediately from localStorage
try {
    const localBoxes = localStorage.getItem('wavr_vinyl_boxes');
    if (localBoxes) cachedVinylBoxes = JSON.parse(localBoxes);
    const localOrder = localStorage.getItem('wavr_library_order');
    if (localOrder) cachedLibraryOrder = JSON.parse(localOrder);
} catch (e) {
    console.warn('Error reading vinyl boxes from localStorage:', e);
}

export function getCachedVinylBoxes() { return cachedVinylBoxes; }
export function setCachedVinylBoxes(val) {
    cachedVinylBoxes = val || [];
    try {
        localStorage.setItem('wavr_vinyl_boxes', JSON.stringify(cachedVinylBoxes));
    } catch (e) {
        console.warn('Could not persist wavr_vinyl_boxes to localStorage:', e);
    }
}
export function getCachedLibraryOrder() { return cachedLibraryOrder; }
export function setCachedLibraryOrder(val) {
    cachedLibraryOrder = val || [];
    try {
        localStorage.setItem('wavr_library_order', JSON.stringify(cachedLibraryOrder));
    } catch (e) {
        console.warn('Could not persist wavr_library_order to localStorage:', e);
    }
}

export function updateBoxCache(boxes, order) {
    cachedVinylBoxes = boxes || [];
    cachedLibraryOrder = order || [];
    saveLibraryToDB();
}

export async function renderSongGrid({ homeSongGrid, setupBoxExpansionListeners }) {
    if (!homeSongGrid) return;
    homeSongGrid.innerHTML = '';
    const playlist = PlayerController.getPlaylist();

    if (!cachedVinylBoxes) cachedVinylBoxes = [];
    if (!cachedLibraryOrder) cachedLibraryOrder = [];
    const vinylBoxes = cachedVinylBoxes;
    const libraryOrder = cachedLibraryOrder;

    const boxedSongIds = new Set();
    vinylBoxes.forEach(box => {
        if (box.songIds) box.songIds.forEach(id => boxedSongIds.add(id));
    });

    const unorderedItems = [];
    vinylBoxes.forEach(box => {
        unorderedItems.push({ type: 'box', id: box.id, name: box.name, songIds: box.songIds || [], raw: box });
    });
    playlist.forEach((song, index) => {
        if (!boxedSongIds.has(song.id)) {
            unorderedItems.push({ type: 'song', id: song.id, index: index, raw: song });
        }
    });

    const gridItems = [];
    const itemMap = new Map();
    unorderedItems.forEach(item => itemMap.set(item.id, item));
    libraryOrder.forEach(orderId => {
        if (itemMap.has(orderId)) { gridItems.push(itemMap.get(orderId)); itemMap.delete(orderId); }
    });
    itemMap.forEach(item => gridItems.push(item));

    gridItems.forEach(item => {
        const card = document.createElement('div');
        if (item.type === 'song') {
            const song = item.raw;
            const coverUrl = safeImageUrl(song.cover, coverImgUrl);
            card.className = 'song-card';
            card.setAttribute('data-index', item.index);
            card.setAttribute('data-id', song.id);
            card.innerHTML = `
                <div class="song-card-inner">
                    <img src="${escapeHtml(coverUrl)}" alt="Cover">
                </div>
                <div class="song-card-title">${escapeHtml(song.title)}</div>
                <div class="song-card-artist">${escapeHtml(song.artist)}</div>
            `;
        } else {
            const box = item.raw;
            const boxColor = safeHexColor(box.color, '#5a4232');
            card.className = 'song-card vinyl-box-card';
            card.setAttribute('data-box-id', box.id);
            card.style.setProperty('--box-color', boxColor);

            const boxSongs = (box.songIds || []).map(id => playlist.find(s => s.id === id)).filter(Boolean);
            const recentSongs = [...boxSongs].slice(0, 4);

            let sleevesHTML = '';
            for (let i = 0; i < recentSongs.length; i++) {
                const sleeveClass = `sleeve-${i}`;
                sleevesHTML += `<div class="peeking-sleeve ${sleeveClass}"></div>`;
            }

            card.innerHTML = `
                <div class="song-card-inner box-card-inner" style="aspect-ratio: 1/1; margin-bottom: 15px;">
                    <div class="vinyl-box-visual" style="--box-color: ${boxColor};">
                        <div class="vinyl-sleeves-container">
                            ${sleevesHTML}
                            <div class="glass-front"></div>
                        </div>
                    </div>
                </div>
                <div class="song-card-title">${escapeHtml(box.name)}</div>
                <div class="song-card-artist">${boxSongs.length} Tracks</div>
            `;

            const sleeveEls = card.querySelectorAll('.peeking-sleeve');
            recentSongs.forEach((song, i) => {
                const coverUrl = safeImageUrl(song.cover, coverImgUrl);
                if (sleeveEls[i]) {
                    sleeveEls[i].style.backgroundImage = `url("${coverUrl.replace(/["\\]/g, '\\$&')}")`;
                }
            });
        }
        homeSongGrid.appendChild(card);
    });

    if (setupBoxExpansionListeners) setupBoxExpansionListeners(vinylBoxes);
    syncLibraryVisualState(homeSongGrid, 'library');
}

export function saveLibraryToDB() {
    try {
        // 1. Instant synchronous local persistence
        localStorage.setItem('wavr_vinyl_boxes', JSON.stringify(cachedVinylBoxes));
        localStorage.setItem('wavr_library_order', JSON.stringify(cachedLibraryOrder));

        // 2. Debounced background cloud sync (zero UI freeze)
        if (_cloudSyncTimeout) clearTimeout(_cloudSyncTimeout);
        _cloudSyncTimeout = setTimeout(async () => {
            if (SupabaseService.isConfigured()) {
                try {
                    const user = await SupabaseService.getCurrentUser();
                    if (user) {
                        document.dispatchEvent(new CustomEvent('wavr:syncStatusChange', { detail: { state: 'syncing' } }));
                        await SupabaseService.updateUserPreferences({
                            vinyl_boxes: cachedVinylBoxes,
                            library_order: cachedLibraryOrder
                        });
                        document.dispatchEvent(new CustomEvent('wavr:syncStatusChange', { detail: { state: 'synced' } }));
                    }
                } catch (cloudErr) {
                    console.warn('Background cloud sync error:', cloudErr);
                    document.dispatchEvent(new CustomEvent('wavr:syncStatusChange', { detail: { state: 'offline' } }));
                }
            }
        }, 600);
    } catch (e) {
        console.warn('Error saving vinyl boxes / library order:', e);
    }
}
