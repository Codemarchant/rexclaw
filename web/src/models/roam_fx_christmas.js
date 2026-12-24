// The December gags' effects (models/roam_gags_christmas.js): the advent
// door with its 24 scenes, the fairy lights strung along a window, Santa
// and his sleigh, and the crew dressed for carolling. Inline SVG on RoamFx's
// layers (models/roam_fx.js), as the crew's set pieces are; looks and
// loops are in styles/roam_christmas.scss.

import { RoamFx, el, place, SVG_NS } from "./roam_fx";
import { actor, CREW_ART } from "./roam_fx_rexclaw";
import { toyIcon } from "./toys/art";

const rand = (a, b) => a + Math.random() * (b - a);

/** A Santa hat, its brim's middle at (0, 0), 40 wide, tipped over to the
 *  right. */
const HAT = `<g class="rx_xmas_hat"><path d="M-17 -2 C-16 -22 -4 -34 10 -32 C20 -31 27 -22 28 -12 C22 -18 17 -19 15 -14 C15 -9 17 -5 17 -2 Z" fill="#d42343" stroke="#7f1d1d" stroke-width="1.2"/>
<circle cx="28" cy="-10" r="5.5" fill="#fff"/><rect x="-21" y="-6" width="42" height="10" rx="5" fill="#fff" stroke="#cbd5e1" stroke-width=".8"/></g>`;
/** `HAT` somewhere in a drawing: at (x, y), `w` wide, turned. */
const hat = (x, y, w, deg = 0) => `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${w / 40})">${HAT}</g>`;

// ── Santa ────────────────────────────────────────────────────────────────

// Front on, standing; the legs are their own groups, to kick.
const SANTA = `<svg viewBox="0 0 100 150" overflow="visible" stroke-linejoin="round">
<g class="leg-l"><path d="M31 96 H49 V132 H31 Z" fill="#c81e3a" stroke="#7f1230" stroke-width="1.8"/><path d="M29 126 H50 V143 C50 147 47 148 44 148 H24 C18 148 18 140 25 138 L29 136 Z" fill="#1f2937" stroke="#0b1220" stroke-width="1.8"/><rect x="28" y="121" width="24" height="8" rx="4" fill="#fff"/></g>
<g class="leg-r"><path d="M51 96 H69 V132 H51 Z" fill="#c81e3a" stroke="#7f1230" stroke-width="1.8"/><path d="M50 126 H71 L71 136 L75 138 C82 140 82 148 76 148 H56 C53 148 50 147 50 143 Z" fill="#1f2937" stroke="#0b1220" stroke-width="1.8"/><rect x="48" y="121" width="24" height="8" rx="4" fill="#fff"/></g>
<g class="arm-l"><path d="M24 58 C10 64 5 78 8 90 L20 90 C20 82 24 76 30 74 Z" fill="#d42343" stroke="#7f1230" stroke-width="1.8"/><rect x="5" y="86" width="17" height="7" rx="3.5" fill="#fff"/><circle cx="13.5" cy="97" r="6.5" fill="#15803d" stroke="#0b4a24" stroke-width="1.4"/></g>
<path d="M50 50 C74 50 86 74 84 104 C70 112 30 112 16 104 C14 74 26 50 50 50 Z" fill="#d42343" stroke="#7f1230" stroke-width="2"/>
<path d="M60 52 C78 62 82 84 80 105 L84 104 C86 74 74 50 50 50 Z" fill="#9f1239" opacity=".55"/>
<path d="M45 52 H55 V108 H45 Z" fill="#fff"/><path d="M15 99 C30 108 70 108 85 99 L85 108 C70 117 30 117 15 108 Z" fill="#fff" stroke="#cbd5e1" stroke-width="1"/>
<path d="M16 84 C32 91 68 91 84 84 L84 93 C68 100 32 100 16 93 Z" fill="#1f2937"/><rect x="41" y="85" width="18" height="13" rx="2.5" fill="none" stroke="#facc15" stroke-width="3.4"/>
<g class="arm-r"><path d="M76 58 C90 64 95 78 92 90 L80 90 C80 82 76 76 70 74 Z" fill="#c21f3c" stroke="#7f1230" stroke-width="1.8"/><rect x="78" y="86" width="17" height="7" rx="3.5" fill="#fff"/><circle cx="86.5" cy="97" r="6.5" fill="#15803d" stroke="#0b4a24" stroke-width="1.4"/></g>
<circle cx="50" cy="33" r="17" fill="#f6c9a8" stroke="#b07a55" stroke-width="1.4"/>
<path d="M32 34 C28 56 38 74 50 74 C62 74 72 56 68 34 C66 40 60 42 56 40 C52 38 48 38 44 40 C40 42 34 40 32 34 Z" fill="#fff" stroke="#cbd5e1" stroke-width="1.4"/>
<path d="M50 41 C44 37 36 40 34 45 C41 48 47 47 50 44 C53 47 59 48 66 45 C64 40 56 37 50 41 Z" fill="#fff" stroke="#cbd5e1" stroke-width="1.2"/>
<circle cx="50" cy="37" r="4" fill="#ef8f7a"/><circle cx="43" cy="30" r="2.2" fill="#0f172a"/><circle cx="57" cy="30" r="2.2" fill="#0f172a"/>
<circle cx="38.5" cy="35.5" r="3" fill="#f59a8b" opacity=".7"/><circle cx="61.5" cy="35.5" r="3" fill="#f59a8b" opacity=".7"/>
<path d="M39 25 q4 -3 7 -1 M61 25 q-4 -3 -7 -1" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/>
${hat(50, 21, 38, -4)}
</svg>`;
const SANTA_BOX = { w: 100, h: 150 };

