# Features

[← README](../README.md) | [日本語](ja/features.md)

Everything Rexclaw does, in one place. Tool names in `code` are the switches you will see when editing a companion.

## Conversation

**Real-time voice**  
Speech in, speech out, with natural turn-taking and interruptions that work. Runs on Grok Realtime by default, or on OpenAI Realtime or your own speech-to-text → brain → voice pipeline ([Models & providers](providers.md)). Grok voices are multilingual: switch language mid-sentence and your companion follows.

**One conversation, voice or text**  
Start a call, continue it as a written chat, pick it back up by voice later. History, tool activity and memory carry across both, and text chat reads the files and images you attach.

**Memory that grows with you**  
Long conversations are summarised as they go, so you can resume one days later, and lasting memories (your name, projects, preferences) carry across sessions. Review and delete them under History → Memories, or fly through them as a 3D star map in the Memory Galaxy.

**Group calls**  
Add companions to a live call, or let them invite each other ("call Rex for this one"). Each joins with its own voice, avatar and memory, and a turn director decides who speaks next. Outside a call they can text each other (`text_companion`).

**Voice activation**  
Say a companion's wake phrase ("hey Eve") and the call starts; ask them to hang up and they end it themselves. Detection runs offline on your machine, so nothing is sent or billed until the call starts.

**Heartbeats**  
Scheduled prompts per companion: write a diary entry, check on something, or **call you first**. Schedules missed while the app was closed never fire on their own; they wait as *past due* for your one-click decision.

**Idle events & stream chat**  
Opt-in per companion: when a call goes quiet they get one of your prompts, or read your Twitch/YouTube chat and answer viewers by name (Settings → Live chat). To try a stream out in private, a simulated chat has companions play the viewers.

**Conversation coach**  
Opt-in per companion: a second model reads the call from the side and, when one of your rules comes up (say, no joke in a while), hands the companion a hidden thought to work in.

**Stream captions**  
Opt-in live subtitles of what your companion says, shown as they say it: along the bottom of the full-screen view (manual triggers → Look), or, in the desktop app, in a strip that comes with the mascot. Drag it anywhere, then lock it so only the words show (Mascot settings → Stream captions).

**Affection meter**  
Opt-in per companion: a score they nudge as the relationship warms or cools, with editable rules for how they behave at each level, and a burst of hearts when a moment lands.

## Avatar & stage

**Living 3D avatars**  
VRM characters with lip-sync from the live audio, idle breathing, blinking and eye contact, plus emotions, gestures and outfit changes the model triggers itself. Orbit, move and zoom freely; hair and clothes react to your cursor. Prefer 2D? Any look can be a PNG that talks and blinks, uploaded or generated in the avatar editor.

**You on screen**  
Basic VTubing: your own avatar sits on your companion's head, or stands in the scene with them, and moves with your head and face. Use any avatar, 3D, rigged 2D or a PNG. The tracking comes from the VTube Studio app on an iPhone or iPad; you don't need it on the PC, or a Live2D model.
1. Pick the avatar in **Settings → On-screen avatar**.
2. On the iPad, open VTube Studio, let it use the camera and calibrate. In its settings, first tab, at the bottom, turn on **3rd Party PC Clients** and press **Show IP list**.
3. In the Voice view's settings, under **You on screen**, switch on **Show me as my avatar** and type that address. Both devices have to be on the same network, and Windows may ask to allow Rexclaw through its firewall.
4. Look at the screen with a calm face and press **Recentre**.

Standing **in the scene**, it moves like a companion in a group call: drag it with Ctrl or Shift held, right-drag to turn it, scroll while dragging to resize it, or walk it in walk mode after pressing its number (2 with one companion).

Your mouth follows the camera. In a call it follows your microphone whenever the camera loses you. VTube Studio is free to try; check its licence if your streams earn money.

**Look**  
Lighting presets from golden hour to stage spotlight, effects, and ambience (rain, snow, cherry petals, fireflies) that can follow their mood. **Art styles** repaint the live scene as oil, watercolour, manga ink, risograph or pixel art.

**Walkable 3D scenes**  
GLB environments with WASD walk mode and a trailing camera. **Camera - auto follow** directs itself between face, waist-up and full-body shots, and with the opt-in **Locomotion tools** (`move_around`) your companion walks up to you, steps back, wanders or follows your view.

