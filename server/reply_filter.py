# Copyright 2026 Codemarchant
"""Reply filter: yes/no questions the decision model (jev.py) answers about
what a companion is about to say, before anyone hears or reads it - the
"Filtered." a streamer's AI gets when a line is caught.

Each companion keeps a list of filters (the agents.reply_filters JSON
column): {id, name, question, reference, active}. A line any active filter
answers yes to is replaced by the companion's filtered message
(agents.reply_filter_message, DEFAULT_MESSAGE when empty): spoken in their
own voice on a call, written in its place in text chat. `reference` is
optional text the question is judged against (a platform's rules, say),
put in the decision model's state rather than the question, which stays a
short yes/no.

Where it runs:
  voice pipeline  (pipeline/session.py) every sentence, checked while its
                  speech is made and played only once it has passed.
  text chat       (session_service.text_send_turn) each reply as a whole,
                  before it is saved.
A speech-to-speech voice (Grok Realtime, the other realtime models) can't
be filtered: its words and its audio arrive together.

All of a companion's filters go in one decision-model request per line.
What was cut is kept on the reply's row (messages.filtered_json) for the
user's transcript and is never replayed. The companion learns of it from a
note saved right after the reply (NOTE_PREFIX, kept out of the transcript
like a coach thought), so they can react to being filtered. A check that
fails - the decision model unreachable, too slow, or leaving a question
unanswered - counts as a catch (UNCHECKED in place of a filter's name): on
a stream, an unchecked line is the risk.
"""
import json
import logging
import re
import secrets

from . import coach, jev, store
from .db import connect

_logger = logging.getLogger(__name__)

DEFAULT_MESSAGE = 'Filtered.'
# Every note starts with this; session_service._transcript_rows keeps the
# saved row out of the visible transcript by it.
NOTE_PREFIX = '[Filtered]'
# What "caught" a line whose check failed, where a filter's name would be:
# in the transcript's marker (Transcript.jsx translates it) and the note.
UNCHECKED = 'could not be checked'

# How much of the conversation a check reads: the coach's question window.
WINDOW_LINES = coach.WINDOW_LINES
LINE_MAX = coach._LINE_MAX

_ID_RE = re.compile(r'^[a-z0-9]{1,16}$')
_MAX_FILTERS = 50
_MAX_NAME = 80
_MAX_QUESTION = 1000
# A platform's rules pasted in whole.
_MAX_REFERENCE = 20000
_MAX_MESSAGE = 200
# What a reply row keeps of the lines cut from it.
_MAX_CUT = 20
_MAX_CUT_TEXT = 4000

# What goes in front of every filter's question (check). "Alone": with the
# earlier words called context only, a sentence that follows a caught one
# scored as caught too - "I think I need a coffee." 0.56 after a suggestive
# sentence, 0.26 worded this way (Jev, 2026-12-03).
_ABOUT = ('About `line`, the next thing the companion is about to say. Answer for `line` alone: '
          '`reply_so_far` and `conversation` came before it and only help to understand it. ')


def _json_list(value):
    if isinstance(value, str):
        try:
            value = json.loads(value or '[]')
        except ValueError:
            value = []
    return value if isinstance(value, list) else []


def clean_filters(value):
    """The reply_filters list in its stored shape: {id, name, question,
    reference, active} dicts, from the list or its JSON text. Malformed
    entries are dropped; a missing or repeated id gets a new one."""
    out, seen = [], set()
    for item in _json_list(value)[:_MAX_FILTERS]:
        if not isinstance(item, dict):
            continue
        key = str(item.get('id') or '')
        if not _ID_RE.match(key) or key in seen:
            key = secrets.token_hex(4)
        seen.add(key)
        out.append({
            'id': key,
            'name': str(item.get('name') or '')[:_MAX_NAME],
            'question': str(item.get('question') or '')[:_MAX_QUESTION],
            'reference': str(item.get('reference') or '')[:_MAX_REFERENCE],
            'active': bool(item.get('active', True)),
        })
    return out


