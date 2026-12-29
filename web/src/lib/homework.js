// Homework from companions (server/homework.py): the list the tab and its
// badge show, kept fresh by polling, since a companion can set a piece from
// a call, a chat, or a heartbeat while nobody is looking.
//
// Also brings a companion's answer to finished homework into the chat that is
// open on that conversation; the server wrote it there on its own.
import { reactive } from "./reactive";
import { rpc } from "./rpc";
import { notification } from "./notification";
import { _t } from "./i18n";
import { text } from "../services";

const POLL_MS = 20000;
// With no companion allowed to set homework and none on the list.
const IDLE_POLL_MS = 5 * 60 * 1000;
// Fired by whatever may have changed the list (a tool call, a saved companion).
export const HOMEWORK_CHANGED = "rexclaw:homework-changed";

export const homeworkState = reactive({
    enabled: false,   // some companion can set homework
    items: [],
    openId: null,     // the piece open in the tab
    onScreen: false,  // the Homework tab is the one showing
});

class HomeworkService {
    constructor() {
        this._started = false;
        this._loadedAt = 0;
        this._known = null;     // ids seen so far, null before the first load
        this._answered = null;  // ids whose answer has been seen
        this._loading = null;
    }

    start() {
        if (this._started) return;
        this._started = true;
        window.addEventListener(HOMEWORK_CHANGED, () => this.refresh());
        setInterval(() => {
            const wait = homeworkState.enabled || homeworkState.items.length ? POLL_MS : IDLE_POLL_MS;
            if (Date.now() - this._loadedAt >= wait - 1000) this.refresh();
        }, POLL_MS);
        this.refresh();
    }

    refresh() {
        this._loading = this._loading || this._load().catch(() => { /* server restarting */ })
            .finally(() => { this._loading = null; });
        return this._loading;
    }

    async _load() {
        this._loadedAt = Date.now();
        const { enabled, items } = await rpc("/api/homework/list", {});
        homeworkState.enabled = enabled;
        homeworkState.items = items;
        const answered = items.filter((h) => h.reply_text);
        if (this._known) {
            for (const h of items) {
                if (h.state === "open" && !this._known.has(h.id)) {
                    notification.add(_t("New homework from %s: %s", h.agent_name, h.title));
                }
            }
            for (const h of answered) if (!this._answered.has(h.id)) this._onAnswer(h);
        }
        this._known = new Set(items.map((h) => h.id));
        this._answered = new Set(answered.map((h) => h.id));
    }

    async _onAnswer(h) {
        if (!(homeworkState.onScreen && homeworkState.openId === h.id)) {
            notification.add(_t("%s wrote to you about your homework.", h.agent_name));
        }
        if (text.state.status !== "live" || text.state.sessionId !== h.reply_session_id) return;
        // Pieces finished together get one answer between them.
        if (this._appended === `${h.reply_session_id}/${h.reply_text}`) return;
        this._appended = `${h.reply_session_id}/${h.reply_text}`;
        try {
            const { rows } = await rpc(`/api/homework/${h.id}/reply`, {});
            text.appendExternalRows(rows);
        } catch (e) { /* it is in the conversation when next opened */ }
    }
}

export const homework = new HomeworkService();

/** One step of a piece; the server answers with where it stands now. */
export const homeworkDo = (id, action, params = {}) => rpc(`/api/homework/${id}/${action}`, params);

/** A stored UTC stamp as a Date. */
export const stamp = (value) => (value ? new Date(`${value}Z`) : null);

/** "in 3 hours", "2 days ago". */
export function fromNow(value, locale) {
    const at = stamp(value);
    if (!at) return "";
    const s = (at - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    for (const [unit, size] of [["day", 86400], ["hour", 3600], ["minute", 60]]) {
        if (Math.abs(s) >= size) return rtf.format(Math.round(s / size), unit);
    }
    return rtf.format(0, "minute");
}

/** The first bubble breaks of a texted reply, as separate paragraphs. */
export const bubbles = (reply) => (reply || "").split(/\s*\[next\]\s*/i).map((b) => b.trim()).filter(Boolean);
