/**
 * ContextMenuTargets.js
 * Pure target resolution and contextual action descriptors for Wavr's custom context menu.
 */

const NATIVE_TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'password', 'url', 'tel', 'number']);

/** Preserve native browser context menu on Shift+RightClick or inside editable text inputs. */
export function shouldAllowNativeContextMenu(event) {
    if (!event) return false;
    if (event.shiftKey) return true;
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return false;
    const editable = target.closest('input, textarea, [contenteditable="true"]');
    if (!editable) return false;
    if (editable.tagName === 'TEXTAREA' || editable.getAttribute?.('contenteditable') === 'true') {
        return true;
    }
    if (editable.tagName === 'INPUT') {
        const type = (editable.getAttribute?.('type') || '').toLowerCase();
        return NATIVE_TEXT_INPUT_TYPES.has(type);
    }
    return false;
}

function isVisibleView(doc, id) {
    const el = doc.getElementById(id);
    return Boolean(el && !el.classList.contains('hidden'));
}

function getActiveView(doc) {
    if (isVisibleView(doc, 'nostalgia-view')) return 'nostalgia';
    if (isVisibleView(doc, 'cinematic-view')) return 'cinematic';
    if (isVisibleView(doc, 'angelic-view')) return 'angelic';
    if (isVisibleView(doc, 'player-view')) return 'player';
    if (isVisibleView(doc, 'edit-library-view')) return 'edit';
    return 'home';
}

function clickEl(doc, id) {
    (doc || document)?.getElementById?.(id)?.click();
}

function toggleFullscreen(win) {
    const docObj = win?.document || document;
    if (!docObj?.documentElement?.requestFullscreen) return;
    if (docObj.fullscreenElement) {
        docObj.exitFullscreen?.().catch(() => {});
    } else {
        docObj.documentElement.requestFullscreen?.().catch(() => {});
    }
}

function enqueueTrack(track, next, deps) {
    const { queueManager, PlayerController, trackTransition, showToast } = deps;
    if (!track) return;
    const hasActive = queueManager.currentTrackIndex !== -1 && (PlayerController.getPlaybackSource?.() || []).length > 0;
    if (!hasActive) {
        trackTransition.playLibrarySong({ controller: PlayerController, trackId: track.id, openPlayer: trackTransition.openPlayer });
        return;
    }
    const ok = queueManager.editQueue({ type: 'add', track, next });
    if (ok) showToast?.(`${track.title || 'Track'} ${next ? 'will play next' : 'added to queue'}`);
}

function buildHomeSongDescriptor(card, boxCard, deps) {
    const { PlayerController, playbackEngine, trackTransition, libraryModals, libraryBoxActions, showToast } = deps;
    const trackId = card.getAttribute('data-id') || card.getAttribute('data-song-id');
    const playlist = PlayerController.getPlaylist?.() || [];
    const track = playlist.find(s => s.id === trackId);
    if (!track) return null;

    const boxes = libraryBoxActions?.getCachedVinylBoxes?.() || [];
    const boxId = boxCard?.getAttribute('data-box-id') || card.getAttribute('data-box-id');
    const parentBox = boxId ? boxes.find(b => b.id === boxId) : null;

    const source = PlayerController.getPlaybackSource?.() || [];
    const activeTrack = source[PlayerController.getCurrentTrackIndex?.() ?? -1];
    const isCurrentTrack = activeTrack && activeTrack.id === track.id;
    const isPlayingCurrent = isCurrentTrack && playbackEngine?.state === 'playing';

    const items = [
        {
            id: 'play-now',
            label: isCurrentTrack ? (isPlayingCurrent ? 'Pause Track' : 'Resume Track') : 'Play Now',
            icon: isPlayingCurrent ? 'pause' : 'play',
            onSelect: () => {
                if (isCurrentTrack) trackTransition.togglePlay();
                else trackTransition.playLibrarySong({ controller: PlayerController, trackId: track.id, box: parentBox, openPlayer: trackTransition.openPlayer });
            }
        },
        {
            id: 'play-next',
            label: 'Play Next',
            icon: 'play-next',
            onSelect: () => enqueueTrack(track, true, deps)
        },
        {
            id: 'add-to-queue',
            label: 'Add to Queue',
            icon: 'queue-add',
            onSelect: () => enqueueTrack(track, false, deps)
        },
        { type: 'separator' },
        {
            id: 'edit-track',
            label: 'Edit Track Info…',
            icon: 'edit',
            onSelect: () => libraryModals?.showEditModalBySongId?.(track.id)
        }
    ];

    if (parentBox) {
        items.push({
            id: 'remove-from-crate',
            label: 'Remove from Crate',
            icon: 'unbox',
            onSelect: () => {
                parentBox.songIds = (parentBox.songIds || []).filter(id => id !== track.id);
                const order = libraryBoxActions?.getCachedLibraryOrder?.() || [];
                libraryBoxActions?.updateBoxCache?.([...boxes], [...order]);
                libraryBoxActions?.closeBoxExpansion?.();
                libraryBoxActions?.renderGrid?.();
                showToast?.(`Removed "${track.title || 'Track'}" from ${parentBox.name || 'Crate'}`);
            }
        });
    }

    items.push({
        id: 'delete-track',
        label: 'Delete Track…',
        icon: 'trash',
        danger: true,
        onSelect: () => libraryModals?.showDeleteModalBySongId?.(track.id)
    });

    return {
        header: {
            kind: 'track',
            title: track.title || 'Untitled Track',
            subtitle: track.artist || 'Unknown Artist',
            cover: track.cover || ''
        },
        items
    };
}

