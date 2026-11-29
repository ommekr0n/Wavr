/**
 * DoodleSvgRenderer.js
 * Pure SVG chalk-loop, curved arrow, spotlight mask, and callout layout renderer.
 */

export const DOODLE_CHALK_COLOR = '#f2efe9';

export function roundCoord(n) {
    return Math.round(n * 10) / 10;
}

export function buildChalkLoopPath(cx, cy, rx, ry) {
    const topX = roundCoord(cx - 2);
    const topY = roundCoord(cy - ry);
    const rightX = roundCoord(cx + rx);
    const rightY = roundCoord(cy + 1);
    const bottomX = roundCoord(cx + 2);
    const bottomY = roundCoord(cy + ry);
    const leftX = roundCoord(cx - rx);
    const leftY = roundCoord(cy - 1);

    const rx2 = rx + 2.5;
    const ry2 = ry + 1.5;

    return [
        `M ${topX} ${topY}`,
        `C ${roundCoord(cx + rx * 0.65)} ${roundCoord(cy - ry - 2)}, ${roundCoord(rightX + 2)} ${roundCoord(cy - ry * 0.55)}, ${rightX} ${rightY}`,
        `C ${roundCoord(rightX - 1)} ${roundCoord(cy + ry * 0.62)}, ${roundCoord(cx + rx * 0.58)} ${roundCoord(bottomY + 2)}, ${bottomX} ${bottomY}`,
        `C ${roundCoord(cx - rx * 0.62)} ${roundCoord(bottomY - 1)}, ${roundCoord(leftX - 2)} ${roundCoord(cy + ry * 0.58)}, ${leftX} ${leftY}`,
        `C ${roundCoord(leftX + 1)} ${roundCoord(cy - ry * 0.65)}, ${roundCoord(cx - rx * 0.55)} ${roundCoord(topY - 2)}, ${roundCoord(cx + 3)} ${roundCoord(topY + 1)}`,
        `C ${roundCoord(cx + rx2 * 0.62)} ${roundCoord(cy - ry2)}, ${roundCoord(cx + rx2)} ${roundCoord(cy - ry2 * 0.5)}, ${roundCoord(cx + rx2 - 1)} ${roundCoord(cy + 2)}`,
        `C ${roundCoord(cx + rx2 - 2)} ${roundCoord(cy + ry2 * 0.6)}, ${roundCoord(cx + rx2 * 0.52)} ${roundCoord(cy + ry2)}, ${roundCoord(cx - 2)} ${roundCoord(cy + ry2 - 1)}`,
        `C ${roundCoord(cx - rx2 * 0.6)} ${roundCoord(cy + ry2 - 2)}, ${roundCoord(cx - rx2)} ${roundCoord(cy + ry2 * 0.48)}, ${roundCoord(cx - rx2 + 1)} ${roundCoord(cy - 2)}`,
        `C ${roundCoord(cx - rx2 + 2)} ${roundCoord(cy - ry2 * 0.58)}, ${roundCoord(cx - rx2 * 0.48)} ${roundCoord(cy - ry2 + 1)}, ${roundCoord(cx + 6)} ${roundCoord(topY + 2)}`
    ].join(' ');
}

export function buildChalkArrowPaths(startX, startY, endX, endY) {
    const dx = endX - startX;
    const dy = endY - startY;
    const bendX = roundCoord(startX + dx * 0.35 + (dx >= 0 ? -14 : 14));
    const bendY = roundCoord(startY + dy * 0.5);

    const shaftPath = `M ${roundCoord(startX)} ${roundCoord(startY)} Q ${bendX} ${bendY} ${roundCoord(endX)} ${roundCoord(endY)}`;

    const angle = Math.atan2(endY - bendY, endX - bendX);
    const headLen = 11;
    const spread = 0.52;
    const x1 = roundCoord(endX - headLen * Math.cos(angle - spread));
    const y1 = roundCoord(endY - headLen * Math.sin(angle - spread));
    const x2 = roundCoord(endX - headLen * Math.cos(angle + spread));
    const y2 = roundCoord(endY - headLen * Math.sin(angle + spread));

    const headPath = `M ${x1} ${y1} L ${roundCoord(endX)} ${roundCoord(endY)} L ${x2} ${y2}`;
    return { shaftPath, headPath };
}