// The sleigh behind one reindeer, flying to the right; Santa is in it once
// he's aboard (.is-boarded).
const SLEIGH = `<svg viewBox="0 0 340 150" overflow="visible" stroke-linejoin="round">
<path d="M118 66 C170 84 200 76 232 66 M118 74 C170 94 210 88 236 76" fill="none" stroke="#7c4a21" stroke-width="2.4"/>
<path d="M12 128 H122 C140 128 146 116 138 106" fill="none" stroke="#f5c542" stroke-width="5" stroke-linecap="round"/><path d="M40 106 V127 M98 106 V127" stroke="#f5c542" stroke-width="4"/>
<path d="M22 44 C6 46 6 22 22 26" fill="none" stroke="#7f1230" stroke-width="5" stroke-linecap="round"/>
<g transform="translate(20 14)"><path d="M6 44 C-2 20 14 2 26 8 C40 0 52 22 44 44 Z" fill="#8b5a2b" stroke="#4a2c14" stroke-width="2"/><path d="M14 11 C20 16 30 16 36 9" fill="none" stroke="#f5c542" stroke-width="3"/></g>
<g class="rider"><path d="M66 78 C62 50 74 40 88 40 C102 40 112 52 110 78 Z" fill="#d42343" stroke="#7f1230" stroke-width="2"/><circle cx="90" cy="30" r="12" fill="#f6c9a8" stroke="#b07a55" stroke-width="1.2"/>
<path d="M78 30 C74 48 82 58 91 58 C100 58 105 48 102 31 C98 38 84 38 78 30 Z" fill="#fff" stroke="#cbd5e1" stroke-width="1.2"/><circle cx="94" cy="28" r="1.8" fill="#0f172a"/><circle cx="99" cy="32" r="3" fill="#ef8f7a"/>${hat(89, 20, 28, 4)}
<path class="wave" d="M100 56 C112 52 116 42 116 32" fill="none" stroke="#d42343" stroke-width="9" stroke-linecap="round"/></g>
<path d="M22 44 C24 58 26 62 44 62 H108 C120 62 128 54 130 42 C142 60 140 104 116 106 H42 C22 106 18 70 22 44 Z" fill="#b3183a" stroke="#6b0f26" stroke-width="2.2"/>
<path d="M26 72 C50 82 100 82 134 72" fill="none" stroke="#f5c542" stroke-width="3"/><path d="M52 92 l4 -7 4 7 -7 -4 h7 Z M92 92 l4 -7 4 7 -7 -4 h7 Z" fill="#f5c542"/>
<g class="deer"><g fill="none" stroke="#5b3819" stroke-width="6.5" stroke-linecap="round"><path class="legs-a" d="M222 88 L206 112 L212 126 M276 86 L300 100 L312 94"/><path class="legs-b" d="M230 90 L222 116 L232 128 M270 88 L288 110 L302 110"/></g>
<path d="M206 62 C200 56 198 50 202 48 C208 48 212 54 214 60" fill="#fff" stroke="#5b3819" stroke-width="1.5"/>
<path d="M212 62 C230 52 262 56 274 54 C280 44 284 34 290 28 L304 38 C300 54 292 74 282 88 C262 98 226 98 214 90 C204 82 204 70 212 62 Z" fill="#a06a38" stroke="#5b3819" stroke-width="2"/>
<path d="M284 32 C290 20 306 18 314 26 C324 30 328 36 324 42 C314 48 300 48 292 44 Z" fill="#a06a38" stroke="#5b3819" stroke-width="2"/>
<path d="M288 26 C278 20 274 22 272 26 C276 32 282 32 288 30 Z" fill="#8a5527" stroke="#5b3819" stroke-width="1.4"/>
<path d="M298 20 C294 8 286 4 278 4 M293 9 C294 4 298 0 302 -2 M304 20 C306 8 314 4 320 6 M307 10 C308 4 306 0 304 -4" fill="none" stroke="#e8cfa0" stroke-width="3.6" stroke-linecap="round"/>
<circle cx="307" cy="30" r="2.4" fill="#0f172a"/><circle class="nose" cx="325" cy="36" r="5" fill="#ef4444"/>
<path d="M276 56 C284 62 292 62 298 56" fill="none" stroke="#c81e3a" stroke-width="5"/><circle cx="288" cy="65" r="4" fill="#facc15" stroke="#a16207" stroke-width="1.2"/>
<path d="M232 56 C228 70 230 88 238 96" fill="none" stroke="#c81e3a" stroke-width="4"/></g>
</svg>`;
const SLEIGH_BOX = { w: 340, h: 150 };