function buildHomeCrateDescriptor(boxCard, deps) {
    const { doc, PlayerController, trackTransition, libraryModals, libraryBoxActions } = deps;
    const boxId = boxCard.getAttribute('data-box-id') || boxCard.getAttribute('data-id');
    const boxes = libraryBoxActions?.getCachedVinylBoxes?.() || [];
    const box = boxes.find(b => b.id === boxId);
    if (!box) return null;

    const isExpanded = boxCard.classList.contains('expanded-active');
    const count = (box.songIds || []).length;

    return {
        header: {
            kind: 'crate',
            title: box.name || 'Vinyl Crate',
            subtitle: `${count} ${count === 1 ? 'track' : 'tracks'}`,
            color: box.color || '#d8c3a7'
        },
        items: [
            {
                id: 'toggle-crate',
                label: isExpanded ? 'Close Crate' : 'Open Crate',
                icon: 'crate',
                onSelect: () => {
                    if (isExpanded) libraryBoxActions?.closeBoxExpansion?.();
                    else boxCard.click();
                }
            },
            {
                id: 'play-crate',
                label: 'Play Crate',
                icon: 'play',
                disabled: count === 0,
                onSelect: () => {
                    PlayerController.setIsShuffle?.(false);
                    trackTransition.playLibrarySong({ controller: PlayerController, box, openPlayer: trackTransition.openPlayer });
                    trackTransition.syncPlayerControlsUI?.();
                }
            },
            {
                id: 'shuffle-crate',
                label: 'Shuffle Crate',
                icon: 'shuffle',
                disabled: count === 0,
                onSelect: () => {
                    PlayerController.setIsShuffle?.(true);
                    PlayerController.setRepeatMode?.(1);
                    trackTransition.playLibrarySong({ controller: PlayerController, box, openPlayer: trackTransition.openPlayer });
                    trackTransition.syncPlayerControlsUI?.();
                }
            },
            { type: 'separator' },
            {
                id: 'add-songs-to-crate',
                label: 'Add Songs to Crate…',
                icon: 'plus',
                onSelect: () => libraryModals?.openAddSongsModal?.(box, boxes)
            },
            {
                id: 'edit-library-manage',
                label: 'Organize in Edit Library',
                icon: 'sliders',
                onSelect: () => clickEl(doc, 'btn-edit-library')
            }
        ]
    };
}

function resolveEditCards(target) {
    const closestCard = target?.closest?.('.song-card');
    if (!closestCard) return { songCard: null, boxCard: null };
    if (closestCard.classList?.contains('vinyl-box-card')) {
        return { songCard: null, boxCard: closestCard };
    }
    return { songCard: closestCard, boxCard: closestCard.closest?.('.vinyl-box-card') || null };
}

