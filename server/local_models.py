# Copyright 2026 Codemarchant
"""Models the app downloads and runs itself: hearing, a brain and a voice
on this computer, with nothing else to install.

MODELS is the catalogue: what each model is for, its files at a pinned
revision with their SHA-256, and how its server loads it. Adding or swapping
a model is an entry here; the Settings page, the voice setups' pickers and
the servers below all read the catalogue.

Three native servers do the work, each downloaded once with the first model
that needs it (RUNTIMES):

    audio   audio.cpp's audiocpp_server (Apache-2.0): speech to text and
            text to speech, on the processor. One process serves every
            installed speech model and loads each on first use.
    audio-gpu  the same program on the graphics card, for the user's own
            speech models, which can be too big for a processor.
    llama   llama.cpp's llama-server (MIT): the brain, on the graphics card
            when it fits. One model at a time.

All speak OpenAI's routes, so the engines are the OpenAI-compatible ones
pointed here (pipeline/stt.py LocalStt, llm.py LocalLlm, tts.py LocalTts),
on a built-in "This computer" connection (pipeline/setups.py). Nothing runs
until a companion uses it: using() starts what a request needs, and an idle
model gives its memory back after IDLE_UNLOAD_S.

Everything lives under data/local_models/; deleting that folder uninstalls
it all. Two of its folders are the user's to fill: voices/ takes recordings
to speak with (custom_voices), and own/ takes .gguf models of any role
(own_models).
"""
import asyncio
import concurrent.futures
import contextlib
import hashlib
import json
import logging
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import threading
import time
import wave
import zipfile
from pathlib import Path

import numpy as np
import requests

from . import media_fetch, voicelab
from .db import DATA_DIR
from .errors import UserError

_logger = logging.getLogger(__name__)

ROOT = DATA_DIR / 'local_models'
MODELS_DIR = ROOT / 'models'
RUNTIME_DIR = ROOT / 'runtime'
# The user's own voices, a file each: a recording (WAV), or a voice made for
# Phonon on Gradium's website ('own_voices' in MODELS).
VOICES_DIR = ROOT / 'voices'
# The user's own models, as .gguf files, in folders or not.
OWN_DIR = ROOT / 'own'
# A recording kept as a voice: shorter says too little about it, and ZONOS3
# reads at most a minute.
RECORDING_MIN_S, RECORDING_MAX_S = 3, 60
PRESET_VOICES_DIR = Path(__file__).resolve().parent.parent / 'assets' / 'local_voices'
MARKER = 'rexclaw-installed.json'

HF = 'https://huggingface.co/{repo}/resolve/{revision}/{path}'
GITHUB = 'https://github.com/{repo}/releases/download/{tag}/{asset}'

# How long an unused model keeps its memory: Hermes Agent's default for the
# models it manages.
IDLE_UNLOAD_S = 15 * 60

# A brain's context unless the voice setup says otherwise: Bolt's serving
# command uses it, and Hermes Agent wants about as much (64,000).
CONTEXT = 65536

# ---------------------------------------------------------------------------
# Catalogue
# ---------------------------------------------------------------------------

# Release builds by platform: (asset, bytes, SHA-256).
RUNTIMES = {
    'audio': {
        'name': 'audio.cpp', 'repo': '0xShug0/audio.cpp', 'tag': 'v0.9.10-preview',
        'exe': 'audiocpp_server',
        'builds': {
            'win-x64': ('audio-v0.9.10-preview-bin-windows-x64-cpu.zip', 41114352,
                        '77d6a943eaa561cc606d58938423caf5c34e3af2133cc8ec89b89573eedf8d94'),
            'mac-arm64': ('audio-v0.9.10-preview-bin-macos-arm64-metal.tar.gz', 47503546,
                          '090b762746f191343b185a98378f4c2c69d916f28d4a0cf5c943a90a6414fc9d'),
            'linux-x64': ('audio-v0.9.10-preview-bin-ubuntu-x64-cpu-portable.tar.gz', 83219746,
                          'b1ab60359ab20bfd9e0f7cbc2950405fbcdd878c81b8765e07fff6bba340dbaf'),
        },
    },
    'audio-gpu': {
        'name': 'audio.cpp', 'repo': '0xShug0/audio.cpp', 'tag': 'v0.9.10-preview',
        'exe': 'audiocpp_server',
        'builds': {
            'win-x64': ('audio-v0.9.10-preview-bin-windows-x64-vulkan-portable.zip', 60376256,
                        '3a80ed863d0e1fd348e27234ee64f9846135f12c135acd8e770a66658374e5b2'),
            'mac-arm64': ('audio-v0.9.10-preview-bin-macos-arm64-metal.tar.gz', 47503546,
                          '090b762746f191343b185a98378f4c2c69d916f28d4a0cf5c943a90a6414fc9d'),
            'linux-x64': ('audio-v0.9.10-preview-bin-ubuntu-x64-vulkan-portable.tar.gz', 97058937,
                          '7e402e38c77d9e361ee943096594130ee3ba2df7c296fe209e4dde00952ed703'),
        },
    },
    # Vulkan runs on NVIDIA, AMD and Intel cards with one 31 MB build; the
    # CUDA one is 780 MB and NVIDIA only.
    'llama': {
        'name': 'llama.cpp', 'repo': 'ggml-org/llama.cpp', 'tag': 'b13852',
        'exe': 'llama-server',
        'builds': {
            'win-x64': ('llama-b13852-bin-win-vulkan-x64.zip', 31258848,
                        'be9ab01bd55391629e8632b16af314a043e6b228c8ede02118f3bea07b31cdf9'),
            'mac-arm64': ('llama-b13852-bin-macos-arm64.tar.gz', 17993546,
                          '4c99ede323ea8b9ffcb6a87f809e2f9e343154f82f41163d0eeebd4b9b29337a'),
            'linux-x64': ('llama-b13852-bin-ubuntu-vulkan-x64.tar.gz', 33131723,
                          '708be63c07f224d916753ed9fbb2e8fb47f7959a82ad422c50290dbafcabd54f'),
        },
    },
}


def _hf(repo, revision, path, size, sha256, save_as=None):
    """One model file on Hugging Face, at a pinned commit."""
    return {'url': HF.format(repo=repo, revision=revision, path=path), 'bytes': size, 'sha256': sha256,
            'name': save_as or path.rsplit('/', 1)[-1]}


_ACG = ('audio-cpp/audio.cpp-gguf', '0dc9c9307387635eb7731ae879671026c6994824')
_ZONOS = ('Zyphra/ZONOS3-Mini', '8843977b1f3340c2bd8d7082692809ad5189e33c')
_PHONON_VOICES = ('gradium/phonon-voices', '6eb682034a8b7ddf8b0cc14664975b93f1bcb403')


