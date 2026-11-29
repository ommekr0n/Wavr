import { FFTAnalyzer } from '../../core/audio/FFTAnalyzer.js';
import { AngelicRenderer } from '../../core/rendering/AngelicRenderer.js';
import { scheduleAngelicLyricPreparation } from '../angelic/AngelicLyricPreparation.js';
import { PlayerController } from './PlayerController.js';
import { LyricEngine } from '../lyrics/LyricEngine.js';
import { VisualizerController } from '../visualizer/VisualizerController.js';
import { loadAndDecodeWaveform } from './WaveformEngine.js';
import { updateMediaSessionMetadata } from './MediaSessionManager.js';
import { triggerCinematicLine, clearCinematicLine } from '../visualizer/CinematicTextRenderer.js';
import {
    formatTime as formatTimeValue, syncPlayPauseIcons, syncVolumeIcon,
    syncCoverArtAndGlow, applyDynamicColorTheme, syncMiniPlayerMetadata
} from './TrackViewSync.js';

function applyTrackState(ctx, track) {
    const version = ++ctx.applyTrackVersion;
    ctx.clearAngelicPrepareTimer();

    FFTAnalyzer.reset();
    ctx.playbackEngine.loadTrack(track);
    loadAndDecodeWaveform(track.url);

    const safeCover = syncCoverArtAndGlow(track, { coverImgUrl: ctx.coverImgUrl, ...ctx.dom });
    applyDynamicColorTheme(safeCover, () => version === ctx.applyTrackVersion);

    const driftRatio = track.drift || 1.0;
    LyricEngine.setDriftRatio(driftRatio);
    ctx.dom.driftSlider.value = driftRatio;
    ctx.dom.driftVal.textContent = driftRatio.toFixed(3) + 'x';

    LyricEngine.resetScroll(ctx.dom.lyricsContainer);
    LyricEngine.setLyrics(track.lyrics);
    LyricEngine.renderLyrics(ctx.dom.lyricsList, ctx.dom.angelicTextContainer, ctx.dom.cinematicTextContainer);

    const currentLyrics = LyricEngine.getCurrentLyrics();
    if (currentLyrics.length > 0) {
        ctx.scheduleAngelicPrepare(() => {
            if (version !== ctx.applyTrackVersion) return;
            AngelicRenderer.prepareLine(currentLyrics[0], 0, ctx.dom.angelicTextContainer);
            if (currentLyrics[1]) AngelicRenderer.prepareLine(currentLyrics[1], 1, ctx.dom.angelicTextContainer);
        });
    }

    updateMediaSessionMetadata(track);
    ctx.updateMiniPlayerUI();
}

function syncProgressFrame(ctx) {
    const { audio, dom } = ctx;
    ctx.getNostalgiaMode()?.sync();
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;

    const { duration, currentTime } = audio;
    ctx.getSyncProgressView()?.((currentTime / duration) * 100);

    const floorTime = Math.floor(currentTime);
    if (floorTime !== ctx.lastFormattedSec) {
        ctx.lastFormattedSec = floorTime;
        dom.currentTimeEl.textContent = ctx.formatTime(currentTime);
        dom.totalTimeEl.textContent = ctx.formatTime(duration);
    }

    const { angelicTextContainer, cinematicTextContainer, lyricsList, lyricsContainer } = dom;
    LyricEngine.updateHighlight(
        currentTime, lyricsList, lyricsContainer,
        (index) => {
            if (!VisualizerController.getIsAngelicMode()) return;
            const currentLyrics = LyricEngine.getCurrentLyrics();
            AngelicRenderer.showLine(index, currentLyrics[index], currentLyrics, angelicTextContainer, LyricEngine.getAngelicTiming(index, currentTime));
            if (currentLyrics[index + 1]) {
                scheduleAngelicLyricPreparation(
                    angelicTextContainer,
                    () => AngelicRenderer.prepareLine(currentLyrics[index + 1], index + 1, angelicTextContainer),
                    currentLyrics[index + 1].time * LyricEngine.getDriftRatio() - currentTime
                );
            }
        },
        (text) => { if (VisualizerController.getIsCinematicMode()) triggerCinematicLine(text, cinematicTextContainer); },
        () => { if (VisualizerController.getIsCinematicMode()) clearCinematicLine(cinematicTextContainer, 500); },
        (dur) => { if (VisualizerController.getIsAngelicMode()) AngelicRenderer.clearLine(angelicTextContainer, dur); }
    );
}

function stepPrevTrack(ctx) {
    const source = PlayerController.getPlaybackSource();
    if (source.length === 0) return;
    if (ctx.playbackEngine.currentTime > 3) {
        ctx.playbackEngine.seek(0);
        if (PlayerController.getIsPlaying()) ctx.playAudio(); else ctx.updateProgress();
        return;
    }
    if (PlayerController.getRepeatMode() === 2) { ctx.playbackEngine.seek(0); ctx.playAudio(); return; }

    PlayerController.continueInLibrary();
    const currentTrackIndex = PlayerController.getCurrentTrackIndex();
    if (PlayerController.getIsShuffle()) {
        let shuffledQueue = PlayerController.getShuffledQueue();
        let qIdx = shuffledQueue.indexOf(currentTrackIndex);
        if (shuffledQueue.length !== source.length || qIdx === -1) {
            PlayerController.generateShuffleQueue(false);
            shuffledQueue = PlayerController.getShuffledQueue();
            qIdx = shuffledQueue.indexOf(currentTrackIndex);
        }
        PlayerController.setCurrentTrackIndex(shuffledQueue[qIdx <= 0 ? shuffledQueue.length - 1 : qIdx - 1]);
    } else {
        PlayerController.setCurrentTrackIndex(currentTrackIndex - 1 < 0 ? source.length - 1 : currentTrackIndex - 1);
    }

    ctx.loadTrack(PlayerController.getCurrentTrackIndex());
    ctx.playAudio();
    ctx.updateMiniPlayerUI();
}

