# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Andreas Krueger
"""Telegram bot: ask in chat, watch the agent work in one live-edited status message, get the routes.

Run:  python -m fasttrack.telegram_bot            (long polling)
QR:   python -m fasttrack.telegram_bot --qr qr.png (onboarding code for https://t.me/<bot>)
Env:  TELEGRAM_BOT_TOKEN, NVIDIA_API_KEY (+ the app's Zetaris/Firecrawl vars), FT_MINIAPP_URL (optional).
The token is never printed; errors are redacted before they are shown or logged.
"""

from __future__ import annotations

import html
import os
import sys
import threading
import time
from urllib.parse import quote

import httpx

from .agent import _language, investigate
from .env import load_env

LIMIT = 4000  # Telegram allows 4096 characters per message; leave room for markup
# Bot texts in English and German. /start and short replies follow the user's Telegram language;
# the checklist and the routes follow the language of the question, like the answer itself.
TEXT = {
    "en": {
        "welcome": (
            "<b>FastTrack Termin</b>\n"
            "Tell me which specialist you need, where you live in Berlin and whether you have a referral. "
            "I find the fastest route to an appointment and show the reason and the evidence for each step.\n\n"
            "Practices and waiting times in the demo database are SAMPLE data; web results link their source.\n"
            "Not medical advice. In an emergency call 112."
        ),
        "open_app": "Open FastTrack app",
        "busy": "Still working on your last question, one moment.",
        "failed": "Sorry, that failed. Please try again.",
        "working": "Working on your question",
        "steps": ["Planning (Nemotron)", "Querying Zetaris", "Web search (Firecrawl)", "Memory (H-MEM)", "Writing routes (Nemotron Ultra)", "Verifying"],
        "skipped": "skipped", "questions": "{n} questions", "queries": "{n} queries, {rows} rows", "practices": "{n} practices",
        "records": "{n} records", "drafted": "{n} routes drafted", "verified": "kept {kept}, dropped {dropped}",
        "expected": "Expected: about {d} days", "why": "Why: ", "phone": "Phone: ", "route": "Route: ", "source": "Source: ",
        "note": "Note: ", "none": "No route could be backed by evidence this time. Try naming the specialty and your district.",
        "footer": "Not medical advice. In an emergency call 112.",
    },
    "de": {
        "welcome": (
            "<b>FastTrack Termin</b>\n"
            "Schreiben Sie mir, welchen Facharzt Sie brauchen, wo Sie in Berlin wohnen und ob Sie eine Überweisung haben. "
            "Ich finde den schnellsten Weg zu einem Termin und zeige zu jedem Schritt die Begründung und die Belege.\n\n"
            "Praxen und Wartezeiten in der Demo-Datenbank sind BEISPIELDATEN (SAMPLE); Web-Ergebnisse verlinken ihre Quelle.\n"
            "Keine medizinische Beratung. Im Notfall 112 anrufen."
        ),
        "open_app": "FastTrack-App öffnen",
        "busy": "Ich arbeite noch an Ihrer letzten Frage, einen Moment bitte.",
        "failed": "Das hat leider nicht geklappt. Bitte noch einmal versuchen.",
        "working": "Ich arbeite an Ihrer Frage",
        "steps": ["Planung (Nemotron)", "Abfrage bei Zetaris", "Websuche (Firecrawl)", "Gedächtnis (H-MEM)", "Wege schreiben (Nemotron Ultra)", "Prüfung"],
        "skipped": "übersprungen", "questions": "{n} Fragen", "queries": "{n} Abfragen, {rows} Zeilen", "practices": "{n} Praxen",
        "records": "{n} Einträge", "drafted": "{n} Wege entworfen", "verified": "{kept} behalten, {dropped} entfernt",
        "expected": "Erwartet: etwa {d} Tage", "why": "Warum: ", "phone": "Telefon: ", "route": "Route: ", "source": "Quelle: ",
        "note": "Hinweis: ", "none": "Diesmal ließ sich kein Weg mit Belegen stützen. Nennen Sie am besten Fachrichtung und Bezirk.",
        "footer": "Keine medizinische Beratung. Im Notfall 112 anrufen.",
    },
}
STEP_KEYS = ["plan", "query", "web", "recall", "answer", "verify"]
WELCOME = TEXT["en"]["welcome"]
STEPS = list(zip(STEP_KEYS, TEXT["en"]["steps"]))