function buildEditLibraryDescriptor(target, deps) {
    const { doc, editLibrary, libraryModals } = deps;
    const { songCard, boxCard } = resolveEditCards(target);

    if (songCard && editLibrary) {
        const songId = songCard.getAttribute('data-id') || songCard.getAttribute('data-song-id');
        const boxId = songCard.getAttribute('data-box-id');
        const playlist = deps.PlayerController.getPlaylist?.() || [];
        const track = playlist.find(s => s.id === songId);
        const selected = editLibrary.state?.selectedSongIds;
        const isSelected = Boolean(selected?.has?.(songId));
        const selectedCount = selected?.size || 0;

        const items = [];
        if (!boxId && selected) {
            items.push({
                id: 'toggle-select-track',
                label: isSelected ? 'Deselect Track' : 'Select Track',
                icon: 'check',
                onSelect: () => {
                    if (isSelected) {
                        selected.delete(songId);
                        songCard.classList.remove('selected');
                    } else {
                        selected.add(songId);
                        songCard.classList.add('selected');
                    }
                    editLibrary.updateSelectionBar?.();
                }
            });
            if (selectedCount > 0 || isSelected) {
                items.push({
                    id: 'new-crate-from-selection',
                    label: 'New Crate from Selection…',
                    icon: 'crate',
                    onSelect: () => {
                        if (!selected.has(songId)) {
                            selected.add(songId);
                            songCard.classList.add('selected');
                            editLibrary.updateSelectionBar?.();
                        }
                        editLibrary.openPlaylistNamingModal?.([...selected]);
                    }
                });
            }
            items.push({ type: 'separator' });
        }

        items.push({
            id: 'edit-track',
            label: 'Edit Track Info…',
            icon: 'edit',
            onSelect: () => libraryModals?.showEditModalBySongId?.(songId)
        });

        if (boxId) {
            const box = editLibrary.state?.vinylBoxes?.find(b => b.id === boxId);
            items.push({
                id: 'remove-from-box',
                label: 'Remove from Crate',
                icon: 'unbox',
                onSelect: async () => {
                    if (!box) return;
                    box.songIds = (box.songIds || []).filter(id => id !== songId);
                    await editLibrary.persistBoxes?.();
                    editLibrary.closeEditBoxExpansion?.();
                    editLibrary.renderEditGrid?.();
                    const renewed = doc.querySelector(`.vinyl-box-card[data-id="${boxId}"]`);
                    if (renewed) editLibrary.toggleEditBoxExpansion?.(renewed, boxId);
                    deps.libraryBoxActions?.updateBoxCache?.([...(editLibrary.state?.vinylBoxes || [])], deps.libraryBoxActions?.getCachedLibraryOrder?.() || []);
                    deps.libraryBoxActions?.renderGrid?.();
                }
            });
        }

        items.push({
            id: 'delete-track',
            label: 'Delete Track…',
            icon: 'trash',
            danger: true,
            onSelect: () => libraryModals?.showDeleteModalBySongId?.(songId)
        });

        return {
            header: track ? {
                kind: 'track',
                title: track.title || 'Untitled Track',
                subtitle: track.artist || 'Edit Library',
                cover: track.cover || ''
            } : { kind: 'workspace', title: 'Edit Track', subtitle: 'Edit Library' },
            items
        };
    }

    if (boxCard && editLibrary) {
        const boxId = boxCard.getAttribute('data-id') || boxCard.getAttribute('data-box-id');
        const boxes = editLibrary.state?.vinylBoxes || [];
        const box = boxes.find(b => b.id === boxId);
        const isExpanded = boxCard.classList.contains('expanded-active');

        return {
            header: box ? {
                kind: 'crate',
                title: box.name || 'Vinyl Crate',
                subtitle: `${(box.songIds || []).length} tracks · Edit`,
                color: box.color || '#d8c3a7'
            } : { kind: 'workspace', title: 'Vinyl Crate', subtitle: 'Edit Library' },
            items: [
                {
                    id: 'toggle-edit-crate',
                    label: isExpanded ? 'Collapse Crate' : 'Expand Crate',
                    icon: 'crate',
                    onSelect: () => editLibrary.toggleEditBoxExpansion?.(boxCard, boxId)
                },
                {
                    id: 'add-songs-to-crate',
                    label: 'Add Songs…',
                    icon: 'plus',
                    onSelect: () => box && libraryModals?.openAddSongsModal?.(box, boxes)
                },
                {
                    id: 'rename-crate',
                    label: 'Edit Crate Info…',
                    icon: 'edit',
                    onSelect: () => editLibrary.openEditBoxModal?.(boxId)
                },
                { type: 'separator' },
                {
                    id: 'delete-crate',
                    label: 'Delete Crate…',
                    icon: 'trash',
                    danger: true,
                    onSelect: () => box && editLibrary.showDeleteBoxModal?.(box.id, box.name)
                }
            ]
        };
    }

    const selectedSize = editLibrary?.state?.selectedSongIds?.size || 0;
    const items = [];
    if (selectedSize > 0) {
        items.push({
            id: 'new-crate-from-selection',
            label: `Create Crate (${selectedSize} selected)…`,
            icon: 'crate',
            onSelect: () => editLibrary.openPlaylistNamingModal?.([...editLibrary.state.selectedSongIds])
        });
        items.push({
            id: 'clear-selection',
            label: 'Clear Selection',
            icon: 'close',
            onSelect: () => {
                editLibrary.clearSelection?.();
                doc.querySelectorAll('#edit-song-grid .song-card.selected').forEach(el => el.classList.remove('selected'));
                editLibrary.updateSelectionBar?.();
            }
        });
        items.push({ type: 'separator' });
    }
    items.push({
        id: 'done-edit-library',
        label: 'Done Organizing',
        icon: 'check',
        shortcut: 'Esc',
        onSelect: () => clickEl(doc, 'btn-edit-done')
    });

    return {
        header: { kind: 'workspace', title: 'Edit Library', subtitle: `${selectedSize} selected` },
        items
    };
}

