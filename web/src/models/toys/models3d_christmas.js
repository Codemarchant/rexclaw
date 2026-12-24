// The Christmas toys' models for the room view (models3d.js builds the rest,
// and calls these): the tree, the snow globe, the present, the cracker, the
// gingerbread person, the treats. Same rules as there: real size, the origin
// at the centre of mass, `parts` for what the stage moves. Sizes by eye.

import { SNOW_S, TREE_BAUBLES, TREE_FOOT, TREE_TIERS, TREE_TIP, TIER_H, TIER_IN, tierY, treeRadius, treeSurface } from "./catalog";

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** A glass bauble on its cap, hanging from (0, 0, 0). */
function bauble(THREE, r, color) {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshPhongMaterial({
        color, shininess: 90, specular: "#ffffff", emissive: color, emissiveIntensity: 0.14,
    }));
    glass.position.y = -r - 0.006;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.28, r * 0.3, 10), new THREE.MeshPhongMaterial({ color: "#facc15", shininess: 60 }));
    cap.position.y = -0.007;
    g.add(glass, cap);
    return g;
}

/** A five-pointed star, `r` across from the middle, `d` deep. */
function starGeometry(THREE, r, d, inner = 0.45) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * inner : r;
        if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q); else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: d * 0.8, bevelSize: r * 0.06, bevelSegments: 1 });
    geo.translate(0, 0, -d / 2);
    return geo;
}

// ── the tree ──────────────────────────────────────────────────────────────

const BULBS = 84;
const TURNS = 6.5;

/** One skirt of branches: a cone whose hem comes to points, the tips
 *  drooping, darker up under the next one. */
function skirtGeometry(THREE, i) {
    const y = tierY(i), r = treeRadius(y), n = Math.round(16 + r * 26);
    const pos = [], col = [], idx = [];
    const dark = new THREE.Color("#0c3b24"), mid = new THREE.Color("#1b6b3a"), tip = new THREE.Color("#3f9a55");
    const rows = 4, cols = n * 2;
    for (let j = 0; j <= rows; j++) {
        const k = j / rows;                     // 0 at the top, 1 at the hem
        for (let c = 0; c <= cols; c++) {
            const a = ((c % cols) / cols) * Math.PI * 2 + i * 0.7;
            const point = c % 2 ? 0 : 1, wild = 0.05 * Math.sin(a * 5 + i * 2.1) + 0.03 * Math.sin(a * 11 + i);
            const q = r * (TIER_IN + (1 - TIER_IN) * k) * (1 + k * (point ? 0.06 + wild : -0.13));
            pos.push(Math.sin(a) * q, y + TIER_H * (1 - k) - k * k * (point ? 0.05 : -0.012), Math.cos(a) * q);
            const shade = k < 0.6 ? dark.clone().lerp(mid, k / 0.6) : mid.clone().lerp(tip, ((k - 0.6) / 0.4) * (point ? 1 : 0.35));
            col.push(shade.r, shade.g, shade.b);
        }
    }
    const w = cols + 1;
    for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) {
        const a = j * w + c;
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
}