def user_lang(msg: dict) -> str:
    """German when Telegram says the user's app is set to German, else English."""
    return "de" if str((msg.get("from") or {}).get("language_code") or "").lower().startswith("de") else "en"


def question_lang(question: str) -> str:
    return "de" if _language(question) == "German" else "en"


class Telegram:
    def __init__(self, token: str, client: httpx.Client | None = None):
        self.token = token
        self.http = client or httpx.Client(timeout=40)

    def redact(self, text: str) -> str:
        return str(text).replace(self.token, "[token]") if self.token else str(text)

    def call(self, method: str, **params):
        for attempt in range(5):
            try:
                r = self.http.post(f"https://api.telegram.org/bot{self.token}/{method}", json=params)
                data = r.json()
            except Exception as exc:  # network error: back off and retry
                print(f"[telegram] {method} failed: {self.redact(type(exc).__name__)}", flush=True)
                time.sleep(min(2**attempt, 30))
                continue
            if data.get("ok"):
                return data.get("result")
            retry = (data.get("parameters") or {}).get("retry_after")
            if r.status_code == 429 and retry:
                time.sleep(float(retry))
                continue
            raise RuntimeError(self.redact(f"{method}: {data.get('description')}"))
        raise RuntimeError(f"{method}: gave up after retries")


def checklist(done: dict, lang: str = "en") -> str:
    t = TEXT[lang]
    lines = [f"<b>{t['working']}</b>"]
    for key, label in zip(STEP_KEYS, t["steps"]):
        info = done.get(key)
        mark = "✅" if info is not None else "⏳"
        lines.append(f"{mark} {html.escape(label)}{' — ' + html.escape(info) if info else ''}")
    return "\n".join(lines)


def describe(step: dict, lang: str = "en") -> str:
    t, kind = TEXT[lang], step.get("step")
    if step.get("error"):
        return t["skipped"]
    if kind == "plan":
        return t["questions"].format(n=len(step.get("questions", [])))
    if kind == "query":
        q = step.get("queries", [])
        return t["queries"].format(n=len(q), rows=sum(len(x.get("evidence", [])) for x in q))
    if kind == "web":
        return t["practices"].format(n=step.get("practices", 0))
    if kind == "recall":
        return t["records"].format(n=step.get("records", 0))
    if kind == "answer":
        return t["drafted"].format(n=step.get("routes", 0))
    if kind == "verify":
        return t["verified"].format(kept=step.get("kept", 0), dropped=step.get("dropped", 0))
    return ""


def render(result: dict, lang: str | None = None) -> list[str]:
    """Routes as HTML-escaped messages, each under the Telegram size limit, in the answer's language."""
    e = html.escape
    t = TEXT[lang or ("de" if result.get("language") == "German" else "en")]
    blocks = []
    for i, r in enumerate(result.get("routes", []), 1):
        lines = [f"<b>{i}. {e(str(r.get('route', '')))}</b>"]
        if r.get("expected_days") is not None:
            lines.append(t["expected"].format(d=e(str(r["expected_days"]))))
        lines.append(t["why"] + e(str(r.get("why", ""))))
        for eid in r.get("evidence", []):
            ev = result.get("evidence", {}).get(eid) or {}
            row = ev.get("row") or {}
            name = row.get("name")
            line = f"• {e(eid)}" + (f" {e(str(name))}" if name else "")
            if row.get("phone"):
                line += f"\n  {t['phone']}{e(str(row['phone']))}"
            if row.get("address"):
                line += f"\n  {t['route']}https://www.openstreetmap.org/directions?to={quote(str(row['address']))}"
            if ev.get("url"):
                line += f"\n  {t['source']}{e(str(ev['url']))}"
            lines.append(line)
        blocks.append("\n".join(lines))
    for c in result.get("caveats", []):
        blocks.append(f"<i>{t['note']}{e(str(c))}</i>")
    if not result.get("routes"):
        blocks.insert(0, t["none"])
    blocks.append(t["footer"])
    messages, current = [], ""
    for b in blocks:
        while len(b) > LIMIT:  # one oversized block: hard split
            messages.append(b[:LIMIT])
            b = b[LIMIT:]
        if len(current) + len(b) + 2 > LIMIT:
            messages.append(current)
            current = ""
        current = f"{current}\n\n{b}" if current else b
    if current:
        messages.append(current)
    return messages


