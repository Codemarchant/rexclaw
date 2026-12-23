# Avatars

[← README](../README.md) | [日本語](ja/avatars.md)

Make your own companion in 3D or 2D, dress them, and share them.

## Avatar packs

Every companion has an avatar: a VRM character, a rigged 2D one (Iki) or a
2D PNG. Each can have
outfits, gesture clips and scene backgrounds. Two ways to make one: the **in-app editor**
(easiest), or by dropping a **pack folder** on disk (shareable / advanced).

### In the app: the Avatars tab

Click **New avatar**, give it a name, upload a **main VRM** (the only
required file), and fill in the **appearance**: a physical description
(face, hair, build…) plus the **main outfit**'s name and description. That's
what the companion knows about their own look: it goes into their prompt as
an *Appearance* section, so the persona prompt doesn't need an outfit
paragraph, and the outfit pickers (`change_outfit`, pictures of themselves)
call the main look by that name. Then optionally add:

- an **idle animation** (VRMA),
- **outfits**: extra VRMs of the same character, each with a description the
  model reads to decide when to wear it. Whatever the companion has on is
  remembered across reloads, restarts and companion switches,
- **custom gestures**: VRMA clips with a trigger name + description (looping
  optional),
- **backgrounds**: a built-in preset, an uploaded image, or a **GLB 3D
  scene** with scale / X-Y-Z offset / Y-rotation controls. A scene's own
  animations play on a loop. A mesh in it named `navmesh` (or ending in
  `-navmesh`) is never drawn: it marks where companions can walk, and they
  keep to it and find their way round the furniture.

Save, then pick it from the **Avatar** dropdown when editing a companion. Your
avatars are editable and deletable any time; the five **bundled** avatars are
read-only (to tweak one, create a new avatar instead). Files upload straight
into the pack as you add them, and the folder is named after the avatar on
save (shown in the editor as `data/avatars/<name>/`).

**Shared asset library:** drop a file into `data/assets/` once and pick it
from the **Library…** dropdown on any upload field. Every avatar references
that single copy (bundled scenes and gesture clips are in the picker too).

### Pack format (sharing / hand-authoring)

