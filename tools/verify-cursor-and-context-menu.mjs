import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { initGridColumnControl } from '../js/features/library/GridColumnController.js';
import { LibraryVisibleItems } from '../js/features/library/LibraryVisibleItems.js';
import { ThreeLibraryScene } from '../js/core/rendering/three/ThreeLibraryScene.js';
import { LibraryModelResources } from '../js/core/rendering/three/LibraryModelResources.js';
import { setupCustomCursor } from '../js/features/navigation/CustomCursorController.js';
import { shouldAllowNativeContextMenu, resolveContextMenuDescriptor } from '../js/features/navigation/ContextMenuTargets.js';
import { setupAppContextMenu } from '../js/features/navigation/AppContextMenuController.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function createClassList(initial = []) {
    const set = new Set(initial);
    return {
        add: (...names) => names.forEach(n => set.add(n)),
        remove: (...names) => names.forEach(n => set.delete(n)),
        toggle: (name, force) => {
            if (force === undefined) {
                if (set.has(name)) { set.delete(name); return false; }
                set.add(name); return true;
            }
            if (force) set.add(name); else set.delete(name);
            return Boolean(force);
        },
        contains: name => set.has(name),
        toString: () => [...set].join(' ')
    };
}

function createFakeDom({ innerWidth = 1280, innerHeight = 800 } = {}) {
    const windowListeners = new Map();
    const docListeners = new Map();
    const elementRegistry = new Map();

    class FakeElement {
        constructor(tagName = 'div', { id = '', classes = [], attrs = {}, parent = null } = {}) {
            this.tagName = tagName.toUpperCase();
            this.id = id;
            this.classList = createClassList(classes);
            this.dataset = {};
            this.style = {
                _props: new Map(),
                setProperty: (k, v) => this.style._props.set(k, String(v)),
                getPropertyValue: k => this.style._props.get(k) || ''
            };
            this.attributes = new Map(Object.entries(attrs));
            this.children = [];
            this.parentElement = parent;
            this.isConnected = true;
            this.hidden = false;
            this.disabled = false;
            this.value = '';
            this.textContent = '';
            this._listeners = new Map();
            this._rect = { left: 0, top: 0, right: 120, bottom: 120, width: 120, height: 120 };
            if (id) elementRegistry.set(id, this);
        }
        get className() { return this.classList.toString(); }
        set className(v) {
            this.classList = createClassList(String(v).split(/\s+/).filter(Boolean));
        }
        appendChild(child) {
            child.parentElement = this;
            child.isConnected = true;
            this.children.push(child);
            return child;
        }
        remove() {
            this.isConnected = false;
            if (this.parentElement) {
                this.parentElement.children = this.parentElement.children.filter(c => c !== this);
            }
        }
        setAttribute(k, v) {
            this.attributes.set(k, String(v));
            if (k === 'id') { this.id = String(v); elementRegistry.set(this.id, this); }
            if (k === 'class') this.className = String(v);
        }
        getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
        hasAttribute(k) { return this.attributes.has(k); }
        removeAttribute(k) { this.attributes.delete(k); }
        addEventListener(type, fn, opts) {
            if (!this._listeners.has(type)) this._listeners.set(type, new Set());
            this._listeners.get(type).add(fn);
            opts?.signal?.addEventListener?.('abort', () => this._listeners.get(type)?.delete(fn));
        }
        dispatchEvent(evt) {
            evt.target ??= this;
            evt.currentTarget = this;
            for (const fn of this._listeners.get(evt.type) || []) fn(evt);
            return true;
        }
        click() {
            this.clicked = (this.clicked || 0) + 1;
            this.dispatchEvent({ type: 'click', target: this, preventDefault() {}, stopPropagation() {} });
        }
        focus() { doc.activeElement = this; }
        contains(node) {
            let cur = node;
            while (cur) {
                if (cur === this) return true;
                cur = cur.parentElement;
            }
            return false;
        }
        matchesSelectorList(selector) {
            return selector.split(',').some(part => {
                const s = part.trim();
                if (!s) return false;
                if (s === 'button') return this.tagName === 'BUTTON';
                if (s === 'a[href]') return this.tagName === 'A' && this.hasAttribute('href');
                if (s === 'input[type="range"]') return this.tagName === 'INPUT' && this.getAttribute('type') === 'range';
                if (s === 'input') return this.tagName === 'INPUT';
                if (s === 'textarea') return this.tagName === 'TEXTAREA';
                if (s === '[contenteditable="true"]') return this.getAttribute('contenteditable') === 'true';
                if (s === '[role="button"]') return this.getAttribute('role') === 'button';
                if (s === '[role="menuitem"]') return this.getAttribute('role') === 'menuitem';
                if (s.startsWith('#')) return this.id === s.slice(1);
                if (s.startsWith('.')) return s.slice(1).split('.').every(c => this.classList.contains(c));
                return false;
            });
        }
        closest(selector) {
            let cur = this;
            while (cur) {
                if (cur.matchesSelectorList?.(selector)) return cur;
                cur = cur.parentElement;
            }
            return null;
        }
        querySelector(selector) {
            for (const child of this.children) {
                if (child.matchesSelectorList(selector)) return child;
                const found = child.querySelector(selector);
                if (found) return found;
            }
            return null;
        }
        querySelectorAll(selector) {
            const out = [];
            for (const child of this.children) {
                if (child.matchesSelectorList(selector)) out.push(child);
                out.push(...child.querySelectorAll(selector));
            }
            return out;
        }
        getBoundingClientRect() { return this._rect; }
    }

    const body = new FakeElement('body');
    const html = new FakeElement('html');
    html.appendChild(body);

    const doc = {
        documentElement: html,
        body,
        activeElement: body,
        createElement: tag => new FakeElement(tag),
        getElementById: id => elementRegistry.get(id) || null,
        querySelector: sel => html.querySelector(sel),
        querySelectorAll: sel => html.querySelectorAll(sel),
        addEventListener(type, fn, opts) {
            if (!docListeners.has(type)) docListeners.set(type, new Set());
            const entry = { fn, capture: Boolean(typeof opts === 'boolean' ? opts : opts?.capture) };
            docListeners.get(type).add(entry);
            opts?.signal?.addEventListener?.('abort', () => docListeners.get(type)?.delete(entry));
        },
        removeEventListener(type, fn) {
            for (const entry of docListeners.get(type) || []) {
                if (entry.fn === fn) docListeners.get(type).delete(entry);
            }
        },
        dispatchEvent(evt) {
            let stoppedImmediate = false;
            evt.stopImmediatePropagation ??= () => { stoppedImmediate = true; };
            evt.stopPropagation ??= () => {};
            evt.preventDefault ??= () => { evt.defaultPrevented = true; };
            const entries = [...(docListeners.get(evt.type) || [])];
            for (const entry of entries.filter(e => e.capture)) {
                entry.fn(evt);
                if (stoppedImmediate) return;
            }
            for (const entry of entries.filter(e => !e.capture)) {
                entry.fn(evt);
                if (stoppedImmediate) return;
            }
        }
    };

    const win = {
        innerWidth,
        innerHeight,
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
        addEventListener(type, fn, opts) {
            if (!windowListeners.has(type)) windowListeners.set(type, new Set());
            const entry = { fn, capture: Boolean(typeof opts === 'boolean' ? opts : opts?.capture) };
            windowListeners.get(type).add(entry);
            opts?.signal?.addEventListener?.('abort', () => windowListeners.get(type)?.delete(entry));
        },
        removeEventListener(type, fn) {
            for (const entry of windowListeners.get(type) || []) {
                if (entry.fn === fn) windowListeners.get(type).delete(entry);
            }
        },
        dispatchEvent(evt) {
            let stoppedImmediate = false;
            evt.stopImmediatePropagation ??= () => { stoppedImmediate = true; };
            evt.stopPropagation ??= () => {};
            evt.preventDefault ??= () => { evt.defaultPrevented = true; };
            const entries = [...(windowListeners.get(evt.type) || [])];
            for (const entry of entries.filter(e => e.capture)) {
                entry.fn(evt);
                if (stoppedImmediate) return;
            }
            for (const entry of entries.filter(e => !e.capture)) {
                entry.fn(evt);
                if (stoppedImmediate) return;
            }
        }
    };

    return { FakeElement, doc, win };
}

