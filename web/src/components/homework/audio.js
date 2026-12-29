// Sound for the homework games: short effects and a looping track, off
// the Web Audio clock so chained chimes land on time.
//
// The music sits behind a low-pass filter that the game opens up as things get
// exciting (warmth), and steps back while a call is live, since the companion
// is talking over it.
import { voice } from "../../services";

const files = import.meta.glob("./assets/*.mp3", { eager: true, query: "?url", import: "default" });
const url = (name) => files[`./assets/${name}.mp3`];

// Where each track repeats, in seconds: whole bars, with the end already
// crossfaded into the start in the file itself.
const LOOPS = { music_date: [2.1428, 104.9982], music_unveil: [3.8709, 112.2584],
    music_study: [2.6092, 86.0928], music_rush: [6.1429, 102.1418], music_boss: [7, 55.0019],
    music_city: [9.0003, 85.7998], music_monday: [9.6914, 69.2798], music_night: [1.4419, 86.299],
    music_siege: [6.0774, 72.5299], music_boss2: [4.3748, 64.3741] };
const MUSIC_LEVEL = 0.32;
const IN_CALL = 0.4;             // of that, during a call
const FILTER = [700, 18000];     // Hz, at warmth 0 and 1
const PREF_KEY = "rexclaw.homework.sound";

function readPrefs() {
    const prefs = { effects: true, music: true, volume: 0.7 };
    try { return { ...prefs, ...JSON.parse(localStorage.getItem(PREF_KEY) || "{}") }; } catch (e) { return prefs; }
}

export class GameAudio {
    /** `music`: the track it opens with. */
    constructor(music) {
        this.prefs = readPrefs();
        this._music = music;
        this._buffers = {};
        this._last = {};
        this._warmth = 0;
        this._closed = false;
    }

    /** The first touch or key starts it: browsers hold sound back until then. */
    start() {
        if (this.ctx || this._closed) return;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.out = this.ctx.createGain();
        this.out.connect(this.ctx.destination);
        this.effects = this.ctx.createGain();
        this.effects.connect(this.out);
        this.filter = this.ctx.createBiquadFilter();
        this.filter.type = "lowpass";
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0;
        this.filter.connect(this.musicGain).connect(this.out);
        this._apply();
        for (const path of Object.keys(files)) {
            const name = path.slice("./assets/".length, -4);
            if (!name.startsWith("music_")) this._load(name);
        }
        this._startMusic();
        this._callTimer = setInterval(() => this._level(), 1000);
    }

    async _load(name) {
        try {
            const data = await (await fetch(url(name))).arrayBuffer();
            if (!this._closed) this._buffers[name] = await this.ctx.decodeAudioData(data);
        } catch (e) {
            console.warn(`[homework] sound ${name} did not load`, e);
        }
    }

    /** Over to another track; the one that is on plays until it is there. */
    swap(name) {
        if (name === this._music) return;
        this._music = name;
        if (this.ctx) this._startMusic();
    }

    async _startMusic() {
        const name = this._music;
        if (!this._buffers[name]) await this._load(name);
        const buffer = this._buffers[name];
        if (!buffer || this._closed || name !== this._music) return;
        // A minute of music takes some 30 MB unpacked, so only one is kept.
        for (const other of Object.keys(LOOPS)) if (other !== name) delete this._buffers[other];
        this._track?.stop();
        const src = this._track = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        [src.loopStart, src.loopEnd] = LOOPS[this._music];
        src.connect(this.filter);
        src.start();
        this.setWarmth(this._warmth);
        this._level(1.5);
    }

    _level(seconds = 0.6) {
        if (!this.ctx) return;
        const level = !this.prefs.music ? 0 : MUSIC_LEVEL * (voice.state.status === "live" ? IN_CALL : 1) * (this._ducked ? 0.35 : 1);
        this.musicGain.gain.setTargetAtTime(level, this.ctx.currentTime, seconds / 3);
    }

    /** 0 calm, 1 everything open. */
    setWarmth(warmth) {
        this._warmth = Math.max(0, Math.min(1, warmth));
        if (!this.ctx) return;
        const hz = FILTER[0] * (FILTER[1] / FILTER[0]) ** this._warmth;
        this.filter.frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.35);
    }

    /** Under a big moment, or once the game is over. */
    duck(on) {
        this._ducked = on;
        this._level(0.4);
    }

    /** `rate` moves the pitch (2 = an octave up). */
    play(name, { rate = 1, gain = 1, delay = 0, loop = false } = {}) {
        const buffer = this._buffers[name];
        if (!buffer || !this.prefs.effects) return null;
        const at = this.ctx.currentTime + delay;
        // Several tokens going at once would only stack the same sound up.
        if (!loop && at - (this._last[name] ?? -1) < 0.045) return null;
        this._last[name] = at;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        src.loop = loop;
        const level = this.ctx.createGain();
        level.gain.value = gain;
        src.connect(level).connect(this.effects);
        src.start(at);
        return { stop: (fade = 0.12) => {
            level.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
            src.stop(this.ctx.currentTime + fade * 2);
        } };
    }

    /** A step up the major pentatonic scale, for chains and motes. */
    note(name, step, opts = {}) {
        const semis = [0, 2, 4, 7, 9][step % 5] + 12 * Math.min(2, Math.floor(step / 5));
        return this.play(name, { ...opts, rate: 2 ** (semis / 12) });
    }

    setPrefs(change) {
        this.prefs = { ...this.prefs, ...change };
        try { localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs)); } catch (e) { /* private mode */ }
        this._apply();
    }

    _apply() {
        if (!this.ctx) return;
        this.out.gain.setTargetAtTime(this.prefs.volume, this.ctx.currentTime, 0.05);
        this.effects.gain.setTargetAtTime(this.prefs.effects ? 1 : 0, this.ctx.currentTime, 0.05);
        if (this._track) this._level(0.15);
    }

    /** While the tab is out of sight. */
    suspend(on) {
        if (!this.ctx || this._closed) return;
        (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
    }

    close() {
        this._closed = true;
        clearInterval(this._callTimer);
        this.ctx?.close().catch(() => {});
    }
}