# Phonon's ready-made English voices: all 41 adults (the 42nd is a child):
# (voice, label, file id, SHA-256). A file in the model's embeddings/ folder
# is a voice by its file name.
_PHONON = (
    ('marlowe', 'Marlowe - bubbly, warm, a laugh under every word', 'Bla6SbVMczYnOhfK',
     'f739e8c4c76ee7f92e7c94a82002748c8cd22e99582ac49f7b9b94cd63786e18'),
    ('zoey', 'Zoey - playful, upbeat', 'NbpkqMVS3CJeq2j8',
     '97c7f8c253413574406ab80dd23f49c3ebb2517163b00a9bf86b9c4cf43e7e23'),
    ('juniper', 'Juniper - cheerful, resonant', 'NIWIOv5vTi5eRMj8',
     '444378eb06b7c492b86e8fc7d13e4db1a3c0cf3e68891a960bf6f0a41a13ef35'),
    ('brooklyn', 'Brooklyn - effusive, girly charm', 'D6COLz20Hw7uh3UK',
     'b7bf782fc1bc8b4f6200becee34d2b40f97a11bdcea0d0385e0880a3d70fda8f'),
    ('harper', 'Harper - confident, friendly', '4SZHfMpw-p46Ywgs',
     '6b3da6e2d796a20c51af892c482bd6509fb88267a221aff83c870843dee2a123'),
    ('everly', 'Everly - soft-edged, relaxed', 'vjFyp2BcCyTlUmYb',
     '958ea94da14f46dd48c7f64adac11ed2ad2aa45f7ccd165dfebab5272664402e'),
    ('hadley', 'Hadley - even-toned, kind', 'bXwrkHhURL1VFJdG',
     'a879938aa9a2df0a8220bdadef88137929f71e887bd91e7db205bd5fa11661d2'),
    ('delia', 'Delia - low, grounded, sincere', 'nGzMHMPAWGaJFHOo',
     'a0c3dcb91b2247eca56536be9ae8e8becc1c807b1136c5fe101552d6a155b24a'),
    ('imogen', 'Imogen - bubbly, British', 'gDT1nz7Ie36ZhL-C',
     '1980ab3c35fa98a25b5f3b5e643fd852e14ca8a12a4a26b06aaf1abf2a8c68b1'),
    ('maeve', 'Maeve - sparky, British', '6PWnV0Nq4wu7RVBT',
     '56494ee67d533ad227ff0dfd0b1c13ff5aa91f1ad6e596e66c2986ba3005e844'),
    ('pippa', 'Pippa - upbeat, confident, British', 'uem82D50GRv2Dwma',
     'd41a8f01d6e33450f1ce062d332914da10beee99e585dab531750706f187c48a'),
    ('freya', 'Freya - glossy, girly chatter, British', 'GgfEkEJtxZR7gnpy',
     'eb3cd47418349e618408c16bea7153988b3ad04b41a6033039dd474a9a4dcd23'),
    ('lottie', 'Lottie - sparky, high energy, British', 'm9MxpY6IUGXtWp76',
     'a906ebf17e43fded12b3d6bd077abb2df33bc86eff51c1beeb82e5d416527db3'),
    ('elodie-rose', 'Elodie-Rose - sharp, enthusiastic, British', 'y9bQqIDnyxwqK01t',
     '21eade9d83b2e66b9364e1b6cd999a3a6704c000a71f27f34e05ace5cdfd58bb'),
    ('bryony', 'Bryony - rich, relaxed, British', 'gfP44RlHwr2kEwk7',
     'bcc207a73b7885e45b49ab633d3377a10158292e3a7cef9cd6764ad107f1cb9b'),
    ('tilly', 'Tilly - bright, welcoming, British', '4rdlkbxRv4m3UQTW',
     '1825368996affd46d115dc77a8e3b0b07dbc375e86109f8e3db44897d842c079'),
    ('morwenna', 'Morwenna - low, husky, almost whispered', 'nOykTmcH9ydsGGIc',
     '2ff2db91e70648623df8d42c0dcd7c336b2f14cb4362d602a20f292a4d862154'),
    ('snow-queen', 'The Snow Queen - cool, poised, regal', 'NIWoEurJHMJjyUTe',
     'bc8a8fcb95bb4f32d2d4376aa69d81b186b3ba2f8e9b6cb6a403b2b194590e85'),
    ('fairy-godmother', 'Fairy Godmother - older, velvety, soothing', 'QXNr0SvkukLB4wPq',
     'f390c09f5e279c0f2171995a534b92f5ca5c83443906879da68fc27445f89d89'),
    ('micah', 'Micah - buoyant, playful', '40QrMVgAxFiUnP9f',
     '0de1098d1051686a138d068e83ff09deb5053328bc74ec9541a1fdb90bfc24da'),
    ('miles', 'Miles - resonant, decisive', 'd9XCyhjo4JhkHF1d',
     'eab20e4f159b48cfbc01b1885804e24f681f80e7a64f909182763a4e3361bee8'),
    ('preston', 'Preston - clear, focused, low', 'qIxlZ7Ei8KvWlyQH',
     '6e04b84d3ae8751b22bca0a4f63936f9cb648f4f2182b2d0788071ea1c0b68a1'),
    ('sterling', 'Sterling - warm, theatrical', '6MFfc37kq0sBjBjy',
     '0447c106505097813fd0101518973934e288341b187adbfb2d0bf9b4c9a0c02e'),
    ('easton', 'Easton - punchy, close', 'LMDIYE0Oa377Qh6Z',
     '45c582673cb20edb04ddcca2b5a8865ddfb0a82599efadb269021e87d20fbdd4'),
    ('trevor', 'Trevor - buoyant, resonant', '0zLApsZfVLLNaEGl',
     'dc1341c8937af5534e6bbcc5c0fc5e7c10312229b59061228074f93683fe2261'),
    ('russell', 'Russell - high-energy, encouraging', '_6Aslh2DxfmnRLmP',
     'beae9e4030efce0a935fcb0f807dc0784d598bcaa87ad4aacb047436b1eaa411'),
    ('hugh', 'Hugh - soft, close, British', 'YyKcxPG7iIgS3jsK',
     '3169d74b47a54d1eb15e4c243f56393abe9fe90c7e1c308ecf96ee67618b152a'),
    ('spencer', 'Spencer - light, airy, patient, British', 'JOW0vchyswkQUMDS',
     'cc9ac1107b0ffce282374a19beb7bfa95847724e6b7afbac991b4ae4277d5e6d'),
    ('edwin', 'Edwin - firm, sincere, British', 'zUCxzrOrugTSis03',
     'ff1d0735b8b45710462b1d1f846da040f970c6eb62c7c2f36dbfb8e5bde74f1e'),
    ('alfie', 'Alfie - punchy, British', 'X6NceqF285Gr04gb',
     '4de75497fff3030168e8aa6dca23ffeb332b1bc8c25d0bf3507ceadac953ae9c'),
    ('toby', 'Toby - sparky, attentive, British', 'dME3IWyZBvmh1n1q',
     '09ab315c7f4b72b4d71e66cb756184cedfb1f14d222d096e115bf95bfe7b29dc'),
    ('teddy', 'Teddy - quick, lively, British', 'Zn7g6NxLqXlJb7Qi',
     'baea0ea9506f3237a5ebfc61afb7c72dbd189c5603b199ef42fbb00dbda379e0'),
    ('reuben', 'Reuben - confident, upbeat, British', 'CF0NgaMwHMMrHZn0',
     'dc537478eaadc1a5257fcda2e3501ab81e14c111a5d95a5838f350db2afd0f1a'),
    ('aldric', 'Master Aldric - wise old wizard', 'gSgG5Tor0GPEnqzC',
     'a83430cc022b85c83753f859f9e44f406651646dab994fced8ef7a9a88005971'),
    ('silas', 'Captain Silas Blackwater - old pirate, deep, gravelly', 'xPDpsV3F592srkjA',
     'a09f615b0084980ebc4076d71550bf73ccd8d4df076bbbee4a9beb523a1379d9'),
    ('bramwell', 'Sir Bramwell - pompous knight, booming', 'y2eiKxtQo2B67deU',
     'b3cea6789aeb58822af16ba08c4e5105d7febb840dcb67b47f426c19d1a8f209'),
    ('mortlake', 'Old Mortlake - gravedigger, raspy, half whispered', 'lX3LavMNdlIbgEHH',
     'd3f9429205e5906dcd3c78edaf7c9d5148c7e389e34c82c86f72f154adb5d923'),
    ('grub', 'Grub the Ogre - gruff, slow, good-natured', 'cYtsRSxV5q9IMehn',
     'b30fa847686ec1eb6be8c5bea4b6a5c5076ea66c3ff053cf98210a155d8aad1e'),
    ('vyrmathrax', 'Vyrmathrax the Ancient - dragon, very low, slow', 'xO8xQo3BrB8FuI6J',
     '63ab4b15427844a804480a1603774262e8903dee33cb279e2749860dbfaedd10'),
    ('azgorath', 'Azgorath - demon, impossibly deep', 'dGyGDKo2osj7h3s7',
     '83900e020c14946426614c6553c5a138ba6277e1aaa69832223bd0f0f8b73893'),
    ('the-thing', 'The Thing Under the Stairs - monster, breathy growl', 'GXaSqMEmOg12OIYb',
     'bfa37bac98aefbb9de80f792c47d01a0f9e3b94e73776169040c249c8b722759'),
)
# Phonon's voices made for other languages, which read English with an accent:
# (voice, label, gender, accent, file id, SHA-256). Picked from its 123
# (2027-01-01): those whose English a speech-to-text model heard right, and a
# woman and a man for every accent.
_PHONON_ABROAD = (
    ('clarice', 'Clarice - calm, deep authority', 'female', 'Brazilian', 'sGCMzFIA53ppIngM',
     'edbfd1498e78dab5a1f707c4ff5a169e887741abf4e78d2e9759d242cd32b25c'),
    ('coralie', 'Coralie - sweet, airy, quick', 'female', 'French', 'ZeSg853xFACESHHI',
     '21dd67c10f307aa48e1187f48159bb3d41b07d0cd17a3e6366efd508e6fe83a6'),
    ('lilou', 'Lilou - tender, full of laughter', 'female', 'French', '4iKxBtHBRzr1YOph',
     'c93483af64a9dd990e42264d2b6bb68909fcdff66873945acf7701e501d6e849'),
    ('maelys', 'Maëlys - eager, welcoming', 'female', 'French', 's048cR1l2Jmu4k3B',
     'f7b80c03210e3fd736de6596586305e9b7eb0e615047dd1cbb1b58fc3f92985f'),
    ('orianne', 'Orianne - light, sincere', 'female', 'French', 'TUk4X11S6UytB3G6',
     'cae40431c178258727313c8c4f7c037645ece7fc2f4287644cc7a7138ca4e90c'),
    ('lotta', 'Lotta - forward, lively', 'female', 'German', 'MOrDPn052KUlnKXk',
     'a0f55b29cf02a7bab15a9f8ff961f632e7f7a393b2c69a0ce2c4026e7a9c1742'),
    ('nele', 'Nele - rounded, easy-going', 'female', 'German', '2A2fFf8SkDEJ8nzx',
     '5d5ad59fdd4642cd162f082873b27f658705a5d8598957d6274b30bf4bd4dc0b'),
    ('svea', 'Svea - brisk, to the point', 'female', 'German', 'Adoh4wA9tp5QXJi9',
     '0179a71e0aa1e89320ed35da4c6dea30384f98d24ee931517916742ccf7e6002'),
    ('francesca', 'Francesca - light, patient', 'female', 'Italian', '1QupXFbRKqU8ni74',
     '3a5cc951d8efad5101223c1f328c6165f5eff0d1d434089ab14eded10931463d'),
    ('giulia', 'Giulia - confident, a little rough', 'female', 'Italian', '63hMklyfBFgOe0Im',
     '35883a600139dd2af12590bdf11679934583ce5ce9a51056fa7cbd0d1d1c28b8'),
    ('alba', 'Alba - soft, expressive', 'female', 'Spanish', 'u2UscyAnHilpiwmf',
     'edd14cc89944ec7a9b1a87cc6be6f371f1a56791d344d921f850e2106e6dee9e'),
    ('celia', 'Celia - sparky, firm', 'female', 'Spanish', 'rmLBOdHrfkFym9MM',
     '6ed37f47fe59674b0c9f2c099ab983d4a847ca14d09aedf80f1608a11148c757'),
    ('noa', 'Noa - glossy, confident, fast', 'female', 'Spanish', 'b6FvJAiokjdqIti4',
     '0bc37938a306a35f6c9f8ea53ccca14c5fc8b5575850f0cd15b352f4c3ce826e'),
    ('azucena', 'Azucena - steady, older', 'female', 'Mexican', 'KJpIQlbYrZPA4aLq',
     'b5bcbbce39a6332b2f79067be19688753c28c1fc4053bf41fd4608d54c24e1ee'),
    ('jimena', 'Jimena - crisp, sparky', 'female', 'Mexican', 'qG5BXOJYrKEnXLIX',
     '3d5590357dbd87b697a14573bbdc1f29e2abc5b6cd8a5e9ed3c98e325dede435'),
    ('rebeca', 'Rebeca - full, decisive', 'female', 'Mexican', 'Sx8m6WdXBG06zwZT',
     '8756dddf95fa449d0e5a8649c6a242a460329c53e2f870bbe6ed744d0573a251'),
    ('regina', 'Regina - confident, upbeat', 'female', 'Mexican', 's58clrg2fe0MO7Y-',
     'ab923d4fd9ed09954e3a91c61780bcd536f5bb5787e1d0541cb6ff56dd7ff531'),
    ('ingrid', 'Ingrid - chatty, relaxed', 'female', 'Dutch', 'TMGTBijOEMQhDd6x',
     'e8c1da0228eda6156c78af6538d70a5a79d3160e2af59a37eb45c5800aa07172'),
    ('marte', 'Marte - bright, warm, rounded', 'female', 'Norwegian', 'SiKWGHafDxoBjXeT',
     '0ae6323d2efd611a1e04f5ed8635e4c8262fac809402c5e767dc35b62ecf652c'),
    ('saga', 'Saga - attentive, unhurried', 'female', 'Swedish', 'FYQOG9zCxVD3xpaD',
     '20894d771219870a1609e7367e75f1e8a3c4db738eadbccee295fa65d54fda7e'),
    ('emmi', 'Emmi - cheerful, crisp', 'female', 'Finnish', 'gfk9VOQEKFfIIUez',
     '07866ea371a5799aa3096a3338bd36a166c75af7ee9363bf40b76385e6edd82b'),
    ('karolina', 'Karolina - friendly, silky', 'female', 'Polish', 'AdkkAibS2NuBXIoo',
     'bd8d51c3be84eea18fadde3f7d83ab6253de81c87504177b355bec85e13f2f3d'),
    ('tala', 'Tala - slightly husky, friendly', 'female', 'Arabic', 'ZNlfF1JSkEzvVvzA',
     '1ed830baa227bdfe8746f99f1340884750f806a99d8db4a4e9bc6218e70ea69c'),
    ('zainab', 'Zainab - dark, composed', 'female', 'Arabic', 'PUoFLcuDs7uLLVcB',
     'd2b827316eb59fd58692d02fbd365ea9c6a32ca47eda4a2b065395e67bdb74e1'),
    ('shreya', 'Shreya - breathy, soft', 'female', 'Indian', 'kZLaGesrIKfpKwyV',
     '8f7ffc3bc7c4c924cf93b857cec09eebb7a263c92ca03a32aa666d3d739183ab'),
    ('haruka', 'Haruka - cheerful, full', 'female', 'Japanese', 'DKEh7gWf5QisCWB8',
     '7d106cef03774548a452842ad8a593999bd6ab48e2f0a04cb762900d31723efe'),
    ('yui', 'Yui - calm, dry', 'female', 'Japanese', 'hbEXKABK1hUi4NQZ',
     'a1eb138d593925579ae0d72484f50b376164d9990c912b914f50b04f4f6cf581'),
    ('yerin', 'Yerin - silky, steady', 'female', 'Korean', 'm53CDWnTOObw46D8',
     '121018344214b41e4e63d735a552361840563daa22b21df15f0dbea37b2fb2f5'),
    ('kaua', 'Kauã - sparky, close', 'male', 'Brazilian', '6HftnVU1XqVBJS8t',
     'b0c3223c6de2597e3eef285e9def7998e9861b2056ee4784cddb29174bfc4dc4'),
    ('jules', 'Jules - animated, curious', 'male', 'French', 'YKeBw3OV1RgpdhLh',
     '16c1df0d46be869159d4a40c81b888eaa8dbc494045e57b24d293384149f008e'),
    ('anton', 'Anton - vibrant, engaging', 'male', 'German', '3ZKKapPOvuWFcw9f',
     'b645c79148a02f6cd2ef7a6b3658373166e19a9a1c49fb81408be5d79667e6cb'),
    ('matteo', 'Matteo - light, airy', 'male', 'Italian', '7P5WbpIP4WLo1Py8',
     'a6046ea4d5953c33e34d8fdd02ee914c128b57078e511ff014e02af24b5b9e21'),
    ('borja', 'Borja - resonant, punchy', 'male', 'Spanish', 'tIjCgP8v3RY8UpgM',
     'fc8828dcdad4a09b7066b9008b108b77976ec4880d531da7761ded9a431bd208'),
    ('yael', 'Yael - ringing, with a grin', 'male', 'Mexican', 'ALczEazoF4n6PmGl',
     'f4ebe6b59ebfa09339cb4c15c9c8f0af72fb6cecd9feb1f550dee0d95c8092c1'),
    ('maarten', 'Maarten - low, silky', 'male', 'Dutch', 'bdMubAaVnuVJ9YoF',
     '7a6324fb60d7d40ff6e03dd64205a16a218e06db4dd1a1d4a2cf73f74c4d76c2'),
    ('kjetil', 'Kjetil - calm, rough', 'male', 'Norwegian', '43ZbaUGrnA3H4fWf',
     'd3633ef69b757006aed087984f7f67d6b533951a74b8607253457ac5631a0da2'),
    ('fredrik', 'Fredrik - low, reassuring', 'male', 'Swedish', 'h3eV32E3eQhK6fq7',
     'c4d2b80cf4f6191b22eaf00d127d94ec550c1a2c9b60046cb68c6ecc96c8972d'),
    ('juha', 'Juha - soft, breathy', 'male', 'Finnish', 'CcbGTEi5TjGqfxy8',
     '52f8324afc82fb801dc868ea6381ed154668fabbd0af7c8a46e3cfd19c5652ff'),
    ('lukasz', 'Łukasz - slow, a storyteller', 'male', 'Polish', '0Pak5sD3E4uyVSpb',
     '05ee2d3e67b08ac442519e5486594adb22b47f2d69d7e52903b436139378ae99'),
    ('suhaib', 'Suhaib - warm, rough', 'male', 'Arabic', 'wqZDmYnNtlsuBaDn',
     '55a41a846b5710a8fdc494db066fde70c925e690155bdd9d449e6987559fe91e'),
    ('siddharth', 'Siddharth - rich, easy-going', 'male', 'Indian', 'Rvx7upiOiOQ1q1mC',
     '220bfa27601395abafcc9fa789688a1e912100cab1a9058b9fd61f8561bd0840'),
    ('haruto', 'Haruto - low, warm, clear', 'male', 'Japanese', 'oTELpIPLXz0V1T0X',
     'de4b23da9fa46f71ad2cd07cdf6d10d23b147fb209736f2b7acb38d139ce5600'),
    ('hyunwoo', 'Hyunwoo - gentle, slightly husky', 'male', 'Korean', '6IV9sp4Tw1mEQxLL',
     '62f7a751031d73296b89bad57a141d75822346a71df32dc43914415357a0da06'),
)
_PHONON_SUITS = {'freya': ('eve',), 'hadley': ('ara',), 'silas': ('rex',), 'preston': ('rex',),
                 'edwin': ('leo',), 'trevor': ('sal',), 'spencer': ('sal',)}