test('GridColumnController updates CSS live without spamming localStorage on input and persists on change', () => {
    const { FakeElement, doc } = createFakeDom();
    const colRange = new FakeElement('input', { id: 'settings-columns-range', attrs: { type: 'range' } });
    const colVal = new FakeElement('span', { id: 'settings-columns-val' });
    const store = new Map([['wavr_grid_columns', '8']]);
    let setCount = 0;
    const storage = {
        getItem: k => store.get(k) ?? null,
        setItem: (k, v) => { setCount++; store.set(k, String(v)); }
    };
    const emitted = [];
    doc.addEventListener('wavr:gridcolumns', e => emitted.push(e.detail));

    initGridColumnControl({ colRange, colVal, doc, storage });
    assert.equal(doc.documentElement.style.getPropertyValue('--grid-columns'), '8');
    assert.equal(colRange.value, '8');
    assert.equal(colVal.textContent, '8');

    colRange.value = '10';
    colRange.dispatchEvent({ type: 'input', target: colRange });
    assert.equal(doc.documentElement.style.getPropertyValue('--grid-columns'), '10');
    assert.equal(colVal.textContent, '10');
    assert.equal(setCount, 0);
    assert.deepEqual(emitted.at(-1), { cols: 10, preview: true });

    colRange.value = '11';
    colRange.dispatchEvent({ type: 'change', target: colRange });
    assert.equal(setCount, 1);
    assert.equal(store.get('wavr_grid_columns'), '11');
    assert.deepEqual(emitted.at(-1), { cols: 11, preview: false });
});

