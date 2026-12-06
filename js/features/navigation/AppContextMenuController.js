/**
 * AppContextMenuController.js
 * App-wide Dark Obsidian Atelier right-click context menu with Top Layer support,
 * viewport edge clamping, keyboard navigation, and safe DOM rendering.
 */
import { shouldAllowNativeContextMenu, resolveContextMenuDescriptor } from './ContextMenuTargets.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_SHAPES = {
    play: [['polygon', { points: '6 4 20 12 6 20 6 4' }]],
    pause: [['rect', { x: '6', y: '4', width: '4', height: '16' }], ['rect', { x: '14', y: '4', width: '4', height: '16' }]],
    'play-next': [['polygon', { points: '5 4 15 12 5 20 5 4' }], ['line', { x1: '19', y1: '5', x2: '19', y2: '19' }]],
    'queue-add': [['line', { x1: '8', y1: '6', x2: '21', y2: '6' }], ['line', { x1: '8', y1: '12', x2: '21', y2: '12' }], ['line', { x1: '8', y1: '18', x2: '15', y2: '18' }], ['line', { x1: '3', y1: '6', x2: '3.01', y2: '6' }], ['line', { x1: '18', y1: '15', x2: '18', y2: '21' }], ['line', { x1: '15', y1: '18', x2: '21', y2: '18' }]],
    queue: [['line', { x1: '8', y1: '6', x2: '21', y2: '6' }], ['line', { x1: '8', y1: '12', x2: '21', y2: '12' }], ['line', { x1: '8', y1: '18', x2: '21', y2: '18' }], ['circle', { cx: '3.5', cy: '6', r: '1' }], ['circle', { cx: '3.5', cy: '12', r: '1' }], ['circle', { cx: '3.5', cy: '18', r: '1' }]],
    edit: [['path', { d: 'M12 20h9' }], ['path', { d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' }]],
    unbox: [['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }], ['line', { x1: '8', y1: '12', x2: '16', y2: '12' }]],
    trash: [['polyline', { points: '3 6 5 6 21 6' }], ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }], ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }]],
    crate: [['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' }], ['line', { x1: '3', y1: '10', x2: '21', y2: '10' }]],
    shuffle: [['polyline', { points: '16 3 21 3 21 8' }], ['line', { x1: '4', y1: '20', x2: '21', y2: '3' }], ['polyline', { points: '21 16 21 21 16 21' }], ['line', { x1: '15', y1: '15', x2: '21', y2: '21' }], ['line', { x1: '4', y1: '4', x2: '9', y2: '9' }]],
    repeat: [['polyline', { points: '17 1 21 5 17 9' }], ['path', { d: 'M3 11V9a4 4 0 0 1 4-4h14' }], ['polyline', { points: '7 23 3 19 7 15' }], ['path', { d: 'M21 13v2a4 4 0 0 1-4 4H3' }]],
    plus: [['line', { x1: '12', y1: '5', x2: '12', y2: '19' }], ['line', { x1: '5', y1: '12', x2: '19', y2: '12' }]],
    sliders: [['line', { x1: '4', y1: '21', x2: '4', y2: '14' }], ['line', { x1: '4', y1: '10', x2: '4', y2: '3' }], ['line', { x1: '12', y1: '21', x2: '12', y2: '12' }], ['line', { x1: '12', y1: '8', x2: '12', y2: '3' }], ['line', { x1: '20', y1: '21', x2: '20', y2: '16' }], ['line', { x1: '20', y1: '12', x2: '20', y2: '3' }], ['line', { x1: '1', y1: '14', x2: '7', y2: '14' }], ['line', { x1: '9', y1: '8', x2: '15', y2: '8' }], ['line', { x1: '17', y1: '16', x2: '23', y2: '16' }]],
    check: [['polyline', { points: '20 6 9 17 4 12' }]],
    close: [['line', { x1: '18', y1: '6', x2: '6', y2: '18' }], ['line', { x1: '6', y1: '6', x2: '18', y2: '18' }]],
    prev: [['polygon', { points: '19 20 9 12 19 4 19 20' }], ['line', { x1: '5', y1: '19', x2: '5', y2: '5' }]],
    next: [['polygon', { points: '5 4 15 12 5 20 5 4' }], ['line', { x1: '19', y1: '5', x2: '19', y2: '19' }]],
    sparkle: [['path', { d: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9Z' }]],
    film: [['rect', { x: '2', y: '3', width: '20', height: '18', rx: '2' }], ['line', { x1: '7', y1: '3', x2: '7', y2: '21' }], ['line', { x1: '17', y1: '3', x2: '17', y2: '21' }]],
    disc: [['circle', { cx: '12', cy: '12', r: '9' }], ['circle', { cx: '12', cy: '12', r: '2.5' }]],
    lyric: [['line', { x1: '4', y1: '7', x2: '20', y2: '7' }], ['line', { x1: '4', y1: '12', x2: '15', y2: '12' }], ['line', { x1: '4', y1: '17', x2: '12', y2: '17' }]],
    expand: [['polyline', { points: '15 3 21 3 21 9' }], ['polyline', { points: '9 21 3 21 3 15' }], ['line', { x1: '21', y1: '3', x2: '14', y2: '10' }], ['line', { x1: '3', y1: '21', x2: '10', y2: '14' }]],
    back: [['polyline', { points: '15 18 9 12 15 6' }]],
    cloud: [['path', { d: 'M17.5 19H9a5 5 0 0 1-.5-9.98A6 6 0 0 1 20 11a4 4 0 0 1-2.5 8Z' }]],
    settings: [['circle', { cx: '12', cy: '12', r: '3' }], ['path', { d: 'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1Z' }]]
};

function createIconNode(doc, name) {
    if (typeof doc.createElementNS === 'function') {
        const svg = doc.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '15');
        svg.setAttribute('height', '15');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.classList.add('wavr-cm-icon');
        for (const [tag, attrs] of ICON_SHAPES[name] || ICON_SHAPES.disc) {
            const node = doc.createElementNS(SVG_NS, tag);
            for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
            svg.appendChild(node);
        }
        return svg;
    }
    const fallback = doc.createElement('span');
    fallback.className = 'wavr-cm-icon';
    fallback.setAttribute('aria-hidden', 'true');
    return fallback;
}

function clearChildren(node) {
    if ('innerHTML' in node) node.innerHTML = '';
    if (Array.isArray(node.children)) node.children.length = 0;
}

/** Initialize the app-wide right-click context menu. */
export function setupAppContextMenu(deps) {
    const doc = deps.doc || document;
    const win = deps.win || window;
    const onOpen = deps.onOpen;

    const menu = doc.createElement('div');
    menu.className = 'wavr-context-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Workspace actions');
    menu.setAttribute('tabindex', '-1');
    if (typeof menu.showPopover === 'function') {
        menu.setAttribute('popover', 'manual');
    }
    doc.body.appendChild(menu);

    let isOpen = false;
    let lastFocused = null;
    const abort = new AbortController();
    const { signal } = abort;

    const closeMenu = ({ restoreFocus = false } = {}) => {
        if (!isOpen) return;
        isOpen = false;
        menu.classList.remove('is-open');
        try {
            if (menu.matches?.(':popover-open')) menu.hidePopover();
        } catch {
            // Ignore in non-popover environments.
        }
        clearChildren(menu);
        if (restoreFocus && typeof lastFocused?.focus === 'function') {
            lastFocused.focus();
        }
        lastFocused = null;
    };

    const getMenuButtons = () => [...menu.querySelectorAll('[role="menuitem"]')].filter(btn => !btn.disabled);

    const renderMenu = (descriptor) => {
        clearChildren(menu);
        if (descriptor.header) {
            const header = doc.createElement('div');
            header.className = 'wavr-cm-header';

            if (descriptor.header.kind === 'track') {
                const thumb = doc.createElement('img');
                thumb.className = 'wavr-cm-thumb';
                thumb.setAttribute('alt', '');
                if (descriptor.header.cover) thumb.setAttribute('src', descriptor.header.cover);
                header.appendChild(thumb);
            } else if (descriptor.header.kind === 'crate') {
                const swatch = doc.createElement('span');
                swatch.className = 'wavr-cm-swatch';
                swatch.style.setProperty('background', descriptor.header.color || '#d8c3a7');
                header.appendChild(swatch);
            }

            const meta = doc.createElement('div');
            meta.className = 'wavr-cm-meta';
            const title = doc.createElement('div');
            title.className = 'wavr-cm-title';
            title.textContent = descriptor.header.title || 'Wavr';
            const subtitle = doc.createElement('div');
            subtitle.className = 'wavr-cm-subtitle';
            subtitle.textContent = descriptor.header.subtitle || '';
            meta.appendChild(title);
            if (subtitle.textContent) meta.appendChild(subtitle);
            header.appendChild(meta);
            menu.appendChild(header);
        }

        const list = doc.createElement('div');
        list.className = 'wavr-cm-list';

        for (const item of descriptor.items || []) {
            if (item.type === 'separator') {
                const sep = doc.createElement('div');
                sep.className = 'wavr-cm-separator';
                sep.setAttribute('role', 'separator');
                list.appendChild(sep);
                continue;
            }
            const btn = doc.createElement('button');
            btn.className = 'wavr-cm-item';
            if (item.danger) btn.classList.add('is-danger');
            if (item.active) btn.classList.add('is-active');
            btn.setAttribute('type', 'button');
            btn.setAttribute('role', 'menuitem');
            btn.disabled = Boolean(item.disabled);
            btn.appendChild(createIconNode(doc, item.icon));

            const label = doc.createElement('span');
            label.className = 'wavr-cm-label';
            label.textContent = item.label || '';
            btn.appendChild(label);

            if (item.shortcut) {
                const kbd = doc.createElement('kbd');
                kbd.className = 'wavr-cm-shortcut';
                kbd.textContent = item.shortcut;
                btn.appendChild(kbd);
            }

            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (btn.disabled) return;
                closeMenu();
                item.onSelect?.();
            });
            list.appendChild(btn);
        }

        menu.appendChild(list);
    };

    const positionMenu = (x, y) => {
        const margin = 10;
        const rect = menu.getBoundingClientRect();
        const width = rect.width || 228;
        const height = rect.height || 260;
        const vw = win.innerWidth || 1280;
        const vh = win.innerHeight || 800;

        const openLeft = x + width + margin > vw && x - width >= margin;
        const openUp = y + height + margin > vh && y - height >= margin;

        const rawLeft = openLeft ? x - width : x;
        const rawTop = openUp ? y - height : y;
        const left = Math.min(Math.max(rawLeft, margin), Math.max(margin, vw - width - margin));
        const top = Math.min(Math.max(rawTop, margin), Math.max(margin, vh - height - margin));

        menu.style.setProperty('left', `${Math.round(left)}px`);
        menu.style.setProperty('top', `${Math.round(top)}px`);
        menu.dataset.origin = `${openUp ? 'b' : 't'}${openLeft ? 'r' : 'l'}`;
    };

    doc.addEventListener('contextmenu', (e) => {
        if (shouldAllowNativeContextMenu(e)) return;
        if (e.target?.closest?.('.modal:not(.hidden), #queue-dialog[open], .lrc-modal:not(.hidden)')) return;

        const descriptor = resolveContextMenuDescriptor(e.target, { ...deps, doc, win });
        if (!descriptor || !descriptor.items?.length) return;

        e.preventDefault();
        e.stopPropagation();
        lastFocused = doc.activeElement;

        // Close legacy floating menus if any are open
        doc.querySelectorAll('.context-menu.active').forEach(el => el.classList.remove('active'));
        doc.querySelectorAll('.playlist-context-menu:not(.hidden)').forEach(el => el.classList.add('hidden'));

        renderMenu(descriptor);
        if (typeof menu.showPopover === 'function') {
            try {
                if (!menu.matches?.(':popover-open')) menu.showPopover();
            } catch {
                // Ignore if unsupported in test environment.
            }
        }
        menu.classList.add('is-open');
        isOpen = true;
        positionMenu(e.clientX ?? 16, e.clientY ?? 16);
        onOpen?.();

        const firstBtn = getMenuButtons()[0];
        if (typeof firstBtn?.focus === 'function') firstBtn.focus();
    }, { signal });

    win.addEventListener('pointerdown', (e) => {
        if (isOpen && !menu.contains(e.target)) closeMenu();
    }, { capture: true, signal });

    win.addEventListener('keydown', (e) => {
        if (!isOpen) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation?.();
            closeMenu({ restoreFocus: true });
            return;
        }
        const items = getMenuButtons();
        if (!items.length) return;
        const idx = items.indexOf(doc.activeElement);
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            items[(idx + 1) % items.length].focus();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            items[(idx - 1 + items.length) % items.length].focus();
        } else if (e.key === 'Home') {
            e.preventDefault();
            items[0].focus();
        } else if (e.key === 'End') {
            e.preventDefault();
            items[items.length - 1].focus();
        } else if (e.key === 'Tab') {
            e.preventDefault();
            items[(idx + 1) % items.length].focus();
        }
    }, { capture: true, signal });

    win.addEventListener('blur', () => closeMenu(), { signal });
    win.addEventListener('resize', () => closeMenu(), { passive: true, signal });
    doc.addEventListener('scroll', () => closeMenu(), { capture: true, passive: true, signal });

    return {
        close: closeMenu,
        dispose() {
            closeMenu();
            abort.abort();
            menu.remove();
        }
    };
}