Under the hood each avatar is just a folder with an `avatar.json` manifest plus
its files. That is what the editor reads and writes, and what the
**Export**/**Import pack** buttons on the Avatars tab zip up and unpack (see
[Export & import](avatars.md#export-and-import)). The folder convention still works both
ways without the buttons: drop a pack folder into `data/avatars/` and restart,
or author one by hand. The five bundled packs in `assets/avatars/` double as
worked examples.

> **Windows desktop app:** the packaged app keeps its data under
> `%APPDATA%\Rexclaw\data\`, so custom packs go in
> `%APPDATA%\Rexclaw\data\avatars\<PackName>\` (paste that path into the
> Explorer address bar). Everything else works the same.

```
data/avatars/Kira/
├── avatar.json
├── kira_default.vrm
├── kira_winter.vrm
├── wave.vrma
└── beach.glb
```

```json
{
  "name": "Kira",
  "vrm": "kira_default.vrm",
  "physical_description": "what the character looks like: face, hair, build (fed to the LLM)",
  "main_outfit_name": "Lab coat",
  "main_outfit_description": "what the main VRM wears (fed to the LLM)",
  "vrma_idle": "idle.vrma",
  "restrict_base_gestures": true,
  "base_gestures": "greeting,goodbye,thinking",
  "outfits": [
    {"name": "Winter", "vrm": "kira_winter.vrm",
     "description": "what it looks like / when to wear it (fed to the LLM)"}
  ],
  "gestures": [
    {"enum": "wave_hello", "vrma": "wave.vrma", "loop": false,
     "description": "when to use it (fed to the LLM)"}
  ],
  "backgrounds": [
    {"name": "Charcoal", "type": "static", "preset": "vignette_charcoal"},
    {"name": "Beach", "type": "scene", "glb": "beach.glb",
     "scale": 1.0, "offset": [0, 0, 0], "rotation_y": 0, "is_default": true},
    {"name": "Loft", "type": "scene", "glb": "/user-assets/loft.glb"},
    {"name": "Poster", "type": "image", "image": "poster.jpg"},
    {"name": "Rain", "type": "video", "video": "rain.mp4"}
  ]
}
```

Notes: `video` backgrounds (`.mp4`/`.webm`) play as a muted loop behind the
companion, like an animated Imagine background. File references are
pack-relative filenames, or absolute web paths:
`/user-assets/…` for your shared `data/assets/` library (like `Loft` above),
`/assets/…` for bundled assets. Packs are re-scanned on every server start.

### Rigged 2D avatars (Iki)

A look can also be a **2D rig**: one drawing that turns its head, blinks,
talks, emotes and swings its hair, made with the open-source
**[Iki](https://github.com/zeikar/iki)**. In the avatar editor pick **2D rig
(Iki)** as the look's type and upload the `.iki` file. Emotions, gestures, the
face director, eye contact and lip-sync all drive it as they do a VRM, and the
companion can play the rig's own motions (an ear flick, a wave); they are read
from the file, and the avatar editor can keep them to a whitelist and reword
when each is played. **Tune
model** sets how far it moves and which of its expressions each emotion shows.
Each bundled companion has one in the wardrobe, such as Eve's *2D lab coat*.

To make one, use Iki's plugin for Claude Code or Codex on a front-facing
picture, or its [browser editor](https://zeikar.dev/iki/editor/) on layers you
already have. Drawings are flat, so they suit chat and close-ups; dances and
full-body poses need a VRM.

While the character only stands and talks it moves on an idle made for 2D: slow
sways, a head that follows the eyes and a body that follows the head. **Tune
model** can make it lively, or slower and more poised, or switch it to the 3D
models' one, and show a full-length drawing whole or from the waist up. A rig with raised forearms drawn
in follows the 3D gestures with its hands, a spin or backflip turns the whole
picture, and the pointer brushes the hair.

Eyes drawn for a feeling (hearts, stars, spirals) can be set per feeling and
level in **Tune model**.

**Your own 2D motions.** The avatar editor takes Live2D motion files
(`.motion3.json`), which
[VTube Studio records](https://github.com/DenchiSoft/VTubeStudio/wiki/Record-Animations)
from your own movement:

- **2D idle animation**, beside the VRMA one, is what every 2D look of the
  avatar stands on. It loops, and moves the head, body and arms; the face,
  blinks and gaze stay the companion's.
- **2D gestures → Add** makes one the companion can play while a 2D look is
  worn, with a name and a description like any custom gesture.

Files work across characters as far as they use Live2D's standard parameter
names. Head and body nearly always do; arms are usually named per model, and
what a drawing has no parameter for is left out. In a pack's `avatar.json` these
are `"motion_idle"`, and a `gestures` entry whose `"vrma"` is the motion file. An
`.iki` file that has a loop named `Idle` stands on that by itself.

### Where to get VRM models

- **[VRoid Studio](https://vroid.com/en/studio)**: pixiv's free character
  creator (Windows/macOS/Steam). Sculpt an anime character with sliders,
  paint clothes, export straight to `.vrm`. The easiest way to make a
  companion that's *yours*. Outfits are just separate exports of the same
  character.
- **[VRoid Hub](https://hub.vroid.com)**: thousands of ready-made VRM
  characters to download. **Check each model's usage license** (creators set
  per-model permissions for modification, redistribution, and commercial
  use) before bundling one into a pack.
- **[BOOTH](https://booth.pm)**: pixiv's marketplace, with a large paid (and
  free) VRM avatar scene if you want something more polished or exclusive.
- **Already have a VRChat avatar?** **[SoulFlame VRM Exporter](https://cucumberworks.github.io/vpm/)**
  (free, Unity + VRChat Creator Companion) converts it to VRM, including its
  PhysBones, lilToon/Poiyomi materials and Modular Avatar setup. Rexclaw
  renders lilToon materials natively, and plays the idle loops and gaze-following
  eyelids the exporter writes. Check the avatar's terms before converting.

Animation clips are `.vrma`. The bundled gesture pack (pixiv's VRoid Project
Motion Pack) covers the built-ins, and packs can add custom clips per avatar.

## Export and import

Everything is portable:

- **Companions** (download icon on the Companions tab): one zip with the
  companion's settings, plus the avatar pack, lore stories, memories,
  conversation history, heartbeats and idle events, each on its own toggle.
  The ones about you rather than the character (memories, history,
  heartbeats, idle events) default to off, and heartbeats and idle events
  always import switched off, ready to review. **Import** recreates it as a
  new companion; nothing is ever overwritten.
- **What never leaves:** MCP connections and provider connections, since
  they can carry keys. A companion's voice setup travels by name only: on
  import it links to a setup of the same name if you have one, otherwise it
  uses your default.
- **Avatars:** any avatar exports as a self-contained pack zip; **Import
  pack** accepts one, or any hand-zipped pack folder.
- **Memories** (History → Memories): a versioned JSON file, following the
  companion filter. Re-importing skips duplicates.

## Related projects

Making your own gesture clips? These convert motion data into the `.vrma`
format the avatars play:

- **[kimodo_NPZ_to_fbx_and_vrma](https://github.com/Codemarchant/kimodo_NPZ_to_fbx_and_vrma)**: convert KIMODO motion-capture NPZ output to FBX and VRMA.
- **[fbxgeneral2vrma](https://github.com/Codemarchant/fbxgeneral2vrma)**: convert FBX animations in awkward formats to VRMA. Pairs well with
  [Mixamo](https://www.mixamo.com)'s huge free FBX animation library, and
  with the FBX animation packs sold on [BOOTH](https://booth.pm/).