// ── the crew, carolling ──────────────────────────────────────────────────

const SCARF = (d, tail, c1, c2) => `<path d="${d}" fill="none" stroke="#1f2937" stroke-width="10.5" stroke-linecap="round" opacity=".5"/><path d="${d}" fill="none" stroke="${c1}" stroke-width="8.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c2}" stroke-width="8.5" stroke-dasharray="4 7"/><path d="${tail}" fill="none" stroke="${c1}" stroke-width="7.5" stroke-linecap="round"/><path d="${tail}" fill="none" stroke="${c2}" stroke-width="7.5" stroke-dasharray="4 7"/>`;
const BOOK = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0 L-16 -5 V-20 L0 -15 L16 -20 V-5 Z" fill="#7f1d1d" stroke="#450a0a" stroke-width="1.6"/><path d="M0 -2 L-14 -6.5 V-18 L0 -13.5 L14 -18 V-6.5 Z" fill="#fef9e7"/><path d="M0 -14 V-1 M-11 -14 L-3 -11.5 M-11 -11 L-3 -8.5 M11 -14 L3 -11.5 M11 -11 L3 -8.5" stroke="#a8a29e" stroke-width="1.1"/></g>`;
/** What each of them wears and holds, drawn over them (their own viewBox),
 *  and the mouth that opens to sing. */
const DRESS = {
    frog: `${hat(50, 17, 44, -6)}<path class="sing" d="M38 60 Q50 55 62 60 Q60 76 50 76 Q40 76 38 60 Z" fill="#14532d"/>${SCARF("M18 72 Q50 88 82 72", "M66 78 L69 87", "#dc2626", "#fff7ed")}${BOOK(36, 91, 0.9)}`,
    lobster: `<path class="sing" d="M62 48 Q70 45 78 48 Q77 59 70 59 Q63 59 62 48 Z" fill="#450a0a"/>${SCARF("M50 64 Q70 76 90 64", "M82 70 L88 88", "#15803d", "#fef9c3")}`,
    gull: `<path class="sing" d="M104 44 L120 52 L103 50 Z" fill="#d97706"/>${SCARF("M80 52 Q92 62 105 52", "M84 58 L78 76", "#2563eb", "#f8fafc")}`,
};

// ── the advent door ──────────────────────────────────────────────────────

