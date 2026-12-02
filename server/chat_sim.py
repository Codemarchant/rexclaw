# Copyright 2026 Codemarchant
"""Simulated stream chat: a stream's chat written by companions playing its
viewers, for trying a stream out in private before a real audience is there.

A simulated chat is a saved record (chat_sims; Settings → Live chat): what
the stream is about, how fast the chat moves, and its viewers - companions,
each with a weight for how much of the chat is theirs. A companion reads it
through a 'sim_chat' idle event that names it, exactly as a 'stream_chat'
event reads Twitch or YouTube chat (idle_events.py, live_chat.py).

Call-scoped and lazy, like live chat: while a live call's companion has such
an event the browser polls /api/chat_sim/state (web/src/lib/idle_events.js);
the polls keep the chat's room writing and tell it which conversation its
viewers are watching, and the room stops a minute after they do.

Each message is one request to the writing viewer's own brain (the brain
its text chat runs on): who they are, what was just said on the stream, and
the chat as it stands. Viewers write independently of each other and of the
companion's reading, so the chat runs on like a real one whether or not it
is being answered.
"""
import json
import logging
import random
import re
import threading
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor

from . import look_tools, store, xai_client
from .db import connect, get_config, utcnow
from .errors import UserError
from .live_chat import _IDLE_STOP_S, _MAX_AGE_S, _MAX_CHARS, _POOL_MAX
from .pipeline import setups as voice_setups

_logger = logging.getLogger(__name__)

_MAX_NAME = 80
_MAX_ABOUT = 2000
_MAX_VIEWERS = 200
# The chat's pace, in messages a minute. Six is a room that is plainly
# alive and that one person can still answer; for scale, measured channels
# of 25 to 130 viewers ran at one to three a minute (Aghahoseini et al.
# 2024), a viewer takes part most in a chat of about 8 a minute, and from
# about 40 a minute the marks of conversation (questions, @mentions) fall
# away (Nematzadeh et al. 2019). Past 60 a minute nobody on stream can read
# it (Kobs et al. 2020), which is where the setting stops.
PACE_RANGE = (0.1, 60.0)
DEFAULT_PACE = 6.0
# Chat piles onto a line just spoken: for BURST_S after one the pace is
# lifted, by more the slower the chat (1 + 0.55 over the pace in messages a
# second, between 1.2 and 4 times), easing back over the burst, and no
# sooner than BURST_COOLDOWN_S after the last. And it thins out when the
# stream goes quiet: IDLE_FACTOR of the pace once nothing has been said for
# IDLE_AFTER_S. Real chat's own burst sizes have not been measured; these
# are the values simulators of this kind ship with.
BURST_S = 8.0
BURST_COOLDOWN_S = 20.0
IDLE_AFTER_S = 300.0
IDLE_FACTOR = 0.2
# How often the writing loop looks at the stream and re-draws its wait.
_STEP_S = 0.5
# A line the call heard arriving stays "being spoken" this long after its
# last word; by then it has been saved, or was cut off.
_LIVE_S = 90.0
# A viewer a line named isn't called on again for this long: the same line
# is seen twice, arriving and then saved.
_CALLED_S = 30.0
# Messages kept for the viewers' own reading and the chat window - not the
# unread pool a companion reads from, which is live chat's size.
_LOG_MAX = 200
# Viewers writing at once. A slot that comes up while all are busy is
# skipped, so a slow brain thins the chat instead of queueing it.
_WRITERS = 4
_BRAIN_TIMEOUT = 60
# What a viewer is shown: the stream's last spoken lines, the chat's last
# messages and their own last ones. Kept small on purpose: with a long
# stretch of chat in front of them, viewers carry on chat's own
# conversation instead of watching the stream.
STREAM_LINES = 6
CHAT_LINES = 5
OWN_LINES = 5
_LINE_MAX = 400
# A message the same as one of the chat's last few is not posted.
_DEDUP_LINES = 8
# What a viewer answers when they have nothing to say this time.
SKIP = 'SKIP'

