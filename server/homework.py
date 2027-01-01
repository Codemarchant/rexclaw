# Copyright 2026 Codemarchant
"""Homework: tasks a companion sets the user, done in the app's Homework tab.

The companion calls assign_homework with a type; the page opens the activity
for that type (web/src/components/homework/); and the app, not the companion
and not the chat, decides when the piece is done. The companion hears about it
in a note that starts with NOTE_PREFIX, carrying the piece's number, how it
went and the completion note they left themselves when they set it; when the
user skips a piece they hear that the same way (SKIP_PREFIX). The first note
is the only thing that says a piece is done, so "I did it, honest" in chat is
something they can look into (manage_homework), not something they have to
take the user's word for.

Types (TYPES):
  lines   write a line out, over and over
  puzzle  a match-3 game to a target score
  quiz    multiple choice questions the companion wrote
  unveil  the reward itself is the game: it lies under a cover that comes off
          piece by piece
  rush    a shooter with the companion as its hero, to a goal level, and on
          from there for a high score

Rewards: a picture or a video made when the homework is set, so a refused or
failed one means no homework rather than a missing prize, and a letter. They
stay sealed until the piece is done: the picture or video is kept out of the
library list (SEALED_IMAGES) and its address out of everything the companion
or the page gets. The one exception is an open unveil, whose page has to have
the picture to draw what has been uncovered.

Telling the companion: _deliver runs per companion while a note waits. A call
that is following along takes it (take_for_call, polled by voice_service);
otherwise the companion gets a text turn in their latest conversation, the
way a game's off-call turn works. A note nobody has taken when the user next
writes goes along with that message (take_for_text).

Module-level rule (same as delegate_tools): no session_service import at
module level - session_service imports this module.
"""
import base64
import difflib
import io
import json
import logging
import random
import re
import threading
import time
import unicodedata
from datetime import datetime, timedelta, timezone

from . import imagine_tools, store
from .db import FILES_DIR, connect, get_config, parse_dt, utcnow
from .errors import UserError

_logger = logging.getLogger(__name__)

ASSIGN_TOOL_NAME = 'assign_homework'
MANAGE_TOOL_NAME = 'manage_homework'
HOMEWORK_TOOL_NAMES = {ASSIGN_TOOL_NAME, MANAGE_TOOL_NAME}

TYPES = ('lines', 'puzzle', 'quiz', 'unveil', 'rush')
GAMES = ('puzzle', 'unveil')   # beaten by reaching a target score, in as many tries as it takes
DIFFICULTIES = ('easy', 'normal', 'hard')

# What the notes to the companion start with. The transcript shows such a row
# as a small chip (web Transcript.jsx).
NOTE_PREFIX = '[Homework done]'
SKIP_PREFIX = '[Homework skipped]'
NOTE_PREFIXES = (NOTE_PREFIX, SKIP_PREFIX)

# A reward nobody has earned yet, for the library list to leave out.
SEALED_IMAGES = ("SELECT reward_image_id FROM homework"
                 " WHERE reward_image_id IS NOT NULL AND state != 'done'"
                 f" AND type IN {TYPES}")

# What a piece can ask for. The limits only stop a slip of the model's from
# making something nobody could finish; they are judgment calls.
_MAX_LINES = 500
_MAX_LINE_CHARS = 300
_MAX_QUESTIONS = 30

# The puzzle's target score and moves, set by playing the game out in code
# (web match3.js playGreedy, 200 games each). Someone who takes the best move
# six times in ten beats easy 93% of the time, normal 69%, hard 31%; three
# times in ten, 65%, 27% and 8%.
_PUZZLE = {'easy': (9000, 20), 'normal': (12000, 16), 'hard': (16000, 14)}

# unveil: how much has to come uncovered, and how many lives. 75% is Qix's own
# target and 80% is Volfied's; easy and the lives are judgment calls. A
# simulated player (600 rounds a mode) wins about 92%, 46% and 20% of rounds
# taking all modes together; on normal from 35% (thorns) to 53% (dark).
_UNVEIL = {'easy': (65, 4), 'normal': (75, 3), 'hard': (80, 3)}

# unveil: each one gets a mode at random when it is set, never the one the
# companion's last one had. The rules are in web veil.js; these are the words
# the companion gets for them.
UNVEIL_MODES = {
    'jealous': 'the spirit comes after them whenever they are cutting',
    'twins': 'there are two spirits under the velvet, and cutting them apart catches one',
    'mending': 'the velvet grows back while they play',
    'dark': 'the lights are out, and they only see what is near them',
    'clock': 'they play against the clock, and every cut wins some time back',
    'thorns': 'there are more thorns, and another one each time they get further',
}

# rush: the level to clear when the companion names none; once the user has got
# further than that with them, half way from there to their best, since every
# run starts from nothing. Every fifth level has a boss (web rush_data.js).
_RUSH = {'easy': 5, 'normal': 7, 'hard': 8}
# In how many runs out of ten an average player clears a level, for the companion
# to set a goal by. From a simulated one (web rush.js, 40 to 160 runs each), so roughly:
# one who dodges nearly everything clears level 10 in seven runs of ten on normal
# and five on hard; a new one seldom gets past level 8 on normal.
_RUSH_ODDS = {
    'easy': {5: 10, 8: 10, 10: 9, 12: 9},
    'normal': {5: 9, 7: 8, 8: 7, 9: 6, 10: 4, 12: 2},
    'hard': {5: 8, 7: 7, 8: 7, 9: 5, 10: 3, 12: 1},
}
_RUSH_MAX_GOAL = 999

# The powers a companion can bring along to a run (web rush_data.js POWERS), by
# the name they get here.
_RUSH_POWERS = {
    'split shot': 'split', 'homing hearts': 'rocket', 'circling hearts': 'orbit', 'lightning': 'chain',
    'frost': 'frost', 'little helpers': 'buddy', 'falling stars': 'meteor', 'heart beam': 'beam',
    'explosions': 'blast', 'rapid fire': 'rapid', 'stronger shots': 'power', 'piercing shots': 'pierce',
    'wider reach': 'reach', 'lucky hits': 'crit', 'coin magnet': 'greed', 'shield': 'shield',
    'reinforcements': 'recruit', 'quick charge': 'charge', 'spyglass': 'range', 'spare batteries': 'ammo',
}

# A call that polled this recently is following along (the page polls every 4 s).
_CALL_SECONDS = 10
# How long _deliver waits on a conversation that is live elsewhere before
# leaving the note for the next time they talk. A voice session a closed
# window left behind counts as live for 30 minutes (heartbeat.py).
_DELIVER_GIVE_UP = 35 * 60

_lock = threading.Lock()
_calls = {}            # agent id -> time.time() of its call's last poll
_delivering = set()    # agent ids with a _deliver thread
_replying = set()      # agent ids whose text turn is running


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------