# Gradium's own sorting (voices.jsonl), except the characters' genders, which
# are ours; the two monsters have none.
_PHONON_MEN = {'micah', 'miles', 'preston', 'sterling', 'easton', 'trevor', 'russell', 'hugh', 'spencer',
               'edwin', 'alfie', 'toby', 'teddy', 'reuben', 'aldric', 'silas', 'bramwell', 'mortlake', 'grub',
               'azgorath'}
_PHONON_CHARACTERS = {'morwenna', 'snow-queen', 'fairy-godmother', 'aldric', 'silas', 'bramwell', 'mortlake',
                      'grub', 'vyrmathrax', 'azgorath', 'the-thing'}


def _phonon_tags(voice, label):
    character = voice in _PHONON_CHARACTERS
    return {'gender': ('' if voice in ('vyrmathrax', 'the-thing') else
                       'male' if voice in _PHONON_MEN else 'female'),
            'accent': '' if character else 'British' if label.endswith('British') else 'American',
            'style': 'character' if character else '', 'suits': _PHONON_SUITS.get(voice, ())}


# Every Phonon voice: (voice, label, tags, file id, SHA-256).
_PHONON_ALL = (
    *((voice, label, _phonon_tags(voice, label), file_id, sha) for voice, label, file_id, sha in _PHONON),
    *((voice, f'{label}, {accent}', {'gender': gender, 'accent': accent, 'style': '', 'suits': ()}, file_id, sha)
      for voice, label, gender, accent, file_id, sha in _PHONON_ABROAD))


