"""Face tracking for the on-screen avatar (web/src/services/onscreen_avatar.js):
your head and face, read by an app on a phone or tablet and passed on to the
pages that draw you.

The app is VTube Studio, which streams its iPhone/iPad tracking to anything
on the local network that asks for it ("3rd Party PC Clients" in its
settings). Protocol, from its author's reference receiver:
https://github.com/DenchiSoft/VTubeStudioBlendshapeUDPReceiverTest
  - ask by UDP on port 21412, saying which of our ports to send to and for
    how many seconds; ask again before they run out. To stop, stop asking.
  - it answers with one JSON packet per tracked frame (about 60 a second).

Nothing runs until a page subscribes, and it stops with the last one. What
the pages get is not VTube Studio's packet but a plain frame (parse_frame),
so another source only has to make the same one.

`Rotation` is x = yaw, y = pitch, z = roll in degrees, as ARKit measures the
head: + is a turn to the person's own left, a nod down, and a tilt toward
their own right shoulder (worked out from the reference receiver's sample
scene, which turns a cube with a face on it).
"""
import ipaddress
import json
import logging
import re
import socket
import threading
import time

_logger = logging.getLogger(__name__)

APP_PORT = 21412
ASK_EVERY_S = 1.0       # the reference readme: ask once a second …
ASK_FOR_S = 5           # … for five seconds, so a lost packet costs nothing
SILENT_AFTER_S = 2.0    # no packets for this long: not connected (design choice)

# Apple's 52 face shapes, as ARKit spells them.
_SIDED = ('browDown', 'browOuterUp', 'cheekSquint', 'eyeBlink', 'eyeLookDown', 'eyeLookIn',
          'eyeLookOut', 'eyeLookUp', 'eyeSquint', 'eyeWide', 'mouthDimple', 'mouthFrown',
          'mouthLowerDown', 'mouthPress', 'mouthSmile', 'mouthStretch', 'mouthUpperUp', 'noseSneer')
SHAPES = {f'{name}{side}' for name in _SIDED for side in ('Left', 'Right')} | {
    'browInnerUp', 'cheekPuff', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight', 'mouthClose',
    'mouthFunnel', 'mouthLeft', 'mouthPucker', 'mouthRight', 'mouthRollLower', 'mouthRollUpper',
    'mouthShrugLower', 'mouthShrugUpper', 'tongueOut'}


def shape_name(key):
    """ARKit's own spelling of a shape's name: the iOS app sends
    "EyeBlinkLeft", the Android one "eyeBlink_L"."""
    name = re.sub(r'_([LR])$', lambda m: 'Left' if m[1] == 'L' else 'Right', str(key))
    name = name[:1].lower() + name[1:]
    return name if name in SHAPES else None


def _number(value):
    value = float(value)
    if value != value or abs(value) == float('inf'):
        raise ValueError('not a number')
    return round(value, 4)


def parse_frame(raw):
    """One of the app's packets as {face, yaw, pitch, roll, shapes}, or None
    when it isn't one."""
    try:
        data = json.loads(raw)
        turn = data['Rotation']
        frame = {
            'face': bool(data['FaceFound']),
            'yaw': _number(turn['x']), 'pitch': _number(turn['y']), 'roll': _number(turn['z']),
            'shapes': {},
        }
        for entry in data.get('BlendShapes') or ():
            name = shape_name(entry['k'])
            if name:
                frame['shapes'][name] = min(1.0, max(0.0, _number(entry['v'])))
        return frame
    except Exception:
        # Whatever a stranger's packet does wrong (a number too big for a
        # float, brackets a mile deep), it is not a frame.
        return None


class FaceLink:
    """The UDP link, on a thread of its own while anyone is subscribed.
    Subscribers are called from that thread with a message:
    {"type": "status", …} when the state changes, {"type": "frame", …} for
    each tracked frame."""

    def __init__(self):
        self._lock = threading.Lock()
        self._subscribers = set()
        self._host = ''
        self._thread = None
        self._status = {'type': 'status', 'state': 'off'}

    def set_host(self, host):
        """The device's address (config face_tracking_host)."""
        self._host = (host or '').strip()

    def subscribe(self, callback):
        with self._lock:
            self._subscribers.add(callback)
            status = self._status
            if self._thread is None:
                self._thread = threading.Thread(target=self._run, name='face-tracking', daemon=True)
                self._thread.start()
        callback(status)

    def unsubscribe(self, callback):
        with self._lock:
            self._subscribers.discard(callback)

    def _send(self, message):
        with self._lock:
            subscribers = list(self._subscribers)
        for callback in subscribers:
            try:
                callback(message)
            except Exception:
                _logger.debug('face tracking: subscriber failed', exc_info=True)

    def _set_state(self, state, detail=''):
        """off | no_address | bad_address | waiting | no_face | tracking | error"""
        status = {'type': 'status', 'state': state, 'detail': detail}
        if status != self._status:
            self._status = status
            _logger.info('face tracking: %s %s', state, detail)
            self._send(status)

    def _run(self):
        while True:
            try:
                self._session()
            except Exception as e:
                # The thread has to outlive it: nothing else would start another.
                _logger.warning('face tracking: %s', e, exc_info=not isinstance(e, OSError))
                self._set_state('error', str(e))
                time.sleep(1)
            with self._lock:
                if not self._subscribers:
                    self._thread = None
                    self._status = {'type': 'status', 'state': 'off'}
                    return

    def _session(self):
        """Ask one address and pass on what it sends, until the address
        changes or nobody listens."""
        host = self._host
        try:
            address = str(ipaddress.IPv4Address(host)) if host else None
        except ValueError:
            address = None
        if not address:
            self._set_state('bad_address' if host else 'no_address')
            while self._subscribers and self._host == host:
                time.sleep(0.2)
            return
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.bind(('0.0.0.0', 0))
            sock.settimeout(0.2)
            ask = json.dumps({'messageType': 'iOSTrackingDataRequest', 'time': ASK_FOR_S,
                              'sentBy': 'Rexclaw', 'ports': [sock.getsockname()[1]]}).encode()
            asked = heard = 0.0
            self._set_state('waiting')
            while self._subscribers and self._host == host:
                now = time.monotonic()
                if now - asked >= ASK_EVERY_S:
                    asked = now
                    try:
                        sock.sendto(ask, (address, APP_PORT))
                    except OSError as e:
                        self._set_state('error', str(e))
                        time.sleep(ASK_EVERY_S)
                        continue
                if now - heard > SILENT_AFTER_S:
                    self._set_state('waiting')
                try:
                    raw, sender = sock.recvfrom(65535)
                except socket.timeout:
                    continue
                except ConnectionResetError:
                    # Windows, when the device answered "nobody on that
                    # port": the app is closed or its switch is off.
                    continue
                frame = parse_frame(raw) if sender[0] == address else None
                if frame is None:
                    continue
                heard = time.monotonic()
                self._set_state('tracking' if frame['face'] else 'no_face')
                self._send({'type': 'frame', **frame})


link = FaceLink()