function buildPlayerOrVisualizerDescriptor(view, target, isMiniPlayer, deps) {
    const { doc, win, PlayerController, playbackEngine, trackTransition, playerNavigation, libraryModals } = deps;
    const source = PlayerController.getPlaybackSource?.() || [];
    const currentIndex = PlayerController.getCurrentTrackIndex?.() ?? -1;
    const activeTrack = source[currentIndex];
    const isPlaying = playbackEngine?.state === 'playing';
    const isShuffle = Boolean(PlayerController.isShuffle);
    const repeatLabels = ['Repeat: Off', 'Repeat: All', 'Repeat: One'];
    const repeatLabel = repeatLabels[PlayerController.repeatMode || 0] || 'Repeat';
    const rawLyricEl = target?.closest?.('.am-lyric-line');
    const lyricEl = rawLyricEl && !rawLyricEl.classList?.contains('placeholder-line') ? rawLyricEl : null;

    const items = [];
    if (lyricEl) {
        items.push({
            id: 'jump-lyric',
            label: 'Jump to This Lyric',
            icon: 'lyric',
            onSelect: () => lyricEl.click()
        });
        items.push({ type: 'separator' });
    }

    items.push(
        {
            id: 'toggle-play',
            label: isPlaying ? 'Pause' : 'Play',
            icon: isPlaying ? 'pause' : 'play',
            shortcut: 'Space',
            disabled: !activeTrack,
            onSelect: () => trackTransition.togglePlay()
        },
        {
            id: 'prev-track',
            label: 'Previous Track',
            icon: 'prev',
            disabled: !activeTrack,
            onSelect: () => trackTransition.prevTrack()
        },
        {
            id: 'next-track',
            label: 'Next Track',
            icon: 'next',
            disabled: !activeTrack,
            onSelect: () => trackTransition.nextTrack()
        }
    );

    if (view === 'player' || isMiniPlayer) {
        items.push(
            { type: 'separator' },
            {
                id: 'toggle-shuffle',
                label: isShuffle ? 'Shuffle: On' : 'Shuffle: Off',
                icon: 'shuffle',
                active: isShuffle,
                onSelect: () => clickEl(doc, isMiniPlayer ? 'btn-mini-shuffle' : 'btn-shuffle')
            },
            {
                id: 'cycle-repeat',
                label: repeatLabel,
                icon: 'repeat',
                active: Boolean(PlayerController.repeatMode),
                onSelect: () => clickEl(doc, isMiniPlayer ? 'btn-mini-repeat' : 'btn-repeat')
            },
            {
                id: 'open-queue',
                label: 'Open Queue',
                icon: 'queue',
                onSelect: () => clickEl(doc, isMiniPlayer ? 'btn-mini-queue' : 'btn-queue')
            },
            {
                id: 'open-eq',
                label: 'Equalizer (EQ)',
                icon: 'sliders',
                onSelect: () => clickEl(doc, 'btn-eq')
            },
            { type: 'separator' },
            {
                id: 'mode-angelic',
                label: 'Angelic Mode',
                icon: 'sparkle',
                onSelect: () => clickEl(doc, 'btn-angelic')
            },
            {
                id: 'mode-cinematic',
                label: 'Cinematic Mode',
                icon: 'film',
                onSelect: () => clickEl(doc, 'btn-cinematic')
            },
            {
                id: 'mode-nostalgia',
                label: 'Nostalgia Mode',
                icon: 'disc',
                onSelect: () => clickEl(doc, 'btn-nostalgia')
            }
        );

        if (activeTrack) {
            items.push({
                id: 'edit-current-track',
                label: 'Edit Current Track…',
                icon: 'edit',
                onSelect: () => libraryModals?.showEditModalBySongId?.(activeTrack.id)
            });
        }

        items.push({ type: 'separator' });
        if (isMiniPlayer) {
            items.push({
                id: 'expand-player',
                label: 'Expand Full Player',
                icon: 'expand',
                onSelect: () => playerNavigation?.expand?.()
            });
        } else {
            items.push({
                id: 'back-home',
                label: 'Back to Library',
                icon: 'back',
                shortcut: 'Esc',
                onSelect: () => playerNavigation?.minimize?.()
            });
        }
    } else {
        items.push({ type: 'separator' });
        if (view === 'angelic') {
            items.push({
                id: 'angelic-climax',
                label: 'Butterfly Climax',
                icon: 'sparkle',
                shortcut: 'B',
                onSelect: () => {
                    const EventCtor = globalThis.KeyboardEvent || Event;
                    const evt = new EventCtor('keydown', { key: 'b', code: 'KeyB', bubbles: true });
                    if (!evt.code) evt.code = 'KeyB';
                    win?.dispatchEvent?.(evt);
                }
            });
        }
        if (view !== 'angelic') {
            items.push({
                id: 'switch-angelic',
                label: 'Switch to Angelic Mode',
                icon: 'sparkle',
                onSelect: () => {
                    clickEl(doc, `btn-exit-${view}`);
                    clickEl(doc, 'btn-angelic');
                }
            });
        }
        if (view !== 'cinematic') {
            items.push({
                id: 'switch-cinematic',
                label: 'Switch to Cinematic Mode',
                icon: 'film',
                onSelect: () => {
                    clickEl(doc, `btn-exit-${view}`);
                    clickEl(doc, 'btn-cinematic');
                }
            });
        }
        if (view !== 'nostalgia') {
            items.push({
                id: 'switch-nostalgia',
                label: 'Switch to Nostalgia Mode',
                icon: 'disc',
                onSelect: () => {
                    clickEl(doc, `btn-exit-${view}`);
                    clickEl(doc, 'btn-nostalgia');
                }
            });
        }
        items.push(
            { type: 'separator' },
            {
                id: 'toggle-fullscreen',
                label: win?.document?.fullscreenElement ? 'Exit Fullscreen' : 'Fullscreen',
                icon: 'expand',
                onSelect: () => toggleFullscreen(win)
            },
            {
                id: 'exit-visualizer',
                label: 'Exit Visualizer',
                icon: 'back',
                shortcut: 'Esc',
                onSelect: () => clickEl(doc, `btn-exit-${view}`)
            }
        );
    }

    return {
        header: activeTrack ? {
            kind: 'track',
            title: activeTrack.title || 'Now Playing',
            subtitle: activeTrack.artist || view.toUpperCase(),
            cover: activeTrack.cover || ''
        } : { kind: 'workspace', title: 'Wavr Player', subtitle: view },
        items
    };
}