**Desktop mascot**  
In the desktop app, pop the avatar out as a frameless, always-on-top overlay that floats on your desktop, live call and all. Drag it, resize it, snap it to a corner or another monitor. **Ghost mode** lets clicks pass through and fades the avatar out of your cursor's way.

**Roaming**  
Between calls the mascot can leave its window and wander your whole screen: walking along the bottom and over your windows, napping while you're away, fishing up icons, and playing with what's on screen and dancing to your music when you turn those on (Mascot settings → Roaming).

**Christmas**  
From 1 December to 6 January the toy box has a Christmas tab: a tree that gets one more bauble each day of advent, a snow globe that makes it snow for real, a cracker you pull together, mystery presents, and a gingerbread person who won't be eaten without a chase. Through December, roaming companions also open an advent door a day, string fairy lights along your windows, and get visits from Santa and the crew's carollers.

**Hotkeys**  
Rebindable shortcuts for calls, mute, screen share and every mascot control, system-wide in the desktop app (Settings → Hotkeys).

**VR & mixed reality**  
WebXR on headset browsers: stand with your companion in VR, or in your own room via passthrough, with spatial audio, controller haptics, an in-headset panel, hand-to-hair and clothing contact, and an opt-in ragdoll you can grab.

**Neural body motion**  
A bundled on-device model turns their voice into body language as they speak: posture, head, arms and fingers move with the speech, and settle back into the idle after. On by default, with a choice of motion styles per companion (Settings in the voice view, or Mascot settings → Body motion). The model has its own non-commercial licence (`server/neural_motion/models/neural_model/LICENSE-MODEL.md`).

**Combo gestures**  
Two-character animations (dancing together, hugs) where a partner joins the scene in sync. In a group call, the other companion plays the partner.

**Gesture generation**  
Opt-in (`generate_gesture`): ask for a move that isn't in their list ("do a curtsy") and they invent it on the spot, made by the free [Text-To-VRMA](https://github.com/Kirakun0328/text-to-vrma/releases) app on your computer (Settings → Gesture generation). Motions are saved to the shared library, so good ones can become regular gestures.