test('LibraryVisibleItems.refreshViewport synchronously updates visible items when column counts move cards in or out', () => {
    const originalIO = globalThis.IntersectionObserver;
    const originalHeight = globalThis.innerHeight;
    const originalWidth = globalThis.innerWidth;
    globalThis.innerHeight = 720;
    globalThis.innerWidth = 1280;
    globalThis.IntersectionObserver = class {
        constructor(_cb, opts) { this.root = opts.root; }
        observe() {}
        unobserve() {}
        disconnect() {}
    };
    try {
        const root = { getBoundingClientRect: () => ({ left: 0, top: 80, right: 1280, bottom: 720 }) };
        const nodeA = { _rect: { left: 10, top: 100, right: 200, bottom: 290, width: 190 }, getBoundingClientRect() { return this._rect; } };
        const nodeB = { _rect: { left: 10, top: 1300, right: 200, bottom: 1490, width: 190 }, getBoundingClientRect() { return this._rect; } };
        const items = new LibraryVisibleItems(root, () => {});
        items.sync(new Set([nodeA, nodeB]));
        assert.equal(items.visible.has(nodeA), true);
        assert.equal(items.visible.has(nodeB), false);

        // Smaller column width brings row B into viewport immediately on resize
        nodeB._rect = { left: 220, top: 500, right: 320, bottom: 600, width: 100 };
        items.refreshViewport();
        assert.equal(items.visible.has(nodeB), true);
        items.dispose();
    } finally {
        globalThis.IntersectionObserver = originalIO;
        globalThis.innerHeight = originalHeight;
        globalThis.innerWidth = originalWidth;
    }
});

