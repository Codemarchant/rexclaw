import React, { useEffect, useRef, useState } from "react";
import { _t } from "../../lib/i18n";
import { homeworkHelp } from "../../lib/ui_state";
import { avatarRenderer } from "../../services/avatar_renderer";
import AvatarCanvas from "../AvatarCanvas.jsx";
import { party, picture } from "./fx";
import { ACTIVES, ACTIVE_FULL, EVOLVED, FORKS, FORK_TEXT, POWERS, RARES, SIEGE_SECONDS, TROOPS, WAVE_TEXT, WEAPONS, WEAPON_TEXT } from "./rush_data";
import { siegeDone } from "./rush_battles";
import { RushView, loadRush } from "./rush_view";
import { useGame, useGameKeys } from "./useGame";
import { HowTo, SoundControl, useStage } from "./Companion.jsx";
import Prize from "./Prize.jsx";

const POWER_TEXT = {
    split: ["Split shot", "More shots, fanning out to the sides."],
    rocket: ["Homing hearts", "Hearts that find their own target and blow up."],
    orbit: ["Circling hearts", "Hearts that spin around you and hit what comes close."],
    chain: ["Lightning", "Hits can jump to the enemies around."],
    frost: ["Frost", "Every few seconds, everything slows down."],
    buddy: ["Little helpers", "Flying helpers that aim for themselves."],
    meteor: ["Falling stars", "Hearts drop from the sky on whatever is there."],
    beam: ["Heart beam", "A beam that burns through everything ahead of you."],
    blast: ["Explosions", "Beaten enemies go off and take their neighbours along."],
    rapid: ["Rapid fire", "Everyone shoots faster."],
    power: ["Stronger shots", "Every shot hits harder."],
    pierce: ["Piercing shots", "Shots go on through one more enemy."],
    reach: ["Wider reach", "Explosions, beams and hearts reach further."],
    crit: ["Lucky hits", "Some shots hit two and a half times as hard."],
    greed: ["Coin magnet", "More coins, and they come to you."],
    shield: ["Shield", "Takes a hit for you, then charges up again."],
    recruit: ["Reinforcements", "Three more copies at the start of every level."],
    charge: ["Quick charge", "The special move fills up faster."],
    range: ["Spyglass", "Your shots reach further."],
    ammo: ["Spare batteries", "Special weapons last longer."],
    heal: ["Second chance", "The next time you all fall, you get up again."],
    copies: ["More of me", "More copies join at once."],
    // Rare: strong, and not for free.
    glass: ["Glass heart", "Shots hit 60% harder. Running into things costs double."],
    lone: ["Lone stars", "Never more than 40 of you, and each hits more than twice as hard."],
    magnet: ["Magnet", "Everything you pick up counts twice. Enemies come at you faster."],
    pact: ["Pact", "Almost a third of you leave. Two more powers, now."],
};
// What the next level's enemies have about them.
const TRAIT_TEXT = {
    armoured: ["Armoured", "Straight shots do half. Explosions, beams and whatever aims for itself do not mind."],
    swift: ["Swift", "They come faster."],
    swarm: ["Swarm", "Many more of them, and weaker."],
    warded: ["Warded", "Whatever aims for itself does half. Straight shots do not mind."],
};
const SKILL_TEXT = {
    recall: "Watch the order!", notes: "Shoot the red ones, catch the green ones!", glint: "Silver throws shots back. Step aside!",
};
// What a full weapon turns into, together with its passive.
const EVOLVED_TEXT = {
    split: ["Heart storm", "Six ways at once, and right through."],
    rocket: ["Cupid's barrage", "Eight hearts at a time, with bigger blasts."],
    orbit: ["Halo", "Spins faster and wipes out shots that come near."],
    chain: ["Thunderstorm", "Lightning strikes on its own, wherever they are."],
    frost: ["Absolute zero", "Everything all but stops, and shots shatter."],
    buddy: ["Wingmates", "Stronger shots that go right through."],
    meteor: ["Star shower", "The whole sky comes down."],
    beam: ["Prism", "Twice as wide, and it burns shots away."],
    blast: ["Chain reaction", "One goes, they all go."],
};
const BOSS_TEXT = {
    clock: ["The Snooze Button", "Five more minutes. Forever."],
    phone: ["The Endless Scroll", "Just one more swipe."],
    calendar: ["The Double Booking", "You are free at three, aren't you?"],
    moon: ["The Sleepless Moon", "Still awake? Good."],
};
const KIND_TEXT = {
    run: "", horde: "Alarms everywhere. Hold out!", siege: "A fortress is in the way...", boss: "Someone big is coming...",
};
const TROOP_TEXT = {
    guard: ["Guard", "Takes hits for you."],
    medic: ["Medic", "Brings copies back."],
    bomber: ["Bomber", "Throws bombs over walls."],
    sniper: ["Sniper", "Picks off the toughest."],
};
const PICTURES = ["heart", "coins", ...Object.keys(WEAPONS).map((w) => `w_${w}`), ...Object.keys(FORKS).map((f) => `s_${f}`), ...Object.keys(POWERS).map((p) => `p_${p}`), ...Object.keys(TROOPS).map((t) => `t_${t}`)];
// How long the avatar gets to turn up before the game goes on without it.
const AVATAR_WAIT_MS = 1500;

