// The Christmas toys' drawings (art.js draws the rest, in the same style,
// and hands these its brushes). The room's models of them:
// models3d_christmas.js.

import { TREE_BAUBLES, TREE_FOOT, TREE_TIERS, TREE_TIP, TIER_H, TIER_IN, tierY, treeRadius, treeSurface } from "./catalog";

/** A five-pointed star's outline. */
const starPath = (cx, cy, r, inner = 0.45) => `M${Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5, q = i % 2 ? r * inner : r;
    return `${(cx + Math.sin(a) * q).toFixed(1)} ${(cy - Math.cos(a) * q).toFixed(1)}`;
}).join(" L")} Z`;

/** The drawings by toy id, made with art.js's own helpers. */
export function christmasArt({ INK, INK_W, uid, inked, ball, svg, lampSvg, lampState, halo, steam }) {
    const bauble = (x, y, r, color, w = 1) => `<rect x="${x - r * 0.28}" y="${y - r * 1.25}" width="${r * 0.56}" height="${r * 0.4}" fill="#facc15" stroke="${INK}" stroke-width="${w * 0.7}"/>
<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${INK}" stroke-width="${w}"/>
<path d="M${x + r * 0.75} ${y - r * 0.3} A${r * 0.82} ${r * 0.82} 0 0 1 ${x - r * 0.45} ${y + r * 0.68} A${r} ${r} 0 0 0 ${x + r * 0.75} ${y - r * 0.3} Z" fill="#000" opacity=".22"/>
<ellipse cx="${x - r * 0.35}" cy="${y - r * 0.38}" rx="${r * 0.24}" ry="${r * 0.16}" transform="rotate(-35 ${x - r * 0.35} ${y - r * 0.38})" fill="#fff" opacity=".9"/>`;

    return {
        tree(o) {
            const { s, on, light } = lampState("tree", o);
            const up = o.baubles ?? 24;
            return lampSvg("tree", (F) => {
                const Y = (m) => F - m * 100;
                // The skirts from the bottom up, each over the one below: a
                // hem of drooping points.
                let skirts = "";
                for (let i = 0; i < TREE_TIERS; i++) {
                    const y0 = Y(tierY(i)), r = treeRadius(tierY(i)) * 100, top = Y(tierY(i) + TIER_H), t = r * TIER_IN;
                    const n = Math.max(3, Math.round(r / 6.5));
                    let hem = "";
                    for (let j = 0; j < n; j++) {
                        const xa = r - ((2 * r) / n) * (j + 0.5), xb = r - ((2 * r) / n) * (j + 1);
                        const sag = 4.5 * (1 - (xa / r) ** 2);
                        hem += ` L${(xa + r / n * 0.55).toFixed(1)} ${(y0 + sag + 3.5).toFixed(1)} L${xa.toFixed(1)} ${(y0 + sag - 1.5).toFixed(1)}`;
                        if (j === n - 1) hem += ` L${xb.toFixed(1)} ${(y0 + 3).toFixed(1)}`;
                    }
                    const d = `M${-t} ${top} L${t} ${top} Q${r * 0.62} ${(y0 + top) / 2 + 3} ${r} ${y0 + 3}${hem} Q${-r * 0.62} ${(y0 + top) / 2 + 3} ${-t} ${top} Z`;
                    skirts += inked(d, "#25834a", "#155c35", { w: 1.5, shadeD: `M${r * 0.15} ${top - 4} Q${r * 0.3} ${y0 - 6} ${-r * 0.5} ${y0 + 12} L${r * 1.3} ${y0 + 14} L${r * 1.3} ${top - 4} Z`,
                        hi: `M${-t * 0.7} ${top + 9} Q${-r * 0.42} ${(y0 + top) / 2 + 5} ${-r * 0.78} ${y0 - 1} Q${-r * 0.32} ${(y0 + top) / 2 + 9} ${-t * 0.7} ${top + 9} Z` });
                }
                // The string wound round it: the front half of each turn,
                // sagging a little.
                let wire = "", bulbs = "";
                const turns = 7;
                let k = 0;
                for (let i = 0; i < turns; i++) {
                    const ya = TREE_FOOT + 0.07 + ((TREE_TIP - TREE_FOOT - 0.16) * i) / turns, yb = ya + 0.09;
                    const ra = treeSurface(ya) * 100, rb = treeSurface(yb) * 100;
                    const at = (u) => ({ x: -ra + (ra + rb) * u, y: Y(ya + (yb - ya) * u) + 7 * Math.sin(Math.PI * u) });
                    const m = at(0.5);
                    wire += `M${-ra} ${Y(ya)} Q${m.x} ${m.y + 7} ${rb} ${Y(yb)} `;
                    const n = Math.max(2, Math.round(ra / 6.5));
                    for (let j = 0; j < n; j++) {
                        const p = at((j + 0.5) / n), c = s.bulbs[k % s.bulbs.length];
                        bulbs += on
                            ? `<g class="rx_twinkle" style="animation-delay:-${((k * 0.73) % 3.6).toFixed(2)}s"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.4" fill="${c}" opacity=".38"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.9" fill="${c}"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r=".8" fill="#fff"/></g>`
                            : `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.6" fill="#64748b" stroke="${INK}" stroke-width=".5"/>`;
                        k++;
                    }
                }
                const balls = TREE_BAUBLES.slice(0, up).map((b) => bauble(Math.sin(b.a) * treeRadius(b.y) * 97, Y(b.y) + 4.5, 3.8, b.color, 0.9)).join("");
                const parcel = (x, w, h, c, r) => `${inked(`M${x - w / 2} ${F - h} H${x + w / 2} V${F} H${x - w / 2} Z`, c[0], c[1], { w: 1.4, shadeD: `M${x + w * 0.2} ${F - h} H${x + w} V${F} H${x + w * 0.2} Z` })}
<path d="M${x} ${F - h} V${F} M${x - w / 2} ${F - h * 0.5} H${x + w / 2}" stroke="${r}" stroke-width="2.4"/>
<path d="M${x} ${F - h} c-8 -8 -10 2 0 0 c10 2 8 -8 0 0" fill="${r}" stroke="${INK}" stroke-width=".9"/>`;
                const tipY = Y(TREE_TIP + 0.1);
                return `${on ? halo(0, Y(0.85), 92, light, 0.5) : ""}
<path d="M-4 ${Y(0.2)} L-3 ${Y(0.5)} H3 L4 ${Y(0.2)} Z" fill="#6b4423" stroke="${INK}" stroke-width="1.4"/>
${inked(`M-17 ${Y(0.22)} H17 L13 ${F} H-13 Z`, "#c81e3a", "#8f1230", { w: 1.8, shadeD: `M5 ${Y(0.24)} H22 V${F + 2} H2 Z` })}
${inked(`M-18.5 ${Y(0.24)} H18.5 V${Y(0.19)} H-18.5 Z`, "#f5c542", "#c28b12", { w: 1.5 })}
${skirts}<path d="${wire}" fill="none" stroke="#0f3d24" stroke-width=".9"/>${balls}${bulbs}
${parcel(-31, 19, 13, ["#2563eb", "#1e40af"], "#f8fafc")}${parcel(29, 15, 16, ["#16a34a", "#15803d"], "#f5c542")}
${on ? halo(0, tipY, 22, "#ffe08a", 0.85) : ""}${inked(starPath(0, tipY, 10.5), on ? "#ffe27a" : "#eab308", on ? "#f5b91f" : "#a16207", { w: 1.6, shadeD: `M0 ${tipY - 14} H16 V${tipY + 14} H0 Z` })}`;
            });
        },

        // (13 x 15 cm: a millimetre and a third a unit.)
        snowglobe() {
            const g = uid(), c = uid();
            const flakes = [[-24, -20], [-10, -32], [6, -18], [20, -30], [28, -10], [-30, -4], [14, -2], [-14, -8], [0, -40], [-4, 6], [24, 8], [-22, 10]]
                .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.5 + (i % 3) * 0.45}" style="animation-delay:-${(i * 0.37).toFixed(2)}s"/>`).join("");
            const sail = (x, y, w, h) => `<path d="M${x} ${y} h${w} q${w * 0.32} ${h / 2} 0 ${h} h${-w} q${w * 0.22} ${-h / 2} 0 ${-h} Z" fill="#fdf6e3" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>`;
            return svg("-50 -57.7 100 115.4", `<defs><radialGradient id="${g}" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#eaf6ff"/><stop offset=".65" stop-color="#a8d4f2"/><stop offset="1" stop-color="#6fa9d8"/></radialGradient><clipPath id="${c}"><circle cy="-13" r="39"/></clipPath></defs>
${inked("M-30 24 H30 L36 41 C38 44 38 50 34 51 H-34 C-38 50 -38 44 -36 41 Z", "#8b5128", "#5b3114", { hi: "M-28 28 L-32 41 H-26 L-23 28 Z", shadeD: "M10 20 H50 V60 H4 Z" })}
<rect x="-12" y="33" width="24" height="9" rx="2" fill="#f5c542" stroke="${INK}" stroke-width="1.6"/><path d="M-7 37.5 H7" stroke="#a16207" stroke-width="1.4"/>
<circle cy="-13" r="39" fill="url(#${g})"/>
<g clip-path="url(#${c})"><path d="M-45 8 Q-32 3 -20 8 T5 8 T30 8 T55 8 V40 H-45 Z" fill="#3b8fd0"/>
<g class="rx_globe_ship"><path d="M-9 4 V-30 M8 4 V-24" stroke="#4a2c14" stroke-width="1.8"/>
${sail(-8, -17, 11, 13)}${sail(-8, -28, 8, 9)}${sail(9, -12, 9, 11)}${sail(9, -22, 6.5, 8)}
<path d="M-9 -31 l9 2.4 l-9 2.4 Z" fill="#b91c1c" stroke="${INK}" stroke-width=".8"/>
${inked("M-23 0 L22 0 L24 -6 L29 -6 L25 8 C22 15 -12 16 -18 9 Z", "#7a4520", "#4a2810", { w: 1.7 })}<path d="M-20 3.5 H24" stroke="#f5c542" stroke-width="1.4"/></g>
<path d="M-45 13 Q-34 8 -22 13 T3 13 T28 13 T53 13 V40 H-45 Z" fill="#2a74b8"/>
<path d="M-45 24 Q-20 16 0 22 T45 20 V40 H-45 Z" fill="#fff"/><g class="rx_globe_flakes" fill="#fff">${flakes}</g></g>
<circle cy="-13" r="39" fill="none" stroke="${INK}" stroke-width="${INK_W}"/>
<path d="M-28 -23 C-26 -37 -14 -45 -2 -45 C-14 -41 -22 -34 -24 -21 Z" fill="#fff" opacity=".85"/><circle cx="-26" cy="-13" r="2.4" fill="#fff" opacity=".85"/>
${inked("M-32 20 H32 V27 H-32 Z", "#f5c542", "#c28b12", { w: 2.2 })}`);
        },

        // (26 x 30 cm: 2.6 mm a unit; the box's foot at the sphere's.)
        present() {
            const dots = [[-28, 8], [-20, 28], [-32, 40], [20, 8], [30, 26], [20, 42]].map(([x, y], i) => (i % 2 ? `<circle cx="${x}" cy="${y}" r="2.4" fill="#fff1f2"/>`
                : `<path d="M${x - 5} ${y} h10 M${x - 2.5} ${y - 4.3} l5 8.6 M${x + 2.5} ${y - 4.3} l-5 8.6" stroke="#fff1f2" stroke-width="1.7" stroke-linecap="round"/>`)).join("");
            return svg("-50 -57.7 100 115.4", `
${inked("M-38 -4 H38 V56 H-38 Z", "#d42343", "#9f1239", { shadeD: "M14 -10 H60 V70 H14 Z", extra: dots })}
<path d="M-8 -3 V55 H8 V-3 Z" fill="#f5c542" stroke="${INK}" stroke-width="1.8"/>
<path class="rx_toy_glow" d="M-36 -5 H36 V2 H-36 Z" fill="#fde047"/>
<g class="rx_gift_lid">${inked("M-43 -21 H43 V-3 H-43 Z", "#e11d48", "#a5123a", { shadeD: "M16 -30 H60 V10 H16 Z", hi: "M-39 -18 H-14 V-15 H-39 Z" })}
<path d="M-8.5 -20 H8.5 V-4 H-8.5 Z" fill="#f5c542" stroke="${INK}" stroke-width="1.8"/>
${inked("M-2 -22 C-10 -46 -34 -50 -34 -36 C-34 -26 -16 -22 -2 -22 Z", "#f7cf57", "#c99316", { w: 2.4, extra: "<path d=\"M-8 -25 C-13 -37 -26 -41 -27 -35 C-27 -30 -16 -26 -8 -25 Z\" fill=\"#a16207\"/>" })}
${inked("M2 -22 C10 -46 34 -50 34 -36 C34 -26 16 -22 2 -22 Z", "#f7cf57", "#c99316", { w: 2.4, extra: "<path d=\"M8 -25 C13 -37 26 -41 27 -35 C27 -30 16 -26 8 -25 Z\" fill=\"#a16207\"/>" })}
${ball(0, -24, 6.5, "#f7cf57", "#c99316")}</g>`);
        },

        // Lying flat (32 cm across: 3.2 mm a unit).
        cracker() {
            const frill = (s) => {
                const pts = [[27, -3], [33, -7], [44, -8.5], [41.5, -5.5], [46.5, -4], [42.5, -1.5], [47, 1], [42.5, 3], [45, 6.5], [40.5, 6], [41, 8.5], [33, 7], [27, 3]];
                return inked(`M${pts.map(([x, y]) => `${s * x} ${y}`).join(" L")} Z`, "#d42343", "#9f1239", { w: 1.7, shadeD: "M-60 2 H60 V20 H-60 Z" });
            };
            const stars = [-9.5, 0, 9.5].map((x, i) => `<path d="${starPath(x, i % 2 ? 2.4 : -2, 3)}" fill="#f5c542"/>`).join("");
            return svg("-50 -50 100 100", `${frill(-1)}${frill(1)}
${inked("M-18 -8 L-26 -3 V3 L-18 8 H18 L26 3 V-3 L18 -8 Z", "#d42343", "#9f1239", { w: 1.9, shadeD: "M-60 3 H60 V30 H-60 Z", hi: "M-15 -6 H12 V-4.4 H-15 Z", extra: stars })}
<path d="M-17 -8 V8 M17 -8 V8" stroke="${INK}" stroke-width="4.2"/><path d="M-17 -7 V7 M17 -7 V7" stroke="#f5c542" stroke-width="2.4"/>
<path d="M-26.5 -3.4 V3.4 M26.5 -3.4 V3.4" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/><path d="M-26.5 -3 V3 M26.5 -3 V3" stroke="#f5c542" stroke-width="1.8" stroke-linecap="round"/>`);
        },

        gingerbread() {
            const body = "M0 -48 C13 -48 21 -39 21 -29 C21 -22 18 -17 14 -14 C22 -14 31 -18 37 -20 C44 -22 48 -13 42 -9 C35 -5 27 -2 19 0 C19 8 22 16 25 25 C29 36 28 46 19 47 C11 48 8 41 5 33 C3 28 1 24 0 24 C-1 24 -3 28 -5 33 C-8 41 -11 48 -19 47 C-28 46 -29 36 -25 25 C-22 16 -19 8 -19 0 C-27 -2 -35 -5 -42 -9 C-48 -13 -44 -22 -37 -20 C-31 -18 -22 -14 -14 -14 C-18 -17 -21 -22 -21 -29 C-21 -39 -13 -48 0 -48 Z";
            const ice = (d) => `<path d="${d}" fill="none" stroke="#fffaf0" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
            return svg("-50 -50 100 100", `${inked(body, "#c98044", "#99582a", { shadeD: "M10 -50 C18 -20 6 0 14 30 L16 60 H60 V-60 H10 Z", hi: "M-15 -36 C-12 -44 -4 -46 4 -45 C-4 -42 -10 -38 -12 -31 Z" })}
<circle cx="-7.5" cy="-31" r="2.7" fill="${INK}"/><circle cx="7.5" cy="-31" r="2.7" fill="${INK}"/><circle cx="-8.3" cy="-32" r=".9" fill="#fff"/><circle cx="6.7" cy="-32" r=".9" fill="#fff"/>
<ellipse cx="-13.5" cy="-25" rx="3" ry="2" fill="#f9a8d4"/><ellipse cx="13.5" cy="-25" rx="3" ry="2" fill="#f9a8d4"/>
${ice("M-7 -23.5 Q0 -17 7 -23.5")}${ice("M-36 -18.5 l2.4 4 l-3.6 2.6 l2.2 4")}${ice("M36 -18.5 l-2.4 4 l3.6 2.6 l-2.2 4")}
${ice("M-27 37 l4 -3 l3.4 3.4 l4 -3.4 l3.4 3")}${ice("M27 37 l-4 -3 l-3.4 3.4 l-4 -3.4 l-3.4 3")}
${["#ef4444", "#22c55e", "#facc15"].map((c, i) => `<circle cy="${-7 + i * 9.5}" r="3.4" fill="${c}" stroke="${INK}" stroke-width="1.3"/><circle cx="-1" cy="${-8 + i * 9.5}" r=".9" fill="#fff"/>`).join("")}`);
        },

        candycane() {
            const c = uid(), d = "M-12 44 V-16 C-12 -38 18 -38 18 -16 V-10";
            const stripes = Array.from({ length: 11 }, (_, i) => `<path d="M-60 ${-62 + i * 13} L60 ${-22 + i * 13} v5.6 L-60 ${-56.4 + i * 13} Z" fill="#dc2626"/>`).join("");
            // (Its own outline as a mask for the stripes.)
            return svg("-50 -50 100 100", `<defs><mask id="${c}"><path d="${d}" fill="none" stroke="#fff" stroke-width="10.5" stroke-linecap="round"/></mask></defs>
<path d="${d}" fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fffaf5" stroke-width="10.5" stroke-linecap="round"/>
<g mask="url(#${c})">${stripes}</g>
<path d="M-15 38 V-16 C-15 -26 -9 -32 -2 -34" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".75"/>
${inked("M-12 6 C-26 -6 -36 2 -30 10 C-26 16 -18 12 -12 6 Z", "#22a04f", "#157038", { w: 2 })}${inked("M-12 6 C2 -6 12 2 6 10 C2 16 -6 12 -12 6 Z", "#22a04f", "#157038", { w: 2 })}
${ball(-12, 6, 5, "#facc15", "#ca8a04")}`);
        },

        mincepie() {
            return svg("-50 -50 100 100", `${inked("M-45 2 L-33 36 C-32 40 32 40 33 36 L45 2 Z", "#d5dde8", "#94a3b8", { extra: Array.from({ length: 13 }, (_, i) => `<path d="M${-42 + i * 7} 0 L${-31 + i * 5.2} 42" stroke="#94a3b8" stroke-width="1.4"/>`).join("") })}
${inked("M-47 4 C-50 -4 -44 -9 -38 -8 C-34 -26 34 -26 38 -8 C44 -9 50 -4 47 4 C44 11 38 8 34 11 C29 15 24 9 18 12 C12 16 6 10 0 13 C-6 16 -12 10 -18 12 C-24 15 -29 9 -34 11 C-38 8 -44 11 -47 4 Z", "#e6ab5e", "#bd7a31", { hi: "M-34 -8 C-28 -18 -8 -20 4 -20 C-10 -16 -24 -14 -30 -6 Z", shadeD: "M-60 6 C-10 14 30 8 40 -20 L60 -20 V40 H-60 Z" })}
${inked("M0 -19 L5 -11.5 L18 -11 L8 -6.5 L11 0.5 L0 -3.4 L-11 0.5 L-8 -6.5 L-18 -11 L-5 -11.5 Z", "#f3c581", "#cf8f43", { w: 1.8 })}
<g fill="#fff">${[[-30, -4], [-22, -12], [-12, -14], [14, -15], [24, -10], [30, -2], [20, 1], [-20, 2], [2, -9], [-4, -6], [6, -5], [0, 5], [-9, 6], [12, 6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3"/>`).join("")}</g>`);
        },

        cocoa() {
            const mug = "M-32 -22 H22 V32 C22 40 16 44 8 44 H-18 C-26 44 -32 40 -32 32 Z";
            const puffs = [[-24, -25, "#fff7f3"], [-13, -29, "#fbcfe0"], [-3, -26, "#fff7f3"], [8, -30, "#fff7f3"], [16, -25, "#fbcfe0"]]
                .map(([x, y, c], i) => `<rect x="${x - 5}" y="${y - 4}" width="10" height="8.5" rx="3" transform="rotate(${[-14, 10, -4, 16, -10][i]} ${x} ${y})" fill="${c}" stroke="${INK}" stroke-width="1.5"/>`).join("");
            return svg("-50 -50 100 100", `${steam([-16, -4, 9], -37)}
<path d="M20 -10 C42 -12 42 26 20 24" fill="none" stroke="${INK}" stroke-width="10"/><path d="M20 -10 C42 -12 42 26 20 24" fill="none" stroke="#d42343" stroke-width="5"/>
<path d="M-32 -22 C-26 -28 16 -28 22 -22 C16 -17 -26 -17 -32 -22 Z" fill="#6b3d1e" stroke="${INK}" stroke-width="2.4"/>${puffs}
${inked(mug, "#d42343", "#9f1239", { hi: "M-26 -16 V26 C-24 32 -22 34 -18 36 C-24 28 -26 12 -26 -16 Z", shadeD: "M4 -40 L40 -40 L40 60 L4 60 Z",
                extra: `<path d="M-34 4 H24 V22 H-34 Z" fill="#fffaf0"/><path d="M-26 13 h9 M-23.7 9 l4.5 8 M-19.3 9 l-4.5 8 M-9.5 13 h9 M-7.2 9 l4.5 8 M-2.8 9 l-4.5 8 M7 13 h9 M9.3 9 l4.5 8 M13.7 9 l-4.5 8" stroke="#d42343" stroke-width="1.5" stroke-linecap="round"/>` })}`);
        },

        bauble({ tint } = {}) {
            return svg("-50 -50 100 100", bauble(0, 6, 38, tint || "#dc2626", 4));
        },
    };
}
