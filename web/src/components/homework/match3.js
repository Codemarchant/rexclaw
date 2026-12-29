// The homework puzzle's rules, without any drawing (board.js draws it).
//
// Match-3 where a token slides along its whole row or column, pushing the
// others over, so one move can reach across the board. What a match does:
//   heart   raises the spark: everything after it scores more. A full spark
//           is fever: double points for a few moves, then the spark drops
//   star    gives moves back, when the move itself lines them up (one that
//           falls into place gives points)
//   moon    fills the moonlight that pays for gifts
//   clover  mends a broken heart somewhere on the board
//   gem     the most points
//   broken  takes points away and cools the spark
// Four in one go leave a "beam" token behind, which clears its row and column
// when it is matched; five or more leave a "nova", which takes every token of
// its kind and everything around it. Broken hearts swept away by either cost
// nothing. The companion beside the board keeps asking for something (WISH),
// and granting it pays points and moves.
//
// The target score and the number of moves come from the server
// (homework.py _PUZZLE), tuned against playGreedy below. The amounts here are
// judgment calls, balanced the same way.

export const COLS = 8;
export const ROWS = 7;
export const KINDS = ["heart", "star", "moon", "gem", "clover", "broken"];
// Broken hearts turn up about half as often as the others.
const WEIGHTS = [2, 1.5, 2, 2, 2, 1];
const TOTAL = WEIGHTS.reduce((a, b) => a + b, 0);
// Points for three of a kind; hearts, stars and moons mostly pay otherwise.
const WORTH = { heart: 15, star: 15, moon: 20, gem: 50, clover: 30 };
export const MAX_SPARK = 8;
export const MAX_MOONLIGHT = 8;

export const GIFTS = {
    musicbox: { cost: 2 },   // stirs the board up without spending a move
    perfume: { cost: 4 },    // the next move scores triple
    rose: { cost: 6 },       // every broken heart becomes a heart
};

const WISH = { need: [10, 11, 12, 13], points: 200, moves: 1 };
export const FEVER_MOVES = 3;
const SPARK_AFTER_FEVER = 2;

let nextId = 1;
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

function randomKind() {
    let r = Math.random() * TOTAL;
    for (let i = 0; i < KINDS.length; i++) {
        r -= WEIGHTS[i];
        if (r < 0) return KINDS[i];
    }
    return KINDS[0];
}

const token = (kind, power = null) => ({ id: nextId++, kind, power });

/** Every run of three or more: [{kind, cells: [[row, col], ...]}]. */
export function findMatches(board) {
    const found = [];
    const scan = (outer, inner, at) => {
        for (let o = 0; o < outer; o++) {
            let from = 0;
            for (let i = 1; i <= inner; i++) {
                const same = i < inner && board[at(o, i)[0]][at(o, i)[1]].kind === board[at(o, from)[0]][at(o, from)[1]].kind;
                if (same) continue;
                if (i - from >= 3) {
                    const cells = [];
                    for (let k = from; k < i; k++) cells.push(at(o, k));
                    found.push({ kind: board[cells[0][0]][cells[0][1]].kind, cells });
                }
                from = i;
            }
        }
    };
    scan(ROWS, COLS, (o, i) => [o, i]);
    scan(COLS, ROWS, (o, i) => [i, o]);
    return found;
}

/** Runs of one kind that cross count as one group. */
function groups(matches) {
    const out = [];
    for (const m of matches) {
        const keys = new Set(m.cells.map(([r, c]) => r * COLS + c));
        const joined = out.filter((g) => g.kind === m.kind && [...keys].some((k) => g.keys.has(k)));
        for (const g of joined) {
            g.keys.forEach((k) => keys.add(k));
            out.splice(out.indexOf(g), 1);
        }
        out.push({ kind: m.kind, keys });
    }
    return out;
}

/** The board with the token at `from` slid to `to` in the same row or column. */
export function slide(board, from, to) {
    const next = board.map((row) => [...row]);
    const [r, c] = from;
    if (r === to[0]) {
        const [moved] = next[r].splice(c, 1);
        next[r].splice(to[1], 0, moved);
    } else {
        const column = next.map((row) => row[c]);
        const [moved] = column.splice(r, 1);
        column.splice(to[0], 0, moved);
        column.forEach((t, i) => { next[i][c] = t; });
    }
    return next;
}

/** Every slide that makes a match. */
export function validMoves(board) {
    const moves = [];
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            for (let k = 0; k < COLS; k++) if (k !== c) moves.push([[r, c], [r, k]]);
            for (let k = 0; k < ROWS; k++) if (k !== r) moves.push([[r, c], [k, c]]);
        }
    }
    return moves.filter(([from, to]) => findMatches(slide(board, from, to)).length);
}