const powerText = (p, level) => (p in ACTIVES && level >= EVOLVED ? EVOLVED_TEXT[p] : POWER_TEXT[p]);

/** Heart Rush: the companion runs, shoots and is copied; the player steers. */
export default function Rush(props) {
    const { piece, active } = props;
    const stage = useRef(null), wrap = useRef(null);
    const { onStage, says } = useStage(piece, active, stage, { brief: true });
    const [loaded, setLoaded] = useState(null);
    const [mode, setMode] = useState(null);     // avatar | plain

    useEffect(() => {
        let gone = false;
        loadRush().then((l) => { if (!gone) setLoaded(l); }).catch((e) => console.error("[homework] the game did not load", e));
        return () => { gone = true; };
    }, []);
    useEffect(() => {
        // Settled once: an avatar that leaves later (popped out into its own
        // window) holds the run up, it doesn't start another.
        if (!active || mode) return undefined;
        if (!onStage) {
            const t = setTimeout(() => setMode("plain"), AVATAR_WAIT_MS);
            return () => clearTimeout(t);
        }
        const look = setInterval(() => {
            if (avatarRenderer.vrm && wrap.current?.contains(avatarRenderer.activeCanvas)) { setMode("avatar"); clearInterval(look); }
        }, 100);
        return () => clearInterval(look);
    }, [active, onStage, mode]);

    return (
        <div className="hw_game hw_game--rush">
            <div ref={wrap} className="hw_rush">
                {onStage && mode !== "plain" && <AvatarCanvas size="stage" />}
                {loaded && mode ? (
                    <Game key={mode} {...props} wrap={wrap} stage={stage} says={says} loaded={loaded}
                          mode={mode} here={active && (mode === "plain" || onStage)} />
                ) : <p className="hw_rush_wait">{_t("Loading…")}</p>}
            </div>
        </div>
    );
}

/** What the page shows of a run. */
const readRun = (r) => ({
    state: r.state, mid: r.mid, level: r.level, squad: r.squad, score: r.score, coins: r.coins, picks: r.picks, trait: r.trait, coming: r.coming,
    swap: r.swapPrice, more: r.moreUsed ? 0 : r.morePrice, offer: (r.offer || []).join(),
    charge: Math.floor(r.charge), ready: r.specialReady, next: Math.min(100, Math.floor((100 * r.hearts) / r.heartsNeeded)),
    powers: Object.entries(r.powers).filter(([p, n]) => n > 0 && p !== "copies"),
    troops: Object.entries(r.troops).filter(([, n]) => n > 0),
    boss: r.boss && r.boss.z > -30 ? { kind: r.boss.kind, nth: r.boss.nth, left: Math.max(0, Math.ceil((100 * r.boss.hp) / r.boss.max)),
        open: r.boss.open > 0, rage: !!r.boss.rage, guarded: !!r.boss.guarded } : null,
    siege: r.siege ? { left: Math.ceil(r.siege.here ? r.siege.left : SIEGE_SECONDS), stars: r.siege.stars, done: Math.floor(100 * siegeDone(r)),
        raid: r.siege.here && r.siege.raid > 0 ? Math.ceil(r.siege.raid) : 0, ready: r.raidReady } : null,
    horde: r.horde ? Math.max(0, Math.ceil(r.horde.left)) : null,
    weapon: r.weapon ? { what: r.weapon.what, left: Math.ceil((50 * r.weapon.left) / r.weapon.full) * 2 } : null,
});