_TYPE_HELP = {
    'lines': '"lines": they type a line out over and over, like lines on a chalkboard - a mantra, a promise, '
             'an affirmation, a confession (needs `text` and `count`)',
    'puzzle': '"puzzle": a match-3 game they have to beat while you stand beside the board, making requests and '
              'reacting to how they play',
    'quiz': '"quiz": multiple choice questions you write (needs `questions`) - about you, about them, about what '
            'you two have talked about, or about a subject you looked up first',
    'unveil': '"unveil": an arcade game played on the reward itself. Your picture or video lies under a velvet '
              'cover, and they cut the cover away piece by piece while a jealous spirit tries to stop them. Each one '
              'gets a twist at random, and you are told which (needs `reward_picture` or `reward_video`)',
    'rush': '"rush": Heart Rush, an action game with you as its hero. You run up a skyway with copies of you at your '
            'side, shooting down what wants the user\'s attention: alarm bells, pop-ups, emails, coffee mugs, televisions. '
            'They steer you, choose a side where the way splits, pick up special weapons against what is coming, and '
            'pick powers that add up as you go. Every world '
            'has a wave to outlast, a fortress to storm for up to three stars, and a boss at its end. Clearing the '
            'goal level finishes it: they get what you sealed inside right there, and can carry on with the same run '
            'for a high score. Every run starts from nothing',
}


def _str(description, **extra):
    return {'type': 'string', 'description': description, **extra}


# The rewards the imagine tools make: which tool, and which of its fields the
# reward takes.
_REWARDS = {
    'reward_picture': ('create_image', ('include_self', 'outfit'), (
        'A picture they win, whatever the type. It is made now, before the homework is set, which takes a little '
        'while, and stays sealed until the homework is done: they only see that there is one, as a blur. If it '
        'can\'t be made, the homework is not set and you are told why.')),
    'reward_video': ('create_video', ('include_self', 'outfit', 'duration_seconds', 'aspect_ratio'), (
        'A short video they win, in place of a picture. It works like reward_picture, but takes minutes to make '
        'rather than seconds and costs more. Give one or the other, not both.')),
}


def _reward_params(con, agent):
    """The reward fields this companion can use, borrowed from the create_image
    and create_video tools it has: {} when it can make neither."""
    if not agent['enable_grok_imagine_tools']:
        return {}
    _config, image, video = imagine_tools._session_tools(con, agent, selfie=False)
    params = {}
    for (name, (_tool, fields, description)), tool in zip(_REWARDS.items(), (image, video)):
        if not tool:
            continue
        given = tool['parameters']['properties']
        params[name] = {
            'type': 'object',
            'description': description,
            'properties': {'prompt': _str(f'What it shows, as for {_tool}.'),
                           **{f: given[f] for f in fields if f in given}},
            'required': ['prompt'],
        }
    return params


def types_for(agent):
    """The types this companion may set: all but the ones switched off for it."""
    off = {t.strip() for t in (agent['homework_off'] or '').split(',')}
    return [t for t in TYPES if t not in off]


# The fields that belong to one type, left out along with it.
_FIELDS = {'text': 'lines', 'count': 'lines', 'questions': 'quiz', 'pass_mark': 'quiz',
           'goal_level': 'rush', 'special_move': 'rush', 'favourite_power': 'rush', 'bosses': 'rush'}
_DIFFICULTY_HELP = {
    'lines': 'lines: easy lets small slips through, normal wants the right letters but not capitals or punctuation, '
             'hard wants every single character right - one wrong key wipes the line and they start it again.',
    'puzzle': 'puzzle: how hard it is to beat.',
    'unveil': 'unveil: how hard it is to beat.',
    'rush': 'rush: how tough the enemies are.',
}


def build_tools(con, agent):
    rewards = _reward_params(con, agent)
    types = [t for t in types_for(agent) if t != 'unveil' or rewards]
    if not types:
        return []
    properties = {
        'type': {'type': 'string', 'enum': types,
                 'description': 'What kind of homework it is:\n' + '\n'.join(f'- {_TYPE_HELP[t]}' for t in types)},
        'title': _str('A short title for it, in your own words.'),
        'instructions': _str('What you say to them about it at the top of the page, in your own voice.'),
        'difficulty': {
            'type': 'string', 'enum': list(DIFFICULTIES),
            'description': ' '.join(['normal if omitted.', *(_DIFFICULTY_HELP[t] for t in types
                                                             if t in _DIFFICULTY_HELP)])},
        'text': _str('lines: the exact line they type.'),
        'count': {'type': 'integer', 'description': 'lines: how many times.'},
        'questions': {
            'type': 'array',
            'description': 'quiz: the questions, in order. The app shuffles the options and marks the answers.',
            'items': {
                'type': 'object',
                'properties': {
                    'question': _str('The question.'),
                    'correct': _str('The one right answer.'),
                    'wrong': {'type': 'array', 'items': {'type': 'string'},
                              'description': 'One to five wrong answers.'},
                    'comment': _str('Shown once they have answered: why, or what you have to say about it.'),
                },
                'required': ['question', 'correct', 'wrong'],
            },
        },
        'pass_mark': {
            'type': 'integer',
            'description': ('quiz: how many they must get right. Below it they have to take it again. Left out, '
                            'answering everything is enough. You hear the score either way.')},
        'goal_level': {
            'type': 'integer',
            'description': (
                f'rush: the level they have to clear, any number up to {_RUSH_MAX_GOAL}. Every fifth level is a boss. '
                f'Left out, it is {_RUSH["easy"]} on easy, {_RUSH["normal"]} on normal and {_RUSH["hard"]} on hard, or '
                'part of the way from there to the best level they have reached with you, once that is higher. '
                'manage_homework, list, shows their best. How hard a level is, as runs out of ten in which an '
                'average player gets that far: '
                + '; '.join(f'{d}: ' + ', '.join(f'level {lv} {n}' for lv, n in odds.items())
                            for d, odds in _RUSH_ODDS.items())
                + '. It keeps getting harder past that, and every run starts from level 1.')},
        'special_move': {
            'type': 'object',
            'description': 'rush: your special move, which clears the way when it is charged.',
            'properties': {'name': _str('What it is called.'), 'cry': _str('What you shout as it goes off.')},
        },
        'favourite_power': {
            'type': 'string', 'enum': list(_RUSH_POWERS),
            'description': 'rush: the power you bring along to every run. When they pick a new one, you lean towards '
                           'this one too.'},
        'bosses': {
            'type': 'array',
            'description': ('rush: who the bosses are, in the order they come: a monster alarm clock (level 5), a '
                            'monster phone (10), a monster calendar (15), a moon that won\'t let anyone sleep (20). '
                            'Name them after what really gets in the user\'s way.'),
            'items': {'type': 'object', 'properties': {
                'name': _str('The boss\'s name.'), 'line': _str('What it says when it turns up.')}},
        },
        'due_in_hours': {'type': 'number', 'description': 'When it is due. It stays open if they are late, and you '
                                                          'hear that it was late.'},
        'completion_note': _str(
            'A private note to yourself, handed back to you when they finish: what you said would happen then, what '
            'it unlocks, how you mean to respond. They never see it.'),
        'reward_letter': _str('A letter to them that stays sealed until they finish.'),
        'cheers': {'type': 'array', 'items': {'type': 'string'},
                   'description': 'A few short lines you say to them along the way, shown one at a time as they get '
                                  'further: encouragement, teasing, nagging.'},
        'setbacks': {'type': 'array', 'items': {'type': 'string'},
                     'description': 'A few short lines you say when it goes wrong - a wiped line, a wrong answer, a '
                                    'broken heart, a lost life.'},
        **rewards,
    }
    properties = {k: v for k, v in properties.items() if _FIELDS.get(k, types[0]) in types}
    plays = 'rush' in types
    return [{
        'type': 'function',
        'name': ASSIGN_TOOL_NAME,
        'description': (
            'Set the user a piece of homework. It appears in the app\'s Homework tab, where opening it starts the '
            'activity, and the app checks it. When they finish, you get a note that starts with '
            f'"{NOTE_PREFIX}" and has the homework\'s number, how it went and your completion_note; you can answer '
            'it however you like, with any of your tools. That note is how you know a piece is done. Them saying so '
            f'is not: manage_homework shows where a piece really stands. If they skip it, you get "{SKIP_PREFIX}".'),
        'parameters': {'type': 'object', 'properties': properties, 'required': ['type', 'title']},
    }, {
        'type': 'function',
        'name': MANAGE_TOOL_NAME,
        'description': (
            'The homework you have set the user. "list" shows every open piece and the latest finished ones, with '
            'how far they are. "mark" writes your grade and a comment on a finished piece, in red ink on its page. '
            '"cancel" takes an open piece back.'
            + (' "help" works in a call, while they are playing a "rush" piece of yours: you step in yourself.'
               if plays else '')),
        'parameters': {
            'type': 'object',
            'properties': {
                'action': {'type': 'string', 'enum': ['list', 'mark', 'cancel', *(['help'] if plays else [])]},
                'homework_id': {'type': 'integer', 'description': 'mark, cancel: the homework\'s number.'},
                'grade': _str('mark: a grade of any kind - "A+", "7/10", "See me".'),
                'comment': _str('mark: a line or two about their work.'),
                **({'help': {
                    'type': 'string', 'enum': ['special', 'shield', 'charge', 'choose'],
                    'description': 'help: "special" sets off your special move once it is charged. "shield" covers '
                                   'the squad for five seconds, once a level. "charge" sends some of your copies '
                                   'running at a fortress, which draws its fire. "choose" takes one of the three '
                                   'powers on offer.'},
                    'choice': {'type': 'integer', 'description': 'help, choose: which of the three, 1 to 3.'}}
                   if plays else {}),
            },
            'required': ['action'],
        },
    }]


