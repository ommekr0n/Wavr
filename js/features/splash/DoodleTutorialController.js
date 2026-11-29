/**
 * DoodleTutorialController.js
 * Full-screen monochrome chalk doodle coach-mark tutorial with live getBoundingClientRect() tracking.
 */

import {
    DOODLE_CHALK_COLOR,
    buildChalkLoopPath,
    buildChalkArrowPaths,
    computeTutorialLayout,
    positionTutorialNote,
    renderTutorialSvgOverlay
} from './DoodleSvgRenderer.js';

export { DOODLE_CHALK_COLOR, buildChalkLoopPath, buildChalkArrowPaths };

export const DOODLE_TUTORIAL_STEPS = [
    { targetSelector: '#btn-add-song', title: '1. Drop Your Tracks & Lyrics', body: 'Click + to upload MP3, FLAC, or WAV files and auto-fetch word-synced .lrc lyrics.' },
    { targetSelector: '#btn-edit-library', title: '2. Pack Your 3D Vinyl Crates', body: 'Hit the pencil icon to group tracks into custom 3D vinyl crates and organize your shelf.' },
    { targetSelector: '#btn-cloud-vault-home', title: '3. Personal Cloud Vault', body: 'Sign in to sync your private tracks, cover art, and lyrics across devices.' },
    { targetSelector: '#btn-settings', title: '4. Customize Grid & Visual Stages', body: 'Tune your shelf layout, custom wallpaper, and switch between 4 live visual stages while playing.' }
];

function queryTutorialElements(modalEl, doc) {
    const getEl = (id) => (typeof modalEl.querySelector === 'function' && modalEl.querySelector(`#${id}`))
        || (doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null);

    return {
        svgEl: getEl('doodle-tutorial-svg'),
        noteEl: getEl('doodle-tutorial-note'),
        titleEl: getEl('tutorial-title'),
        bodyEl: getEl('doodle-note-body'),
        prevBtn: getEl('doodle-prev-btn'),
        nextBtn: getEl('doodle-next-btn'),
        counterEl: getEl('doodle-step-counter'),
        openBtn: doc?.getElementById?.('btn-open-tutorials') || null
    };
}

function syncTutorialStepCopy(els, step, currentStep) {
    if (els.titleEl) els.titleEl.textContent = step.title;
    if (els.bodyEl) els.bodyEl.textContent = step.body;
    if (els.counterEl) els.counterEl.textContent = `${currentStep + 1} / ${DOODLE_TUTORIAL_STEPS.length}`;
    if (els.prevBtn) {
        els.prevBtn.disabled = currentStep === 0;
        els.prevBtn.setAttribute('aria-disabled', currentStep === 0 ? 'true' : 'false');
    }
    if (els.nextBtn) {
        const isLast = currentStep === DOODLE_TUTORIAL_STEPS.length - 1;
        els.nextBtn.textContent = isLast ? 'Done \u2192' : 'Next \u2192';
        els.nextBtn.setAttribute('aria-label', isLast ? 'Finish tutorial' : 'Next step');
    }
}

function safeObserve(Ctor, target, options, isModalOpen, onUpdate) {
    if (!Ctor || !target) return null;
    try {
        const observer = new Ctor(() => { if (isModalOpen()) onUpdate(); });
        observer.observe?.(target, options);
        return observer;
    } catch {
        return null; // Ignore non-DOM mock elements in unit tests
    }
}

function bindTutorialEvents({ els, modalEl, doc, win, isModalOpen, actions }) {
    els.prevBtn?.addEventListener?.('click', (e) => { e?.stopPropagation?.(); actions.prevStep(); });
    els.nextBtn?.addEventListener?.('click', (e) => { e?.stopPropagation?.(); actions.nextStep(); });
    els.openBtn?.addEventListener?.('click', () => { modalEl.classList.remove('hidden'); actions.reset(); });

    const onKeyDown = (event) => {
        if (!isModalOpen() || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
        event.preventDefault?.();
        event.stopPropagation?.();
        if (event.key === 'ArrowRight') actions.nextStep();
        else actions.prevStep();
    };
    const onResize = () => { if (isModalOpen()) actions.measureAndRender(); };

    doc?.addEventListener?.('keydown', onKeyDown);
    win?.addEventListener?.('resize', onResize);
    const MutationCtor = (win && win.MutationObserver) || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    const ResizeCtor = (win && win.ResizeObserver) || (typeof ResizeObserver !== 'undefined' ? ResizeObserver : null);
    const mutObs = typeof modalEl === 'object' ? safeObserve(MutationCtor, modalEl, { attributes: true, attributeFilter: ['class'] }, isModalOpen, actions.measureAndRender) : null;
    const resObs = safeObserve(ResizeCtor, doc?.getElementById?.('home-view'), undefined, isModalOpen, actions.measureAndRender);

    return () => {
        doc?.removeEventListener?.('keydown', onKeyDown);
        win?.removeEventListener?.('resize', onResize);
        mutObs?.disconnect?.();
        resObs?.disconnect?.();
    };
}

export function initDoodleTutorial(modalEl = typeof document !== 'undefined' ? document.getElementById('modal-tutorials') : null) {
    if (!modalEl) return null;

    const doc = modalEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
    const win = (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
    const els = queryTutorialElements(modalEl, doc);
    let currentStep = 0;

    const isModalOpen = () => !modalEl.classList.contains('hidden');

    function measureAndRender() {
        const step = DOODLE_TUTORIAL_STEPS[currentStep] || DOODLE_TUTORIAL_STEPS[0];
        syncTutorialStepCopy(els, step, currentStep);
        const layout = computeTutorialLayout({ doc, win, noteEl: els.noteEl, targetSelector: step.targetSelector });
        positionTutorialNote(els.noteEl, layout);
        renderTutorialSvgOverlay(els.svgEl, layout);
        return { stepIndex: currentStep, step, ...layout };
    }

    const goToStep = (index) => {
        currentStep = Math.max(0, Math.min(DOODLE_TUTORIAL_STEPS.length - 1, index));
        return measureAndRender();
    };
    const nextStep = () => {
        if (currentStep >= DOODLE_TUTORIAL_STEPS.length - 1) {
            modalEl.classList.add('hidden');
            return null;
        }
        return goToStep(currentStep + 1);
    };
    const prevStep = () => (currentStep <= 0 ? measureAndRender() : goToStep(currentStep - 1));
    const reset = () => goToStep(0);

    const dispose = bindTutorialEvents({ els, modalEl, doc, win, isModalOpen, actions: { nextStep, prevStep, reset, measureAndRender } });
    measureAndRender();

    return { goToStep, nextStep, prevStep, reset, measureAndRender, getCurrentStep: () => currentStep, dispose };
}
