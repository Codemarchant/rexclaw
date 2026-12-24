// The Christmas music, synthesised: "Silent Night" (Gruber, 1818) on a
// music box, for the toy box's tree, and "Deck the Halls" (Welsh
// traditional) sung by the crew's carollers (models/roam_gags_christmas.js).
// Both long out of copyright. Played through the toy sounds (sfx.js), so
// the tray's speaker toggle covers them.

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// [MIDI note, length] in eighth notes, 6/8.
const SILENT_NIGHT = [
    [67, 1.5], [69, 0.5], [67, 1], [64, 3], [67, 1.5], [69, 0.5], [67, 1], [64, 3],
    [74, 2], [74, 1], [71, 3], [72, 2], [72, 1], [67, 3],
    [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1], [67, 1.5], [69, 0.5], [67, 1], [64, 3],
    [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1], [67, 1.5], [69, 0.5], [67, 1], [64, 3],
    [74, 2], [74, 1], [77, 1.5], [74, 0.5], [71, 1], [72, 3], [76, 3],
    [72, 1.5], [67, 0.5], [64, 1], [67, 1.5], [65, 0.5], [62, 1], [60, 6],
];
// A chord a bar, as a rocking bass: its root, third and fifth.
const C = [48, 52, 55], F = [53, 57, 60], G = [43, 47, 50];
const SILENT_BARS = [C, C, G, C, F, C, F, C, G, C, C, C];
// A lullaby's pace: an eighth note this long (s; by ear).
const EIGHTH_S = 0.4;
const BOX_RATE = 22050;

/** Add a plucked note to `d` at sample `at` (wrapping round its end, so
 *  the loop has no seam): a decaying sine, by recurrence (cheap: a whole
 *  tune is made in one go). */
function pluck(d, at, f, amp, tau) {
    const w = (2 * Math.PI * f) / BOX_RATE;
    if (w > Math.PI * 0.9) return;
    const r = Math.exp(-1 / (tau * BOX_RATE)), a = 2 * r * Math.cos(w), b = r * r;
    let y1 = 0, y2 = -amp * Math.sin(w) / r;
    const n = Math.min(d.length, Math.floor(tau * 6 * BOX_RATE));
    for (let i = 0; i < n; i++) {
        const y = a * y1 - b * y2;
        y2 = y1;
        y1 = y;
        d[(at + i) % d.length] += y;
    }
}

/** The music box's tune, once round, as a buffer to loop. A comb's tooth is
 *  a bar clamped at one end: over its note it rings at 6.27 times that (the
 *  bending modes of a clamped bar), quieter and gone sooner (by ear). */
export function musicBoxBuffer(ac) {
    const beats = SILENT_BARS.length * 6;
    const buf = ac.createBuffer(1, Math.floor(beats * EIGHTH_S * BOX_RATE), BOX_RATE);
    const d = buf.getChannelData(0);
    const note = (beat, midi, amp) => {
        const at = Math.floor(beat * EIGHTH_S * BOX_RATE), f = hz(midi);
        pluck(d, at, f, amp, 0.5);
        pluck(d, at, f * 6.27, amp * 0.16, 0.06);
    };
    let t = 0;
    for (const [midi, len] of SILENT_NIGHT) {
        note(t, midi + 12, 0.42);
        t += len;
    }
    SILENT_BARS.forEach((chord, bar) => {
        note(bar * 6, chord[0] + 12, 0.2);
        for (const [i, k] of [[2, 1], [3, 2], [5, 1]]) note(bar * 6 + i, chord[k] + 12, 0.11);
    });
    return buf;
}

// "Deck the halls with boughs of holly, fa la la la la, la la la la":
// [MIDI note, length] in beats; the answer (`fa`) starts at beat 8.
const DECK = [
    [67, 1.5], [65, 0.5], [64, 1], [62, 1], [60, 1], [62, 1], [64, 1], [60, 1],
    [62, 0.5], [64, 0.5], [65, 0.5], [62, 0.5], [64, 1.5], [62, 0.5], [60, 1], [59, 1], [60, 2],
];
const DECK_BEATS = 16;
const FA_BEAT = 8;
const BEAT_S = 0.34;

/** How the carollers' song goes, for whoever's moving to it: how long it
 *  is and a beat (s), and which of its beats the answer comes in on. */
export const CAROL = { verses: 2, beat: BEAT_S, faBeat: FA_BEAT, verseBeats: DECK_BEATS, seconds: 2 * DECK_BEATS * BEAT_S };

/** The crew's carol, two verses, into `out`: a frog croaking the tune an
 *  octave down, a gull squawking the answers over it, a lobster keeping
 *  time with their claws, sleigh bells on the beat (by ear). Returns
 *  stop(). */
export function singCarol(ac, out) {
    const bus = ac.createGain();
    bus.gain.value = 0.8;
    bus.connect(out);
    const t0 = ac.currentTime + 0.05;
    const envelope = (t, dur, vol) => {
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
        g.gain.setValueAtTime(vol, t + Math.max(0.03, dur * 0.7));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        g.connect(bus);
        return g;
    };
    const frog = (t, dur, f) => {
        // A croak: a low buzz, fluttering, through a throaty formant.
        const o = ac.createOscillator(), flutter = ac.createOscillator(), depth = ac.createGain();
        const amp = ac.createGain(), throat = ac.createBiquadFilter();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f * 0.94, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
        flutter.frequency.value = 26;
        depth.gain.value = 0.35;
        amp.gain.value = 0.65;
        flutter.connect(depth).connect(amp.gain);
        throat.type = "bandpass";
        throat.frequency.value = 620;
        throat.Q.value = 1.4;
        o.connect(amp).connect(throat).connect(envelope(t, dur * 0.92, 0.9));
        for (const x of [o, flutter]) { x.start(t); x.stop(t + dur); }
    };
    const gull = (t, dur, f) => {
        const o = ac.createOscillator(), beak = ac.createBiquadFilter();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f * 1.12, t);
        o.frequency.exponentialRampToValueAtTime(f, t + Math.min(0.09, dur * 0.4));
        o.frequency.exponentialRampToValueAtTime(f * 0.96, t + dur);
        beak.type = "bandpass";
        beak.frequency.value = 2100;
        beak.Q.value = 1.8;
        o.connect(beak).connect(envelope(t, dur * 0.8, 0.5));
        o.start(t);
        o.stop(t + dur);
    };
    const len = Math.floor(ac.sampleRate * 0.12);
    const noise = ac.createBuffer(1, len, ac.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
    const tick = (t, freq, dur, vol) => {
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = noise;
        f.type = "bandpass";
        f.frequency.value = freq;
        f.Q.value = 2;
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f).connect(g).connect(bus);
        s.start(t);
    };
    for (let v = 0; v < CAROL.verses; v++) {
        const at = t0 + v * DECK_BEATS * BEAT_S;
        let beat = 0;
        for (const [midi, n] of DECK) {
            const t = at + beat * BEAT_S;
            frog(t, n * BEAT_S, hz(midi - 12));
            if (beat >= FA_BEAT) gull(t, n * BEAT_S, hz(midi + 12));
            beat += n;
        }
        for (let b = 0; b < DECK_BEATS; b++) {
            const t = at + b * BEAT_S;
            tick(t, 7600, 0.1, 0.28);
            if (b % 2) { tick(t, 3200, 0.03, 0.8); tick(t + 0.07, 2700, 0.03, 0.55); }
        }
    }
    return () => {
        bus.gain.setTargetAtTime(0.0001, ac.currentTime, 0.06);
        setTimeout(() => bus.disconnect(), 500);
    };
}