export function newBoard() {
    for (;;) {
        const board = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => token(randomKind())));
        if (!findMatches(board).length && validMoves(board).length) return board;
    }
}

const newWish = (last) => ({
    kind: pickOne(["heart", "star", "moon", "gem", "clover"].filter((k) => k !== last)),
    need: pickOne(WISH.need), got: 0,
});

/** A try, before its first move. */
export const newRun = (moves) => ({
    score: 0, moves, spark: 0, fever: 0, moonlight: 0, triple: false, wish: newWish(), wishes: 0, bestChain: 0,
});

/** One step of a move: everything that matches, what it sets off, and the
 *  board after. null when nothing matches.
 *  `moved` is the id of the token just moved, where a power token appears.
 *  Returns { board, run, step } with step for the drawing:
 *    cleared  [{id, kind, r, c, by: match|beam|nova}]
 *    blasts   [{power, kind, r, c}], in the order they went off
 *    made     [{power, r, c}], mended [{r, c}]
 *    gain     {points, moves, spark, moonlight}, chain, granted (a wish) */
export function resolve(board, run, chain, moved = null) {
    const matches = findMatches(board);
    if (!matches.length) return null;
    const by = new Map();        // cell key → how it goes
    const blasts = [], made = [], gain = { points: 0, moves: 0, spark: 0, moonlight: 0 };
    const queue = [];
    const at = (k) => [Math.floor(k / COLS), k % COLS];
    const take = (k, how) => {
        if (by.has(k)) return;
        by.set(k, how);
        const [r, c] = at(k);
        if (board[r][c].power) queue.push(k);
    };
    let base = 0;
    const found = groups(matches);
    for (const g of found) {
        const n = g.keys.size;
        g.keys.forEach((k) => take(k, "match"));
        if (g.kind === "broken") {
            gain.points -= 20 * n;
            gain.spark -= 2;
            continue;
        }
        // 3 → ×1, 4 → ×2, 5 → ×3.3
        base += WORTH[g.kind] * (1 + (n - 3) + 0.15 * (n - 3) * (n - 4));
        if (g.kind === "heart") gain.spark += n - 2;
        if (g.kind === "star" && chain === 0) gain.moves += n - 2;
        if (g.kind === "moon") gain.moonlight += n - 2;
        if (n >= 4) {
            const keys = [...g.keys];
            const spot = keys.find((k) => board[at(k)[0]][at(k)[1]].id === moved) ?? keys[Math.floor(n / 2)];
            made.push({ key: spot, kind: g.kind, power: n >= 5 ? "nova" : "beam" });
        }
    }
    while (queue.length) {
        const [r, c] = at(queue.shift());
        const { kind, power } = board[r][c];
        blasts.push({ power, kind, r, c });
        for (let y = 0; y < ROWS; y++) {
            for (let x = 0; x < COLS; x++) {
                const hit = power === "beam" ? y === r || x === c
                    : board[y][x].kind === kind || (Math.abs(y - r) <= 1 && Math.abs(x - c) <= 1);
                if (hit) take(y * COLS + x, power);
            }
        }
    }
    const cleared = [...by].map(([k, how]) => { const [r, c] = at(k); return { ...board[r][c], r, c, by: how }; });
    base += 6 * cleared.filter((t) => t.by !== "match" && t.kind !== "broken").length;

    const times = (1 + run.spark * 0.15) * (1 + chain * 0.25) * (run.fever ? 2 : 1) * (run.triple ? 3 : 1);
    gain.points += Math.round(base * times);
    const next = {
        ...run,
        score: Math.max(0, run.score + gain.points),
        moves: run.moves + gain.moves,
        spark: Math.min(MAX_SPARK, Math.max(0, run.spark + gain.spark)),
        moonlight: Math.min(MAX_MOONLIGHT, run.moonlight + gain.moonlight),
        bestChain: Math.max(run.bestChain, chain + 1),
    };
    if (next.spark >= MAX_SPARK && !run.fever) next.fever = FEVER_MOVES + 1;   // this move is the +1
    let granted = null;
    if (run.wish) {
        const got = run.wish.got + cleared.filter((t) => t.kind === run.wish.kind).length;
        next.wish = { ...run.wish, got };
        if (got >= run.wish.need) {
            granted = { kind: run.wish.kind, points: WISH.points, moves: WISH.moves };
            next.score += WISH.points;
            next.moves += WISH.moves;
            next.wishes += 1;
            next.wish = newWish(run.wish.kind);
        }
    }

    // Fall: power tokens stay where the match was, the rest drop in.
    const after = board.map((row) => [...row]);
    for (const m of made) {
        const [r, c] = at(m.key);
        after[r][c] = token(m.kind, m.power);
        by.delete(m.key);
    }
    for (let c = 0; c < COLS; c++) {
        const kept = [];
        for (let r = 0; r < ROWS; r++) if (!by.has(r * COLS + c)) kept.push(after[r][c]);
        const column = [...Array.from({ length: ROWS - kept.length }, () => token(randomKind())), ...kept];
        column.forEach((t, r) => { after[r][c] = t; });
    }
    // A clover match mends one broken heart that is left.
    const mended = [];
    for (let i = found.filter((g) => g.kind === "clover").length; i > 0; i--) {
        const sad = after.flatMap((row, r) => row.map((t, c) => ({ t, r, c }))).filter(({ t }) => t.kind === "broken");
        if (!sad.length) break;
        const { t, r, c } = pickOne(sad);
        after[r][c] = { ...t, kind: "heart" };
        mended.push({ r, c });
    }
    return {
        board: after, run: next,
        step: { cleared, blasts, made: made.map(({ key, power, kind }) => ({ power, kind, r: at(key)[0], c: at(key)[1] })),
            mended, gain, chain, granted, feverStarted: !!next.fever && !run.fever },
    };
}

