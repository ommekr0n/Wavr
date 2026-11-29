import { VisualizerController } from './VisualizerController.js';
import { LyricEngine } from '../lyrics/LyricEngine.js';
import { LyricTimeline } from '../lyrics/LyricTimeline.js';
import { EnhancedWordHighlighter } from '../lyrics/EnhancedWordHighlighter.js';
import { resolveNostalgiaFrame, buildNostalgiaSlides } from './NostalgiaCue.js';
import { createNostalgiaRaster } from './NostalgiaRaster.js';
import { createNostalgiaBackground } from './NostalgiaBackground.js';

function formatClock(seconds) {
    const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

function collectNostalgiaElements() {
    return {
        view: document.getElementById('nostalgia-view'),
        trigger: document.getElementById('btn-nostalgia'),
        exit: document.getElementById('btn-exit-nostalgia'),
        root: document.getElementById('nostalgia-text-container'),
        outgoingRoot: document.getElementById('nostalgia-outgoing-text'),
        title: document.getElementById('song-title'),
        artist: document.getElementById('song-artist'),
        cover: document.getElementById('cover-art'),
        ghost: document.getElementById('nostalgia-ghost-lyric'),
        progress: document.getElementById('nostalgia-progress'),
        play: document.getElementById('nostalgia-play'),
        clock: document.getElementById('nostalgia-time')
    };
}

function wakeControls(ctx) {
    ctx.dom.view.classList.add('controls-awake');
    clearTimeout(ctx.idleTimer);
    ctx.idleTimer = setTimeout(() => {
        ctx.dom.view.classList.remove('controls-awake');
        if (ctx.dom.view.contains(document.activeElement) && document.activeElement !== ctx.dom.view) {
            document.activeElement.blur();
        }
    }, 2500);
}

function refreshBackgroundInk(view) {
    if (typeof getComputedStyle !== 'function') return;
    const channels = getComputedStyle(view).backgroundColor?.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    if (!channels || channels.length !== 3) return;
    const brightness = (channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722) / 255;
    view.style.setProperty('--nostalgia-background-ink', brightness > 0.65 ? '#263d58' : '#c9e2fc');
}

function refreshCoverAvailability(ctx) {
    const { cover, view } = ctx.dom;
    view.dataset.hasArtwork = String(Boolean(cover.complete && cover.naturalWidth > 0));
    refreshBackgroundInk(view);
}

function paintCue(ctx, cue, surface = ctx.dom.root) {
    const { root, view, ghost } = ctx.dom;
    if (surface === root) {
        ctx.highlighter.reset();
        view.dataset.cue = cue.kind;
    }
    surface.replaceChildren();
    surface.dataset.cue = cue.kind;
    if (cue.kind === 'blank') return;

    const line = document.createElement('div');
    line.className = 'nostalgia-line';
    line.dataset.index = cue.index;
    if (cue.kind === 'title') {
        line.textContent = `${ctx.trackTitle}.mp4`;
        surface.append(line);
        return;
    }

    if (cue.line.isEnhanced && cue.line.words?.length) {
        for (const backing of [false, true]) {
            const words = cue.line.words.filter((word) => Boolean(word.isBackingVocal) === backing);
            if (!words.length) continue;
            const row = document.createElement('div');
            row.className = backing ? 'nostalgia-backing' : 'nostalgia-main';
            for (const word of words) {
                const span = document.createElement('span');
                span.className = 'lyric-word';
                span.dataset.start = word.time;
                span.dataset.end = word.endTime;
                span.textContent = word.word;
                row.append(span, document.createTextNode(' '));
            }
            line.append(row);
        }
    } else {
        line.textContent = cue.line.text;
    }
    line.classList.toggle('nostalgia-long-line', cue.line.text.length > 100);
    surface.append(line);

    const block = ctx.slides[cue.index];
    if (block?.length === 2) {
        surface.replaceChildren(...block.map((index) => {
            const row = document.createElement('div');
            row.className = 'nostalgia-line';
            row.dataset.index = index;
            row.textContent = ctx.lyrics[index].text;
            return row;
        }));
    }
    if (surface === root) ghost.textContent = cue.line.text;
}

function syncNostalgiaLyricFrame(ctx, time) {
    const nextLyrics = LyricEngine.getCurrentLyrics();
    const nextDrift = LyricEngine.getDriftRatio();
    if (ctx.lyrics !== nextLyrics || ctx.drift !== nextDrift) {
        ctx.lyrics = nextLyrics;
        ctx.drift = nextDrift;
        ctx.timeline.setLyrics(ctx.lyrics, ctx.drift);
        ctx.slides = buildNostalgiaSlides(ctx.lyrics);
        ctx.cueKey = null;
        ctx.outgoingKey = null;
    }

    const { current: cue, outgoing } = resolveNostalgiaFrame(ctx.timeline, time, ctx.audio.duration, ctx.slides);
    const key = `${cue.kind}:${cue.slideIndex ?? cue.index}`;
    if (key !== ctx.cueKey) {
        ctx.cueKey = key;
        paintCue(ctx, cue);
        ctx.raster.paint();
    }
    if (cue.opacity !== ctx.lastOpacity) {
        ctx.dom.view.style.setProperty('--nostalgia-cue-opacity', String(cue.opacity));
        ctx.lastOpacity = cue.opacity;
    }

    const nextOutgoingKey = `${outgoing.kind}:${outgoing.slideIndex ?? outgoing.index}`;
    if (nextOutgoingKey !== ctx.outgoingKey) {
        ctx.outgoingKey = nextOutgoingKey;
        paintCue(ctx, outgoing, ctx.dom.outgoingRoot);
        ctx.outgoingRaster.paint();
    }
    if (outgoing.opacity !== ctx.lastOutgoingOpacity) {
        ctx.dom.view.style.setProperty('--nostalgia-outgoing-opacity', String(outgoing.opacity));
        ctx.lastOutgoingOpacity = outgoing.opacity;
    }

    if (cue.kind === 'lyric') {
        ctx.highlighter.sync(ctx.dom.root, cue.index, time, ctx.drift, 'normal');
    }
}

function syncNostalgiaTransport(ctx, time) {
    const { audio } = ctx;
    const { view, play, progress, clock } = ctx.dom;

    // Sparse background passes follow the same clock as the lyric dissolves.
    if (Math.abs(time - ctx.lastTravel) >= 1 / 30 || audio.paused) {
        ctx.background.sync(time, audio.duration);
        ctx.lastTravel = time;
    }
    if (ctx.paused !== audio.paused) {
        ctx.paused = audio.paused;
        view.classList.toggle('nostalgia-paused', ctx.paused);
        play.setAttribute('aria-label', ctx.paused ? 'Play' : 'Pause');
        play.dataset.paused = String(ctx.paused);
    }

    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    progress.disabled = !duration;
    if (Math.abs(time - ctx.lastProgress) >= 0.1 || audio.paused) {
        progress.value = duration ? Math.min(1000, time / duration * 1000) : 0;
        ctx.lastProgress = time;
    }
    if (Math.floor(time) !== ctx.lastSecond) {
        ctx.lastSecond = Math.floor(time);
        clock.textContent = `${formatClock(time)} / ${formatClock(duration)}`;
        progress.setAttribute('aria-valuetext', clock.textContent);
    }
}

function refreshMetadata(ctx) {
    ctx.trackTitle = ctx.dom.title.textContent.trim().normalize('NFC') || 'Untitled';
    ctx.trackArtist = ctx.dom.artist.textContent.trim().normalize('NFC');
    document.getElementById('nostalgia-filename').textContent = `${ctx.trackTitle}.mp4`;
    ctx.background.setTrack(ctx.trackTitle, ctx.trackArtist);
    refreshCoverAvailability(ctx);
    ctx.cueKey = null;
    ctx.outgoingKey = null;
    ctx.dom.ghost.textContent = '';
    ctx.sync();
}

function handleNostalgiaResize(ctx) {
    if (!VisualizerController.getIsNostalgiaMode()) return;
    ctx.raster.paint(true);
    ctx.outgoingRaster.paint(true);
    refreshBackgroundInk(ctx.dom.view);
}

function leaveNostalgia(ctx) {
    if (!VisualizerController.getIsNostalgiaMode()) return;
    VisualizerController.exitNostalgiaMode(ctx.dom.view, ctx.playerView);
    ctx.highlighter.reset();
    ctx.dom.root.replaceChildren();
    ctx.dom.outgoingRoot.replaceChildren();
    ctx.dom.ghost.textContent = '';
    ctx.cueKey = null;
    ctx.outgoingKey = null;
    ctx.lastOpacity = null;
    ctx.lastOutgoingOpacity = null;
    clearTimeout(ctx.idleTimer);
    ctx.dom.trigger.focus({ preventScroll: true });
}

function bindNostalgiaControls(ctx, { togglePlay, prevTrack, nextTrack, seek }) {
    const { signal } = ctx.abort;
    const { view, trigger, exit, play, progress, title, artist, cover } = ctx.dom;

    trigger.addEventListener('click', () => {
        for (const mode of ['cinematic', 'angelic']) {
            if (!document.getElementById(`${mode}-view`).classList.contains('hidden')) {
                document.getElementById(`btn-exit-${mode}`).click();
            }
        }
        VisualizerController.enterNostalgiaMode(ctx.playerView, view);
        view.classList.toggle('nostalgia-suspended', document.hidden);
        ctx.lastSecond = -1;
        ctx.lastProgress = -Infinity;
        refreshMetadata(ctx);
        wakeControls(ctx);
        view.focus({ preventScroll: true });
    }, { signal });

    exit.addEventListener('click', () => leaveNostalgia(ctx), { signal });
    // Recording can enter another mode without visiting the normal player first.
    for (const mode of ['cinematic', 'angelic']) {
        document.getElementById(`btn-${mode}`).addEventListener('click', () => leaveNostalgia(ctx), { signal });
    }

    play.addEventListener('click', togglePlay, { signal });
    document.getElementById('nostalgia-prev').addEventListener('click', prevTrack, { signal });
    document.getElementById('nostalgia-next').addEventListener('click', () => nextTrack(), { signal });
    progress.addEventListener('input', () => {
        wakeControls(ctx);
        if (Number.isFinite(ctx.audio.duration) && ctx.audio.duration > 0) {
            seek(Number(progress.value) / 1000 * ctx.audio.duration);
        }
    }, { signal });

    for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin']) {
        view.addEventListener(event, () => wakeControls(ctx), { passive: true, signal });
    }
    for (const event of ['play', 'pause', 'ended', 'loadedmetadata', 'durationchange', 'seeking', 'timeupdate']) {
        ctx.audio.addEventListener(event, () => { ctx.lastSecond = -1; ctx.sync(); }, { signal });
    }
    for (const event of ['load', 'error']) {
        cover.addEventListener(event, () => refreshCoverAvailability(ctx), { signal });
    }
    document.addEventListener('wavr:palettechange', () => refreshBackgroundInk(view), { signal });
    document.addEventListener('visibilitychange', () => view.classList.toggle('nostalgia-suspended', document.hidden), { signal });
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', () => handleNostalgiaResize(ctx), { signal });
    }

    const metadataObserver = new MutationObserver(() => {
        if (VisualizerController.getIsNostalgiaMode()) refreshMetadata(ctx);
    });
    for (const element of [title, artist]) {
        metadataObserver.observe(element, { childList: true, characterData: true, subtree: true });
    }
    metadataObserver.observe(cover, { attributes: true, attributeFilter: ['src'] });
    return metadataObserver;
}

