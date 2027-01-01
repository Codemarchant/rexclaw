# クレジット

[← README](../README.ja-JP.md) | [English](../credits.md)

アプリ内では **設定 → クレジット** にもあります。ライセンスは各プロジェクト
の表記に従います。

- **[VRoid Project Motion Pack](https://vroid.pixiv.help/hc/ja/articles/4402394424089)**：pixiv Inc.。同梱の VRMA ジェスチャークリップ。クレジット表記により
  商用利用可。
- **[SoulFlame VRM Exporter](https://cucumberworks.github.io/vpm/)**（MIT、
  CucumberWorks）：`stretch` と `goodbye` のジェスチャー（サンプルモーション
  より）。
- **[wLipSync](https://github.com/mrxz/wlipsync)**（MIT、Noeri Huisman、hecomi の
  [uLipSync](https://github.com/hecomi/uLipSync) の移植）：リップシンクの母音検出。
  音声プロファイルは **[AIRI](https://github.com/moeru-ai/airi)**（MIT）のもの。
- **[likeness](https://github.com/raincrash/likeness)**（MIT、Sricharan
  Chiruvolu）：トラッキングした顔をアバターの口と視線に変える計算（画面に出るあなた）。
- **[Iki](https://github.com/zeikar/iki)**（MIT、Zeikar）：リグ付き 2D アバターの再生。
  待機モーション「いきいき」は **[AIRI](https://github.com/moeru-ai/airi)**
  （MIT、Neko Ayaka）のモーション録画 2 本を再生します。
- **[@pixiv/three-vrm](https://github.com/pixiv/three-vrm)**（MIT）：VRM
  アバターと VRMA アニメーションのランタイム。基盤は
  **[three.js](https://threejs.org)**（MIT）。
- **[three-pathfinding](https://github.com/donmccurdy/three-pathfinding)**
  （MIT、Don McCurdy）：3D シーンのナビゲーションメッシュ上の経路探索。
- **[three-liltoon](https://github.com/mochiya-labs/three-liltoon)**（MIT、
  Mochiya）：変換した VRChat アバターの lilToon マテリアルを描画します。
  **[lilToon](https://github.com/lilxyzw/lilToon)**（MIT、lilxyzw）の移植です。
- **[Digital Life Project](https://github.com/dlp3d-ai/dlp3d.ai)**（MIT、
  S-Lab, Nanyang Technological University）：`assets/motion/dlp3d-ani` の
  モーションライブラリ（発話ジェスチャーと待機中のフィジェット）の出典。
  `tools/motion/dlp3d_npz2vrma.py` で VRMA に変換しています。
- **[Text-To-VRMA](https://github.com/Kirakun0328/text-to-vrma)**（MIT、
  Kiratchi）：ローカル HTTP API 経由で `generate_gesture` のモーションを
  生成する別アプリ。同梱はしていません。ご自身でインストールして起動します。
- **[Freesound](https://freesound.org)**（CC0）：録音スタジオの録音ベッドと音楽：
  bassimat の `heartbeat-drone` と `void-drone`、PhonZz の `relaxation-pads` と
  `angelic-pad`、Kronek9 の `emanation`、Andrewkn の `space-pad` と
  `cosmic-glow`。出典は `assets/audio/beds/CREDITS.md` に記載。コンパニオンが
  通話中に鳴らす内蔵の効果音も Freesound の 29 人の投稿者によるもの（すべて
  CC0）で、Wikimedia Commons のウィルヘルムの叫び（同サイトの表示では CC0）も
  含みます。それぞれの出典は `assets/audio/effects/CREDITS.md` に記載。
- コンパニオンの BGM：Kevin MacLeod、
  **[incompetech.com](https://incompetech.com)**（CC-BY 4.0）の "Easy Lemon"、
  "Clear Air"、"Lobby Time"、"Midnight Tale"、"Mirage"。
  **[Free Music Archive](https://freemusicarchive.org)** から Rest You Sleeping
  Giant の "Hearth"（CC-BY 4.0）と HoliznaCC0 の "Bubbles"（CC0）。
  OpenGameArt から NBJDLukasAbsolute の "Merchants and Sea Salt"（CC0）。
  Wikimedia Commons から Kimiko Ishizaka によるバッハのゴルトベルク変奏曲アリア
  （CC0）と Musopen String Quartet によるハイドン「ひばり」のアダージョ
  （パブリックドメイン）。出典は各アバターの `assets/avatars/<名前>/CREDITS.md` に記載。
- Rexmaw Raids の音楽：**[OpenGameArt](https://opengameart.org)** から：
  Dizzy Crow の "Pirate's Orchestra"、RandomMind の "Fantasy: Rising Moon" と
  "Medieval: Victory Theme"（CC0）、Matthew Pablo の "Blackmoor Tides" と
  "Blackmoor Colossus"（CC-BY 3.0）。Kevin MacLeod の "Greta Sting"、
  **[incompetech.com](https://incompetech.com)**（CC-BY 4.0）。ゲーム用に
  トリミング・ループ加工しています。出典は
  `web/public/games/night-raid/assets/CREDITS.txt` に記載。
- **[WORLD](https://github.com/mmorise/World)**（修正 BSD、森勢将雅）と
  **[pyworld](https://github.com/JeremyCCHsu/Python-Wrapper-for-World-Vocoder)**
  （MIT）：カラオケステージでコンパニオンの声を歌声に変えるボコーダー。
- **[LRCLIB](https://lrclib.net)**：リンクから取り込んだ曲の同期歌詞。
- ボイスラボ（オプションのダウンロード、同梱なし）：
  **[Ultimate RVC](https://github.com/JackismyShephard/ultimate-rvc)**（MIT）、
  **[faster-whisper](https://github.com/SYSTRAN/faster-whisper)**（MIT）、
  **[yt-dlp](https://github.com/yt-dlp/yt-dlp)**（Unlicense）、
  **[uv](https://github.com/astral-sh/uv)**（MIT/Apache-2.0）。
- 音声パイプライン：同梱の音声検出
  **[Silero VAD](https://github.com/snakers4/silero-vad)**（MIT、Silero Team）
  と、同梱の発話終了判定モデル
  **[Smart Turn](https://github.com/pipecat-ai/smart-turn)**（BSD 2-Clause、
  Daily）。その音声特徴量のコードは Pipecat から移植（一部 Apache-2.0、
  Hugging Face Transformers）。
- **[DDGS](https://github.com/deedy5/ddgs)**（MIT）：自前の検索を持たない頭脳
  のためのウェブ検索。**[Hermes Agent](https://github.com/NousResearch/hermes-agent)**
  （MIT）のやり方にならっています。
- 内蔵ローカルモデル（オプションのダウンロード、同梱なし）。実行は
  **[audio.cpp](https://github.com/0xShug0/audio.cpp)**（Apache-2.0）と
  **[llama.cpp](https://github.com/ggml-org/llama.cpp)**（MIT）：
  Cohere Transcribe 2.0 Nano、TinyASR、ZONOS3-Mini（Zyphra）、Phonon 31M
  （Gradium）、Gemma 4（Google）はいずれも Apache-2.0、Nemotron 3.5 Bolt
  （NVIDIA）は OpenMDW-1.1、Kyutai の
  **[Pocket TTS](https://github.com/kyutai-labs/pocket-tts)** は CC-BY-4.0
  （audio.cpp 用の変換版）です。TinyASR のファイルは GPL-3.0 で公開されている
  コミュニティ変換版です。
- Pocket TTS と ZONOS3-Mini の既製の声は
  **[Kyutai の声のライブラリ](https://huggingface.co/kyutai/tts-voices)**
  の録音です。[Unmute Voice Donation Project](https://unmute.sh/voice-donation)
  のボランティアの声（CC0）と、エディンバラ大学の
  [CSTR VCTK Corpus](https://datashare.ed.ac.uk/handle/10283/3443) の話者の声
  （CC-BY-4.0）で、Kyutai がノイズを取り除いています。名前は独自に付けたものです。
- ZONOS3-Mini 用のアニメ風の声 8 種は、文章の説明から
  **[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS)**（Apache-2.0）で
  作ったもので、実在の人物の声は使っていません。
- **[Vosk](https://alphacephei.com/vosk/)**（Apache-2.0）：ウェイクフレーズ
  用のオフライン音声モデル。
- **[MediaPipe](https://github.com/google-ai-edge/mediapipe)**（Apache-2.0）：カメラ認識を支える端末内の顔・手モデル。
- **[EmbeddingGemma 2](https://huggingface.co/google/embeddinggemma-2)**
  （Apache-2.0、Google DeepMind）：記憶検索を支える端末内モデル。
- ニューラルボディモーション：モデルは © Codemarchant、非商用に限り
  無料で、MIT ライセンスの対象外です。条件は
  `server/neural_motion/models/neural_model/LICENSE-MODEL.md` に。
- 宿題のゲーム：音楽と効果音は **[ElevenLabs](https://elevenlabs.io)**、
  絵は Grok Imagine で制作。音楽と効果音はゲームの一部で、MIT ライセンスの
  対象外です。
- Minecraft サイドカー：ブレインのアーキテクチャは
  **[Project AIRI](https://github.com/moeru-ai/airi)**（MIT）、ライブラリの
  パッチ、いくつかのスキル、建築スキーマは
  **[Mindcraft](https://github.com/mindcraft-bots/mindcraft)**（MIT）、mineflayer
  は **[PrismarineJS](https://github.com/PrismarineJS)**（MIT）。詳細は
  `game_integrations/minecraft/README.md` を参照。
