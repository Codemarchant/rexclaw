import React, { useEffect } from "react";
import { _t } from "../lib/i18n";

/** Credits: the third-party work Rexclaw is built on or ships alongside.
 *
 *  Deliberately terse — one line each, enough to know what a thing is and
 *  to find it again. This is the running record: anything borrowed, ported
 *  or bundled gets a line here when it lands, so the list never has to be
 *  reconstructed later. Kept in step with the Credits section of README.md
 *  (and its Japanese translation) and, for the Minecraft entries,
 *  game_integrations/minecraft/README.md, which carries the full licence
 *  text and per-file provenance.
 */
const CREDITS = [
    {
        title: "Avatars & animation",
        items: [
            ["VRoid Project Motion Pack",
             "https://vroid.pixiv.help/hc/en-us/articles/4402394424089",
             "pixiv Inc. The built-in gesture clips. Commercial use permitted with credit."],
            ["SoulFlame VRM Exporter",
             "https://cucumberworks.github.io/vpm/",
             "MIT, CucumberWorks. The stretch and goodbye gestures, from its sample motions."],
            ["@pixiv/three-vrm",
             "https://github.com/pixiv/three-vrm",
             "MIT. Plays the avatars and their animations."],
            ["wLipSync",
             "https://github.com/mrxz/wlipsync",
             "MIT, Noeri Huisman, after hecomi's uLipSync. Hears which vowel is spoken, for the lip sync. The voice profile comes from AIRI (MIT)."],
            ["likeness",
             "https://github.com/raincrash/likeness",
             "MIT, Sricharan Chiruvolu. How a tracked face becomes an avatar's mouth and gaze, for you on screen."],
            ["Project AIRI's motion recordings",
             "https://github.com/moeru-ai/airi",
             "MIT, Neko Ayaka. The 2D characters' lively idle plays them."],
            ["Iki",
             "https://github.com/zeikar/iki",
             "MIT, Zeikar. Plays the rigged 2D avatars (.iki)."],
            ["three.js",
             "https://threejs.org",
             "MIT. The 3D renderer behind every avatar view."],
            ["three-liltoon",
             "https://github.com/mochiya-labs/three-liltoon",
             "MIT, Mochiya. Renders the lilToon materials of converted VRChat avatars; a port of lilToon (MIT, lilxyzw)."],
        ],
    },
    {
        title: "Motion library",
        items: [
            ["Digital Life Project (dlp3d.ai)",
             "https://github.com/dlp3d-ai/dlp3d.ai",
             "MIT, S-Lab, Nanyang Technological University. Source of the speaking "
             + "gestures and idle fidgets, converted to VRMA by the tool in "
             + "tools/motion."],
        ],
    },
    {
        title: "Gesture generation",
        items: [
            ["Text-To-VRMA",
             "https://github.com/Kirakun0328/text-to-vrma",
             "MIT, Kiratchi. The separate app that makes the generate_gesture motions "
             + "over its local HTTP API. Not bundled: you install and run it yourself."],
        ],
    },
    {
        title: "Recording studio",
        items: [
            ["Freesound: bassimat, PhonZz, Kronek9, Andrewkn",
             "https://freesound.org",
             "CC0. The recorded beds heartbeat-drone, void-drone (bassimat), "
             + "relaxation-pads, angelic-pad (PhonZz) and emanation (Kronek9), and the "
             + "music space-pad and cosmic-glow (Andrewkn). Sources in "
             + "assets/audio/beds/CREDITS.md."],
        ],
    },
    {
        title: "Sound effects",
        items: [
            ["Freesound: 29 contributors",
             "https://freesound.org",
             "CC0. The built-in sound effects companions play in calls, by 5ro4, adriann, "
             + "audiosmedia, bone666138, Breviceps, CapsLok, cdiupe, facklere, FlashTrauma, "
             + "fortnight, GreatNate98, guitarguy1985, Higgs01, jayfrosting, KenRT, "
             + "kirbydx, laft2k, magnuswaker, mbthetd, musicvision31, Nox_Sound, Patrick_Corra, "
             + "plasterbrain, Pól, roboroo, trijohnstone, v0idation, valeriebbb96 and Vein_Adams. "
             + "Sources in assets/audio/effects/CREDITS.md."],
            ["Wilhelm scream (Wikimedia Commons)",
             "https://commons.wikimedia.org/wiki/File:Wilhelm_Scream.ogg",
             "CC0 as tagged on Wikimedia Commons. The stock movie scream first recorded in 1951."],
        ],
    },
    {
        title: "Companion background music",
        items: [
            ["Kevin MacLeod (incompetech.com)",
             "https://incompetech.com",
             "CC BY 4.0. \"Easy Lemon\" (Eve), \"Clear Air\" and \"Lobby Time\" (Ara), "
             + "\"Midnight Tale\" (Rex), \"Mirage\" (Sal). Licensed under Creative Commons: "
             + "By Attribution 4.0 License."],
            ["\"Hearth\" (Rest You Sleeping Giant)",
             "https://freemusicarchive.org/music/Rest_You_Sleeping_Giant/",
             "CC BY 4.0, via the Free Music Archive. Sal's music."],
            ["\"Bubbles\" (HoliznaCC0)",
             "https://freemusicarchive.org/music/holiznacc0/",
             "CC0, via the Free Music Archive. Eve's music."],
            ["\"Merchants and Sea Salt\" (NBJDLukasAbsolute)",
             "https://opengameart.org/content/merchants-and-sea-salt",
             "CC0, via OpenGameArt. Rex's music."],
            ["Bach, Goldberg Aria (Kimiko Ishizaka) · Haydn, \"Lark\" Adagio (Musopen String Quartet)",
             "https://commons.wikimedia.org",
             "CC0 / public domain recordings, via Wikimedia Commons. Leo's music. "
             + "Sources in each avatar's CREDITS.md (assets/avatars/<name>/)."],
        ],
    },
    {
        title: "Rexmaw Raids music",
        items: [
            ["\"Pirate's Orchestra\" (Dizzy Crow)",
             "https://opengameart.org/content/pirates-orchestra-208",
             "CC0. The day sailing music, looped."],
            ["\"Fantasy: Rising Moon\" (RandomMind)",
             "https://opengameart.org/content/fantasy-rising-moon",
             "CC0. The night sailing music, looped."],
            ["\"Blackmoor Tides\" (Matthew Pablo)",
             "https://opengameart.org/content/blackmoor-tides-epic-pirate-battle-theme",
             "CC BY 3.0, Matthew Pablo (matthewpablo.com). The battle music (the composer's loop)."],
            ["\"Colossal Boss Battle Theme\" (Matthew Pablo)",
             "https://opengameart.org/content/colossal-boss-battle-theme",
             "CC BY 3.0, Matthew Pablo (matthewpablo.com). The boss music (the Blackmoor Colossus loop)."],
            ["\"Medieval: Victory Theme\" (RandomMind)",
             "https://opengameart.org/content/medieval-victory-theme",
             "CC0. The victory sting (its opening fanfare)."],
            ["\"Greta Sting\" (Kevin MacLeod, incompetech.com)",
             "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100530",
             "CC BY 4.0. The defeat sting."],
        ],
    },
    {
        title: "Karaoke stage",
        items: [
            ["WORLD vocoder (Masanori Morise) via pyworld",
             "https://github.com/mmorise/World",
             "Modified BSD (WORLD), MIT (pyworld). Analyses a companion's spoken lyrics "
             + "and re-sings them onto the melody."],
            ["LRCLIB",
             "https://lrclib.net",
             "Synced lyrics for songs imported from a link or a video."],
        ],
    },
    {
        title: "Voice Lab (optional download)",
        items: [
            ["Ultimate RVC (JackismyShephard)",
             "https://github.com/JackismyShephard/ultimate-rvc",
             "MIT. Trains the singing voice profiles, re-sings vocals in them and separates "
             + "songs into music and vocals (audio-separator models)."],
            ["faster-whisper",
             "https://github.com/SYSTRAN/faster-whisper",
             "MIT. Times the lyrics of imported songs and scores voice checkpoints."],
            ["yt-dlp",
             "https://github.com/yt-dlp/yt-dlp",
             "Unlicense. Fetches songs from links."],
            ["DDGS",
             "https://github.com/deedy5/ddgs",
             "MIT. Searches the web for companions whose brain has no web search of its own. "
             + "The way it is built follows Hermes Agent (Nous Research, MIT)."],
            ["uv (Astral)",
             "https://github.com/astral-sh/uv",
             "MIT / Apache-2.0. Sets up the Voice Lab's own Python environment."],
        ],
    },
    {
        title: "Voice pipeline",
        items: [
            ["Silero VAD",
             "https://github.com/snakers4/silero-vad",
             "MIT, Silero Team. The bundled voice detector that hears when you start "
             + "and stop speaking."],
            ["Smart Turn (Pipecat)",
             "https://github.com/pipecat-ai/smart-turn",
             "BSD 2-Clause, Daily. The bundled model that tells a finished thought from "
             + "a pause; its audio features are ported from Pipecat (portions Apache-2.0, "
             + "Hugging Face Transformers)."],
        ],
    },
    {
        title: "Voice activation",
        items: [
            ["Vosk",
             "https://alphacephei.com/vosk/",
             "Apache-2.0. The offline speech models that listen for wake phrases."],
        ],
    },
    {
        title: "Camera awareness",
        items: [
            ["MediaPipe",
             "https://github.com/google-ai-edge/mediapipe",
             "Apache-2.0, Google. The on-device face and hand models that notice "
             + "presence and gestures on the shared camera — nothing leaves the device."],
        ],
    },
    {
        title: "Memory search",
        items: [
            ["EmbeddingGemma 2",
             "https://huggingface.co/google/embeddinggemma-2",
             "Apache-2.0, Google DeepMind. The on-device model behind meaning-based memory search."],
        ],
    },
    {
        title: "Homework games",
        items: [
            ["ElevenLabs",
             "https://elevenlabs.io",
             "The games' music and sound effects were made with it (the pictures with Grok Imagine). "
             + "They are part of the games, not covered by the MIT licence."],
        ],
    },
    {
        title: "Minecraft sidecar",
        items: [
            ["Project AIRI",
             "https://github.com/moeru-ai/airi",
             "MIT, Neko Ayaka and contributors. The bot's brain architecture is "
             + "ported from their Minecraft integration."],
            ["Mindcraft",
             "https://github.com/mindcraft-bots/mindcraft",
             "MIT, Kolby Nottingham. The fixes to the bot's libraries, several of "
             + "its skills, and the building designs it can construct."],
            ["PrismarineJS",
             "https://github.com/PrismarineJS",
             "MIT. mineflayer and friends, the bot's connection to the game."],
        ],
    },
];

export default function CreditsDialog({ onClose }) {
    useEffect(() => {
        const onKey = (ev) => { if (ev.key === "Escape") onClose(); };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    return (
        <div className="rx_dialog_backdrop" onMouseDown={onClose}>
            <div className="rx_dialog rx_dialog--credits" role="dialog" aria-modal="true"
                 onMouseDown={(ev) => ev.stopPropagation()}>
                <h4>{_t("Credits")}</h4>
                <p>
                    {_t("Rexclaw stands on a lot of other people's work. Licences are as "
                        + "stated by each project; the full text ships with the "
                        + "dependencies themselves.")}
                </p>
                <div className="rx_credits_body">
                    {CREDITS.map((group) => (
                        <div key={group.title} className="rx_credits_group">
                            <h5>{_t(group.title)}</h5>
                            <ul>
                                {group.items.map(([name, url, note]) => (
                                    <li key={name}>
                                        <a href={url} target="_blank" rel="noreferrer noopener">{name}</a>
                                        <span className="rx_credits_note">{_t(note)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
                <div className="rx_dialog_actions">
                    <button className="btn btn-secondary" onClick={onClose}>{_t("Close")}</button>
                </div>
            </div>
        </div>
    );
}