# Ready-made voices for the models that copy a recording:
# ten seconds or so of a real person, from Kyutai's voice library. Its
# voice-donations/ are CC0 and its vctk/ CC-BY-4.0; the rest of that library
# is partly non-commercial, so check before adding more.
# (voice, label, gender, accent ('' = not stated by the library), companions it
# suits, path, bytes, SHA-256). The names are ours. `suits`, closest first, was ranked by a speaker recognition model on
# the preset companions' speech samples (2027-01-01).
_VOICE_LIBRARY = ('kyutai/tts-voices', '323332d33f997de8394f24a193e1a76df720e01a')
_LIBRARY = (
    ('callie', 'Callie - American, lively', 'female', 'American', ('eve', 'ara'),
     'vctk/p361_023_enhanced.wav', 671872,
     '396e7cbd066b0f3fb6d67fa26e7904076958239d736d4390f15b5fe88feb14cd'),
    ('nora', 'Nora - Canadian, bright', 'female', 'Canadian', ('ara', 'eve'),
     'vctk/p303_023_enhanced.wav', 823852,
     '60e3d26cdf2efdec5df712152c839928f4d5522821e6554ae11fd96c57ab1026'),
    ('paige', 'Paige - American, even', 'female', 'American', (),
     'vctk/p299_023_enhanced.wav', 677552,
     '6d5a9d1bb7a6d19e27fac1db58e7b4ba4e0b6470140ee38e5315e10a306d8274'),
    ('skye', 'Skye - steady, mid-pitched', 'female', '', (),
     'vctk/p300_023_enhanced.wav', 810936,
     '20dda731556a27079a4d8577d7c239c4016c8abe6bff9fc7061b7fecc00d71f9'),
    ('elise', 'Elise - light, higher', 'female', '', ('ara',),
     'vctk/p307_023_enhanced.wav', 754426,
     'bff500f7c087047746f85f455cc396da92ce228d9f2799ab16148bea2a89bf0d'),
    ('hattie', 'Hattie - British, steady', 'female', 'British', ('eve',),
     'vctk/p233_023_enhanced.wav', 675420,
     '5bacaf703700acff37966b3ce8c1274138dd5975704bcccd9084977395a46a19'),
    ('clara', 'Clara - British, lower', 'female', 'British', ('eve',),
     'vctk/p229_023_enhanced.wav', 691416,
     '309cf91a895830f15842b398f69a4962cb1f7e0bfab10e25dd27838e826c204b'),
    ('tess', 'Tess - British, easygoing', 'female', 'British', (),
     'vctk/p239_023_enhanced.wav', 603592,
     '2fc606759f8dfa04a0e8bdcb9d96355363efc30584e83956c24484ea34d9c772'),
    ('orla', 'Orla - Northern Irish, lively', 'female', 'Northern Irish', ('eve', 'ara'),
     'vctk/p238_023_enhanced.wav', 830488,
     '2245c6fd311608cbebea11a308ddefea8be46447706b2d147a8f40380ad5b208'),
    ('niamh', 'Niamh - Northern Irish, higher', 'female', 'Northern Irish', ('eve',),
     'vctk/p261_023_enhanced.wav', 628374,
     '536a4b3d7c9f7b9ddaa24d162aabf7019caf83af47edf91e20750d93c087a606'),
    ('wren', 'Wren - mid-pitched, steady', 'female', '', ('ara',),
     'voice-donations/4b70_enhanced.wav', 640044,
     '0e8f632268790dba4df10d814ae4324a731e9baa701191c73b2e30abd99b891b'),
    ('boone', 'Boone - very low, lively', 'male', '', ('rex', 'sal'),
     'voice-donations/Roscoe_enhanced.wav', 640044,
     'a49a2c1fae5c05112fa1b575789e24d62cab6eaa270f6f07c35fcafa1e771a14'),
    ('gideon', 'Gideon - low, steady', 'male', '', ('sal', 'rex'),
     'voice-donations/Narrum_enhanced.wav', 640044,
     'a3846859bbc09e4e15f96a3ea96af025cff7e6605770c551dec9b1c912ebe7b4'),
    ('barrett', 'Barrett - low, lively', 'male', '', ('sal', 'rex'),
     'voice-donations/Titorium_enhanced.wav', 640044,
     'e241f033948f0ed3c43d3925200a1da0af4e2d6f24526b2f20349c3157c6abd0'),
    ('jasper', 'Jasper - lighter, lively', 'male', '', ('sal',),
     'voice-donations/Lake_enhanced.wav', 640044,
     '13b9e232d9ab07a3398380916491f043cb5c46a9142ece2236be30cb2f42bed2'),
    ('nate', 'Nate - very low, steady', 'male', '', ('rex', 'sal'),
     'vctk/p360_023_enhanced.wav', 751140,
     'b6743e9195e5e3fd34fe9d1633ae93f7ffab787b249e45f6467d7d6f7a6ee6ad'),
    ('declan', 'Declan - Northern Irish, low', 'male', 'Northern Irish', ('rex', 'sal'),
     'vctk/p304_023_enhanced.wav', 681968,
     '16c0b33de3a65ec79932b451a1f4eac52801e887f2a37f33bbee4f9d39621f76'),
    ('ronan', 'Ronan - low, steady', 'male', '', ('leo',),
     'vctk/p278_023_enhanced.wav', 707516,
     '35b7f1ebc97073bee1999c5e3d1b5e787a71c66925e3f719b0eebc5cca39b629'),
    ('laurence', 'Laurence - low, smooth', 'male', '', ('leo',),
     'voice-donations/30c5_enhanced.wav', 640044,
     '1b7fc8c4577b375847fa9f123a64217ffda9086c6192b2e936e47c006dfa2f07'),
    ('rupert', 'Rupert - British, even', 'male', 'British', ('leo',),
     'vctk/p259_023_enhanced.wav', 717182,
     '7aba504fe0b3b16478b69eb27ce6007e3cb42b0c1915b5f1c6a6024ae37d679b'),
    ('callum', 'Callum - Scottish, even', 'male', 'Scottish', ('leo',),
     'vctk/p285_023_enhanced.wav', 632852,
     '47992679a621cb379abddc6f264ce8b03f95c2d7ae8386bcc3b7c28da51e3f51'),
    ('finn', 'Finn - even, mid-pitched', 'male', '', ('leo',),
     'vctk/p298_023_enhanced.wav', 627552,
     'dbd6744e8c5ef4efa5558f9521455f99685b8e69423442f4dce9573794b83e60'),
    ('felix', 'Felix - lighter, lively', 'male', '', (),
     'voice-donations/8dc9_enhanced.wav', 640044,
     '9270b0265e9db1590ed2967b01750aa9b66409ad11a25129cb94ae3dd9ad9c5d'),
)


def _library_files():
    return [_hf(*_VOICE_LIBRARY, path, size, sha, save_as=f'voices/{voice}.wav')
            for voice, *_, path, size, sha in _LIBRARY]


# What both models that copy a recording offer from it.
_COPIES = {'own_voices': '.wav', 'voices': tuple(
               (voice, label, {'gender': gender, 'accent': accent, 'suits': suits})
               for voice, label, gender, accent, suits, *_ in _LIBRARY),
           'like': {'eve': 'callie', 'ara': 'nora', 'rex': 'boone', 'leo': 'laurence', 'sal': 'gideon'}}


def _pocket(language, code, size, sha256):
    """Pocket TTS is a model per language."""
    folder = language.lower()
    return {
        'role': 'tts', 'runtime': 'audio', 'name': 'Pocket TTS' if language == 'English' else f'Pocket TTS {language}',
        'note': 'By Kyutai. Quick, natural voices. Can copy a recording.' if language == 'English' else '',
        'variant_of': None if language == 'English' else 'pocket-english',
        'license': 'CC-BY-4.0',
        'languages': [code],
        'files': [_hf(*_ACG, f'PocketTTS-GGUF/{folder}/pocket-tts-{folder}-q8_0.gguf', size, sha256),
                  *_library_files()],
        'entry': {'family': 'pocket_tts', 'task': 'tts', 'mode': 'streaming'}, 'rate': 24000, **_COPIES}


# The first model of each role is the one a new voice setup starts with.
#   role      'stt' | 'llm' | 'tts' (the voice setup stage it serves), or
#             'vision' (an add-on that lets one brain see pictures)
#   runtime   which server loads it (RUNTIMES)
#   files     the download; `main` names the file the server is given
#   entry     audio server: the model's config entry besides id and path
#   voices    tts: ready-made voices, (voice, label, tags), first = its
#             default. Tags, to filter by: gender, accent, style, suits
#             (companions, closest first)
#   like      tts: {Grok voice: the voice a companion with it gets unless one is picked}
#   rate      tts: sample rate of its streamed audio
#   speaking_rate_bps  tts: the pace to ask for, for a model that takes one
#   context   llm: the longest conversation it was made for, in tokens
#   own_voices  tts: the user's voices it speaks with (VOICES_DIR), by file
#             type: '.wav' recordings, '.safetensors' voices made for Phonon
#   part_of   vision: the brain it belongs to
#   variant_of  the same model for another language, listed under this one
#   reference_text  tts: it also wants the words of the recording it copies
MODELS = {
    'cohere-nano': {
        'role': 'stt', 'runtime': 'audio', 'name': 'Cohere Transcribe 2.0 Nano',
        'note': 'English, Japanese and 12 other languages.',
        'license': 'Apache-2.0',
        'files': [_hf(*_ACG, 'Cohere-Transcribe-2-GGUF/cohere-transcribe-2.0-nano-q8_0.gguf', 544394400,
                      'c2df7d2113cb12d230e04153ffc3610284f69d5eeb7b7f9735492ce5ef039fbe')],
        'entry': {'family': 'cohere_asr2', 'task': 'asr', 'mode': 'offline'},
    },
    'tinyasr-en': {
        'role': 'stt', 'runtime': 'audio', 'name': 'TinyASR',
        'note': 'For older computers. English, Spanish, Italian or Portuguese, set in the voice setup.',
        # Telegram's model is Apache-2.0; this community conversion of it is
        # published as GPL-3.0.
        'license': 'GPL-3.0',
        'files': [_hf('amx-community/TinyASR-GGUF', '56a6230b4e486b5cd00caff028644a8051bc3992',
                      'tinyasr-en-es-it-pt-q4_0.gguf', 41330560,
                      '8542dcf93d0c1624d62c5489fe24d39032d8e7bc4675177db93003bd9cf607f8')],
        'entry': {'family': 'tinyasr', 'task': 'asr', 'mode': 'offline'},
        'language': 'en',   # it has no detection: every request names one
    },
    'bolt-e2b': {
        'role': 'llm', 'runtime': 'llama', 'name': 'Nemotron 3.5 Bolt E2B',
        'note': 'By NVIDIA. The lightest, made for voice characters.',
        'license': 'OpenMDW-1.1',
        'files': [_hf('nvidia/NVIDIA-Nemotron-3.5-Bolt-E2B-2GB', 'e665aaf067ff0afb75a3501ed94d9350432632fd',
                      'Nemotron-3.5-Bolt-E2B-Q4_K_M.gguf', 4094252352,
                      'ca72b685d193c997f7a118aa00d95bf82b6ca69de7b91e540b4b602ac570c014')],
        # The card's serving command and recommended sampling.
        'context': 65536, 'sampling': {'temperature': 1.0, 'top_p': 0.95}, 'conversational': True,
    },
    'bolt-e4b': {
        'role': 'llm', 'runtime': 'llama', 'name': 'Nemotron 3.5 Bolt E4B',
        'note': 'By NVIDIA. Larger and better with tools. Needs about 4 GB of graphics memory.',
        'license': 'OpenMDW-1.1',
        'files': [_hf('nvidia/NVIDIA-Nemotron-3.5-Bolt-E4B-4GB', 'f42033d1f1cbbb6c01610ee05d33644e7a611f49',
                      'Nemotron-3.5-Bolt-E4B-Q4_K_M.gguf', 6180446624,
                      '813360d24b7a366bd376f6ad479d4064d33c00568a9ca69eee514832f31f6514')],
        'context': 65536, 'sampling': {'temperature': 1.0, 'top_p': 0.95}, 'conversational': True,
    },
    'gemma-4-e2b': {
        'role': 'llm', 'runtime': 'llama', 'name': 'Gemma 4 E2B',
        'note': 'By Google. The model Bolt E2B is based on.',
        'license': 'Apache-2.0',
        'files': [_hf('google/gemma-4-E2B-it-qat-q4_0-gguf', '675cff42a74c774d6cb76f76d8eacb49b48c9b93',
                      'gemma-4-E2B_q4_0-it.gguf', 3349516256,
                      'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634')],
        'context': 65536, 'sampling': {}, 'conversational': False,
    },
    'bolt-e2b-vision': {
        'role': 'vision', 'runtime': 'llama', 'name': 'Vision for Bolt E2B', 'part_of': 'bolt-e2b',
        'note': 'Optional. Lets companions see your screen and pictures. Uses 1 GB more graphics memory.',
        'license': 'OpenMDW-1.1',
        'files': [_hf('nvidia/NVIDIA-Nemotron-3.5-Bolt-E2B-2GB', 'e665aaf067ff0afb75a3501ed94d9350432632fd',
                      'mmproj-e2b-bf16.gguf', 986834656,
                      '6d5ecdca5a0691aa082b8eb9179df301771b5ab08c63dcca4cf0c3a30c320e34')],
    },
    'bolt-e4b-vision': {
        'role': 'vision', 'runtime': 'llama', 'name': 'Vision for Bolt E4B', 'part_of': 'bolt-e4b',
        # RTX 3070 with 2 GB in use elsewhere: 2 s a picture with a context of
        # 32,768, 6 s with 65,536 (2027-01-01).
        'note': 'Optional. Lets companions see your screen and pictures. On an 8 GB graphics card, set '
                'Context length to 32,000 in the voice setup.',
        'license': 'OpenMDW-1.1',
        'files': [_hf('nvidia/NVIDIA-Nemotron-3.5-Bolt-E4B-4GB', 'f42033d1f1cbbb6c01610ee05d33644e7a611f49',
                      'Nemotron-3.5-Bolt-E4B-mmproj-BF16.gguf', 991551840,
                      'c63a6789192d19d8880b0a63c2d56cbda10a3e8f647ed3fd25deceb0bd00244b')],
    },
    'phonon-31m': {
        'role': 'tts', 'runtime': 'audio', 'name': 'Phonon 31M',
        'note': 'By Gradium. The quickest, with 84 voices in 17 accents. English only.',
        'license': 'Apache-2.0',
        'languages': ['en'],
        'files': [
            _hf('gradium/phonon-31m-en-audiocpp', '55e1eabdb970e2bc5e8e5578f80798f0487ea5fa',
                'phonon-31m-en-q8_0.gguf', 85204768,
                '0545ad0c500015477b4fbef004810d8d1ba6aca5ccc7cbcde1dc9c7ba9556b05'),
            _hf('gradium/phonon-31m-en-audiocpp', '55e1eabdb970e2bc5e8e5578f80798f0487ea5fa',
                'default-voice.safetensors', 256136,
                'f739e8c4c76ee7f92e7c94a82002748c8cd22e99582ac49f7b9b94cd63786e18'),
            *(_hf(*_PHONON_VOICES, f'voices/{file_id}.safetensors', 256136, sha,
                  save_as=f'embeddings/{voice}.safetensors') for voice, _, _, file_id, sha in _PHONON_ALL)],
        'entry': {'family': 'gradium_phonon', 'task': 'tts', 'mode': 'streaming'},
        # The server is given the folder: that is where it finds embeddings/.
        'folder': True, 'rate': 24000, 'own_voices': '.safetensors',
        'voices': tuple((voice, label, tags) for voice, label, tags, _, _ in _PHONON_ALL),
        # Picked by ear for the preset companions (2027-01-01).
        'like': {'eve': 'freya', 'ara': 'hadley', 'rex': 'silas', 'leo': 'edwin', 'sal': 'trevor'},
    },
    'pocket-english': _pocket('English', 'en', 127867968,
                           '3f71cf6a51f93c2f2e554e98970a3f49fb9a98d0c64bed5a815e65be3d2ff588'),
    'pocket-french': _pocket('French', 'fr', 128117408,
                          'ae7e6d536c20245d216a7ec9404124cf67f913380bf41a6380c55d6ca9dbaef5'),
    'pocket-german': _pocket('German', 'de', 127868448,
                          'd99a966c42026dbe119863ad8a8c96ddd3c8d2e800dfe2ab75a0caa579293268'),
    'pocket-italian': _pocket('Italian', 'it', 127868704,
                           'aa25eb6c0d73fa90a26c07ed5453f44c321ff483b33e96e5c3693b6f76ef9149'),
    'pocket-portuguese': _pocket('Portuguese', 'pt', 127869632,
                              'e6e76fde1770586b11fab5a7d4fa07006d911098718991e242ca6006bd0513cd'),
    'pocket-spanish': _pocket('Spanish', 'es', 127869504,
                           'd2645064c191d0b9b8daf6d24d2b8a310d89f694c9b3523c1258bc9455adcaff'),
    'zonos3-mini': {
        'role': 'tts', 'runtime': 'audio', 'name': 'ZONOS3 Mini',
        'note': 'By Zyphra. Copies a recording best. 43 languages, but slower to start.',
        'license': 'Apache-2.0',
        'files': [
            _hf(*_ZONOS, 'gguf/backbone-ptq.gguf', 663150624,
                '66fceb6d73a8c30bde80249e4112bb308380ab7f3384fa11c8e4048115e4ceec'),
            _hf(*_ZONOS, 'gguf/zac-keep2.gguf', 452325440,
                '834e5b70b88294afc3c702a478487e0664dcc6b574c16fc6167d72444aabeafd'),
            _hf(*_ZONOS, 'gguf/spk-encoder.gguf', 45385728,
                '9539f340b70be246005403b9c254732e180e85e0b3c57fb1973f0d6bc6c59bdc'),
            *_library_files()],
        'entry': {'family': 'zonos3', 'task': 'tts', 'mode': 'streaming'},
        'rate': 44100, 'preset_dir': 'zonos3', **_COPIES,
        # Always asked for (scaled by the companion's voice speed): without a
        # speaking rate it goes on talking nonsense after a short line - 9 of
        # 16 lines like "Yeah, me too.", none of 20 at 12 bytes a second
        # (2026-12-31), its pace on ordinary sentences.
        'speaking_rate_bps': 12,
    },
}


