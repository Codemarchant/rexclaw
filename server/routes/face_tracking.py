"""The on-screen avatar's face tracking, streamed to the page that draws it."""
import asyncio
from urllib.parse import urlsplit

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .. import face_tracking

router = APIRouter()


@router.websocket('/api/face-tracking')
async def face_tracking_socket(ws: WebSocket):
    # A browser lets any website open a socket here, and this one carries
    # the user's face: only the app's own pages get it.
    origin = ws.headers.get('origin')
    if origin and urlsplit(origin).netloc != ws.headers.get('host'):
        await ws.close(code=4403)
        return
    await ws.accept()
    loop = asyncio.get_running_loop()
    ready = asyncio.Event()
    waiting = {}    # the newest of each kind: a slow page skips frames rather than falling behind

    def put(message):
        waiting[message['type']] = message
        ready.set()

    def on_message(message):
        loop.call_soon_threadsafe(put, message)

    async def send():
        while True:
            await ready.wait()
            ready.clear()
            for kind in ('status', 'frame'):
                message = waiting.pop(kind, None)
                if message:
                    await ws.send_json(message)

    async def until_closed():
        while (await ws.receive())['type'] != 'websocket.disconnect':
            pass

    face_tracking.link.subscribe(on_message)
    tasks = [asyncio.create_task(send()), asyncio.create_task(until_closed())]
    try:
        done, _pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    except (WebSocketDisconnect, RuntimeError):
        pass    # the page went away mid-send
    finally:
        face_tracking.link.unsubscribe(on_message)
        for task in tasks:
            task.cancel()
