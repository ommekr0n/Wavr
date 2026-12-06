/**
 * CustomCursorController.js
 * Tactile two-layer Atelier pointer (instant stylus dot + damped-spring outer ring)
 * for fine-pointer devices only, with on-demand rAF and zero idle CPU cost.
 */

const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'email', 'password', 'url', 'tel', 'number']);

function isTextTarget(el) {
    if (!el || el.tagName === undefined) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.getAttribute?.('contenteditable') === 'true') return true;
    if (el.tagName === 'INPUT') {
        const type = (el.getAttribute?.('type') || '').toLowerCase();
        return TEXT_INPUT_TYPES.has(type);
    }
    return false;
}

function resolveCursorAppearance(target, doc) {
    if (doc.body?.classList?.contains('is-dragging-active')) {
        return { state: 'grab', badge: '' };
    }
    if (!target || typeof target.closest !== 'function') {
        return { state: 'default', badge: '' };
    }
    if (target.closest('.card-drag-handle')) {
        return { state: 'grab', badge: '' };
    }
    if (target.closest('input[type="range"], #mini-waveform-canvas')) {
        return { state: 'scrub', badge: '' };
    }
    const textCandidate = target.closest('input, textarea, [contenteditable="true"]');
    if (textCandidate && isTextTarget(textCandidate)) {
        return { state: 'text', badge: '' };
    }
    const menuRow = target.closest('[role="menuitem"], .wavr-cm-item');
    if (menuRow) {
        return { state: 'interactive', badge: '' };
    }
    const card = target.closest('.song-card');
    if (card) {
        const inHome = Boolean(card.closest('#home-song-grid'));
        const isCrate = card.classList?.contains('vinyl-box-card');
        if (inHome) {
            if (isCrate && card.classList?.contains('expanded-active')) {
                const innerSliderCard = target.closest('.box-slider-song-card');
                if (innerSliderCard) return { state: 'media', badge: 'PLAY' };
                const btn = target.closest('button, [role="button"]');
                return { state: btn ? 'interactive' : 'default', badge: '' };
            }
            return { state: 'media', badge: isCrate ? 'OPEN' : 'PLAY' };
        }
        const btn = target.closest('button, [role="button"]');
        if (btn) return { state: 'interactive', badge: '' };
    }
    if (target.closest('#cover-art, .mini-left')) {
        return { state: 'media', badge: '' };
    }
    if (target.closest('button, a[href], [role="button"], summary, select, label[for]')) {
        return { state: 'interactive', badge: '' };
    }
    return { state: 'default', badge: '' };
}