def models_for(role):
    return {k: m for k, m in MODELS.items() if m['role'] == role}


def default_model(role):
    return next(iter(models_for(role)))


def model_options(role):
    """The voice setup's model picker, as a select field's options."""
    own = {k: m for k, m in own_models().items() if m['role'] == role}
    return tuple((k, m['name']) for k, m in {**models_for(role), **own}.items())


def get(key):
    """A model by key, from the catalogue or the user's own, or None."""
    if str(key or '').startswith(OWN):
        return own_models().get(key)
    return MODELS.get(key)


def _platform():
    machine = platform.machine().lower()
    if sys.platform == 'win32' and machine in ('amd64', 'x86_64'):
        return 'win-x64'
    if sys.platform == 'darwin' and machine == 'arm64':
        return 'mac-arm64'
    if sys.platform.startswith('linux') and machine in ('amd64', 'x86_64'):
        return 'linux-x64'
    return None


# ---------------------------------------------------------------------------
# The user's own models
# ---------------------------------------------------------------------------

OWN = 'own:'          # + the file's path inside OWN_DIR, as a model key
_GGUF_TYPES = {0: 'B', 1: 'b', 2: 'H', 3: 'h', 4: 'I', 5: 'i', 6: 'f', 7: '?', 10: 'Q', 11: 'q', 12: 'd'}
_GGUF_STRING, _GGUF_ARRAY = 8, 9
_gguf_seen = {}       # path -> ((mtime, size), what its header says)
_specs = {}           # path -> audio.cpp's description of a kind of model


def _gguf_header(path):
    """What a .gguf file says about itself, as far as its vocabulary (which
    comes last and is long). Raises when it is no such file."""
    size = os.path.getsize(path)
    with open(path, 'rb') as f:
        def number(fmt):
            return struct.unpack('<' + fmt, f.read(struct.calcsize('<' + fmt)))[0]

        def value(kind):
            if kind == _GGUF_STRING:
                length = number('Q')
                if length > size:
                    raise ValueError('a text longer than the file')
                return f.read(length).decode('utf-8', 'replace')
            if kind == _GGUF_ARRAY:
                # Skipped: none is needed, and a speech model's are long.
                item, count = number('I'), number('Q')
                if item in _GGUF_TYPES:
                    f.seek(count * struct.calcsize('<' + _GGUF_TYPES[item]), os.SEEK_CUR)
                else:
                    for _ in range(count):
                        if item == _GGUF_STRING:
                            f.seek(number('Q'), os.SEEK_CUR)
                        else:
                            value(item)
                return None
            return number(_GGUF_TYPES[kind])

        if f.read(4) != b'GGUF':
            raise ValueError('not a GGUF file')
        number('I')   # version
        number('Q')   # tensors
        found = {}
        for _ in range(number('Q')):
            key = value(_GGUF_STRING)
            if key.startswith('tokenizer.'):
                break
            found[key] = value(number('I'))
        return found


def _speech_spec(header, exe):
    """audio.cpp's description of the kind of model this is: its tasks, modes
    and options. {} when it is no speech model audio.cpp knows, or its
    program (`exe`) isn't downloaded yet."""
    family = str(header.get('audiocpp.model_spec.family') or header.get('general.architecture') or '')
    path = exe and exe.parent / 'model_specs' / f'{family}.json'
    if not path or not re.fullmatch(r'[\w.-]+', family) or not path.is_file():
        return {}
    if path not in _specs:
        _specs[path] = json.loads(path.read_text(encoding='utf-8'))
    return _specs[path]


def _own_speech(header, spec):
    """What MODELS says about a speech model, for one of the user's. Its role
    is None until audio.cpp is here to tell what it does."""
    tasks = spec.get('tasks') or ()
    role = 'tts' if 'tts' in tasks else 'stt' if 'asr' in tasks else None
    out = {'role': role, 'runtime': 'audio-gpu'}
    if not role:
        return out
    out['entry'] = {'family': spec['family'], 'task': 'asr' if role == 'stt' else 'tts',
                    'mode': 'streaming' if role == 'tts' and 'streaming' in (spec.get('modes') or ()) else 'offline'}
    if role == 'stt':
        out['languages'] = spec.get('languages') or ()
    if role == 'tts' and 'clone' in tasks:
        out.update(_COPIES, voices=tuple(v for v in _COPIES['voices'] if _library_voice(v[0])))
        out['reference_text'] = any(o.get('name') == 'reference_text'
                                    for o in (spec.get('options') or {}).get('request') or ())
    return out


def _name_base(stem):
    """What the names of a model and its vision file share: without "mmproj"
    and the precision. '' for a name that names no model (mmproj-F16,
    mmproj-model-f16)."""
    stem = re.sub(r'(?i)(^|[-_.])(UD[-_])?(I?Q\d[A-Z0-9_]*|BF16|FP?16|FP?32)(?=[-_.]|$)', '', stem)
    stem = re.sub(r'(?i)(^|[-_.])mmproj(?=[-_.]|$)', '', stem)
    base = re.sub(r'[^a-z0-9]', '', stem.lower())
    return '' if base == 'model' else base


def _pair_vision(models, projectors):
    """Give each of the user's brains the vision file (mmproj) beside it, by
    Hermes Agent's rules (its sideload.py): one named after the model, or one
    named after none when the folder holds that single model. llama.cpp
    refuses a file made for another width, and the model with it."""
    for path, model in models.items():
        beside = [p for p in projectors if p.parent == path.parent
                  and projectors[p].get('clip.vision.projection_dim') in (None, model['width'])]
        named = [p for p in beside if _name_base(p.stem) == _name_base(model['name'])]
        if not named and sum(p.parent == path.parent for p in models) == 1:
            named = [p for p in beside if not _name_base(p.stem)]
        # Of several, full precision: what llama.cpp's own recipes load.
        model['vision'] = min(named, default=None, key=lambda p: (not re.search(r'(?i)f16', p.stem), p.name))