VIEWER_INSTRUCTIONS = """You are {name}, a viewer of a livestream, typing in its chat. Who you are is below; after it you are shown the stream's last lines and the chat as it stands.

Write the one message you send to the chat now.
- Chat messages are short and typed fast: mostly a few words, often just one or two, a full sentence at the long end. Lowercase is normal, and a short line has no full stop.
- Write as yourself, in your own way of typing. The other viewers have theirs; yours doesn't sound like them.
- Your habits come out now and then. One message doesn't carry all of them, and one you just used can rest.
- You are one of the crowd watching, not in a conversation with the stream: most of what a chat says is thrown out to the room.
- Say something that hasn't been said: not your own earlier messages again, not another viewer's line in other words.
- Reply with the message alone: no name in front, no quotes, no explanation.
- If you have nothing to say right now, reply with just {skip}."""

# Who a message is to, drawn per message: a model left to choose answers
# the stream every time, and telling it how often to do otherwise doesn't
# hold. The shares are who chat messages were addressed to in hand-coded
# channels of 100 to 150 viewers (Recktenwald 2018): nobody in particular
# 42-48%, another viewer 23-30%, the streamer 12-18%, the viewers as a
# group 10-12% - their midpoints.
_AIMS = (
    (45, "a comment or reaction thrown out to the room, to nobody in particular."),
    (26.5, "a reply to something another viewer wrote, with @ and their name."),
    (15, "something said straight to whoever is on stream."),
    (11, "something said to the chat as a whole."),
)
_AIM_REPLY = _AIMS[1]
# And how long: 29% of chat messages are a single word (Kobs et al. 2020,
# every channel on Twitch over a year; the median message is three words).
# Left to itself a model writes a sentence every time.
ONE_WORD_SHARE = 0.29
_ONE_WORD = " Keep it to a single word or emote."
# A viewer named in the line just spoken writes next, ahead of the draw:
# left to the draw, someone the stream asks a question may not come up for
# a minute, and the stream is left waiting on them. Whether the line was
# really said to them is theirs to judge - a name can come up in passing.
_AIM_CALLED = ("the last line on stream has your name in it. If it was said to you, answer it; "
               "if you only came up in passing, react to it.")

# The wizard's request for new viewers.
PERSONAS_INSTRUCTIONS = """You invent the audience of a livestream: viewers who type in its chat. Each is a different person with their own way of typing. Most are ordinary people who like the stream; a room where everyone is a joker, or everyone has a sharp tongue, doesn't read as real.

Reply with a JSON list and nothing else. Each item:
- "name": their chat username, as people pick them (lowercase, digits or underscores are fine), unique in the list.
- "identity": who they are in a sentence or two, starting "You are <name> - ".
- "personality": what they're like in chat - their mood, what they're into, what gets them typing. A few sentences, written to them ("you").
- "chat_style": how they type - how long, capitals, punctuation, stretched words, emotes, slang, typos.
- "quirks": two or three small habits that make them specific, one per line - things they do now and then, not in every message.
- "chatty": "high", "medium" or "low" - how much of the chat is theirs. A few viewers do most of the talking; many mostly watch."""

# A generated viewer's share of the chat by how chatty they were made:
# a talkative fifth at 1.6 times the ordinary viewer and a quiet third at a
# quarter is the spread simulators of this kind ship with.
_CHATTY_WEIGHTS = {'high': 160, 'medium': 100, 'low': 25}


