const STANDARD_IDLE_RELEASE_SEC = 8.0;
const STANDARD_MIN_REMAINING_GAP_SEC = 2.0;

/** Audio-clock timing shared by line selection and visualizer release decisions. */
export class LyricTimeline {
    constructor(lyrics = [], drift = 1) { this.setLyrics(lyrics, drift); }

    setLyrics(lyrics, drift = this.drift) {
        this.lyrics = lyrics; this.drift = drift;
        let previousReveal = -Infinity;
        this.lines = lyrics.map((line, index) => {
            const start = line.time * drift;
            const isEnhanced = Boolean(line.isEnhanced && line.words?.length);
            const revealAt = Math.max(previousReveal, start - (line.isEnhanced ? .04 : .12));
            previousReveal = revealAt;
            const interval = lyrics[index + 1] ? (lyrics[index + 1].time - line.time) * drift : Infinity;
            const lastWordEnd = isEnhanced
                ? Math.max(...line.words.map(word => word.endTime * drift))
                : start + 3 * drift;
            return { start, revealAt, lastWordEnd, releaseAt: lastWordEnd + 1.2, isEnhanced,
                exitDuration: Math.min(.88, Math.max(.24, interval * .4)) };
        });
    }

    indexAt(time) {
        let low = 0, high = this.lines.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (this.lines[middle].revealAt <= time + 1e-7) low = middle + 1; else high = middle;
        }
        return low - 1;
    }

    canRelease(index, time, angelic = false) {
        const line = this.lines[index];
        if (!line) return false;
        const releaseAt = line.isEnhanced ? line.releaseAt : line.start + STANDARD_IDLE_RELEASE_SEC * this.drift;
        if (time < releaseAt) return false;
        const nextReveal = this.lines[index + 1]?.revealAt ?? Infinity;
        const baseMargin = angelic ? line.exitDuration + .16 : .5;
        const margin = line.isEnhanced ? baseMargin : Math.max(STANDARD_MIN_REMAINING_GAP_SEC, baseMargin);
        return time < nextReveal - margin;
    }

    angelicTiming(index, time) {
        return { ...this.lines[index], currentTime: time, driftRatio: this.drift };
    }
}