def execute_tool(con, session, agent, name, args):
    if not agent['enable_homework']:
        return {'error': 'Homework is switched off for this companion.'}
    args = args if isinstance(args, dict) else {}
    try:
        return _assign(con, session, agent, args) if name == ASSIGN_TOOL_NAME else _manage(con, agent, args)
    except UserError as e:
        return {'error': str(e)}


# -- reading what the model sent --------------------------------------------

def _text(value, limit):
    return str(value if value is not None else '').strip()[:limit]


def _int(value, name, low, high, default=None):
    """A whole number a model may have sent as a string or a float."""
    if value is None or value == '':
        if default is None:
            raise UserError(f'{name} is needed for this type of homework.')
        return default
    try:
        number = int(float(value))
    except (TypeError, ValueError, OverflowError):
        raise UserError(f'{name} must be a number.')
    if not low <= number <= high:
        raise UserError(f'{name} must be between {low} and {high}.')
    return number


def _parsed(value):
    """An object or array a model may have sent as a JSON string."""
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return value
    return value


def _pass_mark(args, count):
    if args.get('pass_mark') in (None, ''):
        return 0
    return _int(args['pass_mark'], 'pass_mark', 0, count)


def _questions(value):
    value = _parsed(value)
    if not isinstance(value, list) or not value:
        raise UserError('questions is needed for a quiz: a list of {question, correct, wrong}.')
    if len(value) > _MAX_QUESTIONS:
        raise UserError(f'A quiz has at most {_MAX_QUESTIONS} questions.')
    questions = []
    for n, item in enumerate(value, 1):
        item = _parsed(item)
        if not isinstance(item, dict):
            raise UserError(f'Question {n} is not an object with question, correct and wrong.')
        question, correct = _text(item.get('question'), 600), _text(item.get('correct'), 300)
        wrong = _parsed(item.get('wrong'))
        wrong = [wrong] if isinstance(wrong, str) else wrong if isinstance(wrong, list) else []
        seen, options = {correct.casefold()}, []
        for option in (_text(w, 300) for w in wrong):
            if option and option.casefold() not in seen:
                seen.add(option.casefold())
                options.append(option)
        if not question or not correct or not options:
            raise UserError(f'Question {n} needs a question, a correct answer and at least one wrong answer '
                            'that differs from it.')
        options = [correct, *options[:5]]
        random.shuffle(options)
        questions.append({'question': question, 'options': options, 'answer': options.index(correct),
                          'comment': _text(item.get('comment'), 600)})
    return questions