export function buildTree(THREE, g, parts, { toon, basic, softDot, floor }) {
    // Built from the floor up, then set down on it.
    const t = new THREE.Group();
    t.position.y = floor;
    g.add(t);
    const put = (geo, mat, x = 0, y = 0, z = 0, into = t) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        into.add(m);
        return m;
    };
    // A red bucket with a gold band, soil, a trunk.
    put(new THREE.CylinderGeometry(0.165, 0.125, 0.22, 28), toon("#b91c1c"), 0, 0.11, 0);
    put(new THREE.TorusGeometry(0.166, 0.012, 8, 32), toon("#f5c542"), 0, 0.22, 0).rotation.x = Math.PI / 2;
    put(new THREE.CylinderGeometry(0.152, 0.152, 0.008, 24), toon("#3f2a1a"), 0, 0.217, 0);
    put(new THREE.CylinderGeometry(0.03, 0.042, 0.4, 10), toon("#6b4423"), 0, 0.36, 0);
    const green = toon("#ffffff", { vertexColors: true, side: THREE.DoubleSide });
    for (let i = 0; i < TREE_TIERS; i++) put(skirtGeometry(THREE, i), green);
    // The leader, up into the star.
    put(new THREE.ConeGeometry(0.03, 0.16, 8), toon("#2b7d45"), 0, TREE_TIP - 0.03, 0);

    // The star.
    const star = put(starGeometry(THREE, 0.1, 0.022), new THREE.MeshPhongMaterial({ color: "#facc15", shininess: 70, emissive: "#fbbf24", emissiveIntensity: 0.1 }), 0, TREE_TIP + 0.1, 0);
    const dot = softDot(THREE);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: "#ffdf80", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
    halo.position.set(0, TREE_TIP + 0.1, 0.03);
    halo.scale.setScalar(0.5);
    t.add(halo);

    // The lights: one string wound up it, its bulbs in the shade's colours.
    const at = Array.from({ length: BULBS }, (_, i) => {
        // Evenly along the string: fewer to a turn as the tree narrows.
        const k = 1 - Math.sqrt(1 - (i + 0.5) / BULBS), a = k * TURNS * Math.PI * 2;
        const y = TREE_FOOT + 0.05 + (TREE_TIP - TREE_FOOT - 0.12) * k, r = treeSurface(y) + 0.012;
        return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    });
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at), BULBS * 4, 0.0025, 4, false), toon("#123524"));
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 8, 6), basic("#ffffff"), BULBS);
    const m4 = new THREE.Matrix4();
    at.forEach((p, i) => { bulbs.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)); bulbs.setColorAt(i, new THREE.Color("#ffffff")); });
    bulbs.userData.clear = true;
    t.add(bulbs);
    const geo = new THREE.BufferGeometry().setFromPoints(at.map((p) => p.clone().multiply(new THREE.Vector3(1.03, 1, 1.03))));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(BULBS * 3), 3));
    const glow = new THREE.Points(geo, new THREE.PointsMaterial({
        size: 0.2, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75, toneMapped: false,
    }));
    t.add(glow);

    // The baubles, a day's at a time (parts.trim).
    const balls = TREE_BAUBLES.map((b) => {
        const r = treeRadius(b.y + 0.02);
        const m = bauble(THREE, 0.036, b.color);
        m.position.set(Math.sin(b.a) * r, b.y, Math.cos(b.a) * r);
        t.add(m);
        return m;
    });
    parts.trim = (n) => balls.forEach((m, i) => { m.visible = i < n; });

    // Two little parcels at its foot.
    for (const [x, z, w, h, turn, paper, tie] of [[-0.27, 0.14, 0.17, 0.12, 0.4, "#2563eb", "#f8fafc"], [0.26, 0.2, 0.14, 0.15, -0.5, "#16a34a", "#f5c542"]]) {
        const p = new THREE.Group();
        p.position.set(x, 0, z);
        p.rotation.y = turn;
        t.add(p);
        put(new THREE.BoxGeometry(w, h, w), toon(paper), 0, h / 2, 0, p);
        put(new THREE.BoxGeometry(w * 0.16, h + 0.004, w + 0.004), toon(tie), 0, h / 2, 0, p);
        put(new THREE.BoxGeometry(w + 0.004, h + 0.004, w * 0.16), toon(tie), 0, h / 2, 0, p);
        for (const s of [-1, 1]) {
            const loop = put(new THREE.TorusGeometry(w * 0.14, w * 0.035, 6, 14), toon(tie), s * w * 0.13, h + w * 0.1, 0, p);
            loop.rotation.set(0, 0.5 * s, 0.5 * s);
        }
    }

    let colors = [];
    const c = new THREE.Color(), off = new THREE.Color("#4b5563");
    parts.tree = ({ on, shade }) => {
        colors = shade.bulbs.map((b) => new THREE.Color(b));
        glow.visible = halo.visible = on;
        star.material.emissiveIntensity = on ? 0.9 : 0.1;
        if (!on) { for (let i = 0; i < BULBS; i++) bulbs.setColorAt(i, off); bulbs.instanceColor.needsUpdate = true; }
    };
    parts.tick = (dt, time, on) => {
        if (!on || !colors.length) return;
        const gc = geo.attributes.color;
        for (let i = 0; i < BULBS; i++) {
            // Each its own slow breath, and now and then a sparkle.
            const k = 0.62 + 0.38 * Math.sin(time * 1.9 + i * 2.4) + 0.9 * Math.max(0, Math.sin(time * 0.9 + i * 5.3) - 0.96) * 25;
            c.copy(colors[i % colors.length]);
            bulbs.setColorAt(i, c.lerp(off, 0.35 * (1 - Math.min(1, k))));
            c.copy(colors[i % colors.length]).multiplyScalar(Math.max(0.15, k));
            gc.setXYZ(i, c.r, c.g, c.b);
        }
        bulbs.instanceColor.needsUpdate = gc.needsUpdate = true;
        halo.material.opacity = 0.65 + 0.15 * Math.sin(time * 1.6);
    };
}