function Game({ piece, keep, onFinish, wrap, stage, says, loaded, mode, here }) {
    const told = useRef({});
    const plain = useRef(null), special = useRef(null), raid = useRef(null);
    const hear = useRef(null);
    const [run, setRun] = useState(null);
    const [helpOpen, setHelpOpen] = useState(true);
    const [paused, setPaused] = useState(false);
    const [banner, setBanner] = useState(null);
    const [high, setHigh] = useState(piece.high_score);
    // Played again once it is done, there is only the high score to go for.
    const [won, setWon] = useState(piece.state === "done");
    const goal = useRef(piece.state === "done" ? 0 : piece.goal);
    const bossText = (kind, nth) => {
        const given = piece.bosses[nth % 4], [name, line] = BOSS_TEXT[kind];
        return { name: given?.name || _t(name), line: given?.name ? given.line : _t(line) };
    };
    const moveName = piece.special.name || _t("Heartbreaker");

    const { game, audio, fxRef } = useGame({
        music: "music_rush", pictures: PICTURES, active: here,
        create: ({ fx, audio: sound, images }) => {
            fx.drift = { color: "#ffb3d9", rate: 1.2 };
            sound.setWarmth(0.75);
            return new RushView({
                stage: wrap.current, avatar: mode === "avatar" ? avatarRenderer : null, canvas: plain.current,
                portraitUrl: piece.agent_icon_url, fx, audio: sound, images, loaded,
                options: { difficulty: piece.difficulty, goal: goal.current || Infinity, favourite: piece.favourite },
                on: (event, data, rush) => hear.current?.(event, data, rush),
            });
        },
    });
    const halted = helpOpen || paused;
    const pause = (on) => { if (!on || (game.rush.time > 0 && ["run", "cards"].includes(game.rush.state))) setPaused(on); };
    useGameKeys(game, here, (ev) => {
        if ((ev.key === "Escape" || ev.key === "p" || ev.key === "P") && !helpOpen) { if (!ev.repeat) pause(!paused); return true; }
        return !halted && game.key(ev.key, true);
    }, (ev) => game.key(ev.key, false), { space: !halted });

    useEffect(() => {
        if (!game) return undefined;
        if (here) game.enter(); else game.leave();
        const look = setInterval(() => {
            const now = readRun(game.rush);
            setRun((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
        }, 80);
        return () => clearInterval(look);
    }, [game, here]);
    useEffect(() => {
        if (!game) return;
        game.paused = halted || !here;
        if (game.paused) game.keys.clear();
    }, [game, halted, here]);
    // Out of sight or behind another window, it waits for them.
    useEffect(() => {
        if (!game) return undefined;
        if (!here) { pause(true); return undefined; }
        const away = () => pause(true);
        window.addEventListener("blur", away);
        return () => window.removeEventListener("blur", away);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game, here]);
    useEffect(() => { if (paused) { audio.duck(true); return () => audio.duck(false); } return undefined; }, [paused, audio]);
    useEffect(() => {
        if (!banner) return undefined;
        const t = setTimeout(() => setBanner(null), banner.ms || 1900);
        return () => clearTimeout(t);
    }, [banner]);

    const report = (rush, how = {}) => {
        setHigh((h) => Math.max(h, rush.score));
        keep("rush", { score: rush.score, level: rush.level, kills: rush.kills, squad: rush.squad, ...how });
    };

    hear.current = (event, data, rush) => {
        const them = stage.current, still = { still: true };
        if (event === "level") {
            // The first one starts before there is a page to show it on.
            setBanner({ title: _t("Level %s", data.level), line: rush.trait ? `${_t(TRAIT_TEXT[rush.trait][0])}. ${_t(TRAIT_TEXT[rush.trait][1])}` : KIND_TEXT[data.kind] && _t(KIND_TEXT[data.kind]), ms: rush.trait ? 1900 : 1200 });
            audio.setWarmth(0.75);
        } else if (event === "horde") {
            setBanner({ title: _t("Hold out!"), line: _t("They keep coming until the alarm stops."), boss: true, ms: 1800 });
            audio.setWarmth(1);
        } else if (event === "siegeHere") {
            setBanner({ title: _t("Bring it down!"), line: _t("A star for half of it, one for the headquarters, one for everything."), ms: 2400 });
            audio.setWarmth(1);
            them?.tell(`You have reached a fortress in level ${rush.level}: ${SIEGE_SECONDS} seconds to bring it down, for up to three stars. `
                + 'You can send copies at it with manage_homework, action help, "charge".', false);
        } else if (event === "siegeOver") {
            setBanner({ title: "★".repeat(data.stars) + "☆".repeat(3 - data.stars), line: data.stars === 3 ? _t("Not a stone left. Two powers for that!") : _t("%s% of it is gone.", Math.floor(100 * data.done)), mine: data.stars > 0 });
            them?.react(data.stars > 1 ? "chain5" : data.stars ? "chain4" : "bad", still);
            them?.tell(`The fortress: ${data.stars} of 3 stars.`, false);
        } else if (event === "boss") {
            const { name, line } = bossText(data.kind, data.nth);
            setBanner({ title: name, line, boss: true });
            audio.setWarmth(1);
            them?.react("hit", still);
            them?.tell(`A boss has turned up in level ${rush.level}: ${name}. You are fighting it together.`);
        } else if (event === "pads") {
            // Before a set piece it says its own name when it is there.
            if (WAVE_TEXT[data.wave]) setBanner({ tip: _t("Coming: %s", _t(WAVE_TEXT[data.wave])), alert: true, ms: 4200 });
        } else if (event === "fork") {
            const [left, right] = data.sides.map((f) => _t(FORK_TEXT[f][0]));
            setBanner({ title: _t("The way splits!"), line: `← ${left} · ${right} →`, ms: 2400 });
        } else if (event === "forked") {
            setBanner({ title: _t(FORK_TEXT[data.what][0]), line: _t(FORK_TEXT[data.what][1]), ms: 1500 });
        } else if (SKILL_TEXT[event]) {
            // Said the first few times; after that they know.
            told.current[event] = (told.current[event] || 0) + 1;
            if (told.current[event] < 4) setBanner({ tip: _t(SKILL_TEXT[event]), ms: 1800 });
        } else if (event === "rageSoon") {
            setBanner({ tip: _t("It is about to lose its temper!"), ms: 1800 });
        } else if (event === "rage") {
            setBanner({ title: _t("It is furious!"), line: _t("Everything comes faster now."), boss: true, ms: 1500 });
        } else if (event === "phase") {
            setBanner({ tip: _t("It reels! Give it everything!"), ms: 1800 });
        } else if (event === "bossDown") {
            them?.react("chain5", still);
            them?.tell(`${bossText(data.kind, data.nth).name} is beaten.`);
        } else if (event === "special") {
            setBanner({ title: `${moveName}!`, line: piece.special.cry, mine: true });
            them?.react("blast", still);
        } else if (event === "combo") {
            them?.react("chain4", still);
        } else if (event === "gate") {
            const { troop } = data.gate;
            if (troop) setBanner({ title: _t(TROOP_TEXT[troop][0]), line: _t(TROOP_TEXT[troop][1]), ms: 1300 });
            else if (data.change < 0) them?.react("bad", still);
            else if (data.change >= 10) them?.react("chain4", still);
        } else if (event === "slam") {
            if (data.caught) them?.react("hit", still);
        } else if (event === "revived") {
            setBanner({ title: _t("Second chance!"), mine: true });
        } else if (event === "cards") {
            const cards = data.offer.map((p, i) => {
                const [name, what] = powerText(p, rush.powers[p] + 1);
                return `${i + 1}. ${name} (${what})`;
            }).join(" ");
            if (!data.mid) {
                them?.react("chain4");
                report(rush);
            }
            them?.tell(`${data.mid ? "They have earned a power in the middle of a level" : `Level ${rush.level} is cleared, with ${rush.squad} of you left and ${rush.score} points`}. `
                + `The user picks one: ${cards} The page marks number ${data.pick + 1} as the one you would take. You can take one for them with manage_homework, action help.`, !data.mid);
        } else if (event === "chose") {
            const [name, what] = powerText(data.power, data.level);
            setBanner(data.evolved ? { title: _t(name), line: _t(what), mine: true } : null);
            if (data.theirs) { them?.react("wish", still); audio.play("heart", { gain: 0.5 }); }
            if (data.evolved) them?.react("chain5", still);
            them?.tell(`The power is ${name}${data.theirs ? ", the one you wanted" : ""}.`, false);
        } else if (event === "goal") {
            setWon(true);
            them?.react("won");
            audio.duck(true);
            audio.play("win");
            party(game.fx, wrap.current, game.images.heart);
            report(rush, { won: true });
        } else if (event === "over") {
            them?.react("lost");
            audio.duck(true);
            audio.play("lose", { gain: 0.8 });
            if (!won) {
                them?.tell(`You all went down in level ${rush.level}, with ${rush.score} points. Clearing level ${piece.goal} is the goal. They can run again.`);
            } else them?.tell(`The run is over: level ${rush.level}, ${rush.score} points. The high score is ${Math.max(high, rush.score)}.`);
            report(rush, { over: true });
        }
    };

    useEffect(() => {
        if (!game) return undefined;
        stage.current?.tell(`The user has opened "${piece.title}" and is about to play Heart Rush: you run up a skyway shooting, they steer you. `
            + (goal.current ? `Clearing level ${piece.goal} finishes it. ` : `It is finished already, so they are after the high score, ${piece.high_score}. `)
            + `Your special move is "${moveName}". With manage_homework, action help, you can set it off when it is charged, shield them, send copies at a fortress, or choose a power for them.`, false);
        homeworkHelp.run = (agentId, what, choice) => {
            if (agentId !== piece.agent_id) return null;
            const r = game.rush;
            if (what === "special") {
                return game.special() ? { ok: true, note: `${moveName} is going off.` }
                    : { ok: false, note: `Not now: it is ${Math.floor(r.charge)}% charged.` };
            }
            if (what === "shield") {
                return game.protect() ? { ok: true, note: "Nothing can touch the squad for five seconds." }
                    : { ok: false, note: r.coverUsed ? "You have used the shield in this level." : "They are not running right now." };
            }
            if (what === "charge") {
                return game.raid() ? { ok: true, note: "Some of your copies are running at the fortress." }
                    : { ok: false, note: r.siege?.here ? "Not yet: the last ones have only just gone, or there are too few of you." : "There is no fortress here right now." };
            }
            if (what === "choose") {
                const power = r.state === "cards" ? r.offer[choice - 1] : null, level = power ? r.powers[power] + 1 : 0;
                return power && game.choose(choice - 1) ? { ok: true, note: `${powerText(power, level)[0]} it is.` }
                    : { ok: false, note: r.state === "cards" ? "choice is 1, 2 or 3." : "There is nothing to choose right now." };
            }
            return { ok: false, note: "help is special, shield, charge or choose." };
        };
        return () => { homeworkHelp.run = null; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [game]);

    // Told once each time it fills.
    const ready = !!run?.ready;
    useEffect(() => {
        if (!ready) return;
        audio.play("star", { gain: 0.5 });
        stage.current?.tell(`Your special move, ${moveName}, is charged.`, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready]);

    /** A new run, from the first level. */
    const again = () => {
        audio.duck(false);
        setPaused(false);
        goal.current = won ? 0 : piece.goal;
        game.options.goal = goal.current || Infinity;
        game.fresh();
    };
    const steer = (ev) => { if (game && !game.paused) game.point(ev); };
    const cards = run?.state === "cards" ? game.rush : null;
    const icon = (p) => picture(`p_${p}`);
    const between = run && !cards && run.state === "run";
    return (
        <>
            {mode === "plain" && <canvas ref={plain} className="hw_rush_canvas" />}
            <div className="hw_rush_pad" aria-label={_t("The skyway")}
                 onPointerDown={(ev) => {
                     if (ev.button === 2) { game?.special(); return; }
                     ev.currentTarget.setPointerCapture(ev.pointerId);
                     steer(ev);
                 }} onPointerMove={steer} onContextMenu={(ev) => ev.preventDefault()} />
            {run && (
                <div className="hw_rush_top">
                    <div className="hw_meter hw_meter--moves"><span>{_t("Level")}</span><strong key={run.level}>{run.level}{!won && <small>/{piece.goal}</small>}</strong></div>
                    {run.boss ? (
                        <div className={"hw_meter hw_rush_boss" + (run.boss.rage ? " is-rage" : "") + (run.boss.open ? " is-open" : run.boss.guarded ? " is-guarded" : "")}>
                            <span>{bossText(run.boss.kind, run.boss.nth).name}</span>
                            <div className="hw_tube hw_rush_phases"><i style={{ width: `${run.boss.left}%` }} /></div>
                            {run.boss.guarded && <small>{_t("Its chat bubbles protect it. Shoot them first!")}</small>}
                        </div>
                    ) : run.siege ? (
                        <div className="hw_meter hw_rush_siege">
                            <span className="hw_rush_stars" role="img" aria-label={_t("%s of 3 stars", run.siege.stars)}>
                                {[0, 1, 2].map((n) => <i key={n} className={"fa fa-star" + (n < run.siege.stars ? " is-lit" : "")} />)}</span>
                            <strong>{run.siege.done}%</strong>
                            <span className={run.siege.left <= 10 ? "is-late" : ""}><i className="fa fa-clock-o" /> {run.siege.left}</span>
                        </div>
                    ) : run.horde !== null ? (
                        <div className="hw_meter hw_rush_siege"><span>{_t("Hold out!")}</span><strong>{run.horde}</strong></div>
                    ) : (
                        <div className="hw_rush_powers">
                            {run.trait && <em title={_t(TRAIT_TEXT[run.trait][1])}>{_t(TRAIT_TEXT[run.trait][0])}</em>}
                            {run.powers.map(([p, n]) => {
                                const [name, what] = powerText(p, n);
                                return <span key={p} className={p in ACTIVES && n >= EVOLVED ? "is-evolved" : ""} title={`${_t(name)}: ${_t(what)}`}><img src={icon(p)} alt={_t(name)} />{n > 1 && <b>{n >= EVOLVED && p in ACTIVES ? "★" : n}</b>}</span>;
                            })}
                            {run.troops.map(([t, n]) => (
                                <span key={t} title={`${_t(TROOP_TEXT[t][0])}: ${_t(TROOP_TEXT[t][1])}`}><img src={picture(`t_${t}`)} alt={_t(TROOP_TEXT[t][0])} /><b>{n}</b></span>))}
                        </div>
                    )}
                    <div className="hw_meter hw_meter--score">
                        <strong>{run.score.toLocaleString()}</strong>
                        <span><img className="hw_icon" src={picture("trophy")} alt={_t("High score")} title={_t("High score")} /> {Math.max(high, run.score).toLocaleString()}</span>
                        <span><img className="hw_icon" src={picture("coins")} alt={_t("Coins")} title={_t("Coins")} /> {run.coins.toLocaleString()}</span>
                    </div>
                </div>
            )}
            {between && <div className="hw_rush_next" title={_t("Beat enemies to fill this up and pick a power.")}><i style={{ width: `${run.next}%` }} /></div>}
            {says && !halted && run?.state !== "over" && run?.state !== "goal" && <div className="hw_companion_says" aria-live="polite"><p key={says}>{says}</p></div>}
            {banner && !halted && !cards && (
                <div key={banner.tip || banner.title + banner.line} className={"hw_rush_banner" + (banner.tip ? " is-tip" : banner.boss ? " is-boss" : banner.mine ? " is-mine" : "")}>
                    {banner.tip ? <p>{banner.alert && <img src={picture("alert")} alt="" />}{banner.tip}</p> : <><h2>{banner.title}</h2>{banner.line && <p>{banner.line}</p>}</>}
                </div>
            )}
            {between && run.weapon && (
                <div key={run.weapon.what} className="hw_rush_weapon">
                    <img src={picture(`w_${run.weapon.what}`)} alt="" />
                    <span>{_t(WEAPON_TEXT[run.weapon.what][0])}<i><b style={{ width: `${run.weapon.left}%` }} /></i></span>
                </div>
            )}
            {between && (
                <button ref={special} className={"hw_rush_special" + (run.ready ? " is-ready" : "")} disabled={!run.ready}
                        style={{ "--full": `${run.charge}%` }} title={_t("Space, or the right mouse button")} onClick={() => { game.special(); special.current?.blur(); }}>
                    <img src={picture("heart")} alt="" /><span>{moveName}</span><kbd>{_t("Space")}</kbd>
                </button>
            )}
            {between && run.siege && (
                <button ref={raid} className={"hw_rush_special hw_rush_raid" + (run.siege.ready ? " is-ready" : "")} disabled={!run.siege.ready}
                        style={{ "--full": run.siege.ready ? "100%" : `${100 - (100 * run.siege.raid) / 9}%` }} title={_t("Up arrow, or E")} onClick={() => { game.raid(); raid.current?.blur(); }}>
                    <img src={picture("siege")} alt="" /><span>{run.siege.raid || _t("Charge!")}</span><kbd>E</kbd>
                </button>
            )}
            {cards && !halted && (
                <div className={"hw_rush_cards" + (run.mid ? " is-mid" : "")}>
                    <h2>{run.mid ? _t("Pick a power!") : _t("Level %s cleared!", run.level)}{run.picks > 1 && <small> {_t("%s to pick", run.picks)}</small>}</h2>
                    {run.coming && <p className="hw_rush_coming"><strong>{_t("Next: %s", _t(TRAIT_TEXT[run.coming][0]))}</strong> {_t(TRAIT_TEXT[run.coming][1])}</p>}
                    {cards.offer.map((p, i) => {
                        const next = cards.powers[p] + 1, evolves = p in ACTIVES && next >= EVOLVED, [name, what] = powerText(p, next);
                        const mate = ACTIVES[p], most = p in ACTIVES ? ACTIVE_FULL : POWERS[p];
                        // The weapons in hand that this one would complete.
                        const completes = Object.keys(ACTIVES).filter((a) => ACTIVES[a] === p && cards.powers[a] > 0 && cards.powers[a] < EVOLVED);
                        return (
                            <button key={`${p}${run.picks}${run.swap}`} className={"hw_rush_card" + (i === cards.theirs ? " is-pick" : "") + (p in RARES ? " is-rare" : "") + (evolves ? " is-evolution" : "")} style={{ "--nth": i }} onClick={() => game.choose(i)}>
                                <img src={icon(p)} alt="" draggable="false" />
                                <span><strong>{_t(name)}</strong>{_t(what)}</span>
                                {p in RARES ? <i>{_t("Rare")}</i> : evolves ? <i>{_t("Evolution!")}</i> : Number.isFinite(most) && most > 1 && (
                                    <i>
                                        {Array.from({ length: most }, (_, n) => <u key={n} className={n < next ? "is-lit" : ""} />)}
                                        {mate && <small title={_t("Full, and with %s, it evolves.", _t(POWER_TEXT[mate][0]))}><img src={icon(mate)} alt="" className={cards.powers[mate] ? "" : "is-missing"} /> ★</small>}
                                        {completes.map((a) => <small key={a} title={_t("Evolves %s once that is full.", _t(POWER_TEXT[a][0]))}><img src={icon(a)} alt="" /> ★</small>)}
                                    </i>
                                )}
                                {i === cards.theirs && <em>{_t("%s's pick: +3 copies", piece.agent_name)}</em>}
                            </button>
                        );
                    })}
                    <div className="hw_rush_coins">
                        <span><img className="hw_icon" src={picture("coins")} alt={_t("Coins")} /> {run.coins}</span>
                        <button className="btn btn-sm" disabled={run.coins < run.swap} onClick={() => game.rush.swap()}>{_t("Other cards")} <b>{run.swap}</b> <kbd>R</kbd></button>
                        {run.more > 0 && <button className="btn btn-sm" disabled={run.coins < run.more} onClick={() => game.rush.more()}>{_t("One more power")} <b>{run.more}</b></button>}
                    </div>
                </div>
            )}
            {run?.state === "goal" && (
                <div className="hw_over hw_rush_prize">
                    <h2>{_t("You did it!")}</h2>
                    <p>{_t("Level %s cleared: the homework is done.", run.level)}</p>
                    <Prize piece={piece} />
                    <div className="hw_rush_choices">
                        <button className="btn btn-primary btn-lg" autoFocus onClick={() => { audio.duck(false); game.fx.drift.rate = 1.2; game.onward(); }}>{_t("Keep going")}</button>
                        <button className="btn btn-lg" onClick={onFinish}>{_t("Finish")}</button>
                    </div>
                    <p><small>{_t("The run goes on from here, and gets harder. How far can you get?")}</small></p>
                </div>
            )}
            {run?.state === "over" && !halted && (
                <div className="hw_rush_cards">
                    <h2>{won ? _t("What a run!") : _t("Down, not out")}</h2>
                    <p>{_t("Level %s, %s points.", run.level, run.score.toLocaleString())}{run.score >= high && run.score > 0 ? ` ${_t("A new high score!")}` : ""}</p>
                    <button className="btn btn-primary btn-lg" autoFocus onClick={again}>{_t("Run again")}</button>
                    {won && <button className="btn btn-lg" onClick={onFinish}>{_t("Finish")}</button>}
                </div>
            )}
            {paused && !helpOpen && (
                <div className="hw_over hw_rush_paused">
                    <h2>{_t("Paused")}</h2>
                    {!here && <p>{_t("%s is in another window. Bring them back here to go on.", piece.agent_name)}</p>}
                    <button className="btn btn-primary btn-lg" autoFocus disabled={!here} onClick={() => pause(false)}>{_t("Go on")} <kbd>Esc</kbd></button>
                    <button className="btn btn-lg" onClick={() => setHelpOpen(true)}>{_t("How to play")}</button>
                    <button className="btn btn-lg" disabled={!here} onClick={again}>{_t("Start over")}</button>
                    <SoundControl audio={audio} />
                </div>
            )}
            {helpOpen && (
                <HowTo onPlay={() => { setHelpOpen(false); audio.start(); }}>
                    <li className="is-wide hw_mode"><strong>{piece.title}</strong> {piece.instructions}</li>
                    <li className="is-wide">{_t("%s runs and shoots by themselves. You steer: move the mouse, drag a finger, or use the arrow keys.", piece.agent_name)}</li>
                    <li><img className="hw_icon" src={icon("copies")} alt="" /> {_t("Copies shoot along. Lose them all and the run is over.")}</li>
                    <li><img className="hw_icon" src={picture("chest")} alt="" /> {_t("Shoot chests open for a boost.")}</li>
                    <li>{_t("Gates add copies or take them. Shoot at one: its number climbs, and red ones turn blue.")}</li>
                    <li>{_t("Your shots only reach so far. Take care of what is about to get to you.")}</li>
                    <li><img className="hw_icon" src={picture("s_throne")} alt="" /> {_t("Where the way splits, pick a side. More skulls, more to win.")}</li>
                    <li><img className="hw_icon" src={picture("coins")} alt="" /> {_t("Coins buy other cards, or one more, in this run.")}</li>
                    <li><img className="hw_icon" src={picture("w_cannon")} alt="" /> {_t("Before something big you can pick up one of two special weapons. Look at what is coming, and take the one that helps.")}</li>
                    <li>{_t("Orange shots and red ground cost you copies. Get out of their way, or shoot the small ones down.")}</li>
                    <li><img className="hw_icon" src={picture("stars")} alt="" /> {_t("A full weapon evolves if you have the power shown next to it.")}</li>
                    <li><img className="hw_icon" src={picture("siege")} alt="" /> {_t("At a fortress, Charge! sends copies in and draws its fire: E, or the button.")}</li>
                    <li><img className="hw_icon" src={picture("heart")} alt="" /> {_t("%s, once it is charged: Space, the right mouse button, or its own.", moveName)}</li>
                    <li><img className="hw_icon" src={picture("trophy")} alt="" /> {won ? _t("Get as far as you can.") : _t("Clear level %s to finish.", piece.goal)}</li>
                </HowTo>
            )}
            <div className="hw_rush_foot">
                <button className="btn btn-sm" title={_t("Pause (Esc)")} aria-label={_t("Pause (Esc)")} onClick={() => pause(true)}><i className="fa fa-pause" /></button>
                <button className="btn btn-sm" onClick={() => setHelpOpen(true)}>{_t("How to play")}</button>
                <SoundControl audio={audio} />
            </div>
            <canvas ref={fxRef} className="hw_fx" aria-hidden="true" />
        </>
    );
}