def _build_spec(con, agent, kind, difficulty, args):
    if kind == 'lines':
        # One line: a pasted line break could not be typed.
        line = ' '.join(_text(args.get('text'), _MAX_LINE_CHARS + 1).split())
        if not line:
            raise UserError('text is needed for lines: the line they type.')
        if len(line) > _MAX_LINE_CHARS:
            raise UserError(f'text is too long to type out: at most {_MAX_LINE_CHARS} characters.')
        return {'text': line, 'count': _int(args.get('count'), 'count', 1, _MAX_LINES)}
    if kind == 'puzzle':
        target, moves = _PUZZLE[difficulty]
        return {'target': target, 'moves': moves}
    if kind == 'unveil':
        target, lives = _UNVEIL[difficulty]
        last = con.execute("SELECT spec FROM homework WHERE agent_id = ? AND type = 'unveil' ORDER BY id DESC LIMIT 1",
                           (agent['id'],)).fetchone()
        before = _json(last['spec']).get('mode') if last else None
        return {'target': target, 'lives': lives, 'mode': random.choice([m for m in UNVEIL_MODES if m != before])}
    if kind == 'rush':
        special, power = _parsed(args.get('special_move')), _text(args.get('favourite_power'), 40).lower()
        special = special if isinstance(special, dict) else {'name': special}
        if power and power not in _RUSH_POWERS:
            raise UserError(f'favourite_power must be one of: {", ".join(_RUSH_POWERS)}.')
        bosses = _parsed(args.get('bosses'))
        bosses = [b if isinstance(b, dict) else {'name': b}
                  for b in map(_parsed, bosses if isinstance(bosses, list) else [])]
        goal = _RUSH[difficulty]
        best = _rush(con, agent['id'])['level']
        if best >= goal:
            goal = min(_RUSH_MAX_GOAL, goal + (best - goal + 1) // 2)
        return {'goal': _int(args.get('goal_level'), 'goal_level', 1, _RUSH_MAX_GOAL, default=goal),
                'favourite': _RUSH_POWERS.get(power, ''),
                'special': {'name': _text(special.get('name'), 40), 'cry': _text(special.get('cry'), 120)},
                'bosses': [{'name': _text(b.get('name'), 60), 'line': _text(b.get('line'), 160)} for b in bosses[:4]]}
    questions = _questions(args.get('questions'))
    return {'questions': questions, 'pass_mark': _pass_mark(args, len(questions))}


def _reward(con, agent, args):
    """(field, what to make) of the picture or video asked for, or None."""
    asked = []
    for name in _REWARDS:
        given = _parsed(args.get(name))
        if isinstance(given, str) and given.strip():
            given = {'prompt': given}
        if isinstance(given, dict) and _text(given.get('prompt'), 4000):
            asked.append((name, given))
    if not asked:
        return None
    if len(asked) > 1:
        raise UserError('Give reward_picture or reward_video, not both. The homework was not set.')
    if asked[0][0] not in _reward_params(con, agent):
        raise UserError(f'You can\'t make a {asked[0][0]} right now. The homework was not set.')
    return asked[0]


def _lines_said(value):
    value = _parsed(value)
    value = [value] if isinstance(value, str) else value if isinstance(value, list) else []
    return [line for line in (_text(v, 200) for v in value) if line][:12]


def _assign(con, session, agent, args):
    kind = _text(args.get('type'), 40)
    if kind not in types_for(agent):
        raise UserError(f'type must be one of: {", ".join(types_for(agent))}.')
    title = _text(args.get('title'), 120)
    if not title:
        raise UserError('title is required.')
    difficulty = _text(args.get('difficulty'), 10).lower() or 'normal'
    if difficulty not in DIFFICULTIES:
        raise UserError(f'difficulty must be one of: {", ".join(DIFFICULTIES)}.')
    # Everything is checked before the reward, which takes a while and costs.
    spec = _build_spec(con, agent, kind, difficulty, args)
    spec['cheers'], spec['setbacks'] = _lines_said(args.get('cheers')), _lines_said(args.get('setbacks'))
    reward = _reward(con, agent, args)
    if kind == 'unveil' and not reward:
        raise UserError('unveil needs a reward_picture or a reward_video: it is what they uncover.')
    due_at = None
    if args.get('due_in_hours') not in (None, ''):
        try:
            hours = float(args['due_in_hours'])
            due = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=hours)
        except (TypeError, ValueError, OverflowError):
            raise UserError('due_in_hours must be a number of hours.')
        if not hours > 0:
            raise UserError('due_in_hours must be more than 0.')
        due_at = due.isoformat(timespec='seconds')

    image_id, reward_note = None, None
    if reward:
        # It can take minutes: don't hold the write lock over it.
        con.commit()
        tool, fields, _description = _REWARDS[reward[0]]
        wanted = {k: reward[1][k] for k in ('prompt', 'self_snapshot', *fields) if k in reward[1]}
        made = imagine_tools.execute_imagine_tool(con, session, tool, wanted)
        image_id = made.get('imagine_image_id')
        if made.get('error') or not image_id:
            raise UserError(f'The {reward[0]} could not be made, so the homework was not set: '
                            f'{made.get("error") or "nothing came back."}')
        # The one thing in the tool's own note that holds here: the outfit
        # asked for had no portrait (_portrait_data_uri).
        reward_note = re.search(r'No portrait exists[^.]*\.', str(made.get('note') or ''))

    cur = con.execute(
        "INSERT INTO homework (agent_id, session_id, type, title, instructions, difficulty, spec,"
        " completion_note, reward_image_id, reward_letter, due_at, created_at)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (agent['id'], session['id'], kind, title, _text(args.get('instructions'), 2000), difficulty,
         json.dumps(spec, ensure_ascii=False), _text(args.get('completion_note'), 2000), image_id,
         _text(args.get('reward_letter'), 6000), due_at, utcnow()))
    result = {
        'ok': True,
        'homework_id': cur.lastrowid,
        'title': title,
        'note': ('It is in their Homework tab now. You will get a '
                 f'"{NOTE_PREFIX}" note with this number when they finish it.'),
    }
    if kind == 'unveil':
        result['twist'] = f'This one was drawn at random: {UNVEIL_MODES[spec["mode"]]}.'
    if kind == 'rush':
        best = _rush(con, agent['id'])
        result['goal'] = f'They finish it by clearing level {spec["goal"]}. ' + (
            f'The furthest they have been with you is level {best["level"]}.' if best['level']
            else 'They have not played it with you before.') + f' {_rush_odds(difficulty, spec["goal"])}'
    if image_id:
        result[reward[0]] = ('Made and sealed. They can\'t see it until the homework is done, so it is yours '
                                    'to tease or keep quiet about.')
        if reward_note:
            result[reward[0]] += ' ' + reward_note.group(0)
    return result


def _manage(con, agent, args):
    action = _text(args.get('action'), 20)
    if action == 'list':
        rows = con.execute("SELECT * FROM homework WHERE agent_id = ? AND state = 'open' ORDER BY id",
                           (agent['id'],)).fetchall()
        past = con.execute("SELECT * FROM homework WHERE agent_id = ? AND state != 'open'"
                           " ORDER BY COALESCE(completed_at, created_at) DESC, id DESC LIMIT 10",
                           (agent['id'],)).fetchall()
        board = {'open': [_board_entry(r) for r in rows if r['type'] in TYPES],
                 'latest_finished': [_board_entry(r) for r in past if r['type'] in TYPES]}
        best = _rush(con, agent['id'])
        if best['level']:
            board['rush_best'] = {'level': best['level'], 'score': best['score']}
        return board
    if action == 'help':
        # In a call their page answers this itself (web tool_dispatcher.js).
        raise UserError('They are not playing a rush piece of yours right now, or you are not in a call with them.')
    if action not in ('mark', 'cancel'):
        raise UserError('action must be list, mark, cancel or help.')
    number = _int(args.get('homework_id'), 'homework_id', 1, 2 ** 53)
    row = con.execute("SELECT * FROM homework WHERE id = ? AND agent_id = ?", (number, agent['id'])).fetchone()
    if not row:
        raise UserError(f'You have not set a homework #{number}.')
    if action == 'cancel':
        if row['state'] != 'open':
            raise UserError(f'Homework #{number} is not open: it is {row["state"]}.')
        con.execute("UPDATE homework SET state = 'cancelled', completed_at = ? WHERE id = ?", (utcnow(), number))
        return {'ok': True, 'homework_id': number, 'state': 'cancelled'}
    if row['state'] != 'done':
        raise UserError(f'Homework #{number} is not done yet: it is {row["state"]}. Only finished homework can '
                        'be marked.')
    grade, comment = _text(args.get('grade'), 24), _text(args.get('comment'), 400)
    if not grade and not comment:
        raise UserError('mark needs a grade, a comment or both.')
    con.execute("UPDATE homework SET grade = ?, grade_comment = ? WHERE id = ?", (grade, comment, number))
    return {'ok': True, 'homework_id': number, 'grade': grade, 'comment': comment}


def _board_entry(row):
    entry = {'homework_id': row['id'], 'title': row['title'], 'type': row['type'], 'state': row['state'],
             'set': _ago(row['created_at'])}
    if row['state'] == 'open':
        entry['progress'] = _progress_text(row)
        if row['due_at']:
            entry['due'] = _due_text(row['due_at'])
    elif row['state'] == 'done':
        entry['how_it_went'] = _short(_result_text(row), 600)
    if row['completion_note']:
        entry['your_completion_note'] = row['completion_note']
    if row['grade'] or row['grade_comment']:
        entry['your_marking'] = ' - '.join(x for x in (row['grade'], row['grade_comment']) if x)
    return entry


def _short(text, limit):
    return text if len(text) <= limit else text[:limit - 1].rstrip() + '…'


# ---------------------------------------------------------------------------
# System prompt
# ---------------------------------------------------------------------------

