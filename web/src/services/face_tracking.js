// Your face, as something is tracking it: the newest frame and how the link
// is doing. Today that is the VTube Studio app on an iPhone or iPad, by way
// of the server (server/face_tracking.py). Whatever else tracks a face one
// day has to do no more than hand over the same frame:
//   { face, yaw, pitch, roll (degrees, + = to your left / nod down / tilt to
//     your right shoulder), shapes: { ARKit name: 0–1 } }
import { reactive, useReactive } from "../lib/reactive";

const RETRY_MS = 2000;

class FaceTracking {
    constructor() {
        /** state: off | connecting | no_address | bad_address | waiting |
         *  no_face | tracking | error */
        this.state = reactive({ state: "off", detail: "" });
        this.frame = null;
        this.at = 0;             // when it came (performance.now)
        this._users = 0;
        this._socket = null;
        this._retry = null;
    }

    /** Track while anyone wants it. Returns the way out. */
    use() {
        this._users += 1;
        if (this._users === 1) this._open();
        let done = false;
        return () => {
            if (done) return;
            done = true;
            this._users -= 1;
            if (!this._users) this._close();
        };
    }

    /** The newest frame, unless it is older than `ms`. */
    fresh(ms) {
        return this.frame && performance.now() - this.at < ms ? this.frame : null;
    }

    _open() {
        this._set("connecting");
        const scheme = window.location.protocol === "https:" ? "wss" : "ws";
        const ws = (this._socket = new WebSocket(`${scheme}://${window.location.host}/api/face-tracking`));
        ws.onmessage = (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.type === "status") {
                this._set(msg.state, msg.detail);
            } else {
                this.frame = msg;
                this.at = performance.now();
            }
        };
        ws.onclose = () => {
            if (this._socket !== ws) return;
            this._socket = null;
            this._set("connecting");
            this._retry = setTimeout(() => this._open(), RETRY_MS);
        };
    }

    _close() {
        clearTimeout(this._retry);
        const ws = this._socket;
        this._socket = null;
        ws?.close();
        this.frame = null;
        this._set("off");
    }

    _set(state, detail = "") {
        this.state.state = state;
        this.state.detail = detail || "";
    }
}

export const faceTracking = new FaceTracking();
export const useFaceTracking = () => useReactive(faceTracking.state);
