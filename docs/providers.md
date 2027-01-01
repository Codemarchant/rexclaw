# Models, providers and costs

[← README](../README.md) | [日本語](ja/providers.md)

Which AI your companions think and speak with, how to set it up, and what it costs.

## Voice setups

**Grok Realtime** is built in: one xAI model hears you and answers, with the
most natural timing. A ready-made **Grok TTS pipeline (cheaper)** setup runs
xAI speech to text → Grok → Grok voice instead: listening costs ~$0.20 an
hour against Realtime's ~$3-4.80, plus the brain's tokens and the voice's
characters as they're used. Everything else is a **voice setup** you build in
**Settings → Models & providers**:

1. **Add connection**: a provider key or a local server, entered once.
   Presets cover OpenAI, Anthropic (Claude), Google Gemini, Groq, OpenRouter,
   DeepSeek, ElevenLabs, Fish Audio, Ollama, LM Studio, speaches and Kokoro-FastAPI.
   Any other OpenAI-compatible server works too. **This computer** is already
   there: models Rexclaw downloads and runs itself. After downloading them, add
   a voice setup that uses them ([guide](local-models.md#the-built-in-models)).
2. **Add voice setup**: calls run either on a speech-to-speech model
   (OpenAI Realtime) or as three stages you mix freely:

   | Stage | Runs on |
   |---|---|
   | Speech to text | xAI, OpenAI, Gemini, Groq, OpenRouter, or a local Whisper server |
   | Brain | Grok, OpenAI, Claude, Gemini, DeepSeek, Groq, OpenRouter, or a local model (LM Studio, Ollama, llama.cpp, vLLM) |
   | Voice | Grok voices, OpenAI, Gemini, ElevenLabs, Fish Audio, or a local voice (Kokoro, speaches) |

3. Press **Test** on the setup (**Test TTS** plays only the voice), then make it the **Default for companions**,
   or pick it per companion under **Companions → Edit → Voice & brain**.
   A companion can have its own voice on each setup, and its text chat can
   run on the same brain (**Text chat brain**).

The app's own tools (memory, avatar control, selfies, screen sharing, group
calls, texting, songs already learned) work on any brain, and three-stage
setups detect the end of your turn on your computer (Silero VAD + Smart
Turn). A few things depend on the provider, and the companion editor badges
each tool with what it needs:

- **Web search** works with every brain. Grok, OpenAI (its own API) and
  Claude search at their provider; a Gemini brain searches with Google Search
  and shows Google's search suggestions under the reply. For any other brain,
  local ones included, Rexclaw searches public search engines itself, free
  and without a key.
- **Code execution** runs at the brain's provider, so it needs a Grok, OpenAI
  (its own API) or Claude brain. X search is Grok only.
- **MCP connections** work with any brain: Rexclaw connects to them itself.
- **`delegate_task`** runs on the companion's own brain when that is OpenAI
  or Claude, otherwise on Grok.
- **Images and video** need an xAI key (Grok Imagine), a Venice AI key or
  your own ComfyUI server.
- **xAI only:** teaching a companion new songs, Manga Diary, multi-agent
  delegation and local computer tasks (Grok Build CLI).

An xAI key is optional: on a setup with no xAI stage, calls, text chat,
summaries and memory all run on that setup's providers, and with every stage
on your own computer the conversations never leave the machine. Web search is
the exception: with it on (the default), the words searched for and the pages
opened go over the internet. Turn off **Web search** on the companion to keep
everything local. The built-in downloads, hardware, model picks and LM Studio
settings are in
**[Running companions on local models](local-models.md)**.

## Venice AI (images and video)

The three media tools (`create_image`, `create_video`, `change_background`)
and 2D looks can render on **Venice AI** instead of Grok Imagine, with a
Venice API key. **Settings → Image and video generation**, **Venice AI** tab:

1. Enter the **API key** and press **Test connection**.
2. Pick the engine per tool (images, videos, backgrounds).
3. Pick a **model** per kind of request, from Venice's list. A field left
   empty switches that kind of request off. Lengths, sizes and shapes a
   model doesn't offer are fitted to the nearest it does.

## Local generation (ComfyUI)

The three media tools (`create_image`, `create_video`, `change_background`)
can render on your own **ComfyUI** server instead of Grok Imagine. Any
model ComfyUI runs works, with no per-generation billing.
**Settings → Image and video generation**, **Local (ComfyUI)** tab:

1. Enter the **ComfyUI URL** (default `http://127.0.0.1:8188`) and press
   **Test connection**. A rented pod works too: paste its proxy URL, and
   an optional auth header covers pods behind a password.
2. Pick the engine per tool, for example images and videos local and
   backgrounds still on Grok Imagine.
3. Load a workflow per capability (text to image, image edit, text to
   video, image to video). In ComfyUI open a template for the model you
   want, run it once so its models download, then **Workflow → Export
   (API)** and load that file. Nothing in the graph needs renaming. Put
   `{prompt}` inside the positive prompt text to keep the rest as a fixed
   style prefix.

On the local engine `include_self` on a video becomes the clip's opening
frame, there is no reference-to-video, extension, editing or voices, and
rendering takes minutes rather than seconds. The companion's **Image &
video tools** toggle still decides whether the tools are offered at all.

## Costs

Rexclaw is free. You pay your providers directly, and models on your own
computer cost nothing.

**Voice setups** bill per use, at each provider's rates: transcription
time, tokens, characters spoken. A quiet call costs little or nothing.

**Signed in with Grok**, xAI calls come out of your SuperGrok or X Premium
subscription's weekly allowance instead of API credits. xAI decides which
plans and features it covers; if it refuses the subscription, calls switch
to your API key when one is saved.

**Grok Realtime** on an API key bills by connection time, which is worth knowing:

- **Voice is billed per minute the call is open, not per minute you talk**:
  ~$0.05/min on `grok-voice-think-fast-1.0`, ~$0.08/min on 2.0. **Every
  companion in a group call bills its own connection**, so three in a call
  is roughly triple the rate whether they're speaking or not, and **muting
  doesn't stop it**. End calls instead of leaving them minimised. (xAI closes
  a call by itself after 15 minutes with no speech.)
- **Resuming a conversation costs ~$0.004 per message of unsummarised
  history**, since it is replayed to xAI to restore the companion's memory.
  Only what has built up since the last summary replays message by message,
  so a 250-message backlog is about **$1 every resume**.

Two settings cut that second cost:

- **Settings → Conversation length → Grok Realtime calls: summarise after**:
  lower it and conversations summarise more often, so less history piles up
  between resumes. The trade is a few more summary calls, and more of the
  conversation carried as a recap rather than word for word.
- **Settings → Grok Realtime calls → Roll up older history**: bundles old
  messages into one instead of hundreds, taking ~$1 to under a cent. Every
  word is still sent; only the shape changes, so recall of the bundled part
  may be slightly softer. On by default for new installs. It matters most if
  you dip in and out of a conversation for quick exchanges; on long calls
  the per-minute charge outweighs it anyway.

Tools (web and X search, MCP, image and video generation), text chats and
background summarisation bill on top. Real xAI spend:
[xAI console](https://console.x.ai) · rates: [xAI pricing](https://docs.x.ai/docs/models).