def _int(value, fallback=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return fallback


def clean_viewers(con, value):
    """The viewers list in its stored shape: [{agent_id, weight}], one entry
    a companion, companions that no longer exist dropped. Weights are
    relative shares of the chat, 100 the editor's default."""
    if isinstance(value, str):
        try:
            value = json.loads(value or '[]')
        except ValueError:
            value = []
    known = {r['id'] for r in con.execute("SELECT id FROM agents")}
    out, seen = [], set()
    for item in (value if isinstance(value, list) else [])[:_MAX_VIEWERS]:
        agent_id = _int(item.get('agent_id')) if isinstance(item, dict) else 0
        if agent_id not in known or agent_id in seen:
            continue
        seen.add(agent_id)
        out.append({'agent_id': agent_id,
                    'weight': max(0, min(1000, _int(item.get('weight', 100), 100)))})
    return out


def _pace(value):
    try:
        return max(PACE_RANGE[0], min(PACE_RANGE[1], float(value)))
    except (TypeError, ValueError):
        return DEFAULT_PACE


def row_out(con, row):
    return {'id': row['id'], 'name': row['name'], 'about': row['about'],
            'messages_per_minute': row['messages_per_minute'],
            'viewers': clean_viewers(con, row['viewers']), 'brain': row['brain'] or ''}


def _runs_on(sim, agent):
    """What a viewer's message is written on: the chat's own brain when it
    names one (a voice setup's text chat brain), else the viewer's."""
    brain = str(sim['brain'] or '').strip()
    if not brain:
        return agent
    return {'text_brain': 'voice_setup', 'voice_setup': brain,
            'reasoning_effort': agent['reasoning_effort']}


def get(con, sim_id):
    row = con.execute("SELECT * FROM chat_sims WHERE id = ?", (_int(sim_id),)).fetchone()
    if not row:
        raise UserError("That simulated chat no longer exists.")
    return row


def list_all(con):
    return [row_out(con, r) for r in con.execute("SELECT * FROM chat_sims ORDER BY name, id")]


def save(con, payload):
    """Create or update a simulated chat from the editor's fields."""
    vals = {
        'name': str(payload.get('name') or '').strip()[:_MAX_NAME],
        'about': str(payload.get('about') or '').strip()[:_MAX_ABOUT],
        'messages_per_minute': _pace(payload.get('messages_per_minute')),
        'viewers': json.dumps(clean_viewers(con, payload.get('viewers')), separators=(',', ':')),
        'brain': str(payload.get('brain') or '').strip()[:40],
    }
    if not vals['name']:
        raise UserError("Give the simulated chat a name.")
    if payload.get('id'):
        row = get(con, payload['id'])
        con.execute(f"UPDATE chat_sims SET {', '.join(f'{k} = ?' for k in vals)} WHERE id = ?",
                    (*vals.values(), row['id']))
        sim_id = row['id']
    else:
        vals['created_at'] = utcnow()
        sim_id = con.execute(
            f"INSERT INTO chat_sims ({', '.join(vals)}) VALUES ({', '.join('?' * len(vals))})",
            tuple(vals.values())).lastrowid
    con.commit()
    return row_out(con, get(con, sim_id))


def delete(con, sim_id):
    con.execute("DELETE FROM chat_sims WHERE id = ?", (_int(sim_id),))
    con.commit()
    room = _rooms.pop(_int(sim_id), None)
    if room:
        room.halt()


# ---------------------------------------------------------------------------
# One request to a brain
# ---------------------------------------------------------------------------

def _ask(con, config, runs_on, *, instructions, text, key):
    """One request to the brain a companion's text chat runs on (`runs_on`:
    anything with its text_brain / voice_setup / reasoning_effort): the
    reply text. xAI spend is added to the app's meter."""
    from . import session_service   # imports half the app
    items = [{'role': 'user', 'content': [{'type': 'input_text', 'text': text}]}]
    brain = voice_setups.text_brain_for(con, runs_on, config)
    if brain is not None and not brain[0].uses_xai_key:
        reply, _calls, _usage = session_service._run_brain(
            brain, config, instructions=instructions, items=items, conversation_key=key)
        return reply
    # An xAI brain: the setup's own model and effort, else the text chat's
    # model at the companion's effort.
    settings = brain[1] if brain is not None else {}
    effort = settings.get('reasoning_effort') if brain is not None else runs_on['reasoning_effort']
    body = xai_client.create_response(
        xai_api_key=config['xai_api_key'],
        responses_url=config['xai_responses_url'],
        model=settings.get('model') or config['text_model'] or config['summary_model'],
        input_items=items,
        instructions=instructions,
        reasoning_effort=effort or None,
        store=False,
        timeout=_BRAIN_TIMEOUT,
    )
    usage = (body.get('usage') if isinstance(body, dict) else None) or {}
    try:
        store.accrue_usd_ticks(con, store.extract_cost_ticks(usage))
        con.commit()
    except Exception:  # noqa: BLE001 - spend accounting never fails a message
        pass
    return xai_client._extract_response_text(body) or ''


# ---------------------------------------------------------------------------
# A viewer's message
# ---------------------------------------------------------------------------

def _same_line(a, b):
    """Whether two texts are the same spoken line, one maybe further along
    than the other: they open alike."""
    a, b = ' '.join(_words(a))[:60], ' '.join(_words(b))[:60]
    return bool(a and b) and (a.startswith(b) or b.startswith(a))


def _stream_lines(con, config, session_id, live=None):
    """The stream's last spoken lines, oldest first, as '[name]: words': the
    user and every companion on the call. `live`: (name, text) of a line
    being spoken right now, which the call has heard the start of but not
    yet saved - it goes last, its newest words kept."""
    if not session_id:
        return []
    session = con.execute("SELECT agent_id FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if not session:
        return []
    own = con.execute("SELECT name FROM agents WHERE id = ?", (session['agent_id'],)).fetchone()
    own_name = (own['name'] if own else '') or 'Companion'
    user = (config['user_display_name'] or '').strip() if config['include_user_name_in_prompt'] else ''
    rows = con.execute(
        "SELECT role, content, speaker FROM messages WHERE session_id = ?"
        " AND role IN ('user', 'assistant') AND is_summary_rollup = 0 AND TRIM(COALESCE(content, '')) != ''"
        " ORDER BY sequence DESC, id DESC LIMIT ?", (session_id, STREAM_LINES)).fetchall()
    lines = []
    for m in reversed(rows):
        name = (user or 'Host') if m['role'] == 'user' else (m['speaker'] or own_name)
        lines.append(f"[{name}]: {' '.join(m['content'].split())[:_LINE_MAX]}")
    newest = next((m for m in rows if m['role'] == 'assistant'), None)
    if live and not (newest and _same_line(newest['content'], live[1])):
        text = ' '.join(live[1].split())
        lines.append(f"[{live[0] or own_name}]: {'...' + text[-_LINE_MAX:] if len(text) > _LINE_MAX else text}")
    return lines[-STREAM_LINES:]


def _clean_message(text, name):
    """A brain's reply as one chat message, or '' for nothing to post."""
    line = next((l.strip() for l in (text or '').splitlines() if l.strip()), '')

    def unquote(s):
        return s[1:-1].strip() if len(s) > 1 and s[0] == s[-1] and s[0] in '"\'' else s

    # Quotes round the whole line, and a name the model put in front anyway.
    line = unquote(re.sub(rf'^\[?{re.escape(name)}\]?\s*:\s*', '', unquote(line), flags=re.I))
    line = ' '.join(line.split())
    if not line or line.strip('."\'` ').upper() == SKIP:
        return ''
    # As live chat takes them: a wall of text is skipped, not cut.
    return line if len(line) <= _MAX_CHARS and not line.startswith('!') else ''


def _aim(chat, name):
    """Who this message is to, drawn by _AIMS' shares - a reply to another
    viewer only while one of them has a line in view - and whether it is
    one of chat's single-word messages."""
    others = any(m['user'] != name for m in chat[-CHAT_LINES:])
    aims = [a for a in _AIMS if others or a is not _AIM_REPLY]
    aim = random.choices([a[1] for a in aims], weights=[a[0] for a in aims])[0]
    return aim + (_ONE_WORD if random.random() < ONE_WORD_SHARE else '')


def _words(text):
    return re.sub(r'[\W_]+', ' ', (text or '').lower()).split()


def named_in(line, names):
    """Which of `names` the spoken line mentions: the whole name, or its
    first word when that is at least three letters ("kev" for kev_92) -
    spoken lines rarely carry a username's digits and underscores."""
    said = _words(line)
    joined = f" {' '.join(said)} "
    out = []
    for name in names:
        parts = _words(name)
        if not parts:
            continue
        first = parts[0]
        if f" {' '.join(parts)} " in joined or (len(first) >= 3 and first.isalpha() and first in said):
            out.append(name)
    return out


def write_message(con, sim, agent, session_id, chat, called=False, live=None):
    """One viewer's next message: `chat` is the chat so far (dicts with
    user / text, oldest first); `called`: the line just spoken on stream
    names them; `live`: the line being spoken now (_stream_lines). '' when
    they pass."""
    config = get_config(con)
    name = agent['name'] or 'viewer'
    instructions = (
        VIEWER_INSTRUCTIONS.format(name=name, skip=SKIP)
        + f"\n\n# Who you are\n{(agent['system_prompt'] or '').strip() or f'You are {name}.'}"
    )
    stream = _stream_lines(con, config, session_id, live)
    parts = []
    if (sim['about'] or '').strip():
        parts.append(f"## The stream\n{sim['about'].strip()}")
    parts.append("## Just said on the stream\n"
                 + ('\n'.join(stream) if stream else '(nothing yet - the stream has just started)'))
    parts.append("## Chat\n"
                 + ('\n'.join(f"[{m['user']}]: {m['text']}" for m in chat[-CHAT_LINES:])
                    if chat else '(empty so far)'))
    own = [m['text'] for m in chat if m['user'] == name][-OWN_LINES:]
    if own:
        parts.append("## Your own last messages\n" + '\n'.join(f'- {t}' for t in own))
    aim = _AIM_CALLED if called else _aim(chat, name)
    parts.append(f"This time: {aim}\nYour message to the chat, as {name}:")
    reply = _ask(con, config, _runs_on(sim, agent), instructions=instructions, text='\n\n'.join(parts),
                 key=f'rexclaw-chat-sim:{sim["id"]}:{agent["id"]}')
    return _clean_message(reply, name)


# ---------------------------------------------------------------------------
# Rooms: a simulated chat while it runs
# ---------------------------------------------------------------------------

class _Room:
    def __init__(self, sim_id):
        self.sim_id = sim_id
        self.lock = threading.Lock()
        self.pool = deque(maxlen=_POOL_MAX)   # unread by the companion, oldest first
        self.log = deque(maxlen=_LOG_MAX)     # the chat as its viewers and the window see it
        self.seq = 0
        self.stream = 0                       # counts the streams it has written for
        self.received = 0
        self.last_poll = 0.0
        self.session_id = None
        self.error = None
        self.writing = set()                  # agent ids with a message on the way
        self.last_writer = None
        # The line being spoken on stream right now, as the call hears it
        # arrive (hear): {'name', 'text', 'at', 'line'} - `line` counts
        # lines, so the loop can tell a new one from more of the same.
        self.live = None
        self.lines_heard = 0
        self.called = {}                      # agent id -> when a line last called on them
        self._halt = threading.Event()
        self._thread = None

    def idle(self):
        return self._halt.is_set() or time.monotonic() - self.last_poll > _IDLE_STOP_S

    def halt(self):
        self._halt.set()

    def touch(self, session_id):
        """One poll from a live call: keep writing, for that conversation."""
        session_id = _int(session_id) or self.session_id
        with self.lock:
            # Another stream (a new call, or this one picked up after the
            # chat had stopped) starts with an empty chat: what the viewers
            # said about the last one isn't about this one.
            if session_id != self.session_id or self.idle():
                self.pool.clear()
                self.log.clear()
                self.live = None
                self.error = None
                self.stream += 1
            self.session_id = session_id
            self.last_poll = time.monotonic()
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(target=self._run, daemon=True,
                                                name=f'chat-sim-{self.sim_id}')
                self._thread.start()

    def hear(self, name, text):
        """The call is hearing a line arrive: `text` is all of it so far.
        Viewers read it from here on, without waiting for the line to end
        and be saved - by the time one has written a reaction, the voice
        has usually caught up with the words."""
        text = str(text or '').strip()
        if not text:
            return
        with self.lock:
            # More of the line already being heard, not a new one that
            # happens to open with the same words.
            more = (self.live is not None and len(text) >= len(self.live['text'])
                    and _same_line(self.live['text'], text))
            if not more:
                self.lines_heard += 1
            self.live = {'name': str(name or ''), 'text': text, 'at': time.monotonic(),
                         'line': self.lines_heard}

    def _live(self):
        """(name, text) of the line being spoken, or None once it is old
        news (_LIVE_S without another word)."""
        live = self.live
        if not live or time.monotonic() - live['at'] > _LIVE_S:
            return None
        return live['name'], live['text']

    def add(self, user, text, stream=None):
        """`stream`: the stream the message was written for, when it took a
        while (_write); a new one has started meanwhile (touch) and it is
        dropped - it answers a chat this one doesn't show."""
        with self.lock:
            if stream is not None and stream != self.stream:
                return
            # Two viewers writing at once can land on the same line.
            if text.lower() in {m['text'].lower() for m in list(self.log)[-_DEDUP_LINES:]}:
                return
            self.seq += 1
            msg = {'seq': self.seq, 'user': user, 'text': text, 'at': time.monotonic()}
            self.pool.append(msg)
            self.log.append(msg)
            self.received += 1

    def _expire(self):
        # Caller holds the lock.
        cutoff = time.monotonic() - _MAX_AGE_S
        while self.pool and self.pool[0]['at'] < cutoff:
            self.pool.popleft()

    def take(self, count):
        """An idle event reads the chat: the newest `count` unread messages,
        the older unread ones going with them - live_chat's take."""
        with self.lock:
            self._expire()
            picked = list(self.pool)[-max(1, count):]
            self.pool.clear()
        return [{'platform': 'sim', 'user': m['user'], 'text': m['text']} for m in picked]

    def state(self):
        with self.lock:
            self._expire()
            return {'unread': len(self.pool), 'received': self.received, 'error': self.error,
                    'running': bool(self._thread and self._thread.is_alive())}

    def feed(self, after):
        """The chat since message `after`, for the chat window."""
        with self.lock:
            return [{'seq': m['seq'], 'user': m['user'], 'text': m['text']}
                    for m in self.log if m['seq'] > after]

    # -- the writing loop ---------------------------------------------------

    def _run(self):
        workers = ThreadPoolExecutor(max_workers=_WRITERS, thread_name_prefix=f'chat-sim-{self.sim_id}')
        con = connect()
        unseen = object()
        spoken = unseen                  # the stream's newest spoken line
        spoken_at = time.monotonic()
        burst_at = None
        heard_seen = None                # (line number, length) of the line being heard
        try:
            while not self.idle():
                row = con.execute("SELECT * FROM chat_sims WHERE id = ?", (self.sim_id,)).fetchone()
                if not row:
                    self.error = "it has been deleted"
                    return
                viewers = clean_viewers(con, row['viewers'])
                if not any(v['weight'] > 0 for v in viewers):
                    self.error = f'"{row["name"]}" has no viewers yet'
                    if self._halt.wait(2):
                        return
                    continue
                newest = con.execute(
                    "SELECT MAX(id) FROM messages WHERE session_id = ? AND role IN ('user', 'assistant')",
                    (self.session_id,)).fetchone()[0]
                now = time.monotonic()
                # Something new was said on stream: a line saved to the
                # conversation, or one the call is hearing arrive (hear) -
                # the same line shows up as both, arriving first.
                live = self.live
                saved = None
                if newest != spoken:
                    if spoken is not unseen:
                        line = con.execute("SELECT content FROM messages WHERE id = ?", (newest,)).fetchone()
                        saved = (line['content'] if line else '') or ''
                    spoken = newest
                heard = (live['line'], len(live['text'])) if live else None
                started = heard is not None and (heard_seen is None or heard[0] != heard_seen[0])
                grew = heard != heard_seen
                heard_seen = heard
                # A saved line that was heard arriving is not news twice.
                unheard = saved is not None and not (live and _same_line(saved, live['text']))
                texts = ([live['text']] if grew and live else []) + ([saved] if saved is not None else [])
                if texts:
                    spoken_at = now
                    if (started or unheard) and (burst_at is None or now - burst_at >= BURST_COOLDOWN_S):
                        burst_at = now
                    # Viewers the line names answer first.
                    names = {r['name']: r['id'] for r in con.execute(
                        f"SELECT id, name FROM agents WHERE id IN ({', '.join('?' * len(viewers))})",
                        tuple(v['agent_id'] for v in viewers))
                        if any(v['agent_id'] == r['id'] and v['weight'] > 0 for v in viewers)}
                    for name in {n for text in texts for n in named_in(text, names)}:
                        agent_id = names[name]
                        if now - self.called.get(agent_id, -_CALLED_S) >= _CALLED_S and self._claim(agent_id):
                            self.called[agent_id] = now
                            workers.submit(self._write, dict(row), agent_id, True)
                rate = _pace(row['messages_per_minute']) / 60.0   # messages a second
                if now - spoken_at > IDLE_AFTER_S:
                    rate *= IDLE_FACTOR
                elif burst_at is not None and now - burst_at < BURST_S:
                    peak = max(1.2, min(4.0, 1 + 0.55 / rate))
                    rate *= 1 + (peak - 1) * (1 - (now - burst_at) / BURST_S)
                # Messages arrive at random, independently of each other:
                # the gaps between them are drawn from the exponential
                # distribution (a Poisson process). A gap longer than a
                # step is drawn again after the step, at the pace of that
                # moment - the distribution has no memory, so the re-draw
                # changes nothing while the pace holds.
                gap = random.expovariate(rate)
                if self._halt.wait(min(gap, _STEP_S)):
                    return
                if gap > _STEP_S or self.idle():
                    continue
                viewer = self._pick(viewers)
                if viewer is not None:
                    workers.submit(self._write, dict(row), viewer)
        finally:
            con.close()
            workers.shutdown(wait=False)

    def _pick(self, viewers):
        """Who writes next, by weight: someone not already writing, and not
        whoever wrote last while anyone else could."""
        with self.lock:
            if len(self.writing) >= _WRITERS:
                return None
            free = [v for v in viewers if v['weight'] > 0 and v['agent_id'] not in self.writing]
            others = [v for v in free if v['agent_id'] != self.last_writer]
            pool = others or free
            if not pool:
                return None
            r = random.uniform(0, sum(v['weight'] for v in pool))
            for v in pool:
                r -= v['weight']
                if r <= 0:
                    break
            self.writing.add(v['agent_id'])
            self.last_writer = v['agent_id']
            return v['agent_id']

    def _claim(self, agent_id):
        """A writing slot for one viewer, out of turn; False when they are
        writing already or every slot is taken."""
        with self.lock:
            if agent_id in self.writing or len(self.writing) >= _WRITERS:
                return False
            self.writing.add(agent_id)
            self.last_writer = agent_id
            return True

    def _write(self, sim, agent_id, called=False):
        con = connect()
        try:
            agent = con.execute("SELECT * FROM agents WHERE id = ?", (agent_id,)).fetchone()
            if not agent:
                return
            with self.lock:
                chat = list(self.log)
                stream, session_id = self.stream, self.session_id
            text = write_message(con, sim, agent, session_id, chat, called=called,
                                 live=self._live())
            if text and not self.idle():
                self.add(agent['name'] or 'viewer', text, stream=stream)
            self.error = None
        except Exception as e:  # noqa: BLE001 - one viewer's failure never stops the chat
            self.error = str(e) or e.__class__.__name__
            _logger.warning('chat sim %s: a message failed: %s', self.sim_id, self.error)
        finally:
            con.close()
            with self.lock:
                self.writing.discard(agent_id)


_rooms = {}
_rooms_lock = threading.Lock()


def room(sim_id):
    with _rooms_lock:
        sim_id = _int(sim_id)
        if sim_id not in _rooms:
            _rooms[sim_id] = _Room(sim_id)
        return _rooms[sim_id]


def find(sim_id):
    """The room of a chat a call has polled (room), else None: reading a
    chat never makes one, so a deleted chat's stays gone."""
    with _rooms_lock:
        return _rooms.get(_int(sim_id))


def running():
    """The ids of the simulated chats writing right now (the chat window
    follows whichever is)."""
    with _rooms_lock:
        return [r.sim_id for r in _rooms.values() if not r.idle()]


# ---------------------------------------------------------------------------
# Generating viewers
# ---------------------------------------------------------------------------

MAX_GENERATED = 20


def viewer_prompt(persona):
    """A generated viewer's prompt: who they are and how they type."""
    sections = [("Identity", persona.get('identity')), ("Personality", persona.get('personality')),
                ("How you type in chat", persona.get('chat_style')), ("Quirks", persona.get('quirks'))]
    out = []
    for heading, value in sections:
        value = str(value or '').strip()
        if not value:
            continue
        if heading == "Quirks":
            value = '\n'.join(l if l.lstrip().startswith('-') else f'- {l.strip()}'
                              for l in value.splitlines() if l.strip())
        out.append(f"## {heading}\n{value}")
    return '\n\n'.join(out)


def _parse_personas(reply):
    text = (reply or '').strip()
    start, end = text.find('['), text.rfind(']')
    if start < 0 or end <= start:
        raise UserError("The model didn't answer with a list of viewers - try again.")
    try:
        items = json.loads(text[start:end + 1])
    except ValueError:
        raise UserError("The model's list of viewers couldn't be read - try again.")
    return [p for p in items if isinstance(p, dict) and str(p.get('name') or '').strip()
            and str(p.get('identity') or '').strip()]


def generate_viewers(con, sim_id, *, count, description, voice_setup='', text_brain='app'):
    """Invent `count` viewers from a rough description, save each as an
    auto-generated companion wearing the stand-in robot, and add them to
    the simulated chat. Returns the chat's row and the new names."""
    sim = get(con, sim_id)
    count = max(1, min(MAX_GENERATED, _int(count, 5)))
    config = get_config(con)
    runs_on = {'text_brain': text_brain if text_brain in ('app', 'voice_setup') else 'app',
               'voice_setup': str(voice_setup or ''), 'reasoning_effort': 'low'}
    current = clean_viewers(con, sim['viewers'])
    taken = [r['name'] for r in con.execute(
        f"SELECT name FROM agents WHERE id IN ({', '.join('?' * len(current))})",
        tuple(v['agent_id'] for v in current))] if current else []
    text = '\n\n'.join(filter(None, [
        f"## The stream\n{sim['about'].strip()}" if (sim['about'] or '').strip() else '',
        f"## The viewers wanted\n{str(description or '').strip()}" if str(description or '').strip() else '',
        ("## Already in the chat (make the new ones different)\n" + '\n'.join(f'- {n}' for n in taken))
        if taken else '',
        f"Invent {count} viewer{'s' if count != 1 else ''}.",
    ]))
    reply = _ask(con, config, runs_on, instructions=PERSONAS_INSTRUCTIONS, text=text,
                 key=f'rexclaw-chat-sim:{sim["id"]}:viewers')
    personas = _parse_personas(reply)[:count]
    if not personas:
        raise UserError("The model invented no usable viewers - try again.")
    avatar_id = look_tools.stand_in_avatar(con)
    names = []
    for p in personas:
        name = look_tools.unique_name(con, str(p['name']).strip()[:look_tools.NAME_MAX])
        agent_id = look_tools.insert_character(
            con, name=name, prompt=viewer_prompt(p), avatar_id=avatar_id,
            when_to_call=f'A viewer of the simulated chat "{sim["name"]}".',
            voice_setup=runs_on['voice_setup'], text_brain=runs_on['text_brain'])
        current.append({'agent_id': agent_id,
                        'weight': _CHATTY_WEIGHTS.get(str(p.get('chatty') or '').strip().lower(), 100)})
        names.append(name)
    con.execute("UPDATE chat_sims SET viewers = ? WHERE id = ?",
                (json.dumps(current, separators=(',', ':')), sim['id']))
    con.commit()
    return {'sim': row_out(con, get(con, sim['id'])), 'names': names}
