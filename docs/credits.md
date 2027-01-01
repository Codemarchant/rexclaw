# Credits

[← README](../README.md) | [日本語](ja/credits.md)

Also in the app, under **Settings → Credits**. Licences are as stated by
each project.

- **[VRoid Project Motion Pack](https://vroid.pixiv.help/hc/en-us/articles/4402394424089)**: pixiv Inc. The bundled VRMA gesture clips. Commercial use permitted
  with credit.
- **[SoulFlame VRM Exporter](https://cucumberworks.github.io/vpm/)** (MIT,
  CucumberWorks): the `stretch` and `goodbye` gestures, from its sample
  motions.
- **[wLipSync](https://github.com/mrxz/wlipsync)** (MIT, Noeri Huisman, after
  hecomi's [uLipSync](https://github.com/hecomi/uLipSync)): the lip sync's
  vowel detection, with the voice profile from
  **[AIRI](https://github.com/moeru-ai/airi)** (MIT).
- **[likeness](https://github.com/raincrash/likeness)** (MIT, Sricharan
  Chiruvolu): how a tracked face becomes an avatar's mouth and gaze, for you
  on screen.
- **[Iki](https://github.com/zeikar/iki)** (MIT, Zeikar): plays the rigged
  2D avatars. Their *Lively* idle plays two motion recordings from
  **[AIRI](https://github.com/moeru-ai/airi)** (MIT, Neko Ayaka).
- **[@pixiv/three-vrm](https://github.com/pixiv/three-vrm)** (MIT): VRM
  avatar and VRMA animation runtime, on
  **[three.js](https://threejs.org)** (MIT).
- **[three-pathfinding](https://github.com/donmccurdy/three-pathfinding)**
  (MIT, Don McCurdy): finds the way across a 3D scene's navigation mesh.
- **[three-liltoon](https://github.com/mochiya-labs/three-liltoon)** (MIT,
  Mochiya): renders the lilToon materials of converted VRChat avatars; a
  port of **[lilToon](https://github.com/lilxyzw/lilToon)** (MIT, lilxyzw).
- **[Digital Life Project](https://github.com/dlp3d-ai/dlp3d.ai)** (MIT,
  S-Lab, Nanyang Technological University): source of the motion library in
  `assets/motion/dlp3d-ani` (the speaking gestures and idle fidgets),
  converted to VRMA by `tools/motion/dlp3d_npz2vrma.py`.
- **[Text-To-VRMA](https://github.com/Kirakun0328/text-to-vrma)** (MIT,
  Kiratchi): the separate app that makes the `generate_gesture` motions over
  its local HTTP API. Not bundled; you install and run it yourself.
- **[Freesound](https://freesound.org)** (CC0): the recording studio's
  recorded beds and music: `heartbeat-drone` and `void-drone` by bassimat,
  `relaxation-pads` and `angelic-pad` by PhonZz, `emanation` by Kronek9,
  `space-pad` and `cosmic-glow` by Andrewkn. Sources in
  `assets/audio/beds/CREDITS.md`. Also the built-in sound effects companions
  play in calls, by 29 Freesound contributors (all CC0), plus the Wilhelm
  scream from Wikimedia Commons (CC0 as tagged there), each listed with its
  source in `assets/audio/effects/CREDITS.md`.
- Companion background music: Kevin MacLeod,
  **[incompetech.com](https://incompetech.com)** (CC-BY 4.0): "Easy Lemon",
  "Clear Air", "Lobby Time", "Midnight Tale" and "Mirage"; "Hearth" by Rest
  You Sleeping Giant (CC-BY 4.0) and "Bubbles" by HoliznaCC0 (CC0), from the
  **[Free Music Archive](https://freemusicarchive.org)**; "Merchants and Sea
  Salt" by NBJDLukasAbsolute (CC0, OpenGameArt); Bach's Goldberg Aria by
  Kimiko Ishizaka (CC0) and Haydn's "Lark" Adagio by the Musopen String
  Quartet (public domain), from Wikimedia Commons. Sources in each avatar's
  `assets/avatars/<name>/CREDITS.md`.
- Rexmaw Raids music: from **[OpenGameArt](https://opengameart.org)**:
  "Pirate's Orchestra" by Dizzy Crow, "Fantasy: Rising Moon" and "Medieval:
  Victory Theme" by RandomMind (CC0), "Blackmoor Tides" and "Blackmoor
  Colossus" by Matthew Pablo (CC-BY 3.0); "Greta Sting" by Kevin MacLeod,
  **[incompetech.com](https://incompetech.com)** (CC-BY 4.0). Trimmed and
  looped for the game; sources in
  `web/public/games/night-raid/assets/CREDITS.txt`.
- **[WORLD](https://github.com/mmorise/World)** (modified BSD, Masanori
  Morise) via **[pyworld](https://github.com/JeremyCCHsu/Python-Wrapper-for-World-Vocoder)**
  (MIT): the vocoder the karaoke stage re-sings companions' voices with.
- **[LRCLIB](https://lrclib.net)**: synced lyrics for songs imported from a link.
- Voice Lab (optional download, not bundled):
  **[Ultimate RVC](https://github.com/JackismyShephard/ultimate-rvc)** (MIT),
  **[faster-whisper](https://github.com/SYSTRAN/faster-whisper)** (MIT),
  **[yt-dlp](https://github.com/yt-dlp/yt-dlp)** (Unlicense) and
  **[uv](https://github.com/astral-sh/uv)** (MIT/Apache-2.0).
- Voice pipeline: **[Silero VAD](https://github.com/snakers4/silero-vad)**
  (MIT, Silero Team), the bundled voice detector, and
  **[Smart Turn](https://github.com/pipecat-ai/smart-turn)** (BSD 2-Clause,
  Daily), the bundled end-of-turn model, whose audio features are ported from
  Pipecat (portions Apache-2.0, Hugging Face Transformers).
- **[DDGS](https://github.com/deedy5/ddgs)** (MIT): web search for brains
  without their own, built the way
  **[Hermes Agent](https://github.com/NousResearch/hermes-agent)** (MIT) does it.
- Built-in local models (optional downloads, not bundled), run by
  **[audio.cpp](https://github.com/0xShug0/audio.cpp)** (Apache-2.0) and
  **[llama.cpp](https://github.com/ggml-org/llama.cpp)** (MIT):
  Cohere Transcribe 2.0 Nano, TinyASR, ZONOS3-Mini (Zyphra), Phonon 31M
  (Gradium) and Gemma 4 (Google), all Apache-2.0, Nemotron 3.5 Bolt (NVIDIA,
  OpenMDW-1.1), and **[Pocket TTS](https://github.com/kyutai-labs/pocket-tts)**
  by Kyutai (CC-BY-4.0, converted for audio.cpp). The TinyASR file is a
  community conversion published as GPL-3.0.
- The ready-made voices for Pocket TTS and ZONOS3-Mini are recordings from
  **[Kyutai's voice library](https://huggingface.co/kyutai/tts-voices)**:
  volunteers of the
  [Unmute Voice Donation Project](https://unmute.sh/voice-donation) (CC0), and
  speakers of the
  [CSTR VCTK Corpus](https://datashare.ed.ac.uk/handle/10283/3443), University
  of Edinburgh (CC-BY-4.0), cleaned up by Kyutai. The names are ours.
- The eight anime-style voices for ZONOS3-Mini were designed from written
  descriptions with **[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS)**
  (Apache-2.0); no real person's voice was used.
- **[Vosk](https://alphacephei.com/vosk/)** (Apache-2.0): offline speech
  models for wake phrases.
- **[MediaPipe](https://github.com/google-ai-edge/mediapipe)** (Apache-2.0): the on-device face and hand models behind camera awareness.
- **[EmbeddingGemma 2](https://huggingface.co/google/embeddinggemma-2)**
  (Apache-2.0, Google DeepMind): the on-device model behind memory search.
- Neural body motion: the model is © Codemarchant, free for
  non-commercial use only and not covered by the MIT licence; terms in
  `server/neural_motion/models/neural_model/LICENSE-MODEL.md`.
- The homework games: music and sound effects made with
  **[ElevenLabs](https://elevenlabs.io)**, pictures with Grok Imagine. The
  music and sounds are part of the games, not covered by the MIT licence.
- Minecraft sidecar: **[Project AIRI](https://github.com/moeru-ai/airi)**
  (MIT) for the brain architecture,
  **[Mindcraft](https://github.com/mindcraft-bots/mindcraft)** (MIT) for the
  library patches, several skills and the building schematics, and
  **[PrismarineJS](https://github.com/PrismarineJS)** (MIT) for mineflayer.
  Full provenance in `game_integrations/minecraft/README.md`.