// ── the rest ──────────────────────────────────────────────────────────────

const PAPERS = [["#c81e3a", "#fff1f2"], ["#1d6b45", "#fef9c3"], ["#1e40af", "#dbeafe"]];
const FLURRY = 90;

export function buildChristmas(THREE, def, r, g, parts, { add, toon, basic, canvasTex }, tint) {
    const floor = -r;
    switch (def.id) {
        case "bauble": {
            const b = bauble(THREE, r, tint || "#dc2626");
            b.position.y = r + 0.006;
            g.add(b);
            break;
        }
        case "snowglobe": {
            const R = 0.05, cy = floor + 0.03 + 0.042;
            const V = (x, y) => new THREE.Vector2(x, floor + y);
            add(new THREE.LatheGeometry([V(0.0001, 0), V(0.05, 0), V(0.052, 0.006), V(0.047, 0.012), V(0.044, 0.026), V(0.038, 0.033), V(0.0001, 0.033)], 36), toon("#7a4520"));
            add(new THREE.TorusGeometry(0.0385, 0.003, 8, 36), toon("#f5c542"), 0, floor + 0.033, 0).rotation.x = Math.PI / 2;
            const plate = add(new THREE.BoxGeometry(0.03, 0.009, 0.002), toon("#f5c542"), 0, floor + 0.018, 0.046);
            plate.rotation.x = -0.12;
            // In it: the Rexmaw, on a swell of blue with snow along it.
            const inside = new THREE.Group();
            inside.position.y = cy;
            g.add(inside);
            const put = (geo, mat, x = 0, y = 0, z = 0, into = inside) => {
                const m = new THREE.Mesh(geo, mat);
                m.position.set(x, y, z);
                into.add(m);
                return m;
            };
            put(new THREE.SphereGeometry(R * 0.955, 28, 10, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), toon("#2f7fc0"));
            const sea = put(new THREE.CylinderGeometry(R * 0.88, R * 0.88, 0.0015, 28), toon("#5bb0e6"), 0, -R * 0.36, 0);
            sea.receiveShadow = true;
            const ship = new THREE.Group();
            ship.position.y = -R * 0.36;
            inside.add(ship);
            const hull = put(new THREE.SphereGeometry(0.02, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), toon("#6b3a1a", { side: THREE.DoubleSide }), 0, 0.009, 0, ship);
            hull.scale.set(1.25, 0.8, 0.5);
            const deck = put(new THREE.CylinderGeometry(0.0198, 0.0198, 0.0012, 18), toon("#c98a4a"), 0, 0.0085, 0, ship);
            deck.scale.set(1.24, 1, 0.5);
            put(new THREE.BoxGeometry(0.011, 0.007, 0.015), toon("#7a4520"), 0.017, 0.012, 0, ship);
            const cloth = toon("#fdf6e3", { side: THREE.DoubleSide }), red = toon("#b91c1c", { side: THREE.DoubleSide });
            for (const [x, h] of [[-0.01, 0.036], [0.006, 0.043]]) {
                put(new THREE.CylinderGeometry(0.0008, 0.001, h, 6), toon("#4a2c14"), x, 0.008 + h / 2, 0, ship);
                for (const [y, w, tall] of [[0.4, 0.021, 0.013], [0.76, 0.015, 0.01]]) {
                    // A square sail across the ship, bellied out ahead of
                    // the mast (a slice of a cylinder lying along Z).
                    const cut = new THREE.CylinderGeometry(tall * 0.9, tall * 0.9, w, 8, 1, true, -0.65, 1.3);
                    cut.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
                    put(cut, cloth, x + 0.005 - tall * 0.9, 0.008 + h * y, 0, ship);
                }
                put(new THREE.PlaneGeometry(0.008, 0.004), red, x + 0.004, 0.0095 + h, 0, ship);
            }
            // The snow in it: a flurry when it's shaken, a drift on the
            // bottom when it isn't.
            const pts = new Float32Array(FLURRY * 3);
            const flakes = Array.from({ length: FLURRY }, () => {
                const a = rand(0, 6.283), q = R * 0.85 * Math.sqrt(Math.random());
                return { a, q, rest: -R * 0.35 + rand(0, 0.0015), y: -R * 0.35, w: rand(0.8, 2.2) * (Math.random() < 0.5 ? 1 : -1), fall: rand(0.006, 0.012) };
            });
            const fg = new THREE.BufferGeometry();
            fg.setAttribute("position", new THREE.BufferAttribute(pts, 3));
            const round = canvasTex(THREE, 32, 32, (c) => { c.fillStyle = "#fff"; c.beginPath(); c.arc(16, 16, 15, 0, 7); c.fill(); });
            const snow = new THREE.Points(fg, new THREE.PointsMaterial({ color: "#ffffff", size: 0.0034, map: round, alphaTest: 0.5, toneMapped: false }));
            snow.frustumCulled = false;
            inside.add(snow);
            const glass = add(new THREE.SphereGeometry(R, 36, 24), new THREE.MeshPhysicalMaterial({
                color: "#e0f2fe", transparent: true, opacity: 0.2, roughness: 0.04, clearcoat: 1, depthWrite: false,
            }), 0, cy, 0);
            glass.userData.clear = true;
            glass.renderOrder = 2;
            // A window's glint on the glass.
            const glint = add(new THREE.SphereGeometry(R * 1.01, 12, 8, Math.PI * 1.22, 0.42, 0.75, 0.5), basic("#ffffff", { transparent: true, opacity: 0.55, depthWrite: false }), 0, cy, 0);
            glint.userData.clear = true;
            parts.flurry = (dt, since) => {
                const stir = since < SNOW_S ? Math.exp(-since / 5) : 0;
                ship.rotation.z = 0.07 * Math.sin(since * 2.1) * (0.3 + stir);
                ship.rotation.x = 0.22 * stir * Math.sin(since * 6);
                flakes.forEach((f, i) => {
                    if (since < 1.2) f.y += (rand(-0.8, 0.85) * R - f.y) * Math.min(1, dt * 7);
                    else if (since < SNOW_S && f.y <= f.rest) f.y = R * 0.8;
                    f.y = Math.max(f.rest, f.y - f.fall * dt * (since < 1.2 ? 0 : 1));
                    f.a += f.w * dt * (f.y > f.rest ? 0.25 + stir * 2.5 : 0);
                    // Inside the glass wherever it is.
                    const q = Math.min(f.q, Math.sqrt(Math.max(0, R * R * 0.86 - f.y * f.y)));
                    pts[i * 3] = Math.cos(f.a) * q;
                    pts[i * 3 + 1] = f.y;
                    pts[i * 3 + 2] = Math.sin(f.a) * q;
                });
                fg.attributes.position.needsUpdate = true;
            };
            parts.flurry(0, 99);
            break;
        }
        case "present": {
            const W = 0.2, H = 0.15, LID = 0.035;
            const [paper, ink] = pick(PAPERS);
            const tex = canvasTex(THREE, 256, 256, (c, w, h) => {
                c.fillStyle = paper;
                c.fillRect(0, 0, w, h);
                c.fillStyle = c.strokeStyle = ink;
                c.lineCap = "round";
                for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
                    const cx = (x + (y % 2 ? 0.75 : 0.25)) * (w / 5), cy = (y + 0.5) * (h / 5);
                    if ((x + y) % 2) { c.beginPath(); c.arc(cx, cy, 5, 0, 7); c.fill(); continue; }
                    // A snowflake.
                    c.lineWidth = 3;
                    for (let k = 0; k < 3; k++) {
                        const a = (k * Math.PI) / 3 + 0.2, dx = Math.cos(a) * 13, dy = Math.sin(a) * 13;
                        c.beginPath(); c.moveTo(cx - dx, cy - dy); c.lineTo(cx + dx, cy + dy); c.stroke();
                    }
                }
            });
            const wrap = toon("#ffffff", { map: tex }), ribbon = toon("#f5c542");
            add(new THREE.BoxGeometry(W, H, W), wrap, 0, floor + H / 2, 0);
            add(new THREE.BoxGeometry(0.03, H + 0.002, W + 0.004), ribbon, 0, floor + H / 2, 0);
            add(new THREE.BoxGeometry(W + 0.004, H + 0.002, 0.03), ribbon, 0, floor + H / 2, 0);
            // Dark inside, seen once the lid's off.
            add(new THREE.PlaneGeometry(W * 0.94, W * 0.94), toon("#3b1220"), 0, floor + H + 0.0015, 0).rotation.x = -Math.PI / 2;
            const lid = new THREE.Group();
            lid.position.y = floor + H;
            g.add(lid);
            const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); lid.add(m); return m; };
            put(new THREE.BoxGeometry(W + 0.014, LID, W + 0.014), wrap, 0, LID / 2, 0);
            put(new THREE.BoxGeometry(0.03, LID + 0.004, W + 0.018), ribbon, 0, LID / 2, 0);
            put(new THREE.BoxGeometry(W + 0.018, LID + 0.004, 0.03), ribbon, 0, LID / 2, 0);
            // The bow: loops round a knot, two tails.
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + 0.3;
                const loop = put(new THREE.TorusGeometry(0.021, 0.007, 6, 16), ribbon, Math.cos(a) * 0.024, LID + 0.022, Math.sin(a) * 0.024);
                loop.scale.set(1.25, 0.8, 1);
                loop.rotation.set(0, -a, 0.55);
            }
            put(new THREE.SphereGeometry(0.013, 12, 8), ribbon, 0, LID + 0.026, 0);
            // Opened: the lid goes up, over and away, and shrinks out.
            let fly = null;
            parts.open = () => { fly = { v: new THREE.Vector3(rand(-0.6, 0.6), 2.6, rand(-0.7, -0.3)), t: 0 }; };
            parts.tick = (dt) => {
                if (!fly || !lid.visible) return;
                fly.t += dt;
                fly.v.y -= 9.8 * dt;
                lid.position.addScaledVector(fly.v, dt);
                if (lid.position.y < floor + LID && fly.v.y < 0) { lid.position.y = floor + LID; fly.v.set(fly.v.x * 0.4, -fly.v.y * 0.2, fly.v.z * 0.4); }
                lid.rotation.x -= dt * 5 * Math.exp(-fly.t * 2);
                lid.rotation.z += dt * 3 * Math.exp(-fly.t * 2);
                lid.scale.setScalar(Math.max(0, Math.min(1, (3 - fly.t) * 3)));
                lid.visible = fly.t < 3;
            };
            break;
        }
        case "cracker": {
            // Lying along X, a barrel between two twists, frilled ends.
            const tex = canvasTex(THREE, 256, 64, (c, w, h) => {
                c.fillStyle = "#c81e3a";
                c.fillRect(0, 0, w, h);
                c.fillStyle = "#f5c542";
                for (let i = 0; i < 9; i++) {
                    c.save();
                    c.translate((i + 0.5) * (w / 9), i % 2 ? h * 0.3 : h * 0.72);
                    c.beginPath();
                    for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5, q = k % 2 ? 4 : 9; c.lineTo(Math.sin(a) * q, -Math.cos(a) * q); }
                    c.fill();
                    c.restore();
                }
            });
            const lay = (m) => { m.rotation.z = Math.PI / 2; return m; };
            const paper = toon("#ffffff", { map: tex }), red = toon("#c81e3a", { side: THREE.DoubleSide }), gold = toon("#f5c542", { side: THREE.DoubleSide });
            const y = floor + 0.026;
            const barrel = lay(add(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 24), paper, 0, y, 0));
            barrel.rotation.x = 0.4;
            for (const s of [-1, 1]) {
                lay(add(new THREE.CylinderGeometry(0.0246, 0.0246, 0.008, 24), gold, s * 0.054, y, 0));
                // (Laid down, a cylinder's top points to -X.)
                lay(add(new THREE.CylinderGeometry(s > 0 ? 0.009 : 0.024, s > 0 ? 0.024 : 0.009, 0.02, 18, 1, true), red, s * 0.07, y, 0)).rotation.z = -Math.PI / 2;
                lay(add(new THREE.TorusGeometry(0.0095, 0.0025, 6, 16), gold, s * 0.079, y, 0)).rotation.set(0, Math.PI / 2, 0);
                // The frill: a cone whose edge is cut into points.
                const n = 20, pos = [], idx = [];
                for (let i = 0; i <= n; i++) {
                    const a = (i / n) * Math.PI * 2, q = 0.024 + (i % 2 ? 0.002 : -0.002);
                    pos.push(s * 0.08, Math.cos(a) * 0.009, Math.sin(a) * 0.009, s * (0.142 + (i % 2 ? 0.008 : -0.004)), Math.cos(a) * q, Math.sin(a) * q);
                    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
                }
                const geo = new THREE.BufferGeometry();
                geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
                geo.setIndex(idx);
                geo.computeVertexNormals();
                add(geo, red, 0, y, 0);
            }
            break;
        }
        case "gingerbread": {
            // Standing, its face to +Z: rounded dough, flat front and back.
            const dough = toon("#b86f33"), icing = toon("#fffaf0");
            const D = 0.42;
            const blob = (geo, x, y, turn = 0) => { const m = add(geo, dough, x, y, 0); m.rotation.z = turn; m.scale.z = D; return m; };
            blob(new THREE.SphereGeometry(0.0215, 22, 14), 0, floor + 0.089);
            blob(new THREE.CapsuleGeometry(0.0185, 0.022, 6, 16), 0, floor + 0.05);
            for (const s of [-1, 1]) {
                blob(new THREE.CapsuleGeometry(0.0095, 0.022, 6, 12), s * 0.026, floor + 0.061, s * 1.15);
                blob(new THREE.CapsuleGeometry(0.0112, 0.024, 6, 12), s * 0.0125, floor + 0.022, s * 0.24);
            }
            const Z = 0.0085;
            const line = (pts) => {
                const m = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, floor + y, z ?? Z))), 16, 0.0011, 5, false), icing);
                return m;
            };
            for (const s of [-1, 1]) {
                add(new THREE.SphereGeometry(0.0024, 8, 6), toon("#2a1a14"), s * 0.0075, floor + 0.093, Z + 0.0002);
                add(new THREE.SphereGeometry(0.0022, 8, 6), toon("#f9a8d4"), s * 0.0125, floor + 0.086, Z - 0.0014).scale.z = 0.5;
                // Icing at the wrists and ankles.
                line([[s * 0.0345, 0.0735, 0.003], [s * 0.0335, 0.067, 0.0046], [s * 0.037, 0.0605, 0.003]]);
                line([[s * 0.0055, 0.0145, 0.004], [s * 0.011, 0.0165, 0.0052], [s * 0.017, 0.0145, 0.005], [s * 0.0225, 0.0165, 0.0025]]);
            }
            line([[-0.007, 0.0855, 0.0087], [0, 0.0815, 0.0092], [0.007, 0.0855, 0.0087]]);
            ["#ef4444", "#22c55e", "#facc15"].forEach((c, i) => { add(new THREE.SphereGeometry(0.0032, 10, 8), toon(c), 0, floor + 0.063 - i * 0.0115, 0.0078); });
            break;
        }
        case "candycane": {
            const tex = canvasTex(THREE, 64, 64, (c, w, h) => {
                c.fillStyle = "#fffaf5";
                c.fillRect(0, 0, w, h);
                c.fillStyle = "#dc2626";
                // A diagonal stripe that meets itself at every edge.
                for (const o of [-1, 0, 1]) {
                    c.beginPath(); c.moveTo(o * w, 0); c.lineTo(o * w + w * 0.42, 0); c.lineTo(o * w + w * 1.42, h); c.lineTo(o * w + w, h); c.fill();
                }
            });
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(7, 1);
            const V = (x, y) => new THREE.Vector3(x, y, 0);
            const curve = new THREE.CatmullRomCurve3([V(-0.017, -0.07), V(-0.017, -0.03), V(-0.017, 0.01), V(-0.017, 0.043), V(-0.009, 0.062), V(0.006, 0.067), V(0.021, 0.058), V(0.026, 0.04), V(0.026, 0.03)]);
            const candy = toon("#ffffff", { map: tex });
            add(new THREE.TubeGeometry(curve, 60, 0.0068, 12, false), candy);
            for (const p of [V(-0.017, -0.07), V(0.026, 0.03)]) add(new THREE.SphereGeometry(0.0068, 12, 8), toon("#dc2626"), p.x, p.y, 0);
            break;
        }
        case "mincepie": {
            const V = (x, y) => new THREE.Vector2(x, floor + y);
            // A foil case, deep crust, a star on the lid, icing sugar.
            add(new THREE.CylinderGeometry(0.0365, 0.026, 0.017, 26, 1, true), toon("#cbd5e1", { flatShading: true, side: THREE.DoubleSide }), 0, floor + 0.0085, 0);
            add(new THREE.LatheGeometry([V(0.0001, 0.001), V(0.025, 0.001), V(0.035, 0.018), V(0.034, 0.024), V(0.03, 0.0265), V(0.0001, 0.03)], 32), toon("#d99a4e"));
            const crimps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0043, 8, 6), toon("#c98338"), 22);
            const m4 = new THREE.Matrix4();
            for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; crimps.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * 0.0325, floor + 0.0235, Math.sin(a) * 0.0325)); }
            g.add(crimps);
            add(starGeometry(THREE, 0.021, 0.003, 0.5), toon("#eab56a"), 0, floor + 0.031, 0).rotation.x = -Math.PI / 2;
            const sugar = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0009, 5, 4), toon("#ffffff"), 70);
            for (let i = 0; i < 70; i++) {
                const a = rand(0, 6.283), q = 0.029 * Math.sqrt(Math.random());
                sugar.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * q, floor + (q < 0.012 ? 0.0352 : 0.0302 - q * 0.05), Math.sin(a) * q));
            }
            g.add(sugar);
            break;
        }
        default:
    }
}