/** What a move leaves behind once the board has settled. */
export function endMove(run) {
    const fever = Math.max(0, run.fever - 1);
    return { ...run, triple: false, fever, spark: run.fever && !fever ? SPARK_AFTER_FEVER : run.spark };
}

/** The same after what a gift set off, which is free: the triple score waits for
 *  a real move (play it out with `triple` off) and no fever move is used up. */
export const endGift = (run, before) => ({
    ...run, triple: before.triple, fever: before.fever ? run.fever : Math.min(run.fever, FEVER_MOVES),
});

/** Use a gift: {board, run}, or null when it can't be. The board may match
 *  afterwards (a rose does that), which then plays out without costing a move. */
export function useGift(board, run, gift) {
    const cost = GIFTS[gift].cost;
    if (run.moonlight < cost || (gift === "perfume" && run.triple)) return null;
    const after = { ...run, moonlight: run.moonlight - cost };
    if (gift === "perfume") return { board, run: { ...after, triple: true } };
    if (gift === "rose") {
        if (!board.some((row) => row.some((t) => t.kind === "broken"))) return null;
        return { board: board.map((row) => row.map((t) => (t.kind === "broken" ? { ...t, kind: "heart" } : t))), run: after };
    }
    // The same tokens in new places, with a move to make and none made yet.
    const all = board.flat();
    for (let tries = 0; tries < 200; tries++) {
        for (let i = all.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [all[i], all[j]] = [all[j], all[i]];
        }
        const mixed = Array.from({ length: ROWS }, (_, r) => all.slice(r * COLS, (r + 1) * COLS));
        if (!findMatches(mixed).length && validMoves(mixed).length) return { board: mixed, run: after };
    }
    return { board: newBoard(), run: after };
}

/** A whole try by someone who takes the best-looking single move each time
 *  with probability `care`, and any valid one otherwise, and spends moonlight
 *  on roses and perfume when it is there. For tuning. */
export function playGreedy(target, moves, care = 1) {
    let board = newBoard();
    let run = newRun(moves);
    const settle = (moved, { free = false } = {}) => {
        const before = run;
        if (free) run = { ...run, triple: false };
        for (let chain = 0, out = resolve(board, run, 0, moved); out; out = resolve(board, run, ++chain)) ({ board, run } = out);
        run = free ? endGift(run, before) : endMove(run);
    };
    let turns = 0;
    while (run.moves > 0 && run.score < target && turns < 90) {
        turns += 1;
        if (Math.random() < care) {
            const sad = board.flat().filter((t) => t.kind === "broken").length;
            const gift = sad >= 6 ? useGift(board, run, "rose") : null;
            if (gift) { ({ board, run } = gift); settle(null, { free: true }); }
        }
        const options = validMoves(board);
        if (!options.length) { board = newBoard(); continue; }
        let pick = pickOne(options);
        if (Math.random() < care) {
            let best = -Infinity;
            for (const move of options) {
                const g = resolve(slide(board, ...move), run, 0, null).step.gain;
                const worth = g.points + g.moves * 60 + g.spark * (run.spark < 5 ? 45 : 15) + g.moonlight * 4;
                if (worth > best) { best = worth; pick = move; }
            }
            const gift = best > 120 ? useGift(board, run, "perfume") : null;
            if (gift) run = gift.run;
        }
        run = { ...run, moves: run.moves - 1 };
        const moved = board[pick[0][0]][pick[0][1]].id;
        board = slide(board, ...pick);
        settle(moved);
    }
    return { ...run, turns };
}