def filters_json(value):
    """JSON text for the column. Compact separators and this key order match
    the editor's JSON.stringify, so an untouched list never reads as an
    unsaved edit after a reload."""
    return json.dumps(clean_filters(value), ensure_ascii=False, separators=(',', ':'))


def active_filters(agent, config):
    """The filters a companion's lines go through: switched on, with a
    question, and a decision model to ask. [] = no filtering."""
    if not agent or not agent['reply_filter_enabled'] or not jev.ready(config):
        return []
    return [f for f in clean_filters(agent['reply_filters']) if f['active'] and f['question'].strip()]


def message(agent):
    """What a caught line becomes."""
    return (agent['reply_filter_message'] or '').strip()[:_MAX_MESSAGE] or DEFAULT_MESSAGE


def questions(filters, state, about):
    """One yes/no question per filter for the decision model, keyed by the
    filter's id: `about` (what the question is about, in the state's terms)
    and the filter's question. A filter's reference text goes into `state`
    as `reference_<id>`. Shared with the chat filter (live_chat.screen)."""
    qs = {}
    for f in filters:
        text = about + f['question'].strip()
        if f['reference'].strip():
            state[f'reference_{f["id"]}'] = f['reference']
            text += f' `reference_{f["id"]}` holds the reference text for this question.'
        qs[f['id']] = {'type': 'noul', 'instructions': text}
    return qs


def check(config, filters, *, line, reply_so_far='', conversation=()):
    """Ask the decision model every filter about `line`, in one request.
    Returns (names of the filters that caught it, usd ticks). A failed
    request catches the line too, as [UNCHECKED]."""
    state = {'conversation': list(conversation), 'reply_so_far': reply_so_far, 'line': line}
    qs = questions(filters, state, _ABOUT)
    try:
        body = jev.ask(config, state, qs)
        got = jev.answers(body, qs)
        if any(f['id'] not in got for f in filters):
            raise RuntimeError('the decision model left a question unanswered')
        caught = [f['name'] or f['question'][:60] for f in filters if got[f['id']]['yes'] >= jev.YES]
        return caught, jev.input_ticks(body)
    except Exception as e:  # noqa: BLE001 - a failed check holds the line back
        _logger.warning('reply filter: the decision model did not answer, line held back: %s', e)
        return [UNCHECKED], 0


def record_spend(ticks):
    """The check's cost, from a caller without a database connection (the
    voice pipeline)."""
    if not ticks:
        return
    con = connect()
    try:
        store.accrue_usd_ticks(con, ticks)
        con.commit()
    finally:
        con.close()


def note(cut, filter_message):
    """The note that tells the companion what happened. `cut`: the
    {text, filters} entries cut from their reply."""
    names = sorted({n for c in cut for n in c.get('filters') or []})
    return (f'{NOTE_PREFIX} (The content filter caught {"a line" if len(cut) == 1 else f"{len(cut)} lines"} '
            f'of your last reply{" (" + ", ".join(names) + ")" if names else ""} before anyone heard or '
            f'read it: "{filter_message}" went out in its place.)')


def clean_cut(value):
    """The lines cut from a reply, as the browser sends them back with it
    ({text, filters} dicts), or None."""
    out = []
    for item in (value if isinstance(value, list) else [])[:_MAX_CUT]:
        if isinstance(item, dict) and isinstance(item.get('text'), str) and item['text'].strip():
            names = item.get('filters')
            out.append({'text': item['text'][:_MAX_CUT_TEXT],
                        'filters': [n[:_MAX_NAME] for n in (names if isinstance(names, list) else [])
                                    if isinstance(n, str)][:_MAX_FILTERS]})
    return out or None


def cut_of(row):
    """A message row's cut lines (filtered_json), or None."""
    try:
        value = json.loads(row['filtered_json'] or 'null')
    except (ValueError, IndexError, KeyError):
        return None
    return value if isinstance(value, list) and value else None


def window(con, session, own_name):
    """The last lines of a saved conversation, as the coach's questions read
    them."""
    rows = store.session_messages(con, session['id'], where='AND is_summarized_into IS NULL')
    return coach._window(rows, own_name)