def own_models():
    """{key: model} of the models the user put in OWN_DIR, shaped like MODELS'
    entries. A model split over several files is its first one; a vision part
    (mmproj) or a LoRA is no model of its own."""
    if not OWN_DIR.is_dir():
        return {}
    out, brains, projectors = {}, {}, {}
    # Either build of audio.cpp describes the speech models it knows.
    speech = next((_runtime_exe(name) for name in ('audio-gpu', 'audio') if runtime_installed(name)), None)
    for path in sorted(OWN_DIR.rglob('*.gguf')):
        part = re.search(r'-(\d{5})-of-\d{5}$', path.stem)
        if part and part[1] != '00001':
            continue
        try:
            stat = path.stat()
        except OSError:
            continue   # just deleted
        stamp = (stat.st_mtime, stat.st_size)
        if _gguf_seen.get(path, (None,))[0] != stamp:
            try:
                header = _gguf_header(path)
            except Exception as e:  # noqa: BLE001 - any bytes at all can be in there
                # Damaged, or still being copied: its size then changes.
                _logger.warning('Local models: %s is not a readable model: %s', path, e)
                header = {'general.type': 'unreadable'}
            _gguf_seen[path] = (stamp, header)
        header = _gguf_seen[path][1]
        if header.get('general.architecture') == 'clip' and header.get('clip.has_vision_encoder'):
            projectors[path] = header
        if header.get('general.type', 'model') != 'model' or header.get('general.architecture') == 'clip':
            continue
        model = {
            'path': path, 'files': [], 'license': '', 'note': '', 'bytes': stat.st_size,
            'name': path.stem[:part.start()] if part else path.stem,
        }
        spec = _speech_spec(header, speech)
        # Every model llama.cpp can load states its context length.
        context = header.get(f'{header.get("general.architecture")}.context_length')
        if spec or not isinstance(context, int) or context <= 0:
            model.update(_own_speech(header, spec))
        else:
            model.update(role='llm', runtime='llama', sampling={}, conversational=False, context=context,
                         width=header.get(f'{header["general.architecture"]}.embedding_length'))
            brains[path] = model
        out[OWN + path.relative_to(OWN_DIR).as_posix()] = model
    _pair_vision(brains, projectors)
    return out


# ---------------------------------------------------------------------------
# What is on disk
# ---------------------------------------------------------------------------

def model_dir(key):
    return MODELS_DIR / key


def _runtime_dir(name):
    # By version: a newer app downloads its own build next to the old one,
    # which may still be running.
    return RUNTIME_DIR / f'{name}-{RUNTIMES[name]["tag"]}'


def runtime_installed(name):
    return (_runtime_dir(name) / MARKER).is_file()


def _runtime_exe(name):
    exe = RUNTIMES[name]['exe'] + ('.exe' if sys.platform == 'win32' else '')
    # The archives differ in whether everything sits in a folder of its own.
    return next(iter(sorted(_runtime_dir(name).rglob(exe))), None)


def _fingerprint(model):
    return hashlib.sha256(''.join(f['sha256'] for f in model['files']).encode()).hexdigest()


def installed(key):
    """Downloaded whole, and the files this version of the app asks for."""
    model = get(key)
    if not model or not runtime_installed(model['runtime']):
        return False
    if model.get('path'):
        return True
    try:
        return json.loads((model_dir(key) / MARKER).read_text())['files'] == _fingerprint(model)
    except (OSError, ValueError, KeyError):
        return False


def vision_file(key):
    """The file that lets this brain see pictures, or None: the downloaded
    part, or the one beside the user's own model."""
    if str(key or '').startswith(OWN):
        return (get(key) or {}).get('vision')
    part = next((k for k, m in MODELS.items() if m.get('part_of') == key), None)
    return model_dir(part) / MODELS[part]['files'][0]['name'] if part and installed(part) else None


def not_ready(role, key):
    """Why a companion can't use this model yet, or ''."""
    model = get(key)
    if model is None and str(key or '').startswith(OWN):
        return f'{key[len(OWN):]} is no longer in {OWN_DIR}. Put it back, or pick another model in the voice setup.'
    if model is None or model['role'] != role:
        return 'Pick a model for "This computer" in the voice setup (Settings → Models & providers).'
    if model.get('path') and not installed(key):
        return ('The program that runs your own models is not downloaded yet. Get it in Settings → '
                'Models & providers → This computer.')
    if not installed(key):
        return (f'{model["name"]} is not downloaded yet. Get it in Settings → Models & providers → '
                f'This computer.')
    return ''


# ---------------------------------------------------------------------------
# Voices
# ---------------------------------------------------------------------------

def preset_voices(key):
    """{voice: (label, embedding file, tags)} of the voices the app ships for a
    model: assets/local_voices/<preset_dir>/, listed in its voices.json."""
    folder = (get(key) or {}).get('preset_dir')
    if not folder:
        return {}
    base = PRESET_VOICES_DIR / folder
    try:
        listed = json.loads((base / 'voices.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    return {v['id']: (v['label'], base / v['file'], {'gender': v['gender'], 'style': 'anime'})
            for v in listed if (base / v['file']).is_file()}


def custom_voices():
    """{name: file} of the user's own voices."""
    if not VOICES_DIR.is_dir():
        return {}
    return {p.stem: p for p in sorted(VOICES_DIR.iterdir())
            if p.is_file() and p.suffix.lower() in ('.wav', '.safetensors')}


def voices(key):
    """[(voice, label, tags)] a voice model can speak with, its default
    first. Tags: see MODELS."""
    model = get(key) or {}
    picks = {v: who.title() for who, v in (model.get('like') or {}).items()}
    out = [(v, f'{label} (recommended for {picks[v]})' if v in picks else label, tags)
           for v, label, tags in model.get('voices') or ()]
    out += [(v, label, tags) for v, (label, _, tags) in preset_voices(key).items()] if model.get('preset_dir') else []
    taken = {v for v, *_ in out}
    out += [(v, f'{v} (yours)', {'style': 'yours'}) for v, path in custom_voices().items()
            if path.suffix.lower() == model.get('own_voices') and v not in taken]
    if model.get('languages'):   # the only ones it speaks, for Samples to pick its lines
        out = [(v, label, {**tags, 'languages': model['languages']}) for v, label, tags in out]
    return out


def voice_or_default(key, *wanted):
    """The first of `wanted` this model has, else its default voice. A
    companion keeps one voice for "This computer", so after a switch of
    model it can name a voice only the other one knows."""
    have = [v for v, *_ in voices(key)]
    return next((v for v in wanted if v in have), have[0] if have else '')


def _library_voice(voice, key=''):
    """The file of one of the library's recordings, which come with the
    models that copy a voice: this model's, or whichever is here."""
    if voice not in {v for v, *_ in _LIBRARY}:
        return None
    for k in (key, *models_for('tts')):
        path = model_dir(k) / 'voices' / f'{voice}.wav'
        if k in MODELS and path.is_file():
            return path
    return None


def _transcript(recording):
    """What a recording says, written down by the speech-to-text model that is
    downloaded and kept beside it. '' without one: a model that can't do
    without the words says so."""
    kept = recording.with_suffix('.txt')
    if kept.is_file():
        return kept.read_text(encoding='utf-8').strip()
    key = next((k for k in models_for('stt') if installed(k)), None)
    if not key:
        return ''
    language = MODELS[key].get('language')
    with open(recording, 'rb') as f, using(key) as base:
        resp = requests.post(base + '/audio/transcriptions', files={'file': (recording.name, f, 'audio/wav')},
                             data={'model': key, **({'language': language} if language else {})}, timeout=120)
    if not resp.ok:
        raise UserError(f'Writing down what {recording.stem} says failed ({resp.status_code}): {resp.text[:300]}')
    text = resp.json().get('text', '').strip()
    kept.write_text(text, encoding='utf-8')
    return text


def voice_payload(key, voice):
    """The part of a speech request that names the voice."""
    model = get(key)
    if model.get('own_voices') == '.wav':
        file = _library_voice(voice, key) or custom_voices().get(voice)
        if file and file.suffix.lower() == '.wav':
            words = _transcript(file) if model.get('reference_text') else ''
            return {'voice_ref': str(file), **({'reference_text': words} if words else {})}
    own = custom_voices().get(voice)
    if own and own.suffix.lower() == '.safetensors' and voice not in {v for v, *_ in model['voices']}:
        return {'options': {'voice_embedding_file': str(own)}}
    return {'voice': voice} if voice else {}


def _read_recording(path, max_seconds, rate=None):
    """(sample rate, mono float samples) of any audio file."""
    blocks = list(media_fetch.decode(path, rate=rate, max_seconds=max_seconds))
    if not blocks:
        raise UserError('The file holds no audio.')
    return blocks[0][0], np.concatenate([x for _, x in blocks]).mean(1)


def _check_phonon_voice(path):
    """Raises unless the file is a voice in the shape Phonon speaks with."""
    try:
        with open(path, 'rb') as f:
            size = struct.unpack('<Q', f.read(8))[0]
            voice = json.loads(f.read(min(size, 1 << 20)))['speaker_wavs']
        if voice['dtype'] == 'F32' and voice['shape'][:2] == [1, 512] and len(voice['shape']) == 3:
            return
    except (OSError, ValueError, KeyError, TypeError, struct.error):
        pass
    raise UserError('This is not a Phonon voice. On Gradium\'s website, use "Download for Phonon".')


def add_voice(path, name, filename=''):
    """Keep a file as one of the user's own voices: a recording (any audio
    file), or a .safetensors voice made for Phonon."""
    name = _new_voice_name(name)
    if filename.lower().endswith('.safetensors'):
        _check_phonon_voice(path)
        VOICES_DIR.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, VOICES_DIR / f'{name}.safetensors')
        return
    rate, pcm = _read_recording(path, RECORDING_MAX_S)
    if len(pcm) < RECORDING_MIN_S * rate:
        raise UserError('The recording is too short: use about 10 seconds of speech.')
    VOICES_DIR.mkdir(parents=True, exist_ok=True)
    with wave.open(str(VOICES_DIR / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(pcm, -1, 1) * 32767).astype('<i2').tobytes())


def remove_voice(name):
    path = custom_voices().get(name)
    if path is None:
        raise UserError('That voice is already gone.')
    path.unlink()
    path.with_suffix('.txt').unlink(missing_ok=True)