const svgUrl = (w, h, inner) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="${SVG_NS}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${inner}</svg>`)}")`;
const STARS = [[12, 14], [28, 30], [44, 10], [62, 24], [80, 12], [94, 32], [20, 48], [70, 44], [104, 18], [52, 38]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${0.8 + (i % 3) * 0.4}" fill="#fff" opacity=".9"/>`).join("");
const PINE = (x, y, s) => `<path d="M${x} ${y - 34 * s} L${x + 11 * s} ${y - 14 * s} H${x + 6 * s} L${x + 15 * s} ${y} H${x - 15 * s} L${x - 6 * s} ${y - 14 * s} H${x - 11 * s} Z" fill="#14532d"/><path d="M${x} ${y - 34 * s} L${x + 5 * s} ${y - 25 * s} L${x} ${y - 27 * s} L${x - 5 * s} ${y - 25 * s} Z" fill="#fff"/>`;
/** What's behind the doors: the places the scenes are set (112 x 140). */
const PLACES = {
    snow: `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#13204f"/><stop offset="1" stop-color="#4a6bb5"/></linearGradient></defs><rect width="112" height="140" fill="url(#a)"/>${STARS}<circle cx="88" cy="26" r="10" fill="#fef3c7"/>
<path d="M0 92 Q30 70 62 88 T112 82 V140 H0 Z" fill="#9db8e8"/>${PINE(16, 100, 1)}${PINE(98, 96, 0.8)}<path d="M0 108 Q36 94 66 106 T112 104 V140 H0 Z" fill="#f1f6ff"/>`,
    sea: `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1740"/><stop offset="1" stop-color="#3a4f9e"/></linearGradient></defs><rect width="112" height="140" fill="url(#a)"/>${STARS}<circle cx="26" cy="26" r="11" fill="#fef3c7"/>
<rect y="92" width="112" height="48" fill="#1c5a94"/><path d="M0 92 q7 -5 14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 t14 0 V98 H0 Z" fill="#7cc4ee"/><path d="M18 100 h16 M14 108 h24 M20 116 h12" stroke="#fef3c7" stroke-width="2" opacity=".55"/><path d="M0 122 q9 -5 18 0 t18 0 t18 0 t18 0 t18 0 t22 0 V140 H0 Z" fill="#123f6d"/>`,
    deep: `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f8fc7"/><stop offset="1" stop-color="#0a2a55"/></linearGradient></defs><rect width="112" height="140" fill="url(#a)"/><path d="M20 0 L4 140 H34 L40 0 Z M66 0 L62 140 H92 L84 0 Z" fill="#fff" opacity=".09"/>
<path d="M0 122 Q28 112 58 120 T112 116 V140 H0 Z" fill="#d8c08a"/><path d="M12 122 q-6 -14 2 -24 q6 -10 0 -20 M100 120 q6 -12 -1 -22 q-6 -10 1 -18" stroke="#2f9e63" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    room: `<rect width="112" height="140" fill="#6b2f2a"/><path d="M0 0 H112 V140 H0 Z" fill="none"/><g stroke="#5a2622" stroke-width="2">${[14, 28, 42, 56, 70, 84, 98].map((x) => `<path d="M${x} 0 V104"/>`).join("")}</g>
<rect x="28" y="16" width="56" height="44" rx="3" fill="#13204f" stroke="#d9a066" stroke-width="4"/><path d="M56 16 V60 M28 38 H84" stroke="#d9a066" stroke-width="3"/><g fill="#fff"><circle cx="38" cy="26" r="1.5"/><circle cx="48" cy="48" r="1.5"/><circle cx="66" cy="28" r="1.5"/><circle cx="76" cy="50" r="1.5"/><circle cx="44" cy="32" r="1.2"/></g>
<path d="M0 6 q14 14 28 2 t28 2 t28 -2 t28 -2" fill="none" stroke="#1f7a3d" stroke-width="5"/>${["#facc15", "#ef4444", "#38bdf8", "#facc15"].map((c, i) => `<circle cx="${14 + i * 28}" cy="13" r="3" fill="${c}"/>`).join("")}<rect y="104" width="112" height="36" fill="#a56a3a"/><path d="M0 104 H112" stroke="#d9a066" stroke-width="3"/>`,
    stage: `<rect width="112" height="140" fill="#3b0d22"/><path d="M56 8 L14 128 H98 Z" fill="#ffe9b0" opacity=".28"/><ellipse cx="56" cy="122" rx="42" ry="9" fill="#ffe9b0" opacity=".45"/><rect y="112" width="112" height="28" fill="#7a4a26" opacity=".6"/>
<path d="M0 0 H30 C26 50 22 90 6 128 L0 130 Z M112 0 H82 C86 50 90 90 106 128 L112 130 Z" fill="#b3183a"/><path d="M10 0 C10 50 8 90 2 120 M20 0 C18 50 14 90 5 124 M102 0 C102 50 104 90 110 120 M92 0 C94 50 98 90 107 124" stroke="#7f1230" stroke-width="2.5" fill="none"/><path d="M0 0 H112 V10 q-9 10 -18 0 q-10 10 -19 0 q-10 10 -19 0 q-10 10 -19 0 q-10 10 -19 0 q-9 10 -18 0 Z" fill="#d42343"/>`,
};

const crew = (kind) => { const [svg, w, h] = CREW_ART[kind]; return { html: svg, ratio: h / w }; };
const toy = (id, ratio = 1) => ({ html: `<img src="${toyIcon(id)}" alt="" draggable="false">`, ratio });
const drawn = (svg, ratio) => ({ html: svg, ratio });
const HAT_ONLY = drawn(`<svg viewBox="-24 -36 60 44" overflow="visible">${HAT}</svg>`, 44 / 60);

/** The 24 doors: where it is, and who and what is in it: [what, x, foot,
 *  width] in percent of the opening (foot: how far up from the bottom), and
 *  how it moves (bob, sway, hop, drift). The words that go with each are
 *  the gag's. */
const SCENES = () => [
    ["sea", [crew("ship"), 50, 22, 88, "bob"]],
    ["snow", [crew("frog"), 50, 10, 56, "hop"]],
    ["room", [toy("mincepie"), 32, 12, 44], [toy("cocoa"), 70, 12, 44]],
    ["deep", [crew("shark"), 50, 34, 92, "drift"]],
    ["snow", [crew("lobster"), 50, 9, 66, "sway"]],
    ["room", [toy("evie"), 34, 10, 58], [toy("present"), 76, 10, 42, "sway"]],
    ["sea", [crew("gull"), 50, 40, 62, "bob"]],
    ["stage", [toy("gingerbread"), 50, 12, 56, "hop"]],
    ["snow", [toy("campfire"), 50, 8, 66]],
    ["sea", [crew("whale"), 50, 48, 92, "drift"]],
    ["room", [toy("snowglobe"), 50, 10, 66]],
    ["snow", [toy("scupper"), 50, 8, 66, "hop"]],
    ["sea", [crew("kraken"), 52, 16, 74, "bob"], [HAT_ONLY, 56, 53, 34, "bob"]],
    ["room", [toy("cracker"), 50, 12, 84, "sway"]],
    ["snow", [toy("basil"), 50, 8, 54, "hop"]],
    ["deep", [crew("chest"), 50, 9, 70], [toy("candycane"), 36, 40, 34, "sway"], [toy("candycane"), 62, 41, 34, "sway"]],
    ["room", [toy("biscuit"), 50, 12, 62, "bob"]],
    ["snow", [toy("candycane"), 24, 12, 38], [toy("candycane"), 52, 7, 50], [toy("candycane"), 80, 13, 36]],
    ["stage", [toy("encore"), 50, 14, 58, "bob"]],
    ["sea", [toy("pip"), 50, 22, 46, "bob"]],
    ["snow", [toy("elephant"), 50, 7, 88, "sway"]],
    ["room", [toy("barnacle"), 50, 10, 60, "sway"]],
    ["snow", [drawn(SLEIGH, 150 / 340), 50, 56, 96, "drift", "is-boarded"]],
    ["room", [toy("tree"), 50, 6, 96], [crew("frog"), 18, 5, 28, "hop"], [crew("lobster"), 82, 5, 32, "sway"]],
];

Object.assign(RoamFx.prototype, {
    /** Advent door number `day` on the wall: its foot at (x, y), `h` high.
     *  open() swings it back, with the day's scene behind it; the light
     *  from inside comes out over the wall. */
    adventDoor(day, x, y, h) {
        const w = h * 0.8;
        const d = this._track(el("rx_advent", this.under));
        place(d, x - w / 2, y - h, w, h);
        d.style.fontSize = `${h / 14}px`;
        el("rx_advent_spill", d);
        const inside = el("rx_advent_in", d);
        const [where, ...items] = SCENES()[day - 1];
        inside.style.backgroundImage = svgUrl(112, 140, PLACES[where]);
        for (const [what, cx, foot, iw, move = "", cls = ""] of items) {
            const i = el(`rx_advent_item${move ? ` is-${move}` : ""} ${cls}`, inside);
            Object.assign(i.style, { left: `${cx - iw / 2}%`, bottom: `${foot}%`, width: `${iw}%`, aspectRatio: `${1 / what.ratio}` });
            i.innerHTML = what.html;
        }
        if (where === "snow" || where === "sea") {
            for (let i = 0; i < 16; i++) {
                const f = el("rx_advent_flake", inside, "span");
                const s = rand(0.02, 0.045) * w;
                Object.assign(f.style, { left: `${rand(0, 100)}%`, width: `${s}px`, height: `${s}px`, animationDuration: `${rand(2.6, 5)}s`, animationDelay: `${-rand(0, 5)}s` });
            }
        }
        const leaf = el("rx_advent_leaf", d);
        el("rx_advent_back", leaf);
        const front = el("rx_advent_front", leaf);
        el("rx_advent_wreath", front);
        el("rx_advent_no", front).textContent = String(day);
        el("rx_advent_knob", front);
        el("rx_advent_frame", d);
        d.animate([{ transform: "scale(0) rotate(-8deg)" }, { transform: "scale(1.06) rotate(1.5deg)", offset: 0.7 }, { transform: "none" }], { duration: 520, easing: "ease-out" });
        return {
            // The knob's side, where they stand to open it.
            knob: { x: x + w * 0.36, y: y - h * 0.45 },
            open: () => d.classList.add("is-open"),
            rattle: () => leaf.animate([{ transform: "rotateY(0)" }, { transform: "rotateY(-9deg)" }, { transform: "rotateY(0)" }, { transform: "rotateY(-6deg)" }, { transform: "rotateY(0)" }], { duration: 520 }),
            close: () => { d.classList.remove("is-open"); setTimeout(() => this._live.has(d) && this._fadeOut(d, 500), 1100); },
            fade: (ms = 400) => this._live.has(d) && this._fadeOut(d, ms),
        };
    },

    /** A string of fairy lights to hang along a window's top edge. set(x, y,
     *  w, from, to) puts it at the edge's left end, `w` long, strung so far
     *  from `from` to `to` (shares of it); fade() takes it down. */
    fairyLights(k) {
        const e = this._track(el("rx_fairy", this.over));
        const COLORS = ["#ff4d5e", "#ffd23f", "#3ddc84", "#4aa8ff", "#ff7ad9"];
        let width = 0;
        const draw = (w) => {
            width = w;
            const n = Math.max(1, Math.round(w / (105 * k))), span = w / n, sag = 15 * k;
            const per = Math.max(3, Math.round(span / (21 * k)));
            let wire = "M0 2", bulbs = "";
            for (let i = 0; i < n; i++) {
                wire += ` Q${(i + 0.5) * span} ${2 + sag * 2} ${(i + 1) * span} 2`;
                for (let j = 0; j < per; j++) {
                    const u = (j + 0.5) / per, x = (i + u) * span, y = 2 + 4 * sag * u * (1 - u), c = COLORS[(i * per + j) % COLORS.length];
                    // Hung square to the wire, near enough.
                    const deg = (u - 0.5) * 26;
                    bulbs += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(0)}) scale(${k.toFixed(2)})"><g class="rx_fairy_bulb" style="animation-delay:-${((i * per + j) * 0.37 % 2.4).toFixed(2)}s"><circle cy="8" r="12" fill="${c}" opacity=".28"/><circle cy="8" r="7" fill="${c}" opacity=".3"/><path d="M-3 4 C-5 9 -3 15 0 17 C3 15 5 9 3 4 Z" fill="${c}"/><path d="M-1.4 7 C-2 9 -1.6 11 -.6 12.5" stroke="#fff" stroke-width="1.2" fill="none" stroke-linecap="round" opacity=".9"/></g><rect x="-2.6" y="0" width="5.2" height="5" rx="1" fill="#14532d"/></g>`;
                }
            }
            e.innerHTML = `<svg width="${w}" height="${60 * k}" overflow="visible"><path d="${wire}" fill="none" stroke="#14532d" stroke-width="${2 * k}"/>${bulbs}</svg>`;
        };
        return {
            set: (x, y, w, from, to) => {
                if (Math.abs(w - width) > 1) draw(w);
                Object.assign(e.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${60 * k}px` });
                // (Room above and below for the glow.)
                e.style.clipPath = `inset(-20px ${(1 - to) * 100}% -20px ${from * 100}%)`;
            },
            show: (on) => { e.style.opacity = on ? "" : "0"; },
            fade: (ms = 1200) => this._live.has(e) && this._fadeOut(e, ms),
        };
    },

    /** The lit end of the string, thrown from `from` up onto a hook at `to`
     *  (page px): there when the promise settles. */
    async tossBulb(from, to, k) {
        const e = this._track(el("rx_fairy_toss", this.over));
        place(e, from.x, from.y, 1, 1);
        e.style.scale = k;
        // Thrown just hard enough to get there: slowing all the way up.
        const frames = Array.from({ length: 13 }, (_, i) => {
            const s = i / 12;
            return { transform: `translate(${(to.x - from.x) * s}px, ${(to.y - from.y) * s * (2 - s)}px)` };
        });
        await e.animate(frames, { duration: 480, fill: "forwards" }).finished.catch(() => {});
        this._remove(e);
    },

    /** Santa, `h` high (moveTo his centre). `edge`: what's below that line
     *  (page y) isn't drawn, till free(): he's down the chimney. */
    santa(h) {
        const pit = this._track(el("rx_xmas_pit rx_roam_group", this.over));
        const a = actor(this, pit, "rx_xmas_santa", SANTA, h * SANTA_BOX.w / SANTA_BOX.h, h);
        return Object.assign(a, {
            stuckAt: (edge) => { pit.style.clipPath = edge == null ? "" : `polygon(0 -100vh, 100% -100vh, 100% ${edge}px, 0 ${edge}px)`; },
            fade: (ms) => this._live.has(pit) && this._fadeOut(pit, ms),
            remove: () => { this._live.delete(a.el); this._remove(pit); },
        });
    },

    /** The sleigh, `w` long, its reindeer in front. */
    sleigh(w) {
        return actor(this, this.over, "rx_xmas_sleigh", SLEIGH, w, w * SLEIGH_BOX.h / SLEIGH_BOX.w);
    },

    /** One of the crew in a scarf, with something to sing from. */
    caroller(kind, w) {
        const c = this.crewmate(kind, w);
        c.el.classList.add("rx_xmas_caroller");
        const svg = c.el.querySelector("svg");
        svg.innerHTML += DRESS[kind];
        return c;
    },

    /** A note of music going up from (x, y). */
    note(x, y, color) {
        const n = this._track(el("rx_xmas_note", this.over));
        n.textContent = Math.random() < 0.5 ? "♪" : "♫";
        place(n, x, y, 1, 1);
        n.style.color = color;
        const dx = rand(-24, 24);
        n.animate([{ transform: "translate(-50%, 0) scale(.4)", opacity: 0 }, { transform: `translate(calc(-50% + ${dx * 0.3}px), -22px) scale(1)`, opacity: 1, offset: 0.2 },
            { transform: `translate(calc(-50% + ${dx}px), -90px) rotate(${dx}deg)`, opacity: 0 }], { duration: 1700, easing: "ease-out", fill: "forwards" })
            .finished.then(() => this._remove(n), () => {});
    },

    /** Stardust shed behind the sleigh at (x, y). */
    stardust(x, y) {
        const s = this._track(el("rx_xmas_dust", this.over));
        const r = rand(3, 7);
        place(s, x - r / 2, y - r / 2, r, r);
        s.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${rand(-20, 20)}px, ${rand(30, 90)}px) scale(.2)`, opacity: 0 }],
            { duration: rand(900, 1600), easing: "ease-out", fill: "forwards" }).finished.then(() => this._remove(s), () => {});
    },
});