def prompt_section(con, agent, stable=False):
    """The Homework section. `stable` leaves out the board, which changes as
    the user works and must not count as a prompt edit."""
    if not build_tools(con, agent):
        return ''
    lines = [
        '## Homework',
        f'You can set the user homework with `{ASSIGN_TOOL_NAME}`. Each piece is an activity in the app\'s Homework '
        'tab, and the app checks it. When one is finished you get a note that starts with '
        f'`{NOTE_PREFIX}`; until that note comes, or `{MANAGE_TOOL_NAME}` shows it as done, it isn\'t done, '
        f'whatever is said in conversation. When they skip one, the note starts with `{SKIP_PREFIX}`.',
    ]
    if not stable:
        rows = con.execute("SELECT * FROM homework WHERE agent_id = ? AND state = 'open' ORDER BY id DESC LIMIT 8",
                           (agent['id'],)).fetchall()
        rows = [r for r in rows if r['type'] in TYPES]
        if rows:
            lines.append('Open as this conversation started:\n' + '\n'.join(
                f'- #{r["id"]} "{r["title"]}" ({r["type"]}), set {_ago(r["created_at"])}: {_progress_text(r)}'
                + (f', {_due_text(r["due_at"])}' if r['due_at'] else '') for r in rows))
    style = (agent['homework_style'] or '').strip()
    if style:
        lines.append(style)
    return '\n\n'.join(lines)


# ---------------------------------------------------------------------------
# Telling how it stands, in words
# ---------------------------------------------------------------------------

def _json(value):
    try:
        data = json.loads(value or '{}')
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def _span(seconds):
    seconds = max(0, int(seconds))
    if seconds < 90:
        return f'{seconds} seconds'
    if seconds < 90 * 60:
        return f'{round(seconds / 60)} minutes'
    if seconds < 36 * 3600:
        return f'{round(seconds / 3600)} hours'
    return f'{round(seconds / 86400)} days'


def _seconds_between(start, end):
    a, b = parse_dt(start), parse_dt(end)
    return (b - a).total_seconds() if a and b else 0


def _ago(stamp):
    seconds = _seconds_between(stamp, utcnow())
    return 'just now' if seconds < 60 else f'{_span(seconds)} ago'


def _due_text(due_at):
    left = _seconds_between(utcnow(), due_at)
    return f'due in {_span(left)}' if left > 0 else f'overdue by {_span(-left)}'


def _progress_text(row):
    spec, progress = _json(row['spec']), _json(row['progress'])
    if not row['started_at']:
        return 'not opened yet'
    kind = row['type']
    if kind == 'lines':
        return f'{progress.get("done", 0)} of {spec["count"]} lines written'
    if kind in GAMES:
        tries, best = progress.get('tries', 0), progress.get('best', 0)
        if not tries:
            return 'opened, no try finished yet'
        return (f'{tries} {"try" if tries == 1 else "tries"} so far, '
                + (f'best score {best} of {spec["target"]}' if kind == 'puzzle'
                   else f'at best {best}% uncovered of the {spec["target"]}% needed'))
    if kind == 'rush':
        tries = progress.get('tries', 0)
        if not tries:
            return 'opened, no run finished yet'
        return (f'{tries} {"run" if tries == 1 else "runs"} so far, the furthest to level {progress.get("level", 1)}; '
                f'clearing level {spec["goal"]} finishes it')
    answered = len(progress.get('answers', {}))
    text = (f'{answered} of {len(spec["questions"])} answered' if answered < len(spec['questions'])
            else 'fell short of the pass mark and has to take it again')
    failed = progress.get('failed', 0)
    return text + (f', {failed} failed {"try" if failed == 1 else "tries"} before this one' if failed else '')


def _result_text(row):
    """How a finished piece went, for the companion."""
    spec, progress, result = _json(row['spec']), _json(row['progress']), _json(row['result'])
    kind, parts = row['type'], []
    if kind == 'lines':
        slips = progress.get('slips', 0)
        parts.append(f'They wrote "{spec["text"]}" {spec["count"]} times'
                     + (f', with {slips} {"slip" if slips == 1 else "slips"} on the way' if slips
                        else ', without a single slip') + '.')
        if progress.get('letters_only'):
            parts.append('They had the page let punctuation go.')
    elif kind in GAMES:
        tries, left = result.get('tries', 1), result.get('left', 0)
        parts.append(f'They beat it {"on the first try" if tries == 1 else f"on try {tries}"} with '
                     + (f'{result.get("score", 0)} points of the {spec["target"]} needed and {left} '
                        f'{"move" if left == 1 else "moves"} to spare.' if kind == 'puzzle' else
                        f'{result.get("score", 0)}% uncovered and {left} {"life" if left == 1 else "lives"} left.'))
        if result.get('best_chain', 0) > 1:
            parts.append(f'Their best chain was {result["best_chain"]}.')
        if result.get('wishes'):
            parts.append(f'They granted {result["wishes"]} of the requests you made during the game.')
    elif kind == 'rush':
        tries, squad = result.get('tries', 1), result.get('squad', 0)
        parts.append(f'They cleared level {spec["goal"]} {"on the first run" if tries == 1 else f"on run {tries}"}, '
                     f'with {result.get("score", 0)} points, {result.get("kills", 0)} enemies down and '
                     f'{squad} of you still standing. The game goes on from there for as long as they like, for a '
                     'high score.')
    else:
        total, failed = len(spec['questions']), progress.get('failed', 0)
        parts.append(f'They got {result.get("right", 0)} of {total} right'
                     + (f' after failing it {failed} {"time" if failed == 1 else "times"}' if failed else '') + '.')
        missed = result.get('missed') or []
        if missed:
            parts.append('What they got wrong:\n' + '\n'.join(
                f'- "{_short(m["question"], 160)}": they said "{_short(m["said"], 100)}", it is '
                f'"{_short(m["correct"], 100)}"' for m in missed[:10]))
    took = _seconds_between(row['started_at'], row['completed_at'])
    if took:
        parts.append(f'From opening it to finishing: {_span(took)}.')
    if row['due_at']:
        late = _seconds_between(row['due_at'], row['completed_at'])
        parts.append(f'It was {_span(late)} late.' if late > 0 else 'It was in on time.')
    return ' '.join(parts)


def _skip_text(row):
    parts = [f'{SKIP_PREFIX} The user has skipped homework #{row["id"]}, "{row["title"]}" ({row["type"]}), so it is '
             f'off their list, not done. This comes from the app. How far they got: {_progress_text(row)}.']
    if row['completion_note']:
        parts.append(f'Your completion note, which only counted if they finished: "{row["completion_note"]}"')
    if row['reward_image_id'] or row['reward_letter']:
        parts.append('What you sealed inside it stays sealed.')
    parts.append('You can respond to them now however you like, with whatever tools you have.')
    return '\n'.join(parts)


def _note_text(row):
    if row['state'] == 'skipped':
        return _skip_text(row)
    parts = [f'{NOTE_PREFIX} The user has finished homework #{row["id"]}, "{row["title"]}" ({row["type"]}). '
             'This comes from the app, which checked it.', _result_text(row)]
    if row['completion_note']:
        parts.append(f'Your completion note: "{row["completion_note"]}"')
    unsealed = []
    if row['reward_image_id']:
        unsealed.append(f'what you made for them (imagine_image_id {row["reward_image_id"]})')
    if row['reward_letter']:
        unsealed.append('your letter')
    if unsealed:
        parts.append(f'They can now see {" and ".join(unsealed)}.')
    parts.append('You can respond to them now however you like, with whatever tools you have.')
    return '\n'.join(parts)