/** Initialize the precision Atelier cursor; returns controller with promoteTopLayer() and dispose(). */
export function setupCustomCursor({
    doc = document,
    win = window,
    now = () => performance.now(),
    requestFrame = fn => win.requestAnimationFrame(fn),
    cancelFrame = id => win.cancelAnimationFrame(id)
} = {}) {
    const fineMql = win.matchMedia?.(FINE_POINTER_QUERY);
    if (!fineMql?.matches) {
        return { enabled: false, promoteTopLayer() {}, dispose() {} };
    }

    const motionMql = win.matchMedia?.(REDUCED_MOTION_QUERY);
    let reducedMotion = Boolean(motionMql?.matches);
    let disposed = false;

    const root = doc.createElement('div');
    root.className = 'wavr-cursor-root';
    root.setAttribute('aria-hidden', 'true');
    root.dataset.state = 'default';
    root.dataset.pressed = 'false';
    root.dataset.hidden = 'true';
    if (typeof root.showPopover === 'function') {
        root.setAttribute('popover', 'manual');
    }

    const ring = doc.createElement('div');
    ring.className = 'wavr-cursor-ring';
    const badge = doc.createElement('span');
    badge.className = 'wavr-cursor-badge';
    ring.appendChild(badge);

    const dot = doc.createElement('div');
    dot.className = 'wavr-cursor-dot';

    root.appendChild(ring);
    root.appendChild(dot);
    doc.body.appendChild(root);
    doc.body.classList.add('wavr-custom-cursor');

    const promoteTopLayer = () => {
        if (disposed || typeof root.showPopover !== 'function') return;
        try {
            if (root.matches?.(':popover-open')) root.hidePopover();
            root.showPopover();
        } catch {
            // Ignore in synthetic DOM or headless states without popover Top Layer support.
        }
    };
    promoteTopLayer();

    let targetX = -100, targetY = -100;
    let ringX = -100, ringY = -100;
    let rafId = null;
    let lastTs = now();
    let hasPosition = false;

    const applyTransform = (el, x, y) => {
        el.style.setProperty('transform', `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`);
    };

    const stopRaf = () => {
        if (rafId !== null) {
            cancelFrame(rafId);
            rafId = null;
        }
    };

    const step = (ts) => {
        rafId = null;
        if (disposed) return;
        const dt = Math.min(Math.max((ts - lastTs) / 1000, 0.001), 0.05);
        lastTs = ts;

        if (reducedMotion) {
            ringX = targetX;
            ringY = targetY;
        } else {
            const factor = 1 - Math.exp(-dt * 24);
            ringX += (targetX - ringX) * factor;
            ringY += (targetY - ringY) * factor;
        }

        const dx = targetX - ringX;
        const dy = targetY - ringY;
        if (Math.hypot(dx, dy) < 0.15) {
            ringX = targetX;
            ringY = targetY;
            applyTransform(ring, ringX, ringY);
            return;
        }

        applyTransform(ring, ringX, ringY);
        rafId = requestFrame(step);
    };

    const scheduleRaf = () => {
        if (rafId !== null || disposed) return;
        lastTs = now();
        rafId = requestFrame(step);
    };

    const updateStateFromTarget = (target) => {
        const next = resolveCursorAppearance(target, doc);
        if (root.dataset.state !== next.state) root.dataset.state = next.state;
        if (badge.textContent !== next.badge) badge.textContent = next.badge;
    };

    const abort = new AbortController();
    const { signal } = abort;

    doc.addEventListener('pointermove', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        targetX = e.clientX;
        targetY = e.clientY;

        if (!hasPosition) {
            hasPosition = true;
            ringX = targetX;
            ringY = targetY;
            applyTransform(ring, ringX, ringY);
        }

        root.dataset.hidden = 'false';
        applyTransform(dot, targetX, targetY);
        updateStateFromTarget(e.target);

        if (reducedMotion) {
            ringX = targetX;
            ringY = targetY;
            applyTransform(ring, ringX, ringY);
        } else {
            scheduleRaf();
        }
    }, { passive: true, signal });

    doc.addEventListener('pointerover', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        updateStateFromTarget(e.target);
    }, { passive: true, signal });

    doc.addEventListener('pointerdown', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        root.dataset.pressed = 'true';
        updateStateFromTarget(e.target);
    }, { passive: true, signal });

    const clearPress = () => { root.dataset.pressed = 'false'; };
    win.addEventListener('pointerup', clearPress, { passive: true, signal });
    win.addEventListener('pointercancel', clearPress, { passive: true, signal });

    const hideCursor = () => {
        root.dataset.hidden = 'true';
        root.dataset.pressed = 'false';
        stopRaf();
    };
    doc.documentElement.addEventListener('mouseleave', hideCursor, { passive: true, signal });
    win.addEventListener('blur', hideCursor, { passive: true, signal });

    // Re-promote popover Top Layer whenever the queue dialog or modal opens on top.
    doc.addEventListener('click', (e) => {
        if (e.target?.closest?.('#btn-queue, #btn-mini-queue')) promoteTopLayer();
    }, { passive: true, signal });

    motionMql?.addEventListener?.('change', (e) => {
        reducedMotion = Boolean(e.matches);
        if (reducedMotion && hasPosition) {
            stopRaf();
            ringX = targetX;
            ringY = targetY;
            applyTransform(ring, ringX, ringY);
        }
    }, { signal });

    const dispose = () => {
        if (disposed) return;
        disposed = true;
        abort.abort();
        stopRaf();
        doc.body.classList.remove('wavr-custom-cursor');
        try {
            if (root.matches?.(':popover-open')) root.hidePopover();
        } catch {
            // Ignore cleanup failure in synthetic environments.
        }
        root.remove();
    };

    return { enabled: true, promoteTopLayer, dispose };
}
