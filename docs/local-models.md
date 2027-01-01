# Running companions on local models

A **voice setup** (Settings → Models & providers) splits a call into three engines:
speech to text, a text model as the brain, and a voice. Each can run on your
own computer instead of at xAI. Each companion picks its setup on the
Companions tab, and can run its text chat on the same brain.

There are two ways to do it:

- **Let Rexclaw run them.** One download button, nothing else to install.
  Start here: [The built-in models](#the-built-in-models).
- **Run your own servers** (LM Studio, Ollama and others) for a bigger or
  different model. See [The three servers](#the-three-servers).

This guide covers both, and which parts still need xAI.

## The built-in models

1. **Settings → Models & providers → Connections → This computer**, then
   **Download the recommended models** (4.7 GB, plus about 70 MB for the
   programs that run them).
2. **Add a voice setup that runs on this computer**, then **Save**.
3. Press **Test** on the setup. Make it the default, or pick it for one
   companion on the Companions tab, where you also choose their voice.

Nothing is downloaded until you ask, and **Remove** deletes a model again. It
works on 64-bit Windows and Linux and on Macs with Apple silicon; so far it
has only been tested on Windows.

| Stage | Model | Download | Notes |
|---|---|---|---|
| Speech to text | **Cohere Transcribe 2.0 Nano** (recommended) | 0.5 GB | 14 languages, English and Japanese included |
| | TinyASR | 0.04 GB | For older computers. Set the language in the setup |
| Brain | **Nemotron 3.5 Bolt E2B** (recommended) | 4.1 GB | About 2 GB of video memory |
| | Vision for Bolt E2B (optional) | 1.0 GB | Lets companions see your screen and pictures. About 1 GB more video memory |
| | Nemotron 3.5 Bolt E4B | 6.2 GB | Larger and better with tools. About 4 GB of video memory |
| | Vision for Bolt E4B (optional) | 1.0 GB | The same for Bolt E4B. On an 8 GB card, set **Context length** to 32,000 |
| | Gemma 4 E2B | 3.3 GB | The model Bolt E2B was trained from |
| Voice | **Phonon 31M** (recommended) | 0.1 GB | 84 natural ready-made voices in 17 accents. English only. Ignores the companion's voice speed |
| | Pocket TTS | 0.1 GB per language | 23 ready-made voices, or your own recording. English, French, German, Italian, Portuguese and Spanish |
| | ZONOS3 Mini | 1.2 GB | The same voices and eight anime-style ones, or your own recording. 43 languages, Japanese included. Slower to start |

Eve, Ara, Rex, Leo and Sal each have a voice of their own already. Other
companions use the setup's default until you pick one. None of these voice
models take speech tags such as laughs and sighs, so companions on them aren't
taught any.

**Hearing the voices.** **Samples** opens a list of a model's voices that all
say the same line, in any of nine languages when the model speaks them. Play
them one at a time or all in a row, and filter by companion, gender, accent
or style, or search the descriptions. It is beside each downloaded voice
model, in a voice setup, and in the companion editor, where **Use this voice**
picks one.

**What to expect.** On an RTX 3070 the companion starts speaking about a
second after you stop. The first call after starting the app takes several
seconds to load, and the very first one can take a minute. These brains are
small. They suit casual chat and roleplay, but forget details, describe their
own actions out loud, and sometimes say they did something without calling the
tool for it. For reliable tool use we recommend a cloud model; you can keep
the local speech and voice with it. If you want to stay local, Bolt E4B picks
the right tool far more often than E2B.

**For roleplay**, turn off **Short spoken replies** in the voice setup. Bolt
then writes longer scenes with more description.

**Seeing your screen and pictures.** Once Bolt E2B or E4B is downloaded, its
vision download appears under it. Nothing else to switch on: companions on
that brain then look at the screen you share and the pictures you send by
themselves, and nothing leaves the computer. A look takes one to three seconds
on an RTX 3070. Small text on a busy screen can still be misread.

**If they read their actions out loud** ("I lean forward and smile..."),
change their system prompt. Pick the local setup for the companion and open
the note under **Voice & brain**: it lists which lines to change.

### Your own voices

**A voice** is a clear recording of about 10 seconds: one person speaking, no
music. Any audio file works. Under **This computer → Your own voices**,
choose the recording, name it and press **Add voice**, then pick it like any
other voice. The mood of the recording carries over too. Use your own voice,
or one you have permission to use.

Adding it only keeps the recording. The voice model picked in the setup copies
it each time it speaks: **ZONOS3 Mini** copies a voice most closely, **Pocket
TTS** answers sooner.

**For Phonon**, make the voice on Gradium's website instead:

1. Sign in at [studio.gradium.ai](https://studio.gradium.ai) and make a voice,
   from a description or a recording.
2. Choose **Download for Phonon**. You get a `.safetensors` file.
3. Under **Your own voices**, press **Import a Phonon voice**, pick the file,
   name it and press **Add voice**.

Gradium's terms say what you may use such a voice for.

### Your own models

For a bigger or different model, put its `.gguf` file in the `local_models/own`
folder inside the app's data folder. **Your own models** under **This
computer** shows the full path. Subfolders are fine. Press **Refresh**:
Rexclaw works out whether it is a brain, a voice or speech to text. The first
time, **Download the program that runs them** may appear. Then pick the model
in your voice setup and save.

**A brain** runs on [llama.cpp](https://github.com/ggml-org/llama.cpp), so any
chat model in GGUF format that it supports works:

1. Download a chat model in GGUF format, for example from Hugging Face. LM
   Studio's downloads are the same files. `Q4_K_M` is the usual size to pick.
2. A model split into several files (`...-00001-of-00003.gguf`) needs all of
   them in the folder.
3. To let it see pictures, also download the vision file from the same page.
   Its name contains `mmproj`; if there are several, take the `F16` one. Put
   it in the same folder as the model. With more than one model, give each its
   own subfolder. Settings then says **sees pictures** next to the model.

Pick a model that:

- supports tools, or the companion can't change expression, move or remember;
- was made for at least 32,000 tokens (Settings shows the number);
- is smaller than your graphics card's free memory. The part that doesn't
  fit runs on the processor, which is much slower. If a model only just
  fits, lower **Context length** in the setup.

If a model doesn't start, the reason is in `local_models/llama.log`.

**A voice or speech to text** has to be a `.gguf` file made for
[audio.cpp](https://github.com/0xShug0/audio.cpp), the program Rexclaw runs
speech on. Its [model files](https://huggingface.co/audio-cpp/audio.cpp-gguf)
cover most open speech models. They run on your graphics card, next to the
brain and the avatar, so check the size against its free memory. One that can
copy a voice also gets your own recordings, and the ready-made ones that come
with Pocket TTS and ZONOS3 Mini.

For speech to text, the built-in Cohere Nano is the one to start with. These two
are worth trying when it doesn't suit you. Pick the file ending in `q8_0`:

| Model | Size | Good for | Licence |
|---|---|---|---|
| [Cohere Transcribe 2.0](https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/Cohere-Transcribe-2-GGUF) | 2.4 GB | Accuracy, above all in noise or away from the mic. The same 14 languages | Apache-2.0 |
| [Nemotron 3.5 ASR](https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/Nemotron-3.5-ASR-Streaming-0.6B-GGUF) | 0.9 GB | 15 languages the Nano doesn't have: Russian, Ukrainian, Hindi, Turkish, Swedish, Danish, Norwegian, Finnish, Estonian, Czech, Slovak, Hungarian, Romanian, Bulgarian and Croatian | OpenMDW 1.1 |

For laughs, whispers and other speech tags, try one of Fish Audio's open
models. Rexclaw teaches companions their tags by itself.

| Model | File | Graphics memory | Licence |
|---|---|---|---|
| **Drama 3** (October 2026, the newest) | [16 to 24 GB](https://huggingface.co/Jmica/Drama-3-GGUF) | More than the file's size | Free, also for paid work below 500,000 US dollars of yearly revenue, with conditions |
| **Drama 3 Small**, cut down by the community | [10 GB](https://huggingface.co/pentacoxian-dev/drama3-small-GGUF) | 12 GB. English and Japanese | The same |
| **S2 Pro** (March 2026) | [5 GB](https://huggingface.co/abhinand/Fish-Audio-S2-Pro-Q4_K-GGUF-audiocpp) or [6.3 GB](https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/Fish-Audio-S2-Pro-GGUF) | More than 8 GB for calls | Personal use only |

Only S2 Pro has been tried in Rexclaw so far. On an RTX 3070 (8 GB) its 5 GB
file needed about three seconds for each second of speech, too slow for calls.
To copy a recording these models also need the words spoken in it, which the
downloaded speech to text model writes down the first time.

Check each model's licence yourself. If one doesn't work, the reason is in
`local_models/audio-gpu.log`. A speech model in another format needs its own
server, added as a connection: see [The three servers](#the-three-servers).

**Memory.** The built-in speech models run on the processor, the brain on the
graphics card.
A model unused for 15 minutes gives its memory back, and everything stops
with the app.

## What works without xAI

Rexclaw runs with no xAI key at all. A companion on a fully local setup gets
these, all on your own computer:

- calls, and text chat on the setup's brain (with no xAI key, chat follows
  that brain even when the companion is set to Grok);
- summaries, chat titles and memory extraction, run on the brain its text
  chat uses — its conversations never leave the computer;
- the app's own tools: emotions, gestures, outfits, movement, memory, lore,
  affection, selfies, screenshots, group calls, companion texting, songs it
  has already learned;
- voice messages, recorded in its local call voice;
- images on ComfyUI (Settings → Local generation);
- attached images and `analyze_screen`, on a brain that sees: Bolt E2B or E4B with
  its vision download, or your own server set to **Can see images**.

The companion editor marks the tools that need more:

- **xAI**: multi-agent delegation and local computer tasks (Grok Build CLI).
  Without a key they're left out of the session.
- **xAI, OpenAI or Claude**: delegated tasks run on the companion's own brain
  when it is OpenAI or Claude, otherwise on Grok. With a local brain and no
  xAI key they're left out.
- **The Minecraft bot's planner** runs on the connection picked on the Games
  tab: Grok, OpenAI, Claude or a local server.
- **Web search** works with a local brain: Rexclaw searches public search
  engines itself ([DDGS](https://github.com/deedy5/ddgs)) and can open a
  result to read it. Free, no key. The words searched for and the pages opened
  go over the internet; the rest of the conversation stays on your computer. It
  is on by default: turn off **Web search** on the companion if you don't want
  that. A search engine sometimes turns a search away, so one may come back empty now
  and then.
- **Provider tools**: code execution runs at the brain's provider (xAI,
  OpenAI's own API or Anthropic), and X search is Grok's own. A brain on your
  own computer has neither.
- **MCP connections** (Companions → Edit → MCP connections) work with a
  local brain: Rexclaw connects to the servers itself.

Teaching a new song still needs xAI's voice: singing is built from its
per-character timings. Manga Diary's storyboard also runs on xAI.

## Conversation length

Each setup's brain has its own **Summarise at (tokens)** and summary word
limits. Settings → Conversation length holds the same settings for Grok
Realtime calls and Grok text chat. A brain is sent the whole conversation on
every request, so once a request reaches **Summarise at**, the older part is
summarised.

The defaults:

- **This computer:** 49,152 tokens, three quarters of the 65,536 the model
  runs with. It is never more than three quarters, so a shorter **Context
  length** or a model made for less lowers it too.
- **OpenAI-compatible brains:** 24,000 tokens, with summaries of
  1,500–3,000 words. That suits a model loaded with 32,000 tokens of context.
- **xAI brains:** 64,000 tokens.

The companion's prompt alone is about 18,000 tokens, so:

- load a local model with at least 32,000 tokens of context;
- keep **Summarise at** below the loaded length, with room for a reply.

Lower values keep replies quick, since a smaller request is read faster. This
helps on calls with a big model.

## The three servers

Anything that speaks the OpenAI API works. Under **Add connection**, presets
fill in the usual address:

| Stage | Suggested server | Preset address |
|---|---|---|
| Brain | [LM Studio](https://lmstudio.ai/) or [Ollama](https://ollama.com/) | `http://127.0.0.1:1234/v1` / `:11434/v1` |
| Speech to text | [speaches](https://github.com/speaches-ai/speaches) (faster-whisper) | `http://127.0.0.1:8000/v1` |
| Voice | [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI) | `http://127.0.0.1:8880/v1` |

For Japanese, two voice options:

- [Irodori-TTS-Server](https://github.com/Aratako/Irodori-TTS-Server) also
  serves `/v1/audio/speech`. Add it as an *OpenAI-compatible server* with its
  own address.
- Fish Audio has its own connection kind, but it is a paid cloud service, not
  local.

Then create a setup. Pick the connection for each stage, and fill in the
model names the servers expect. Press **Test** after saving: the brain
answers, the voice speaks a line, and the transcriber hears that line back.
Each step shows its timing.

## Fitting it on one graphics card

The avatar renderer shares the graphics card with whatever runs locally. On
an 8 GB card (an RTX 3070, say), a workable split is:

- **Brain on the GPU:** an 8–9B model at a 4-bit quant with 16–24k context
  takes about 6 GB.
- **Speech to text on the CPU:** faster-whisper `large-v3-turbo` at int8.
  Use `distil-large-v3` for English only.
- **Voice on the CPU:** Kokoro's ONNX build. Its first audio is about 1 s on
  CPU, against about 0.3 s on a GPU.

On a bigger card, move the voice to the GPU first. It is the stage you hear
waiting on.

## Choosing a brain

The brain needs reliable **tool calling**. A companion has 15–25 tools, and a
model that can't call them writes "[set_emotion: happy]" into its speech
instead. Rexclaw turns simple cues like that into real calls, but a model
that calls tools properly does much better.

Researched October 2026; check for newer releases:

- **Qwen3.5-9B** (Q4_K_S / IQ4_XS):
  - Strong tool calling for its size. The 4B scored 97.5% in an
    [LM Studio tool-calling test](https://www.jdhodges.com/blog/local-llms-on-tool-calling-2026-pt1-local-lm/).
  - Use a chat template with the community fixes
    ([fixed templates](https://huggingface.co/sudiptosarkar/Qwen-Fixed-Chat-Templates)).
  - Turn thinking off (see below).
- **Ministral 3 8B Instruct**: full attention, so prompt caching just works,
  and LM Studio parses its tool calls natively.
- **Qwen3.6-35B-A3B** (a mixture of experts, with the experts in system RAM):
  - Clearly smarter than the 9B.
  - Speed on an 8 GB card is borderline for voice: about 30 tokens/s,
    [measured at a 4k context](https://dev.to/alexchen31337/770-experiments-to-squeeze-30-toks-out-of-a-35b-moe-model-on-a-500-gpu-4il5).

Community finetunes and "abliterated" builds trade refusals for capability.
Reports say this can [weaken tool calling](https://nathan.sapwell.net/posts/glm47-flash-abliteration/),
so compare one against the stock model on your own companion before
switching.

If a small model drifts out of character or answers slowly, set the brain's
**Tools** to *No tools - talk only*. Every tool description is read on every
turn.

## LM Studio settings

- **Context length:** about 24,000 tokens. A companion's voice prompt runs
  to about 18,000.
- **Flash attention:** on, with the K and V cache at **Q8_0**. That halves
  the cache's memory.
- **GPU offload:** maximum for a dense model. For a mixture-of-experts model,
  use *Force Model Expert Weights onto CPU*.
- **Keep the model loaded:**
  - Load it with `lms load`, or give it no idle TTL.
  - A just-in-time model unloads after an hour idle, and the next call then
    waits for it to load
    ([TTL docs](https://lmstudio.ai/docs/developer/core/ttl-and-auto-evict)).
- **Turn thinking off for hybrid reasoning models:**
  - For Qwen3.5/3.6, put `{%- set enable_thinking = false %}` at the top of
    the prompt template.
  - Any `<think>` block that still comes through is never spoken or shown.
- **Parallel requests: 1.** Another request would evict the cached prompt.

**Prompt caching** makes the most difference to local speed.

- **How it works:** the server reuses the work already done on a prompt
  whose start hasn't changed. Rexclaw keeps the companion's prompt
  byte-identical through a call and across text messages; the current time
  goes in a note at the end.
- **What clears it:**
  - editing the companion,
  - a new memory in its core set,
  - a summary rewriting the history.

  The next reply after any of these reprocesses the whole prompt, which takes
  seconds on a mid-range card.
- **Hybrid-attention models need a current build:** Qwen3.5/3.6 and Gemma 4
  [reuse the cache](https://github.com/lmstudio-ai/lmstudio-bug-tracker/issues/1563)
  only on recent LM Studio and llama.cpp builds. Update LM Studio if every
  reply starts slowly.

## Turn taking

Setups with a local speech-to-text engine use Rexclaw's own turn detection,
on this computer:

- [Silero VAD](https://github.com/snakers4/silero-vad) hears speech start and
  stop.
- [Smart Turn](https://github.com/pipecat-ai/smart-turn) v3.2 judges from the
  audio whether you've finished a thought or are only pausing.

These are the defaults Pipecat uses. The settings are under **Turn taking**
on each setup.

With xAI speech to text, Smart Turn tells xAI to finish the transcript as
soon as you sound done. That takes about 0.45 s after you stop talking,
against about 1.2 s when waiting for xAI's own end-of-turn detection.

**Start replying early** (on by default, as in LiveKit Agents) starts the brain
on your live words the moment your turn sounds finished. That overlaps the
transcriber's last step, about 0.2 s. If the final words differ, the early
reply is dropped and the brain starts again, so a miss costs one extra
request. It needs live words: a streaming engine, or **Live words while you
talk** on a local one.

If the companion's voice through your speakers keeps interrupting it, raise
**Speech threshold**, or use headphones.