# ---------------------------------------------------------------------------
# What the page gets
# ---------------------------------------------------------------------------

def _fraction(row):
    """How much of it is done, 0 to 1."""
    if row['state'] == 'done':
        return 1.0
    spec, progress = _json(row['spec']), _json(row['progress'])
    if row['type'] == 'lines':
        part = progress.get('done', 0) / spec['count']
    elif row['type'] in GAMES:
        part = progress.get('best', 0) / spec['target']
    elif row['type'] == 'rush':
        part = (progress.get('level', 1) - 1) / spec['goal']
    else:
        part = len(progress.get('answers', {})) / len(spec['questions'])
    return round(min(1.0, max(0.0, part)), 3)


def _image_row(con, image_id):
    return con.execute("SELECT * FROM imagine_images WHERE id = ?", (image_id,)).fetchone() if image_id else None


def _is_video(image):
    return (image['mimetype'] or '').startswith('video/')


def _still(image):
    """A reward as one picture: itself, or a video's first frame."""
    from PIL import Image
    path = FILES_DIR / image['image_path'].rsplit('/', 1)[-1]
    if not _is_video(image):
        return Image.open(path)
    import av
    with av.open(str(path)) as clip:
        return next(clip.decode(video=0)).to_image()


def _tease(con, row):
    """A sealed reward as a handful of coloured squares, more of them the
    further along they are: made here, so the page never has the picture."""
    from PIL import Image
    image = _image_row(con, row['reward_image_id'])
    if not image:
        return None
    try:
        with _still(image) as picture:
            picture = picture.convert('RGB')
            across = 6 + round(12 * _fraction(row))
            size = (across, max(1, round(across * picture.height / picture.width)))
            out = io.BytesIO()
            picture.resize(size, Image.Resampling.BOX).save(out, 'PNG')
            return {'url': 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode(),
                    'ratio': round(picture.width / picture.height, 4)}
    except (OSError, ValueError, StopIteration):   # av's errors are both of the first two
        _logger.warning('homework: no tease for reward %s', row['reward_image_id'], exc_info=True)
        return None


def summary(con, row, names):
    """A piece for the list."""
    image = _image_row(con, row['reward_image_id']) if row['state'] != 'done' else None
    return {
        'id': row['id'], 'type': row['type'], 'title': row['title'], 'difficulty': row['difficulty'],
        'state': row['state'], 'agent_id': row['agent_id'], **names(row['agent_id']),
        'created_at': row['created_at'], 'due_at': row['due_at'], 'completed_at': row['completed_at'],
        'started': bool(row['started_at']), 'fraction': _fraction(row),
        'sealed_picture': bool(image) and not _is_video(image),
        'sealed_video': bool(image) and _is_video(image),
        'sealed_letter': bool(row['reward_letter']) and row['state'] != 'done',
        'grade': row['grade'], 'grade_comment': row['grade_comment'],
        'notice': row['notice'], 'reply_text': row['reply_text'], 'reply_session_id': row['reply_session_id'],
    }


def _question_view(row, spec, progress, index):
    """One question for the page: without its answer until it is answered,
    and without the right one while a retake would ask it again."""
    q = spec['questions'][index]
    given = progress.get('answers', {}).get(str(index))
    view = {k: q[k] for k in ('question', 'options')}
    if given is not None:
        view.update(given=given, right=given == q['answer'])
        if view['right'] or not spec['pass_mark'] or row['state'] == 'done':
            view.update(answer=q['answer'], comment=q.get('comment') or '')
    return view


def detail(con, row, names):
    """A piece for its own page: the activity, and the rewards once earned."""
    spec, progress = _json(row['spec']), _json(row['progress'])
    kind, done = row['type'], row['state'] == 'done'
    view = {**summary(con, row, names), 'instructions': row['instructions'], 'cheers': spec.get('cheers') or [],
            'setbacks': spec.get('setbacks') or []}
    image = _image_row(con, row['reward_image_id'])
    media = {'url': image['image_path'], 'name': image['name'], 'video': _is_video(image)} if image else None
    if kind == 'lines':
        view.update(text=spec['text'], count=spec['count'], done=progress.get('done', 0),
                    slips=progress.get('slips', 0))
    elif kind in GAMES:
        view.update(target=spec['target'], tries=progress.get('tries', 0), best=progress.get('best', 0),
                    difficulty=row['difficulty'])
        if kind == 'puzzle':
            view['moves'] = spec['moves']
        else:
            view.update(lives=spec['lives'], mode=spec.get('mode'))
            if row['state'] == 'open':
                view['under'] = media
    elif kind == 'rush':
        best = _rush(con, row['agent_id'])
        view.update(goal=spec['goal'], favourite=spec['favourite'], special=spec['special'], bosses=spec['bosses'],
                    tries=progress.get('tries', 0), high_score=best['score'], best_level=best['level'])
    else:
        answers = progress.get('answers', {})
        view.update(questions=[_question_view(row, spec, progress, i) for i in range(len(spec['questions']))],
                    pass_mark=spec['pass_mark'], failed=progress.get('failed', 0),
                    right=sum(1 for i, q in enumerate(spec['questions']) if answers.get(str(i)) == q['answer']),
                    must_retake=not done and len(answers) == len(spec['questions']))
    if done:
        result = _json(row['result'])
        view['result'] = {k: result[k] for k in ('score', 'left', 'tries', 'right', 'kills') if k in result}
        view['reward'] = media
        view['letter'] = row['reward_letter']
    if row['notice']:
        view['replying'] = row['agent_id'] in _replying
        view['on_call'] = on_call(row['agent_id'])
        view['reply_error'] = row['reply_error']
    if image and row['state'] == 'open' and kind != 'unveil':
        view['tease'] = _tease(con, row)
    return view


# ---------------------------------------------------------------------------
# Doing it
# ---------------------------------------------------------------------------

def get(con, homework_id):
    row = con.execute("SELECT * FROM homework WHERE id = ?", (homework_id,)).fetchone()
    if not row or row['type'] not in TYPES:
        raise UserError('That homework no longer exists.')
    return row


def _get_open(con, homework_id, *types):
    row = get(con, homework_id)
    if row['state'] != 'open':
        raise UserError('That homework is no longer open.')
    if types and row['type'] not in types:
        raise UserError('That homework is of another kind.')
    if not row['started_at']:
        con.execute("UPDATE homework SET started_at = ? WHERE id = ?", (utcnow(), homework_id))
        row = get(con, homework_id)
    return row


def _save(con, row, progress):
    con.execute("UPDATE homework SET progress = ? WHERE id = ?",
                (json.dumps(progress, ensure_ascii=False), row['id']))


def _finish(con, row, progress, result=None):
    """Done: the rewards are theirs and the companion gets told."""
    cur = con.execute(
        "UPDATE homework SET state = 'done', progress = ?, result = ?, completed_at = ?, notice = 'pending'"
        " WHERE id = ? AND state = 'open'",
        (json.dumps(progress, ensure_ascii=False), json.dumps(result or {}, ensure_ascii=False), utcnow(),
         row['id']))
    con.commit()
    if cur.rowcount:
        deliver(row['agent_id'])