function buildHomeWorkspaceDescriptor(deps) {
    const { doc, win, PlayerController, playbackEngine, trackTransition, playerNavigation } = deps;
    const source = PlayerController.getPlaybackSource?.() || [];
    const activeTrack = source[PlayerController.getCurrentTrackIndex?.() ?? -1];
    const isPlaying = playbackEngine?.state === 'playing';
    const items = [];

    if (activeTrack) {
        items.push(
            {
                id: 'toggle-play',
                label: isPlaying ? `Pause "${activeTrack.title || 'Track'}"` : `Resume "${activeTrack.title || 'Track'}"`,
                icon: isPlaying ? 'pause' : 'play',
                shortcut: 'Space',
                onSelect: () => trackTransition.togglePlay()
            },
            {
                id: 'expand-player',
                label: 'Open Now Playing',
                icon: 'expand',
                onSelect: () => playerNavigation?.expand?.()
            },
            {
                id: 'open-queue',
                label: 'Open Queue',
                icon: 'queue',
                onSelect: () => clickEl(doc, 'btn-mini-queue')
            },
            { type: 'separator' }
        );
    }

    items.push(
        {
            id: 'upload-track',
            label: 'Upload Track…',
            icon: 'plus',
            onSelect: () => clickEl(doc, 'btn-add-song')
        },
        {
            id: 'edit-library',
            label: 'Edit Library',
            icon: 'sliders',
            onSelect: () => clickEl(doc, 'btn-edit-library')
        },
        {
            id: 'cloud-vault',
            label: 'Cloud Vault…',
            icon: 'cloud',
            onSelect: () => clickEl(doc, 'btn-cloud-vault-home')
        },
        {
            id: 'settings',
            label: 'Settings & Appearance…',
            icon: 'settings',
            onSelect: () => clickEl(doc, 'btn-settings')
        },
        { type: 'separator' },
        {
            id: 'toggle-fullscreen',
            label: win?.document?.fullscreenElement ? 'Exit Fullscreen' : 'Fullscreen',
            icon: 'expand',
            onSelect: () => toggleFullscreen(win)
        }
    );

    return {
        header: { kind: 'workspace', title: 'Wavr Atelier', subtitle: `${(PlayerController.getPlaylist?.() || []).length} tracks` },
        items
    };
}