class Bot:
    def __init__(self, tg: Telegram, llm, ask=investigate):
        self.tg, self.llm, self.ask = tg, llm, ask
        self.busy: set[int] = set()
        self.lock = threading.Lock()

    def handle(self, update: dict) -> threading.Thread | None:
        msg = update.get("message") or {}
        text, chat = msg.get("text"), (msg.get("chat") or {}).get("id")
        if not text or chat is None:
            return None
        lang = user_lang(msg)
        if text.startswith("/start"):
            params = {"chat_id": chat, "text": TEXT[lang]["welcome"], "parse_mode": "HTML"}
            url = miniapp_url()
            if url:
                params["reply_markup"] = {"inline_keyboard": [[{"text": TEXT[lang]["open_app"], "web_app": {"url": url}}]]}
            self.tg.call("sendMessage", **params)
            return None
        with self.lock:
            if chat in self.busy:
                self.tg.call("sendMessage", chat_id=chat, text=TEXT[lang]["busy"])
                return None
            self.busy.add(chat)
        worker = threading.Thread(target=self.answer, args=(chat, text[:2000], lang), daemon=True)
        worker.start()
        return worker

    def answer(self, chat: int, question: str, lang: str = "en") -> None:
        done: dict = {}
        qlang = question_lang(question)  # the checklist and the routes follow the question, like the answer
        try:
            status = self.tg.call("sendMessage", chat_id=chat, text=checklist(done, qlang), parse_mode="HTML")
            mid = status["message_id"]

            def on_step(step: dict) -> None:
                done[step.get("step")] = describe(step, qlang)
                self.tg.call("editMessageText", chat_id=chat, message_id=mid, text=checklist(done, qlang), parse_mode="HTML")

            result = self.ask(question, self.llm, on_step=on_step)
            for text in render(result):
                self.tg.call("sendMessage", chat_id=chat, text=text, parse_mode="HTML", disable_web_page_preview=True)
        except Exception as exc:
            print(f"[telegram] question failed: {self.tg.redact(exc)}", flush=True)
            try:
                self.tg.call("sendMessage", chat_id=chat, text=TEXT[lang]["failed"])
            except Exception:
                pass
        finally:
            with self.lock:
                self.busy.discard(chat)

    def poll(self) -> None:
        offset = None
        while True:
            try:
                updates = self.tg.call("getUpdates", timeout=30, offset=offset, allowed_updates=["message"]) or []
            except Exception as exc:  # network blips and API errors never stop the bot
                print(f"[telegram] poll: {self.tg.redact(exc)}", flush=True)
                time.sleep(5)
                continue
            for u in updates:
                offset = u["update_id"] + 1
                try:
                    self.handle(u)
                except Exception as exc:  # one bad update (e.g. invalid mini app URL) never stops the bot
                    print(f"[telegram] update: {self.tg.redact(exc)}", flush=True)


def miniapp_url() -> str | None:
    """FT_MINIAPP_URL, or the quick-tunnel host that cloudflared reports on its metrics port."""
    url = os.environ.get("FT_MINIAPP_URL")
    metrics = os.environ.get("FT_TUNNEL_METRICS")
    if url or not metrics:
        return url
    try:
        host = httpx.get(f"{metrics}/quicktunnel", timeout=5).json().get("hostname")
    except Exception:  # tunnel not up yet: no mini app button this time
        return None
    return f"https://{host}/miniapp" if host else None


