let generated = false;

/** Generates a lightweight cached PNG grain texture for `.crt-noise` once per page session. */
export function ensureCinematicNoiseTexture() {
    if (generated || typeof document === 'undefined') return;
    generated = true;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;

    const img = ctx.createImageData(128, 128);
    const data = img.data;
    let seed = 0x9e3779b9;
    for (let i = 0; i < data.length; i += 4) {
        seed = (Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
        const v = seed & 0xff;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = v > 128 ? 220 : 110;
    }
    ctx.putImageData(img, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    document.documentElement?.style?.setProperty('--crt-noise-url', `url("${dataUrl}")`);
}