test('ThreeLibraryScene preserves artwork tier during live column drag preview and commits new tier on release', () => {
    const oldDocument = globalThis.document;
    globalThis.document = new EventTarget();
    globalThis.document.body = { classList: createClassList() };
    globalThis.document.activeElement = null;

    let acquired = 0, released = 0, dirtied = 0;
    const tiers = [];
    const resources = new LibraryModelResources();
    const scene = new ThreeLibraryScene(null, () => { dirtied++; });

    try {
        scene.width = 1280;
        scene.height = 720;
        scene.pixelRatio = 1;
        scene.budget = {
            acquire(_url, size) { acquired++; tiers.push(size); return { texture: new THREE.Texture(), ready: true }; },
            release(lease) { released++; lease.texture.dispose(); },
            dispose() {}
        };
        const flags = () => createClassList();
        let rectWidth = 260;
        const item = {
            key: 'song:grid:t1',
            urls: ['cover-1.jpg'],
            color: '#444444',
            card: { classList: flags(), contains: () => false },
            anchor: { classList: flags() },
            get rect() { return { left: 0, top: 100, right: rectWidth, bottom: 100 + rectWidth, width: rectWidth, height: rectWidth }; },
            clip: { left: 0, top: 80, right: 1280, bottom: 720 }
        };
        let refreshCalls = 0;
        scene.bindings = {
            sync() {},
            markDirty() { scene.invalidate(); },
            dispose() {},
            visibility: { visible: new Set([item.anchor]), refreshViewport() { refreshCalls++; } },
            byKey: new Map([[item.key, item]]),
            byAnchor: new Map([[item.anchor, item]])
        };

        scene.update(1 / 60, false);
        assert.deepEqual(tiers, [512]);
        const initialModel = scene.entries.get(item.key).model;

        // Live preview across tier threshold (<200px) must invalidate immediately WITHOUT rebuilding model/texture
        rectWidth = 140;
        const previewEvt = new Event('wavr:gridcolumns');
        previewEvt.detail = { cols: 10, preview: true };
        globalThis.document.dispatchEvent(previewEvt);
        assert.equal(refreshCalls, 1);
        assert.ok(dirtied >= 1);

        scene.update(1 / 60, false);
        assert.equal(scene.entries.get(item.key).model, initialModel);
        assert.equal(acquired, 1);
        assert.equal(released, 0);

        // Release commits the new tier (256)
        const commitEvt = new Event('wavr:gridcolumns');
        commitEvt.detail = { cols: 10, preview: false };
        globalThis.document.dispatchEvent(commitEvt);
        scene.update(1 / 60, false);
        assert.notEqual(scene.entries.get(item.key).model, initialModel);
        assert.deepEqual(tiers, [512, 256]);
        assert.equal(released, 1);
    } finally {
        scene.dispose();
        resources.dispose();
        globalThis.document = oldDocument;
    }
});

test('CustomCursorController disables itself on coarse/touch pointers', () => {
    const { doc, win } = createFakeDom();
    const ctrl = setupCustomCursor({ doc, win });
    assert.equal(ctrl.enabled, false);
    assert.equal(doc.body.classList.contains('wavr-custom-cursor'), false);
    assert.equal(doc.querySelector('.wavr-cursor-root'), null);
});