def set_menu_button(tg: Telegram) -> None:
    """Point the bot's menu button at the mini app, so BotFather needs no manual step."""
    for _ in range(12):  # a fresh quick tunnel needs a few seconds to get its hostname
        url = miniapp_url()
        if url:
            tg.call("setChatMenuButton", menu_button={"type": "web_app", "text": "FastTrack", "web_app": {"url": url}})
            print(f"[telegram] mini app: {url}", flush=True)
            return
        if not os.environ.get("FT_TUNNEL_METRICS"):
            return
        time.sleep(5)
    print("[telegram] no tunnel hostname yet; menu button unchanged", flush=True)


WATCH_EVERY_S = 600
WATCH_FAILS = 3


class Watchdog:
    """Checks the public mini app every WATCH_EVERY_S seconds. The quick tunnel once died silently and
    stayed dead for 17 days; now WATCH_FAILS failed checks in a row give one warning (log, and a
    Telegram message to FT_ALERT_CHAT_ID when set) and recovery gives one more. When the tunnel comes
    back under a new hostname, the menu button is pointed at it without restarting the bot."""

    def __init__(self, tg: Telegram, chat: str | None = None, url_fn=None, get=None):
        self.tg, self.chat = tg, chat
        self.url_fn, self.get = url_fn or miniapp_url, get or httpx.get
        self.fails, self.down, self.announced = 0, False, None

    def check(self) -> None:
        url = self.url_fn()
        try:
            ok = bool(url) and self.get(url.rsplit("/miniapp", 1)[0] + "/config", timeout=15).status_code == 200
        except Exception:
            ok = False
        if ok:
            if self.down:
                self.say(f"FastTrack mini app is reachable again: {url}")
            if self.announced and url != self.announced:
                self.tg.call("setChatMenuButton", menu_button={"type": "web_app", "text": "FastTrack", "web_app": {"url": url}})
                print(f"[telegram] mini app: {url}", flush=True)
            self.fails, self.down, self.announced = 0, False, url
            return
        self.fails += 1
        if self.fails >= WATCH_FAILS and not self.down:
            self.down = True
            self.say(f"FastTrack mini app unreachable ({self.fails} checks in a row): {url or 'no tunnel URL'}. "
                     "Fix: docker compose restart tunnel (the menu button follows by itself).")

    def say(self, text: str) -> None:
        print(f"[watchdog] {text}", flush=True)
        if self.chat:
            try:
                self.tg.call("sendMessage", chat_id=self.chat, text=text)
            except Exception as exc:  # the warning is in the log either way
                print(f"[watchdog] alert failed: {self.tg.redact(exc)}", flush=True)

    def run(self) -> None:
        while True:
            try:
                self.check()
            except Exception as exc:  # the watchdog never stops the bot
                print(f"[watchdog] {self.tg.redact(exc)}", flush=True)
            time.sleep(WATCH_EVERY_S)


def write_qr(tg: Telegram, path: str) -> str:
    link = f"https://t.me/{tg.call('getMe')['username']}"
    try:
        import segno  # optional, pure Python
    except ImportError:
        print(f"Bot link: {link}\nFor a PNG QR code: pip install segno, then rerun with --qr {path}")
        return link
    segno.make(link, error="m").save(path, scale=10, border=2)
    print(f"QR code for {link} written to {path}")
    return link


def main(argv=None) -> None:
    argv = sys.argv[1:] if argv is None else argv
    load_env()
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    if not token:
        sys.exit("TELEGRAM_BOT_TOKEN is not set")
    tg = Telegram(token)
    if argv[:1] == ["--qr"]:
        write_qr(tg, argv[1] if len(argv) > 1 else "fasttrack-bot-qr.png")
        return
    from .llm import open_llm

    bot = Bot(tg, open_llm())
    try:
        set_menu_button(tg)
    except Exception as exc:  # the chat still works without the button
        print(f"[telegram] menu button: {tg.redact(exc)}", flush=True)
    if os.environ.get("FT_MINIAPP_URL") or os.environ.get("FT_TUNNEL_METRICS"):
        dog = Watchdog(tg, chat=os.environ.get("FT_ALERT_CHAT_ID") or None)
        dog.announced = miniapp_url()
        threading.Thread(target=dog.run, daemon=True).start()
    print(f"FastTrack bot polling as @{tg.call('getMe')['username']}", flush=True)
    bot.poll()


if __name__ == "__main__":
    main()