def start(con, homework_id):
    if get(con, homework_id)['state'] == 'open':
        _get_open(con, homework_id)


def _plain(text):
    """A line as the easier settings compare it: letters and digits only."""
    text = unicodedata.normalize('NFKC', text).casefold()
    return ' '.join(''.join(c if c.isalnum() else ' ' if c.isspace() or c == '-' else '' for c in text).split())


def _line_ok(typed, wanted, difficulty, letters_only=False):
    """Whether a typed line counts. Curly quotes and the like, which a
    keyboard doesn't have, count as their plain forms even on hard.
    `letters_only`: the user has punctuation switched off, so hard goes by
    the letters, capitals still counting."""
    if difficulty == 'hard' and not (letters_only and _plain(wanted)):
        return _keyboard(typed) == _keyboard(wanted)
    if difficulty == 'hard':
        return _letters(typed) == _letters(wanted)
    # A line with no letters at all ("<3 <3 <3") has only its characters.
    typed_plain, wanted_plain = _plain(typed), _plain(wanted)
    if not wanted_plain:
        return ' '.join(typed.split()) == wanted
    if typed_plain == wanted_plain:
        return True
    # 0.9: one letter in ten wrong, or one in six missing. A judgment call.
    return difficulty == 'easy' and difflib.SequenceMatcher(None, typed_plain, wanted_plain).ratio() >= 0.9


_KEYBOARD = str.maketrans({'\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-',
                           '\u2014': '-', '\u2026': '...', '\u00a0': ' '})


def _keyboard(text):
    return unicodedata.normalize('NFC', text).translate(_KEYBOARD)


def _letters(text):
    """Everything but the punctuation, as the page compares it (web Lines.jsx)."""
    return ''.join(c for c in unicodedata.normalize('NFC', text) if unicodedata.category(c)[0] in 'LMN')


def write_line(con, homework_id, typed, slips, letters_only=False):
    row = _get_open(con, homework_id, 'lines')
    spec, progress = _json(row['spec']), _json(row['progress'])
    ok = _line_ok(str(typed or ''), spec['text'], row['difficulty'], letters_only)
    # Slips are counted on the page as they happen (hard wipes the line).
    try:
        slips = max(0, min(1000, int(slips or 0)))
    except (TypeError, ValueError):
        slips = 0
    progress['slips'] = progress.get('slips', 0) + slips + (0 if ok else 1)
    if letters_only and row['difficulty'] == 'hard':
        progress['letters_only'] = True
    if ok:
        progress['done'] = progress.get('done', 0) + 1
    if progress.get('done', 0) >= spec['count']:
        _finish(con, row, progress)
    else:
        _save(con, row, progress)
    return ok


def finish_game(con, homework_id, run):
    """One try at the puzzle or the unveiling is over: its score (unveil: the
    percentage uncovered) and how it went."""
    row = _get_open(con, homework_id, *GAMES)
    spec, progress = _json(row['spec']), _json(row['progress'])
    score = _int(run.get('score'), 'score', 0, 10 ** 7)
    progress['tries'] = progress.get('tries', 0) + 1
    progress['best'] = max(progress.get('best', 0), score)
    if score >= spec['target']:
        _finish(con, row, progress, {'score': score, 'tries': progress['tries'], **{
            k: _int(run.get(k), k, 0, 999, default=0) for k in ('left', 'best_chain', 'wishes')}})
    else:
        _save(con, row, progress)


def _get_rush(con, homework_id):
    """A rush piece to play: also once it is done, for the high score."""
    row = get(con, homework_id)
    if row['state'] == 'open':
        return _get_open(con, homework_id, 'rush')
    if row['state'] != 'done' or row['type'] != 'rush':
        raise UserError('That homework is no longer open.')
    return row


def finish_rush(con, homework_id, run):
    """How a run stands: after each level, when it reaches the goal and when it
    ends."""
    row = _get_rush(con, homework_id)
    spec, progress = _json(row['spec']), _json(row['progress'])
    score, level, kills, squad = (_int(run.get(k), k, 0, 10 ** 9, default=0)
                                  for k in ('score', 'level', 'kills', 'squad'))
    con.execute("INSERT INTO homework_rush (agent_id, score, level) VALUES (?, ?, ?)"
                " ON CONFLICT (agent_id) DO UPDATE SET score = MAX(score, excluded.score),"
                " level = MAX(level, excluded.level)", (row['agent_id'], score, level))
    if row['state'] == 'open' and (run.get('over') or run.get('won')):
        progress['tries'] = progress.get('tries', 0) + 1
        progress['level'] = max(progress.get('level', 1), level)
    if row['state'] == 'open' and run.get('won') and level >= spec['goal']:
        _finish(con, row, progress, {'score': score, 'tries': progress['tries'], 'kills': kills, 'squad': squad})
    else:
        _save(con, row, progress)


def _rush_odds(difficulty, goal):
    """How hard a goal is, in a sentence for the companion."""
    odds = _RUSH_ODDS[difficulty]
    if goal > max(odds):
        return (f'On {difficulty} an average player gets as far as level {max(odds)} in about {odds[max(odds)]} out '
                'of ten runs, and this is further.')
    # The next level up that there is a number for.
    runs = odds[min(level for level in odds if level >= goal)]
    return f'On {difficulty} an average player gets that far in about {runs} out of ten runs.'


def _rush(con, agent_id):
    """The user's best in Heart Rush with this companion, whichever piece they
    got it in."""
    row = con.execute("SELECT score, level FROM homework_rush WHERE agent_id = ?", (agent_id,)).fetchone()
    return dict(row) if row else {'score': 0, 'level': 0}


def answer(con, homework_id, index, choice):
    row = _get_open(con, homework_id, 'quiz')
    spec, progress = _json(row['spec']), _json(row['progress'])
    questions, answers = spec['questions'], progress.setdefault('answers', {})
    index = _int(index, 'question', 0, len(questions) - 1)
    choice = _int(choice, 'choice', 0, len(questions[index]['options']) - 1)
    if str(index) in answers:   # the first answer stands
        return
    answers[str(index)] = choice
    missed = [i for i, q in enumerate(questions) if answers.get(str(i)) != q['answer']]
    right = len(questions) - len(missed)
    if len(answers) == len(questions) and right >= spec['pass_mark']:
        _finish(con, row, progress, {'right': right, 'missed': [
            {'question': questions[i]['question'], 'said': questions[i]['options'][answers[str(i)]],
             'correct': questions[i]['options'][questions[i]['answer']]} for i in missed]})
    else:
        _save(con, row, progress)


def retake(con, homework_id):
    """Below the pass mark: the quiz again, in a new order."""
    row = _get_open(con, homework_id, 'quiz')
    spec, progress = _json(row['spec']), _json(row['progress'])
    if len(progress.get('answers', {})) < len(spec['questions']):
        return
    random.shuffle(spec['questions'])
    for q in spec['questions']:
        correct = q['options'][q['answer']]
        random.shuffle(q['options'])
        q['answer'] = q['options'].index(correct)
    con.execute("UPDATE homework SET spec = ? WHERE id = ?", (json.dumps(spec, ensure_ascii=False), homework_id))
    _save(con, row, {'failed': progress.get('failed', 0) + 1, 'answers': {}})