test('CustomCursorController tracks pointer immediately, settles ring rAF cleanly to idle, and switches contextual states', () => {
    const { FakeElement, doc, win } = createFakeDom();
    win.matchMedia = (query) => ({
        matches: query.includes('pointer: fine'),
        addEventListener() {},
        removeEventListener() {}
    });

    const rafQueue = [];
    const cancelledIds = [];
    let rafId = 1;
    let now = 1000;

    const homeGrid = new FakeElement('div', { id: 'home-song-grid' });
    const songCard = new FakeElement('div', { classes: ['song-card'] });
    const coverImg = new FakeElement('img');
    songCard.appendChild(coverImg);
    homeGrid.appendChild(songCard);

    const crateCard = new FakeElement('div', { classes: ['song-card', 'vinyl-box-card'] });
    homeGrid.appendChild(crateCard);

    const range = new FakeElement('input', { attrs: { type: 'range' } });
    const handle = new FakeElement('div', { classes: ['card-drag-handle'] });
    const textInput = new FakeElement('input', { attrs: { type: 'text' } });
    const actionBtn = new FakeElement('button');
    doc.body.appendChild(homeGrid);
    doc.body.appendChild(range);
    doc.body.appendChild(handle);
    doc.body.appendChild(textInput);
    doc.body.appendChild(actionBtn);

    const ctrl = setupCustomCursor({
        doc,
        win,
        now: () => now,
        requestFrame: fn => { const id = rafId++; rafQueue.push({ id, fn }); return id; },
        cancelFrame: id => { cancelledIds.push(id); }
    });

    assert.equal(ctrl.enabled, true);
    assert.equal(doc.body.classList.contains('wavr-custom-cursor'), true);
    const root = doc.querySelector('.wavr-cursor-root');
    const dot = doc.querySelector('.wavr-cursor-dot');
    const badge = doc.querySelector('.wavr-cursor-badge');
    assert.ok(root && dot && badge);

    doc.dispatchEvent({ type: 'pointermove', clientX: 240, clientY: 160, pointerType: 'mouse', target: coverImg });
    assert.equal(root.dataset.state, 'media');
    assert.equal(badge.textContent, 'PLAY');
    assert.match(dot.style.getPropertyValue('transform'), /240(?:\.00)?px,\s*160(?:\.00)?px/);
    assert.equal(rafQueue.length, 1);

    // Advance enough ticks so ring converges and rAF loop goes idle
    for (let i = 0; i < 40 && rafQueue.length > 0; i++) {
        now += 16;
        const job = rafQueue.shift();
        job.fn(now);
    }
    assert.equal(rafQueue.length, 0, 'Cursor ring rAF loop must stop cleanly once settled');

    // Contextual states
    doc.dispatchEvent({ type: 'pointermove', clientX: 300, clientY: 180, pointerType: 'mouse', target: crateCard });
    assert.equal(root.dataset.state, 'media');
    assert.equal(badge.textContent, 'OPEN');

    doc.dispatchEvent({ type: 'pointermove', clientX: 310, clientY: 190, pointerType: 'mouse', target: range });
    assert.equal(root.dataset.state, 'scrub');
    assert.equal(badge.textContent, '');

    doc.dispatchEvent({ type: 'pointermove', clientX: 320, clientY: 200, pointerType: 'mouse', target: handle });
    assert.equal(root.dataset.state, 'grab');

    doc.dispatchEvent({ type: 'pointermove', clientX: 330, clientY: 210, pointerType: 'mouse', target: textInput });
    assert.equal(root.dataset.state, 'text');

    doc.dispatchEvent({ type: 'pointermove', clientX: 340, clientY: 220, pointerType: 'mouse', target: actionBtn });
    assert.equal(root.dataset.state, 'interactive');

    doc.dispatchEvent({ type: 'pointerdown', button: 0, pointerType: 'mouse', target: actionBtn });
    assert.equal(root.dataset.pressed, 'true');
    win.dispatchEvent({ type: 'pointerup', button: 0, pointerType: 'mouse', target: actionBtn });
    assert.equal(root.dataset.pressed, 'false');

    ctrl.dispose();
    assert.equal(doc.body.classList.contains('wavr-custom-cursor'), false);
    assert.equal(doc.querySelector('.wavr-cursor-root'), null);
});

test('shouldAllowNativeContextMenu yields only on Shift+RightClick or editable text controls', () => {
    const { FakeElement } = createFakeDom();
    const songCard = new FakeElement('div', { classes: ['song-card'] });
    const textInput = new FakeElement('input', { attrs: { type: 'text' } });
    const rangeInput = new FakeElement('input', { attrs: { type: 'range' } });
    const textArea = new FakeElement('textarea');
    const editable = new FakeElement('div', { attrs: { contenteditable: 'true' } });

    assert.equal(shouldAllowNativeContextMenu({ target: songCard, shiftKey: false }), false);
    assert.equal(shouldAllowNativeContextMenu({ target: songCard, shiftKey: true }), true);
    assert.equal(shouldAllowNativeContextMenu({ target: textInput, shiftKey: false }), true);
    assert.equal(shouldAllowNativeContextMenu({ target: textArea, shiftKey: false }), true);
    assert.equal(shouldAllowNativeContextMenu({ target: editable, shiftKey: false }), true);
    assert.equal(shouldAllowNativeContextMenu({ target: rangeInput, shiftKey: false }), false);
});