/** Small subtitle raster with DOM controls; shares the existing audio clock. */
export function setupNostalgiaMode({ audio, playerView, togglePlay, prevTrack, nextTrack, seek }) {
    const dom = collectNostalgiaElements();
    const ctx = {
        audio,
        playerView,
        dom,
        timeline: new LyricTimeline(),
        highlighter: new EnhancedWordHighlighter(),
        raster: createNostalgiaRaster(dom.view, dom.root, document.getElementById('nostalgia-subtitle-raster')),
        outgoingRaster: createNostalgiaRaster(dom.view, dom.outgoingRoot, document.getElementById('nostalgia-outgoing-raster')),
        background: createNostalgiaBackground(dom.view, {
            titleEl: document.getElementById('nostalgia-ghost-title'),
            artistEl: document.getElementById('nostalgia-ghost-artist'),
        }),
        abort: new AbortController(),
        lyrics: null,
        drift: null,
        cueKey: null,
        idleTimer: null,
        slides: [],
        lastTravel: -Infinity,
        lastSecond: -1,
        lastProgress: -Infinity,
        trackTitle: '',
        trackArtist: '',
        paused: null,
        lastOpacity: null,
        outgoingKey: null,
        lastOutgoingOpacity: null,
        sync: null
    };

    ctx.sync = (time = audio.currentTime) => {
        if (!VisualizerController.getIsNostalgiaMode()) return;
        syncNostalgiaLyricFrame(ctx, time);
        syncNostalgiaTransport(ctx, time);
    };

    const metadataObserver = bindNostalgiaControls(ctx, { togglePlay, prevTrack, nextTrack, seek });

    return {
        sync: ctx.sync,
        dispose() {
            leaveNostalgia(ctx);
            ctx.raster.dispose();
            ctx.outgoingRaster.dispose();
            ctx.background.dispose();
            ctx.abort.abort();
            metadataObserver.disconnect();
            clearTimeout(ctx.idleTimer);
            ctx.highlighter.reset();
        }
    };
}
