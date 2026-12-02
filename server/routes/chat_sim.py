# Copyright 2026 Codemarchant
"""Simulated stream chat endpoints (see chat_sim.py): the saved chats and
their viewers for Settings, the poll and read a call's idle events make,
and the chat window's feed."""
from fastapi import APIRouter, Body, Depends

from .. import chat_sim
from .common import db_con

router = APIRouter(prefix="/api/chat_sim")


def _count(value, fallback):
    try:
        return int(value)
    except (TypeError, ValueError):
        return fallback


@router.post("/list")
def chat_sim_list(payload: dict = Body(default={}), con=Depends(db_con)):
    return chat_sim.list_all(con)


@router.post("/save")
def chat_sim_save(payload: dict = Body(default={}), con=Depends(db_con)):
    return chat_sim.save(con, payload)


@router.post("/delete")
def chat_sim_delete(payload: dict = Body(default={}), con=Depends(db_con)):
    chat_sim.delete(con, payload.get("id"))
    return {}


@router.post("/generate_viewers")
def chat_sim_generate_viewers(payload: dict = Body(default={}), con=Depends(db_con)):
    """The editor's "Generate viewers": invents viewers from a rough
    description and adds them to the chat as auto-generated companions."""
    return chat_sim.generate_viewers(
        con, payload.get("id"), count=payload.get("count"),
        description=payload.get("description"), voice_setup=payload.get("voice_setup"),
        text_brain=payload.get("text_brain"))


@router.post("/state")
def chat_sim_state(payload: dict = Body(default={}), con=Depends(db_con)):
    """The call's poll: keeps the chat writing (it stops a minute after the
    polls do) for the conversation `session_id`, and reports the unread
    count, the running total of messages and any trouble writing them."""
    if not con.execute("SELECT 1 FROM chat_sims WHERE id = ?",
                       (_count(payload.get("id"), 0),)).fetchone():
        return {"unread": 0, "received": 0, "running": False,
                "error": "the simulated chat this companion's idle event reads no longer exists"}
    room = chat_sim.room(payload.get("id"))
    room.touch(payload.get("session_id"))
    return room.state()


@router.post("/heard")
def chat_sim_heard(payload: dict = Body(default={})):
    """The call is hearing a line arrive: `text` is all of it so far, `name`
    who is speaking. The chat's viewers read it from now, ahead of the line
    being finished and saved (chat_sim.hear)."""
    room = chat_sim.find(payload.get("id"))
    if room:
        room.hear(payload.get("name"), payload.get("text"))
    return {}


@router.post("/take")
def chat_sim_take(payload: dict = Body(default={})):
    """An idle event reads the chat: the newest `count` unread messages,
    after which the unread pool starts over."""
    room = chat_sim.find(payload.get("id"))
    return {"messages": room.take(_count(payload.get("count"), 10)) if room else []}


@router.post("/feed")
def chat_sim_feed(payload: dict = Body(default={}), con=Depends(db_con)):
    """The chat window: the messages after `after` of one chat (`id`), or of
    whichever chat is writing right now. Reading it doesn't keep a chat
    running - only a call does."""
    sim_id = _count(payload.get("id"), 0) or next(iter(chat_sim.running()), 0)
    if not sim_id:
        return {"id": None, "name": "", "running": False, "stream": 0, "messages": []}
    row = con.execute("SELECT name FROM chat_sims WHERE id = ?", (sim_id,)).fetchone()
    room = chat_sim.find(sim_id)
    if room is None:
        return {"id": sim_id, "name": row["name"] if row else "", "running": False, "stream": 0, "messages": []}
    # `stream` changes when the chat starts over for another call.
    return {"id": sim_id, "name": row["name"] if row else "", "running": room.state()["running"],
            "stream": room.stream, "messages": room.feed(_count(payload.get("after"), 0))}
