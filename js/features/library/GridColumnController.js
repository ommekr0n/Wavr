/**
 * GridColumnController.js
 * Synchronizes the Settings grid-column slider with CSS Grid and the 3D artwork scene
 * without rebuilding texture tiers or writing localStorage on every drag tick.
 */

const STORAGE_KEY = 'wavr_grid_columns';
const DEFAULT_COLUMNS = '6';

/** Bind the Grid Columns range input with live preview and release-time persistence. */
export function initGridColumnControl({
    colRange,
    colVal,
    doc = document,
    storage = localStorage
} = {}) {
    const savedCols = storage?.getItem?.(STORAGE_KEY) || DEFAULT_COLUMNS;
    doc.documentElement.style.setProperty('--grid-columns', savedCols);
    if (colRange) colRange.value = savedCols;
    if (colVal) colVal.textContent = savedCols;

    if (!colRange) return () => {};

    const abort = new AbortController();
    const { signal } = abort;

    const notifyScene = (cols, preview) => {
        if (typeof doc.dispatchEvent !== 'function') return;
        const EventCtor = globalThis.CustomEvent || Event;
        const evt = new EventCtor('wavr:gridcolumns', {
            detail: { cols: Number(cols), preview }
        });
        if (!evt.detail) evt.detail = { cols: Number(cols), preview };
        doc.dispatchEvent(evt);
    };

    colRange.addEventListener('input', (e) => {
        const cols = String(e.target?.value ?? colRange.value);
        if (colVal) colVal.textContent = cols;
        doc.documentElement.style.setProperty('--grid-columns', cols);
        notifyScene(cols, true);
    }, { signal });

    colRange.addEventListener('change', (e) => {
        const cols = String(e.target?.value ?? colRange.value);
        if (colVal) colVal.textContent = cols;
        doc.documentElement.style.setProperty('--grid-columns', cols);
        try {
            storage?.setItem?.(STORAGE_KEY, cols);
        } catch {
            // Ignore quota errors in restricted storage environments.
        }
        notifyScene(cols, false);
    }, { signal });

    return () => abort.abort();
}