test('resolveContextMenuDescriptor builds accurate contextual actions across Home, Crate, Edit, Player, and Visualizers', () => {
    const { FakeElement, doc } = createFakeDom();
    const homeView = new FakeElement('div', { id: 'home-view' });
    const editView = new FakeElement('div', { id: 'edit-library-view', classes: ['hidden'] });
    const playerView = new FakeElement('div', { id: 'player-view', classes: ['hidden'] });
    const angelicView = new FakeElement('div', { id: 'angelic-view', classes: ['hidden'] });
    const cinematicView = new FakeElement('div', { id: 'cinematic-view', classes: ['hidden'] });
    const nostalgiaView = new FakeElement('div', { id: 'nostalgia-view', classes: ['hidden'] });
    const homeGrid = new FakeElement('div', { id: 'home-song-grid' });
    homeView.appendChild(homeGrid);

    const songCard = new FakeElement('div', { classes: ['song-card'] });
    songCard.setAttribute('data-id', 'track-1');
    homeGrid.appendChild(songCard);

    const crateCard = new FakeElement('div', { classes: ['song-card', 'vinyl-box-card'] });
    crateCard.setAttribute('data-box-id', 'box-1');
    homeGrid.appendChild(crateCard);

    const sliderSong = new FakeElement('div', { classes: ['song-card', 'box-slider-song-card'] });
    sliderSong.setAttribute('data-id', 'track-1');
    crateCard.classList.add('expanded-active');
    crateCard.appendChild(sliderSong);

    const lyricLine = new FakeElement('div', { classes: ['am-lyric-line'] });
    playerView.appendChild(lyricLine);

    [homeView, editView, playerView, angelicView, cinematicView, nostalgiaView].forEach(v => doc.body.appendChild(v));

    const track = { id: 'track-1', title: '<Midnight>', artist: 'Lamp', cover: '', url: 'a.mp3' };
    const box = { id: 'box-1', name: 'Tokyo', songIds: ['track-1'], color: '#d8c3a7' };
    const queued = [];
    const played = [];

    const deps = {
        doc,
        win: { document: { fullscreenElement: null } },
        PlayerController: {
            getPlaylist: () => [track],
            getPlaybackSource: () => [track],
            getCurrentTrackIndex: () => 0,
            isShuffle: false,
            repeatMode: 0,
            setIsShuffle() {},
            setRepeatMode() {},
            startQueue() { return true; }
        },
        playbackEngine: { state: 'paused' },
        queueManager: {
            currentTrackIndex: 0,
            editQueue(action) { queued.push(action); return true; }
        },
        trackTransition: {
            openPlayer: i => played.push({ open: i }),
            playLibrarySong: ({ trackId, box: b }) => played.push({ trackId, boxId: b?.id || null }),
            togglePlay() { played.push({ togglePlay: true }); },
            prevTrack() {},
            nextTrack() {},
            syncPlayerControlsUI() {}
        },
        playerNavigation: { expand() {}, minimize() {} },
        editLibrary: {
            state: { selectedSongIds: new Set(['track-1']), vinylBoxes: [box] },
            clearSelection() {},
            updateSelectionBar() {},
            openPlaylistNamingModal() {},
            openEditBoxModal() {},
            showDeleteBoxModal() {},
            toggleEditBoxExpansion() {},
            closeEditBoxExpansion() {},
            renderEditGrid() {},
            persistBoxes() {}
        },
        libraryModals: { showEditModalBySongId() {}, showDeleteModalBySongId() {}, openAddSongsModal() {} },
        libraryBoxActions: {
            getCachedVinylBoxes: () => [box],
            getCachedLibraryOrder: () => ['box-1'],
            updateBoxCache() {},
            renderGrid() {},
            closeBoxExpansion() {}
        },
        showToast() {}
    };

    // 1. Home song inside expanded crate has queue + edit + remove-from-crate + delete
    const homeSongDesc = resolveContextMenuDescriptor(sliderSong, deps);
    assert.equal(homeSongDesc.header.title, '<Midnight>');
    assert.ok(homeSongDesc.items.some(i => i.id === 'play-next'));
    assert.ok(homeSongDesc.items.some(i => i.id === 'remove-from-crate'));
    assert.ok(homeSongDesc.items.some(i => i.id === 'delete-track' && i.danger));
    homeSongDesc.items.find(i => i.id === 'play-next').onSelect();
    assert.deepEqual(queued[0], { type: 'add', track, next: true });

    // 2. Home vinyl crate
    const crateDesc = resolveContextMenuDescriptor(crateCard, deps);
    assert.equal(crateDesc.header.title, 'Tokyo');
    assert.ok(crateDesc.items.some(i => i.id === 'play-crate'));
    assert.ok(crateDesc.items.some(i => i.id === 'shuffle-crate'));

    // 3. Player view right-click on lyric line offers Jump to This Lyric
    homeView.classList.add('hidden');
    playerView.classList.remove('hidden');
    const playerDesc = resolveContextMenuDescriptor(lyricLine, deps);
    assert.equal(playerDesc.items[0].id, 'jump-lyric');
    playerDesc.items[0].onSelect();
    assert.equal(lyricLine.clicked, 1);

    // 4. Angelic visualizer exposes Butterfly Climax
    playerView.classList.add('hidden');
    angelicView.classList.remove('hidden');
    const angelicDesc = resolveContextMenuDescriptor(angelicView, deps);
    assert.ok(angelicDesc.items.some(i => i.id === 'angelic-climax'));
});