def _new_voice_name(name):
    # It becomes a file name, and the server looks voices up by it.
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', '', str(name or '')).strip(' .')[:40]
    if not name:
        raise UserError('Give the voice a name.')
    taken = {v for key in models_for('tts') for v, *_ in voices(key)} | set(custom_voices())
    if name.casefold() in {v.casefold() for v in taken}:
        raise UserError(f'There is already a voice called {name}.')
    return name


# ---------------------------------------------------------------------------
# Download
# ---------------------------------------------------------------------------

_job = {}            # the download in progress or the last one's result
_job_lock = threading.Lock()
_cancel = threading.Event()


class _Cancelled(Exception):
    pass


def _build(name):
    build = RUNTIMES[name]['builds'].get(_platform())
    if build is None:
        raise UserError(f'{RUNTIMES[name]["name"]} has no build for this computer '
                        f'({sys.platform}, {platform.machine()}).')
    return build


def _arrived(dest, size):
    """How many bytes of a file are on disk from an earlier try."""
    for path in (dest, dest.with_name(dest.name + '.part')):
        if path.is_file():
            return min(path.stat().st_size, size)
    return 0


def start_install(keys):
    """Download models on a background thread; progress in status()['job'].
    One download at a time: a second request while one runs is refused."""
    keys = [k for k in dict.fromkeys(keys) if get(k)]
    if not keys:
        raise UserError('Unknown local model.')
    for key in keys:
        _build(get(key)['runtime'])
    keys = [k for k in keys if not installed(k)]
    servers = {get(k)['runtime'] for k in keys}
    need = (sum(f['bytes'] for k in keys for f in get(k)['files'])
            + sum(_build(name)[1] for name in servers if not runtime_installed(name)))
    here = (sum(_arrived(model_dir(k) / f['name'], f['bytes']) for k in keys for f in get(k)['files'])
            + sum(_arrived(RUNTIME_DIR / _build(name)[0], _build(name)[1])
                  for name in servers if not runtime_installed(name)))
    missing = need - here
    ROOT.mkdir(parents=True, exist_ok=True)
    free = shutil.disk_usage(ROOT).free
    # Room for the download itself, and a little so the disk isn't left full.
    if free < missing + 1_000_000_000:
        raise UserError(f'Not enough disk space: the download needs {missing / 1e9:.1f} GB and '
                        f'{ROOT} has {free / 1e9:.1f} GB free.')
    with _job_lock:
        if _job.get('state') == 'running':
            raise UserError('Another model is still downloading.')
        _cancel.clear()
        _job.clear()
        _job.update(state='running', keys=keys, model=keys[0] if keys else None, stage='Starting',
                    done=0, total=need, error=None)
    threading.Thread(target=_install, args=(keys,), name='local-models-install', daemon=True).start()


def cancel_install():
    """Stop the download; what has arrived stays, and the next try goes on
    from there."""
    _cancel.set()


def _install(keys):
    try:
        for key in keys:
            _job['model'] = key
            install(key)
        _job.update(state='done', stage='')
    except _Cancelled:
        _job.update(state='cancelled', stage='')
    except Exception as e:  # noqa: BLE001 — shown in Settings
        _logger.exception('Local model download failed')
        _job.update(state='error', error=str(e))


def install(key):
    """Download one model, and its server the first time, on the calling
    thread. The user's own model only needs the server."""
    model = get(key)
    name = model['runtime']
    if not runtime_installed(name):
        _install_runtime(name)
    if model.get('path'):
        return
    folder = model_dir(key)
    _job['stage'] = f'Downloading {model["name"]}'
    for f in model['files']:
        _fetch(f['url'], folder / f['name'], f['bytes'], f['sha256'])
    (folder / MARKER).write_text(json.dumps({'files': _fingerprint(model), 'at': time.time()}))


def _install_runtime(name):
    rt = RUNTIMES[name]
    asset, size, sha256 = _build(name)
    _job['stage'] = f'Downloading {rt["name"]}'
    archive = RUNTIME_DIR / asset
    _fetch(GITHUB.format(repo=rt['repo'], tag=rt['tag'], asset=asset), archive, size, sha256)
    folder = _runtime_dir(name)
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    if asset.endswith('.zip'):
        with zipfile.ZipFile(archive) as z:
            z.extractall(folder)
    else:
        # The filter came with Python 3.10.12 and 3.11.4. Without it too, what
        # is unpacked is the file whose SHA-256 this app names.
        safe = {'filter': 'data'} if hasattr(tarfile, 'data_filter') else {}
        with tarfile.open(archive) as t:
            t.extractall(folder, **safe)
    if _runtime_exe(name) is None:
        raise UserError(f'The {rt["name"]} download has no {rt["exe"]} in it.')
    (folder / MARKER).write_text(json.dumps({'tag': rt['tag'], 'at': time.time()}))
    archive.unlink()


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
            if _cancel.is_set():
                raise _Cancelled()
    return digest.hexdigest()


def _fetch(url, dest, size, sha256):
    """Download one file to `dest`, going on from a partial one. The file
    takes its name only once its SHA-256 matches."""
    if dest.is_file() and dest.stat().st_size == size and _sha256(dest) == sha256:
        _job['done'] = _job.get('done', 0) + size
        return
    part = dest.with_name(dest.name + '.part')
    part.parent.mkdir(parents=True, exist_ok=True)
    base = _job.get('done', 0)
    for attempt in range(5):
        have = part.stat().st_size if part.is_file() else 0
        if have > size:
            part.unlink()
            have = 0
        if have == size:
            break
        try:
            with requests.get(url, headers={'Range': f'bytes={have}-'} if have else {},
                              stream=True, timeout=(15, 60)) as r:
                r.raise_for_status()
                resumed = have and r.status_code == 206
                got = have if resumed else 0
                with open(part, 'ab' if resumed else 'wb') as f:
                    for chunk in r.iter_content(1 << 20):
                        if _cancel.is_set():
                            raise _Cancelled()
                        f.write(chunk)
                        got += len(chunk)
                        _job['done'] = base + got
        except requests.RequestException as e:
            status = getattr(getattr(e, 'response', None), 'status_code', None)
            if attempt == 4 or (status and 400 <= status < 500 and status != 429):
                raise UserError(f'Downloading {dest.name} failed: {e}') from e
            _logger.warning('Local model download interrupted, going on: %s', e)
            if _cancel.wait(2 ** attempt):
                raise _Cancelled() from None
    if part.stat().st_size != size or _sha256(part) != sha256:
        part.unlink()
        raise UserError(f'{dest.name} arrived damaged and was deleted. Try the download again.')
    _job['done'] = base + size
    os.replace(part, dest)


def uninstall(key):
    """Delete one model's files (its add-ons with it), and its
    server with the last model using it."""
    if key not in MODELS:
        raise UserError('Unknown local model.')
    if _job.get('state') == 'running' and _job.get('model') == key:
        raise UserError('Stop the download first.')
    name = MODELS[key]['runtime']
    # A loaded file can't be deleted on Windows.
    _SERVERS[name].stop()
    for k in (key, *(k for k, m in MODELS.items() if m.get('part_of') == key)):
        shutil.rmtree(model_dir(k), ignore_errors=True)
        if model_dir(k).exists():
            raise UserError(f'Some of {MODELS[k]["name"]} could not be deleted: {model_dir(k)}')
    if not any(installed(k) for k, m in {**MODELS, **own_models()}.items() if m['runtime'] == name):
        shutil.rmtree(_runtime_dir(name), ignore_errors=True)


# ---------------------------------------------------------------------------
# Servers
# ---------------------------------------------------------------------------

_win_job = None


def _tie_to_us(proc):
    """End a server when this process ends, however it ends. They are other
    people's programs and can't watch our PID the way our Python sidecars
    do: on Windows (where the desktop app closes this process with no chance
    to clean up) a job object closes them with us; elsewhere stop_all() does,
    from the shutdown handler or the parent watchdog."""
    if sys.platform != 'win32':
        return
    global _win_job
    import ctypes
    from ctypes import wintypes

    class _Basic(ctypes.Structure):
        _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64),
                    ('LimitFlags', wintypes.DWORD), ('MinimumWorkingSetSize', ctypes.c_size_t),
                    ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', wintypes.DWORD),
                    ('Affinity', ctypes.c_size_t), ('PriorityClass', wintypes.DWORD),
                    ('SchedulingClass', wintypes.DWORD)]

    class _Extended(ctypes.Structure):
        _fields_ = [('Basic', _Basic), ('IoInfo', ctypes.c_uint64 * 6), ('ProcessMemoryLimit', ctypes.c_size_t),
                    ('JobMemoryLimit', ctypes.c_size_t), ('PeakProcessMemoryUsed', ctypes.c_size_t),
                    ('PeakJobMemoryUsed', ctypes.c_size_t)]

    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.CreateJobObjectW.restype = wintypes.HANDLE
    k32.CreateJobObjectW.argtypes = (ctypes.c_void_p, wintypes.LPCWSTR)
    k32.SetInformationJobObject.argtypes = (wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD)
    k32.AssignProcessToJobObject.argtypes = (wintypes.HANDLE, wintypes.HANDLE)
    if _win_job is None:
        job = k32.CreateJobObjectW(None, None)
        info = _Extended()
        info.Basic.LimitFlags = 0x2000   # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not job or not k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):
            _logger.warning('Local models: no job object (error %s)', ctypes.get_last_error())
            return
        _win_job = job   # held open for the life of this process
    if not k32.AssignProcessToJobObject(_win_job, int(proc._handle)):
        _logger.warning('Local models: could not tie a server to the app (error %s)', ctypes.get_last_error())