function stepNextTrack(ctx, isAutoNext = false) {
    const source = PlayerController.getPlaybackSource();
    if (source.length === 0) return;
    const repeatMode = PlayerController.getRepeatMode();
    if (repeatMode === 2) { ctx.playbackEngine.seek(0); ctx.playAudio(); return; }

    PlayerController.continueInLibrary();
    const currentTrackIndex = PlayerController.getCurrentTrackIndex();
    if (PlayerController.getIsShuffle()) {
        const shuffledQueue = PlayerController.getShuffledQueue();
        let qIdx = shuffledQueue.indexOf(currentTrackIndex);
        if (qIdx === -1 || qIdx === shuffledQueue.length - 1 || shuffledQueue.length !== source.length) {
            if (isAutoNext && repeatMode === 0) { ctx.pauseAudio(); return; }
            PlayerController.generateShuffleQueue(true);
            qIdx = 0;
        } else {
            qIdx++;
        }
        PlayerController.setCurrentTrackIndex(PlayerController.getShuffledQueue()[qIdx]);
    } else {
        const index = currentTrackIndex + 1;
        if (index >= source.length) {
            if (repeatMode === 0) { ctx.pauseAudio(); return; }
            PlayerController.setCurrentTrackIndex(0);
        } else {
            PlayerController.setCurrentTrackIndex(index);
        }
    }

    ctx.loadTrack(PlayerController.getCurrentTrackIndex());
    ctx.playAudio();
    ctx.updateMiniPlayerUI();
}

/**
 * Creates the track transition, playback transport, and progress controller.
 * @param {object} deps - Runtime dependencies and DOM references.
 * @returns {object} Controller API for playback, track loading, and UI state sync.
 */
export function createTrackTransitionController(deps) {
    let isDraggingSlider = false;
    let lastVolume = 0.8;
    let isMuted = false;
    let angelicPrepareTimer = null;

    const getPlaybackSource = () => PlayerController.getPlaybackSource();
    const formatTime = (seconds) => (!Number.isFinite(seconds) || seconds < 0 ? '0:00' : formatTimeValue(seconds));
    const updateVolumeIcon = (volume) => syncVolumeIcon(deps.dom.btnMute, volume);
    const updateMiniPlayerUI = () => syncMiniPlayerMetadata({ playbackEngine: deps.playbackEngine, getPlaybackSource, PlayerController });
    const syncPlayerControlsUI = () => {
        syncPlayPauseIcons(PlayerController.getRepeatMode(), PlayerController.getIsShuffle());
        updateMiniPlayerUI();
    };

    const ctx = {
        ...deps,
        lastFormattedSec: -1,
        applyTrackVersion: 0,
        clearAngelicPrepareTimer: () => { if (angelicPrepareTimer) { clearTimeout(angelicPrepareTimer); angelicPrepareTimer = null; } },
        scheduleAngelicPrepare: (fn) => { angelicPrepareTimer = setTimeout(() => { angelicPrepareTimer = null; fn(); }, 200); },
        formatTime,
        updateMiniPlayerUI
    };

    const applyTrack = (track) => applyTrackState(ctx, track);
    const loadTrack = (index) => {
        const track = getPlaybackSource()[index];
        if (!track) { console.warn('loadTrack: no track at index', index); return; }
        return deps.mediaPlayback.load(track, () => applyTrack(track)).catch((error) => console.error('Unable to load private media:', error));
    };
    const playAudio = () => deps.mediaPlayback.play().catch((err) => console.error('Play error:', err));
    const pauseAudio = () => deps.mediaPlayback.pause();
    const togglePlay = () => (!deps.playbackEngine.isPaused && PlayerController.getIsPlaying() ? pauseAudio() : playAudio());
    const updateProgress = () => syncProgressFrame(ctx);
    Object.assign(ctx, { loadTrack, playAudio, pauseAudio, updateProgress });

    const openPlayer = (index) => {
        PlayerController.setCurrentTrackIndex(index);
        loadTrack(index);
        syncPlayerControlsUI();
        deps.getPlayerNavigation().selectTrack();
        updateMiniPlayerUI();
        playAudio();
    };
    const closePlayer = () => { deps.getPlayerNavigation().minimize(); updateMiniPlayerUI(); };

    return {
        formatTime, updateVolumeIcon, updateMiniPlayerUI, syncPlayerControlsUI,
        loadTrack, applyTrack, playAudio, pauseAudio, togglePlay, updateProgress, openPlayer, closePlayer,
        prepareLyricNearTime: (time) => LyricEngine.prepareLyricNearTime(time, (lyricObj, idx) => AngelicRenderer.prepareLine(lyricObj, idx, deps.dom.angelicTextContainer)),
        prevTrack: () => stepPrevTrack(ctx),
        nextTrack: (isAutoNext = false) => stepNextTrack(ctx, isAutoNext),
        getIsDraggingSlider: () => isDraggingSlider,
        setIsDraggingSlider: (val) => { isDraggingSlider = Boolean(val); },
        getLastVolume: () => lastVolume,
        setLastVolume: (val) => { lastVolume = val; },
        setIsMuted: (val) => { isMuted = Boolean(val); }
    };
}