test('AppContextMenuController clamps coordinates within viewport, handles keyboard Escape cleanly, and renders safe text', () => {
    const { FakeElement, doc, win } = createFakeDom({ innerWidth: 400, innerHeight: 300 });
    const homeView = new FakeElement('div', { id: 'home-view' });
    const grid = new FakeElement('div', { id: 'home-song-grid' });
    const card = new FakeElement('div', { classes: ['song-card'] });
    card.setAttribute('data-id', 't1');
    grid.appendChild(card);
    homeView.appendChild(grid);
    doc.body.appendChild(homeView);

    const maliciousTitle = '<img src=x onerror=alert(1)>';
    let fallbackEscCalled = 0;
    win.addEventListener('keydown', e => {
        if (e.key === 'Escape') fallbackEscCalled++;
    });

    const menuCtrl = setupAppContextMenu({
        doc,
        win,
        PlayerController: { getPlaylist: () => [{ id: 't1', title: maliciousTitle, artist: 'A', url: 'u' }], getPlaybackSource: () => [], getCurrentTrackIndex: () => -1 },
        playbackEngine: { state: 'idle' },
        queueManager: { currentTrackIndex: -1, editQueue: () => false },
        trackTransition: { openPlayer() {}, togglePlay() {}, prevTrack() {}, nextTrack() {}, syncPlayerControlsUI() {} },
        playerNavigation: { expand() {}, minimize() {} },
        showToast() {}
    });

    const menuEl = doc.querySelector('.wavr-context-menu');
    assert.ok(menuEl);
    menuEl._rect = { width: 220, height: 240, left: 0, top: 0, right: 220, bottom: 240 };

    const evt = {
        type: 'contextmenu',
        clientX: 390,
        clientY: 290,
        shiftKey: false,
        target: card,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {}
    };
    doc.dispatchEvent(evt);
    assert.equal(evt.defaultPrevented, true);
    assert.equal(menuEl.classList.contains('is-open'), true);

    const left = parseFloat(menuEl.style.getPropertyValue('left'));
    const top = parseFloat(menuEl.style.getPropertyValue('top'));
    assert.ok(left <= 400 - 220 - 10, `Expected clamped left, got ${left}`);
    assert.ok(top <= 300 - 240 - 10, `Expected clamped top, got ${top}`);
    assert.equal(menuEl.dataset.origin, 'br');

    const titleEl = menuEl.querySelector('.wavr-cm-title');
    assert.equal(titleEl.textContent, maliciousTitle);
    assert.equal(menuEl.querySelector('img[src="x"]'), null);

    // Escape closes context menu without letting underlying window keydown handler close the view
    win.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {} });
    assert.equal(menuEl.classList.contains('is-open'), false);
    assert.equal(fallbackEscCalled, 0);

    menuCtrl.dispose();
});