class _Server:
    """One native server process. acquire() starts it, or restarts it when it
    was started without the model now asked for, and returns its URL once it
    answers; release() says that request is done. A restart waits for the
    requests still running, so a summary can't cut a companion off
    mid-sentence."""
    # Loading gigabytes off a slow disk takes a while.
    START_TIMEOUT_S = 180

    def __init__(self, name):
        self.name = name
        self.proc = self.port = self._log = None
        self.loaded = ()        # the models it was started with
        self.variant = None     # anything else that needs a restart to change
        self.up = False
        self._lock = threading.Condition()
        self._busy = 0          # requests running on it

    @property
    def log_path(self):
        return ROOT / f'{self.name}.log'

    def running(self):
        return self.proc is not None and self.proc.poll() is None

    def command(self, key, port, variant):
        """(arguments after the executable, the models this start serves)."""
        raise NotImplementedError

    def _fits(self, key, variant):
        """Whether it can take this request as it was started."""
        return key in self.loaded and variant == self.variant

    def acquire(self, key, variant=None):
        deadline = time.monotonic() + self.START_TIMEOUT_S
        with self._lock:
            while self.running() and self._busy and not self._fits(key, variant):
                if not self._lock.wait(deadline - time.monotonic()):
                    raise UserError(f'{RUNTIMES[self.name]["name"]} is still busy with another model. '
                                    f'Try again in a moment.')
            if not (self.running() and self._fits(key, variant)):
                self._stop()
                self._start(key, variant)
            self._busy += 1
            return f'http://127.0.0.1:{self.port}/v1'

    def release(self):
        with self._lock:
            self._busy -= 1
            self._lock.notify_all()

    def _start(self, key, variant):
        self.port = voicelab._free_port()
        args, self.loaded = self.command(key, self.port, variant)
        self.variant = variant
        exe = _runtime_exe(self.name)
        self._log = open(self.log_path, 'w', encoding='utf-8')
        flags = {'creationflags': subprocess.CREATE_NO_WINDOW} if sys.platform == 'win32' else {}
        self.proc = subprocess.Popen([str(exe), *map(str, args)], cwd=str(exe.parent), stdout=self._log,
                                     stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, **flags)
        _tie_to_us(self.proc)
        name = RUNTIMES[self.name]['name']
        deadline = time.monotonic() + self.START_TIMEOUT_S
        while time.monotonic() < deadline:
            if self.proc.poll() is not None:
                raise UserError(f'{name} stopped while starting (code {self.proc.returncode}). '
                                f'Its log: {self.log_path}')
            try:
                # 503 while the model loads (llama-server).
                if requests.get(f'http://127.0.0.1:{self.port}/health', timeout=2).status_code == 200:
                    self.up = True
                    _logger.info('Local models: %s is up with %s', name, ', '.join(self.loaded))
                    return
            except requests.RequestException:
                pass
            time.sleep(0.1)
        self._stop()
        raise UserError(f'{name} did not start within {self.START_TIMEOUT_S} seconds. Its log: {self.log_path}')

    def _stop(self):
        if self.running():
            self.proc.terminate()
            try:
                self.proc.wait(10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(10)
        if self._log:
            self._log.close()
        self.proc = self.port = self._log = None
        self.loaded, self.variant, self.up = (), None, False

    def stop(self):
        with self._lock:
            self._stop()


class _AudioServer(_Server):
    """Every installed speech model in one process, each loaded on its first
    request: the catalogue's on the processor, the user's own ('audio-gpu')
    on the graphics card when there is one."""

    def _device(self):
        """The config's choice of where to run."""
        if self.name == 'audio':
            return {'backend': 'cpu'}
        backend = 'metal' if sys.platform == 'darwin' else 'vulkan'
        flags = {'creationflags': subprocess.CREATE_NO_WINDOW} if sys.platform == 'win32' else {}
        found = subprocess.run([str(_runtime_exe(self.name)), '--backend', backend, '--list-devices', '--json'],
                               capture_output=True, text=True, timeout=60, **flags).stdout
        cards = [d for d in json.loads(found[found.index('{"'):])['devices'] if d['backend'] == backend] \
            if '{"' in found else []
        if not cards:
            return {'backend': 'cpu'}
        # A laptop has two: the one with the most memory.
        return {'backend': backend, 'device': max(cards, key=lambda d: d['memory']['total_bytes'])['index']}

    def command(self, key, port, variant):
        keys = [k for k, m in {**MODELS, **own_models()}.items()
                if m['runtime'] == self.name and m['role'] and installed(k)]
        entries = []
        for k in keys:
            model = get(k)
            path = model.get('path') or model_dir(k) if model.get('folder') or model.get('path') else \
                model_dir(k) / model['files'][0]['name']
            entry = {'id': k, 'path': str(path), **model['entry']}
            presets = {v: {'options': {'speaker_embedding_file': str(file)}}
                       for v, (_, file, _) in preset_voices(k).items()}
            if presets:
                entry['voice_presets'] = presets
            entries.append(entry)
        VOICES_DIR.mkdir(parents=True, exist_ok=True)
        config = {
            'host': '127.0.0.1', 'port': port, **self._device(), 'threads': speech_threads(),
            'lazy_load': True, 'max_loaded_models': 0, 'idle_unload_ms': IDLE_UNLOAD_S * 1000,
            'voice_dir': str(VOICES_DIR), 'models': entries,
        }
        path = ROOT / f'{self.name}.json'
        path.write_text(json.dumps(config, indent=1), encoding='utf-8')
        return ['--config', path, '--no-ui', '--log'], tuple(keys)


def _halves(header):
    """Whether llama.cpp can keep this brain's context at 8 bits (q8_0),
    which stores it in blocks of 32 values."""
    arch = header.get('general.architecture')
    get = lambda k: header.get(f'{arch}.{k}')   # noqa: E731
    heads, width = get('attention.head_count'), get('embedding_length')
    per_head = width // heads if heads and width else None
    key, value = (get(f'attention.{k}_length') or per_head for k in ('key', 'value'))
    return all(n and n % 32 == 0 for n in (key, value, get('attention.key_length_swa') or key,
                                           get('attention.value_length_swa') or value))


class _LlamaServer(_Server):
    exact = False   # the setups changed: a shorter context was perhaps asked for

    def acquire(self, key, variant=None):
        # With the vision part: downloading or removing it takes a restart.
        return super().acquire(key, (*variant, vision_file(key)))

    def _fits(self, key, variant):
        if super()._fits(key, variant):
            return True
        if self.exact or key not in self.loaded:
            return False
        # A longer context holds a shorter one's requests: the written chat's
        # and the call's settings may differ, and a restart takes seconds.
        (device, context, vision), (on, room, sees) = variant, self.variant
        return (device, vision) == (on, sees) and context <= room

    def _start(self, key, variant):
        self.exact = False
        super()._start(key, variant)

    def command(self, key, port, variant):
        device, context, vision = variant
        model = get(key)
        path = model.get('path') or model_dir(key) / model['files'][0]['name']
        args = ['--model', path, '--alias', key,
                '--host', '127.0.0.1', '--port', port, '--no-ui', '--jinja',
                '--ctx-size', context,
                # One conversation at a time gets the whole context; others
                # (a summary during a call) wait their turn, and the RAM
                # cache holds the prompt they push out.
                '--parallel', 1,
                '--sleep-idle-seconds', IDLE_UNLOAD_S]
        if _halves(_gguf_header(path)):
            # Half the memory for the conversation, as Hermes Agent does it. Bolt
            # picked its tools as well as before (2027-01-01).
            args += ['--flash-attn', 'on', '--cache-type-k', 'q8_0', '--cache-type-v', 'q8_0']
        if device == 'cpu':
            args += ['--device', 'none']
        elif device == 'gpu':
            args += ['--n-gpu-layers', 'all', '--fit', 'off']
        if vision:
            args += ['--mmproj', vision]
            if str(_gguf_header(vision).get('clip.vision.projector_type')).startswith('gemma4'):
                # The most detail Gemma 4 takes: at the default (about 280
                # tokens a picture) it misread the small text on a web page.
                # A picture has to fit one --ubatch-size.
                args += ['--image-min-tokens', 1120, '--image-max-tokens', 1120, '--ubatch-size', 1280]
        return args, (key,)


_SERVERS = {'audio': _AudioServer('audio'), 'audio-gpu': _AudioServer('audio-gpu'), 'llama': _LlamaServer('llama')}


def speech_threads():
    """Half the processor's threads, 4 to 8: the scene, the browser and the
    brain's server need the rest."""
    return min(8, max(4, (os.cpu_count() or 8) // 2))


def _server_for(key):
    model = get(key)
    problem = not_ready(model['role'], key) if model else not_ready('', key)
    if problem:
        raise UserError(problem)
    return _SERVERS[model['runtime']]


@contextlib.contextmanager
def using(key, variant=None):
    """The base URL (ending in /v1) of a server that has this model, started
    if need be and kept as it is until the block ends. `variant`: a brain's
    (device, context length). Blocks until it answers."""
    server = _server_for(key)
    base = server.acquire(key, variant)
    try:
        yield base
    finally:
        server.release()


_waiting = concurrent.futures.ThreadPoolExecutor(thread_name_prefix='local-models')


@contextlib.asynccontextmanager
async def using_async(key, variant=None):
    """using() for the event loop."""
    server = await asyncio.to_thread(_server_for, key)
    taken = _waiting.submit(server.acquire, key, variant)
    try:
        base = await asyncio.wrap_future(taken)
    except BaseException:
        # Given up on while it was starting: let go of it once it has.
        taken.add_done_callback(lambda f: f.cancelled() or f.exception() or server.release())
        raise
    try:
        yield base
    finally:
        server.release()


def setups_changed():
    """The voice setups were saved: the next request gets exactly the context
    length it asks for."""
    _SERVERS['llama'].exact = True


def stop_all():
    """End the servers as the app itself ends. No lock: one that is still
    starting must not hold up the exit."""
    for server in _SERVERS.values():
        proc = server.proc
        if proc is not None and proc.poll() is None:
            proc.kill()


# ---------------------------------------------------------------------------
# Settings page
# ---------------------------------------------------------------------------

def status():
    supported = _platform() is not None
    if supported:
        for folder in (VOICES_DIR, OWN_DIR):
            folder.mkdir(parents=True, exist_ok=True)
    out = []
    for key, m in {**MODELS, **own_models()}.items():
        server = _SERVERS[m['runtime']]
        out.append({
            'key': key, 'role': m['role'], 'name': m['name'], 'note': m['note'], 'license': m['license'],
            'default': m['role'] in ('stt', 'llm', 'tts') and key == default_model(m['role']),
            'part_of': m.get('part_of'), 'variant_of': m.get('variant_of'),
            'voices': voices(key) if m['role'] == 'tts' else None,
            'installed': installed(key),
            'own': bool(m.get('path')), 'context': m.get('context'), 'sees': bool(m.get('vision')),
            'size_gb': round((m.get('bytes') or sum(f['bytes'] for f in m['files'])) / 1e9, 2),
            'running': server.up and server.running() and key in server.loaded,
        })
    job = dict(_job) if _job else None
    return {'supported': supported, 'models': out, 'job': job, 'own_folder': str(OWN_DIR),
            'custom_voices': [{'name': v, 'phonon': path.suffix.lower() == '.safetensors'}
                              for v, path in custom_voices().items()]}