def skip(con, homework_id):
    """Off the list undone. The companion hears about it right away, like a
    finished piece."""
    row = _get_open(con, homework_id)
    con.execute("UPDATE homework SET state = 'skipped', completed_at = ?, notice = 'pending'"
                " WHERE id = ? AND state = 'open'", (utcnow(), row['id']))
    con.commit()
    deliver(row['agent_id'])


def delete(con, homework_id):
    row = get(con, homework_id)
    if row['state'] == 'open':
        raise UserError('Skip it first.')
    con.execute("DELETE FROM homework WHERE id = ?", (homework_id,))
    # A picture that was never won goes with it: without this row it would
    # turn up in the library.
    image = _image_row(con, row['reward_image_id']) if row['state'] != 'done' else None
    if image:
        con.execute("DELETE FROM imagine_images WHERE id = ?", (image['id'],))
        con.commit()
        (FILES_DIR / image['image_path'].rsplit('/', 1)[-1]).unlink(missing_ok=True)


# ---------------------------------------------------------------------------
# Telling the companion
# ---------------------------------------------------------------------------

def on_call(agent_id):
    with _lock:
        return time.time() - _calls.get(agent_id, 0) < _CALL_SECONDS


def _claim(con, agent_id):
    """Take this companion's waiting notes, each exactly once."""
    taken = []
    for row in con.execute("SELECT * FROM homework WHERE agent_id = ? AND notice = 'pending' ORDER BY completed_at, id",
                           (agent_id,)).fetchall():
        if con.execute("UPDATE homework SET notice = 'told', reply_error = NULL WHERE id = ? AND notice = 'pending'",
                       (row['id'],)).rowcount:
            taken.append(row)
    con.commit()
    return taken


def _render(rows):
    return '\n\n'.join(_note_text(r) for r in rows)


def take_for_call(con, agent, ready):
    """A live call's poll. `ready` False = the call can't take a note this
    moment (someone is speaking); it is only saying it is there."""
    with _lock:
        _calls[agent['id']] = time.time()
    rows = _claim(con, agent['id']) if ready else []
    return _render(rows) if rows else None


def take_for_text(con, agent):
    """The notes to go along with what the user just wrote, or None."""
    if agent['id'] in _replying:
        return None
    rows = _claim(con, agent['id'])
    return _render(rows) if rows else None


def deliver(agent_id):
    """See that this companion hears about finished or skipped homework."""
    with _lock:
        if agent_id in _delivering:
            return
        _delivering.add(agent_id)
    threading.Thread(target=_deliver, args=(agent_id,), name=f'homework-{agent_id}', daemon=True).start()


def _deliver(agent_id):
    from . import heartbeat, session_service as svc
    until = time.time() + _DELIVER_GIVE_UP
    con = connect()
    try:
        while time.time() < until:
            with _lock:   # leaving and a deliver() that finds us here can't cross
                if not con.execute("SELECT 1 FROM homework WHERE agent_id = ? AND notice = 'pending'",
                                   (agent_id,)).fetchone():
                    _delivering.discard(agent_id)
                    return
            if on_call(agent_id):
                time.sleep(2)
                continue
            try:
                _text_turn(con, agent_id)
            except heartbeat.SessionBusy:
                time.sleep(10)
            except svc.TurnBusy:   # what the user is writing takes the note along
                time.sleep(3)
    except Exception as e:
        _logger.exception('homework: could not tell companion %s', agent_id)
        try:
            con.rollback()
            # Back in the queue: it goes along the next time they talk.
            con.execute("UPDATE homework SET reply_error = ? WHERE agent_id = ? AND notice = 'pending'",
                        (str(e)[:500], agent_id))
            con.commit()
        except Exception:
            _logger.exception('homework: could not record the failure')
    finally:
        with _lock:
            _delivering.discard(agent_id)
        con.close()


def _text_turn(con, agent_id):
    """One text turn in the companion's latest conversation, about what the
    user finished."""
    from . import session_service as svc
    from .games import _latest_session
    agent = store.get_agent(con, agent_id)
    session = _latest_session(con, agent)   # SessionBusy while it is in a call
    con.commit()
    with svc.app_text_turn(session['id']):
        _tell(con, svc, agent_id, store.get_session(con, session['id']))


def _tell(con, svc, agent_id, session):
    if session['needs_summary']:
        try:
            svc.text_compact(con, session)
            session = store.get_session(con, session['id'])
        except Exception:
            _logger.exception('homework: compaction of session %s failed', session['id'])
    with _lock:
        _replying.add(agent_id)
    rows = []
    try:
        before = con.execute("SELECT COALESCE(MAX(id), 0) AS id FROM messages").fetchone()['id']
        rows = _claim(con, agent_id)
        if not rows:
            return
        turn = svc.text_send_turn(con, session=session, user_text=_render(rows), headless=True)
        if turn.get('type') == 'error':
            raise RuntimeError(turn.get('message') or 'the reply failed')
        store.update_session(con, session['id'], last_active_at=utcnow())
        ids = [r['id'] for r in rows]
        con.execute(f"UPDATE homework SET reply_text = ?, reply_session_id = ?, reply_from_id = ?"
                    f" WHERE id IN ({','.join('?' * len(ids))})",
                    ((turn.get('assistant_text') or '').strip(), session['id'], before, *ids))
        con.commit()
    except Exception as e:
        con.rollback()
        # The note is in the conversation before the model is asked. On its
        # own there it is taken out and waits for the next time; once they had
        # begun to answer (a call made, a line said) they have been told.
        wrote = con.execute("SELECT role FROM messages WHERE session_id = ? AND id > ?",
                            (session['id'], before)).fetchall() if rows else []
        if any(m['role'] in ('assistant', 'tool_call', 'tool_result') for m in wrote):
            for r in rows:
                con.execute("UPDATE homework SET reply_error = ? WHERE id = ?", (str(e)[:500], r['id']))
        elif rows:
            con.execute("DELETE FROM messages WHERE session_id = ? AND id > ?", (session['id'], before))
            for r in rows:
                con.execute("UPDATE homework SET notice = 'pending' WHERE id = ?", (r['id'],))
        con.commit()
        raise
    finally:
        with _lock:
            _replying.discard(agent_id)


def reply_rows(con, homework_id):
    """What the companion's answer wrote into its conversation, shaped for the
    transcript, for a chat that has it open."""
    row = get(con, homework_id)
    if not row['reply_session_id']:
        return []
    messages = con.execute(
        "SELECT * FROM messages WHERE session_id = ? AND id > ? ORDER BY sequence, id",
        (row['reply_session_id'], row['reply_from_id'] or 0)).fetchall()
    out = []
    for m in messages:
        # The turn ends where the user's next words begin.
        if m['role'] == 'user' and not (m['content'] or '').startswith(NOTE_PREFIXES):
            break
        out.append({'role': m['role'], 'content': m['content'] or '', 'speaker': m['speaker'],
                    'tool_name': m['tool_name'], 'tool_arguments_json': m['tool_arguments_json'],
                    'tool_result_json': m['tool_result_json'], 'xai_call_id': m['xai_call_id'], 'fold': None})
    return out
