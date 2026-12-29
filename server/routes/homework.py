# Copyright 2026 Codemarchant
"""The Homework tab (server/homework.py): the list, one piece's activity, and
the notes a live call picks up."""
from fastapi import APIRouter, Body, Depends

from .. import homework, store
from ..errors import UserError
from .common import coerce_int, db_con, resolve_session

router = APIRouter()


def _names(con):
    """agent id → the companion's name and portrait, each looked up once."""
    from ..session_service import _agent_thumbnail_url
    known = {}

    def names(agent_id):
        if agent_id not in known:
            agent = store.get_agent(con, agent_id)
            known[agent_id] = {'agent_name': agent['name'], 'agent_icon_url': _agent_thumbnail_url(con, agent)}
        return known[agent_id]

    return names


@router.post("/api/homework/list")
def homework_list(payload: dict = Body(default={}), con=Depends(db_con)):
    """Every open piece, the latest others, and whether any companion can set
    homework. Polled by the main window (web/src/lib/homework.js)."""
    names = _names(con)
    known = f"type IN ({', '.join('?' * len(homework.TYPES))})"
    rows = con.execute(
        f"SELECT * FROM homework WHERE state = 'open' AND {known} ORDER BY (due_at IS NULL), due_at, id DESC",
        homework.TYPES).fetchall()
    rows += con.execute(
        f"SELECT * FROM homework WHERE state != 'open' AND {known}"
        " ORDER BY COALESCE(completed_at, created_at) DESC, id DESC LIMIT 60", homework.TYPES).fetchall()
    return {
        'enabled': bool(con.execute("SELECT 1 FROM agents WHERE enable_homework = 1 LIMIT 1").fetchone()),
        'items': [homework.summary(con, r, names) for r in rows],
    }


@router.post("/api/homework/notes")
def homework_notes(payload: dict = Body(default={}), con=Depends(db_con)):
    """A live call's poll: the notes of homework finished or skipped since, per
    conversation in the call. `ready` lists the sessions that can take one
    right now; the others are only following along."""
    ready = payload.get('ready') if isinstance(payload.get('ready'), list) else []
    notes, eligible = [], False
    for session_id in payload.get('session_ids') or []:
        try:
            agent = store.get_agent(con, resolve_session(con, session_id)['agent_id'])
        except UserError:
            continue
        if not agent['enable_homework']:
            continue
        eligible = True
        text = homework.take_for_call(con, agent, session_id in ready)
        if text:
            notes.append({'session_id': session_id, 'text': text})
    return {'eligible': eligible, 'notes': notes}


@router.post("/api/homework/{homework_id}/reply")
def homework_reply(homework_id: int, con=Depends(db_con)):
    return {'rows': homework.reply_rows(con, homework_id)}


@router.post("/api/homework/{homework_id}/delete")
def homework_delete(homework_id: int, con=Depends(db_con)):
    homework.delete(con, homework_id)
    con.commit()
    return {'ok': True}


@router.post("/api/homework/{homework_id}/{action}")
def homework_do(homework_id: int, action: str, payload: dict = Body(default={}), con=Depends(db_con)):
    """One step of a piece; answers with where the piece stands after it."""
    extra = {}
    if action == 'open':
        homework.start(con, homework_id)
    elif action == 'line':
        extra['line_ok'] = homework.write_line(con, homework_id, payload.get('text'), payload.get('slips'),
                                               letters_only=payload.get('letters_only') is True)
    elif action == 'game':
        homework.finish_game(con, homework_id, payload)
    elif action == 'rush':
        homework.finish_rush(con, homework_id, payload)
    elif action == 'answer':
        homework.answer(con, homework_id, coerce_int(payload.get('question'), 'question'),
                        coerce_int(payload.get('choice'), 'choice'))
    elif action == 'retake':
        homework.retake(con, homework_id)
    elif action == 'skip':
        homework.skip(con, homework_id)
    elif action != 'show':
        raise UserError('Unknown action.')
    con.commit()
    return {**homework.detail(con, homework.get(con, homework_id), _names(con)), **extra}