**Karaoke stage**  
Your companion sings in their own voice and dances, with the lyrics on screen. Use the built-in songs or import from [UltraStar](https://usdb.animux.de), then let them sing, duet, or take the mic yourself and get scored. Opt-in, they can perform a song they know mid-call (`perform_song`). The optional **Voice Lab** (a download in Settings, best with an NVIDIA GPU) trains a singing voice from your recordings and turns a song from a link into karaoke.

## What they can do

**Images & video**  
`create_image`, `create_video` and `change_background` generate into the transcript or swap the live scene, from a prompt or by remixing library images: selfies off the canvas (`take_selfie`), your uploads, past generations. Video can animate an image, extend a clip or edit one in place. Renders on Grok Imagine, Venice AI or your own ComfyUI server. Only use photos of yourself or of people happy to appear.

**Characters & outfits on the fly**  
Opt-in per companion: mid-roleplay they can bring a new character into the call with its own picture, voice and mind (`create_character`), or design a new outfit and change into it (`create_outfit`). Both are drawn as 2D PNGs on Grok Imagine, Venice AI or your ComfyUI.

**Screen & camera sharing**  
Share your screen or camera and your companion can look when asked (`take_screenshot`, `analyze_screen`) or record a clip of up to 90 s. Camera sharing also works on phones, tablets and headsets. Nothing is captured unless you armed the share and the companion asks.

**Camera awareness**  
Optional, with the camera shared: small on-device face and hand models let them react to a wave, a thumbs up, a yawn or you stepping away. Only short text hints reach the companion; no images leave your device.

**Voice messages & recording studio**  
Ask in chat for a voice note, a bedtime story or a guided meditation and they record it in their own voice (`create_voicemail`), with timed silences, guided breathing, ambient beds, binaural beats and voice effects. Write and render your own scripts in History → Recordings.

**Sound effects**  
Opt-in per companion (`play_sound_effect`): a soundboard for calls. A drum roll before the reveal, a rimshot after the joke, a crowd laughing, a honk, a bonk, timed to land after the line it belongs to. Built-in effects plus your own, each with a description of when to use it (avatar editor → Sound effects).

**Homework**  
On by default, with a switch per companion and one for each type of homework (`assign_homework`): they set you things to do, and each one opens as its own activity in the Homework tab. Your companion is there through all of them and reacts to how you do. There are lines on a chalkboard (on hard, one wrong key wipes the line; you can switch punctuation off so only the letters count), a match-3 puzzle where they ask for things as you play, a quiz they wrote or researched, and an unveiling: their picture or video lies under velvet, and you cut it free piece by piece while a jealous little spirit rolls around under the cloth. Whatever glows red can hurt you, and uncovering your companion's portrait has them blow a kiss that takes off a patch for you. Every unveiling draws one of six twists at random, such as two spirits, lights out or velvet that grows back.

The fifth is Heart Rush, an action game with your companion as the hero. They run up a skyway shooting, with a growing squad of copies of themselves, and you steer them through gates, chests and crowds of alarm clocks, pop-ups, emails and coffee mugs. There are four worlds, each with its own look, music and enemies, and each with a wave to outlast, a fortress to storm for up to three stars, and a boss they named themselves. Powers add up as you go, and a full weapon evolves into something bigger if you have the right power to go with it. Shoot at a gate and its number climbs until a loss turns into a gain. Where the road splits, you choose between a safer side and one with more to win. Before a big wave you see what is coming and grab one of two special weapons: flames for a crowd, a lance for a line behind shields, a sign that throws shots back.

Your companion picks the level you have to clear, or leaves it to the app, which raises it as you get better. They know roughly how hard each level is and how far you have been. Every run starts fresh. Clear the goal and you get what they sealed inside right there in the game, then keep going with the same run for a high score. Coins you pick up buy other cards, or one more, during that run. Esc pauses, and Space or the right mouse button sets off the special move. On a call your companion can step in too: set off their special move, shield you, send copies charging at a fortress, or pick a power for you.

The app decides when a piece is done, so saying "I did it" in chat doesn't count. They can seal a picture, a video or a letter inside any of them, which opens when you finish. Finish or skip one and they hear about it right away, and answer in your call or your latest chat. How they use it, and what is worth earning, is yours to write in the companion editor.

**Manga Diary**  
Turns an episode of a conversation into a manga page: a storyboard is written from that stretch, your companion poses for every panel, and the shots are inked into screentone art and lettered (History → Manga).

**Background tasks**  
`delegate_task` hands research, document and image analysis or coding to a background session with search, code execution and file reading, which the companion can continue across turns ("now fix the bug you just found"). In a call, the paperclip takes any file type.

**Local computer tasks**  
Opt-in (`local_task`): real files, code and shell on your machine through the [Grok Build CLI](https://docs.x.ai/build), confined to a working folder you choose (Settings → Local computer tasks). It runs without confirmation prompts inside that folder, so it's **off by default**. Never offered in Docker.

**Minecraft bot**  
Opt-in: your companion joins your Minecraft world as a real player, plays on your spoken directions and reacts aloud to what happens ("found diamonds!"). **Off by default**: it runs model-written scripts in your world, so use your own or trusted servers.

**MCP tools**  
Attach MCP servers per companion, remote ones or ones on your own computer, with bearer auth and per-tool whitelists, all from the UI.

**OpenClaw**  
Opt-in (`openclaw_task`): your companion hands errands to your own [OpenClaw](https://github.com/openclaw/openclaw) agent, which carries them out through the messaging apps, accounts and skills you connected to it ("message my sister on WhatsApp that I'm running late"). Connect your Gateway in Settings → OpenClaw. **Off by default.**

**Games (Neuro API)**  
Your companion plays games built for Neuro-sama's open game API (Slay the Spire 2, Inscryption, Buckshot Roulette and many community mods) and talks it through with you. Eleven built-in mini-games, from chess to heads-up poker.

**Extensions**  
Drop-in folders that add your own companion tools, pages, voice engines and games.

## Yours

**A fully written crew**  
Eve, Ara, Rex, Sal and Leo: five companions with backstories, speech quirks and matching voices. Fork them or build your own.

**Portable companions**  
Export a companion as one zip (settings, avatar pack, lore, and on request memories and history) and import someone else's in one click. Avatar packs and memories travel on their own too.

**Self-hosted**  
One SQLite file, local file storage, a localhost-only server. API keys stay on your machine; speech-to-speech calls connect the browser straight to the provider with a short-lived token.