test('resolveContextMenuDescriptor defaults doc/win safely when omitted in deps (production main.js wiring)', () => {
    const oldDoc = globalThis.document;
    const oldWin = globalThis.window;
    const { FakeElement, doc, win } = createFakeDom();
    const homeView = new FakeElement('div', { id: 'home-view' });
    const homeGrid = new FakeElement('div', { id: 'home-song-grid' });
    const crateCard = new FakeElement('div', { classes: ['song-card', 'vinyl-box-card'] });
    crateCard.setAttribute('data-box-id', 'box-1');
    homeGrid.appendChild(crateCard);
    homeView.appendChild(homeGrid);

    const btnAddSong = new FakeElement('button', { id: 'btn-add-song' });
    const btnEditLibrary = new FakeElement('button', { id: 'btn-edit-library' });
    const btnVault = new FakeElement('button', { id: 'btn-cloud-vault-home' });
    const btnSettings = new FakeElement('button', { id: 'btn-settings' });
    [homeView, btnAddSong, btnEditLibrary, btnVault, btnSettings].forEach(el => doc.body.appendChild(el));

    globalThis.document = doc;
    globalThis.window = win;
    try {
        const depsWithoutDocWin = {
            PlayerController: { getPlaylist: () => [], getPlaybackSource: () => [], getCurrentTrackIndex: () => -1 },
            playbackEngine: { state: 'idle' },
            queueManager: { currentTrackIndex: -1, editQueue: () => false },
            trackTransition: { openPlayer() {}, togglePlay() {}, prevTrack() {}, nextTrack() {}, syncPlayerControlsUI() {} },
            playerNavigation: { expand() {}, minimize() {} },
            libraryBoxActions: {
                getCachedVinylBoxes: () => [{ id: 'box-1', name: 'Box 1', songIds: [], color: '#d8c3a7' }],
                getCachedLibraryOrder: () => ['box-1'],
                updateBoxCache() {},
                renderGrid() {},
                closeBoxExpansion() {}
            },
            showToast() {}
        };

        const wsDesc = resolveContextMenuDescriptor(homeGrid, depsWithoutDocWin);
        wsDesc.items.find(i => i.id === 'upload-track').onSelect();
        wsDesc.items.find(i => i.id === 'edit-library').onSelect();
        wsDesc.items.find(i => i.id === 'cloud-vault').onSelect();
        wsDesc.items.find(i => i.id === 'settings').onSelect();
        assert.equal(btnAddSong.clicked, 1);
        assert.equal(btnEditLibrary.clicked, 1);
        assert.equal(btnVault.clicked, 1);
        assert.equal(btnSettings.clicked, 1);

        const crateDesc = resolveContextMenuDescriptor(crateCard, depsWithoutDocWin);
        crateDesc.items.find(i => i.id === 'edit-library-manage').onSelect();
        assert.equal(btnEditLibrary.clicked, 2);
    } finally {
        globalThis.document = oldDoc;
        globalThis.window = oldWin;
    }
});

test('new cursor, context menu, and grid column modules contain zero console.log calls', () => {
    const files = [
        'js/features/library/GridColumnController.js',
        'js/features/navigation/CustomCursorController.js',
        'js/features/navigation/ContextMenuTargets.js',
        'js/features/navigation/AppContextMenuController.js'
    ];
    for (const rel of files) {
        const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
        assert.equal(/\bconsole\.log\s*\(/.test(src), false, `${rel} must not contain console.log`);
    }
});
