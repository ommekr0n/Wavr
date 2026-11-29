/** Restores random word-level CRT glitch triggers on standard non-enhanced Cinematic lyric lines. */
export class CinematicWordGlitch {
    constructor() {
        this.cache = null;
        this.timer = 0;
        this.timers = new Set();
    }

    update(dt, playing, reducedMotion) {
        if (!playing || reducedMotion || typeof document === 'undefined') return;
        this.timer -= dt;
        if (this.timer <= 0) {
            this.timer = 3.0;
            this.cache = null;
        }
        if (Math.random() >= 0.02) return;

        if (!this.cache) {
            const all = document.getElementsByClassName('cine-word');
            this.cache = [];
            for (let i = 0; i < all.length; i++) {
                const w = all[i];
                if (!w.classList.contains('has-enhanced-word') &&
                    !w.hasAttribute('data-start') &&
                    !w.classList.contains('glitch-word-anim') &&
                    !w.classList.contains('glitched') &&
                    !w.classList.contains('glitch-immune')) {
                    this.cache.push(w);
                }
            }
        }
        if (this.cache.length > 0) {
            const word = this.cache[Math.floor(Math.random() * this.cache.length)];
            word.classList.add('glitch-word-anim', 'glitched');
            this.cache = null;
            const id = setTimeout(() => {
                this.timers.delete(id);
                word.classList.remove('glitch-word-anim');
            }, 400);
            this.timers.add(id);
        }
    }

    reset() {
        for (const id of this.timers) clearTimeout(id);
        this.timers.clear();
        this.cache = null;
        this.timer = 0;
    }
}