/** Resolve contextual menu header + action items from any DOM target in Wavr. */
export function resolveContextMenuDescriptor(target, deps = {}) {
    const doc = deps.doc || document;
    const win = deps.win || (typeof window !== 'undefined' ? window : globalThis.window);
    const ctx = { ...deps, doc, win };
    const view = getActiveView(doc);

    if (target?.closest?.('#mini-player')) {
        return buildPlayerOrVisualizerDescriptor(view, target, true, ctx);
    }
    if (view === 'angelic' || view === 'cinematic' || view === 'nostalgia' || view === 'player') {
        return buildPlayerOrVisualizerDescriptor(view, target, false, ctx);
    }
    if (view === 'edit') {
        return buildEditLibraryDescriptor(target, ctx);
    }

    const closestCard = target?.closest?.('.song-card');
    if (closestCard) {
        if (closestCard.classList?.contains('vinyl-box-card')) {
            return buildHomeCrateDescriptor(closestCard, ctx);
        }
        return buildHomeSongDescriptor(closestCard, closestCard.closest?.('.vinyl-box-card') || null, ctx);
    }
    const boxCard = target?.closest?.('.vinyl-box-card');
    if (boxCard) {
        return buildHomeCrateDescriptor(boxCard, ctx);
    }
    return buildHomeWorkspaceDescriptor(ctx);
}