export function buildSpotlightMaskPath(viewportW, viewportH, cx, cy, rx, ry) {
    return `M 0 0 H ${roundCoord(viewportW)} V ${roundCoord(viewportH)} H 0 Z M ${roundCoord(cx - rx)} ${roundCoord(cy)} A ${roundCoord(rx)} ${roundCoord(ry)} 0 1 0 ${roundCoord(cx + rx)} ${roundCoord(cy)} A ${roundCoord(rx)} ${roundCoord(ry)} 0 1 0 ${roundCoord(cx - rx)} ${roundCoord(cy)} Z`;
}

function queryTargetElement(doc, selector) {
    if (!doc || !selector) return null;
    if (typeof doc.querySelector === 'function') return doc.querySelector(selector);
    if (typeof doc.getElementById === 'function') return doc.getElementById(selector.replace(/^#/, ''));
    return null;
}

export function computeTutorialLayout({ doc, win, noteEl, targetSelector }) {
    const viewportW = (win && Number(win.innerWidth)) || 1280;
    const viewportH = (win && Number(win.innerHeight)) || 720;
    const targetEl = queryTargetElement(doc, targetSelector);
    const tr = targetEl && typeof targetEl.getBoundingClientRect === 'function'
        ? targetEl.getBoundingClientRect()
        : null;

    let cx = viewportW - 72;
    let cy = 44;
    let rx = 28;
    let ry = 28;
    let targetBottom = 64;

    if (tr && tr.width > 0 && tr.height > 0) {
        cx = tr.left + tr.width / 2;
        cy = tr.top + tr.height / 2;
        rx = tr.width / 2 + 8;
        ry = tr.height / 2 + 8;
        targetBottom = tr.bottom;
    }

    const noteRect = noteEl && typeof noteEl.getBoundingClientRect === 'function'
        ? noteEl.getBoundingClientRect()
        : null;
    const noteMaxWidth = Math.max(200, viewportW - 32);
    const rawNoteW = (noteRect && noteRect.width > 0) ? noteRect.width : Math.min(320, viewportW - 32);
    const noteWidth = Math.min(rawNoteW, noteMaxWidth);
    const maxLeft = Math.max(16, viewportW - noteWidth - 16);
    const noteLeft = Math.min(maxLeft, Math.max(16, cx - noteWidth / 2));
    const noteTop = Math.max(16, Math.min(viewportH - 150, targetBottom + 44));

    return {
        viewportW,
        viewportH,
        cx,
        cy,
        rx,
        ry,
        noteLeft,
        noteTop,
        noteMaxWidth,
        arrowStartX: Math.min(viewportW - 24, Math.max(24, noteLeft + noteWidth / 2)),
        arrowStartY: Math.max(targetBottom + 16, noteTop - 8),
        arrowEndX: cx,
        arrowEndY: targetBottom + 8
    };
}

export function positionTutorialNote(noteEl, layout) {
    if (!noteEl || !noteEl.style) return;
    noteEl.style.left = `${roundCoord(layout.noteLeft)}px`;
    noteEl.style.top = `${roundCoord(layout.noteTop)}px`;
    noteEl.style.maxWidth = `${layout.noteMaxWidth}px`;
}

export function renderTutorialSvgOverlay(svgEl, layout) {
    if (!svgEl) return;
    if (typeof svgEl.setAttribute === 'function') {
        svgEl.setAttribute('viewBox', `0 0 ${layout.viewportW} ${layout.viewportH}`);
    }

    const loopD = buildChalkLoopPath(layout.cx, layout.cy, layout.rx, layout.ry);
    const { shaftPath, headPath } = buildChalkArrowPaths(
        layout.arrowStartX,
        layout.arrowStartY,
        layout.arrowEndX,
        layout.arrowEndY
    );
    const maskCutoutD = buildSpotlightMaskPath(
        layout.viewportW,
        layout.viewportH,
        layout.cx,
        layout.cy,
        layout.rx,
        layout.ry
    );

    svgEl.innerHTML = [
        `<path class="doodle-spotlight-mask" d="${maskCutoutD}" fill="rgba(6, 7, 10, 0.68)" fill-rule="evenodd" />`,
        `<path class="doodle-chalk-stroke doodle-chalk-loop" d="${loopD}" fill="none" stroke="${DOODLE_CHALK_COLOR}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`,
        `<path class="doodle-chalk-stroke doodle-chalk-arrow" d="${shaftPath}" fill="none" stroke="${DOODLE_CHALK_COLOR}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />`,
        `<path class="doodle-chalk-stroke doodle-chalk-arrowhead" d="${headPath}" fill="none" stroke="${DOODLE_CHALK_COLOR}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`
    ].join('');
}
