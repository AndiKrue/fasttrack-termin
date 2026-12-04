# SPDX-License-Identifier: AGPL-3.0-or-later
import io
import os
import unittest
from contextlib import redirect_stdout
from unittest import mock

from fasttrack.telegram_bot import Bot, Telegram, render

TOKEN = "123456:SECRET-token-value"


class FakeResponse:
    def __init__(self, data, status=200):
        self.data, self.status_code = data, status

    def json(self):
        return self.data


class FakeClient:
    def __init__(self, fail=None):
        self.calls, self.fail = [], fail

    def post(self, url, json):
        method = url.rsplit("/", 1)[1]
        self.calls.append((method, json))
        if self.fail == method:
            return FakeResponse({"ok": False, "description": f"bad request for {url}"}, 400)
        if method == "sendMessage":
            return FakeResponse({"ok": True, "result": {"message_id": len(self.calls)}})
        return FakeResponse({"ok": True, "result": True})


def fake_ask(question, llm, on_step=None):
    on_step({"step": "plan", "questions": ["a", "b"]})
    on_step({"step": "query", "queries": [{"evidence": ["E1"]}]})
    on_step({"step": "verify", "kept": 1, "dropped": 0})
    return {
        "routes": [{"route": "Open consultation <b>", "expected_days": 0, "why": "R4 & P01", "evidence": ["E1"]}],
        "evidence": {"E1": {"url": "https://praxis.example/", "row": {"name": "Praxis A", "phone": "+49 30 123", "address": "Bahnhofstr. 1, Berlin"}}},
        "caveats": [],
    }


class BotTests(unittest.TestCase):
    def setUp(self):
        self.client = FakeClient()
        self.bot = Bot(Telegram(TOKEN, self.client), llm=None, ask=fake_ask)

    def test_start_offers_miniapp_button(self):
        with mock.patch.dict(os.environ, {"FT_MINIAPP_URL": "https://x.trycloudflare.com/miniapp"}):
            self.bot.handle({"message": {"text": "/start", "chat": {"id": 7}}})
        method, params = self.client.calls[0]
        self.assertEqual(method, "sendMessage")
        button = params["reply_markup"]["inline_keyboard"][0][0]
        self.assertEqual(button["web_app"]["url"], "https://x.trycloudflare.com/miniapp")

    def test_question_edits_status_and_answers_escaped_with_route(self):
        self.bot.handle({"message": {"text": "knee Köpenick", "chat": {"id": 7}}}).join(5)
        methods = [m for m, _ in self.client.calls]
        self.assertEqual(methods.count("editMessageText"), 3)
        final = self.client.calls[-1][1]["text"]
        self.assertIn("Open consultation &lt;b&gt;", final)
        self.assertIn("R4 &amp; P01", final)
        self.assertIn("https://www.openstreetmap.org/directions?to=Bahnhofstr.%201%2C%20Berlin", final)
        self.assertIn("+49 30 123", final)
        self.assertNotIn(7, self.bot.busy)

    def test_token_never_in_errors_or_logs(self):
        bot = Bot(Telegram(TOKEN, FakeClient(fail="sendMessage")), llm=None, ask=fake_ask)
        out = io.StringIO()
        with redirect_stdout(out), self.assertRaises(RuntimeError) as caught:
            bot.tg.call("sendMessage", chat_id=1, text="x")
        self.assertNotIn(TOKEN, str(caught.exception))
        with redirect_stdout(out):
            bot.handle({"message": {"text": "q", "chat": {"id": 1}}}).join(5)
        self.assertNotIn(TOKEN, out.getvalue())

    def test_render_splits_long_answers(self):
        long = {"routes": [{"route": "r", "why": "x" * 3000, "evidence": []} for _ in range(3)], "evidence": {}}
        self.assertTrue(all(len(m) <= 4096 for m in render(long)))
        self.assertGreater(len(render(long)), 1)


if __name__ == "__main__":
    unittest.main()


class GermanBotTests(unittest.TestCase):
    """German users get German bot texts; checklist and routes follow the question's language."""

    def setUp(self):
        self.client = FakeClient()
        self.bot = Bot(Telegram(TOKEN, self.client), llm=None, ask=fake_ask)

    def test_start_in_german_for_a_german_telegram(self):
        with mock.patch.dict(os.environ, {"FT_MINIAPP_URL": "https://x.trycloudflare.com/miniapp"}):
            self.bot.handle({"message": {"text": "/start", "chat": {"id": 7}, "from": {"language_code": "de"}}})
        params = self.client.calls[0][1]
        self.assertIn("Überweisung", params["text"])
        self.assertEqual(params["reply_markup"]["inline_keyboard"][0][0]["text"], "FastTrack-App öffnen")

    def test_german_question_gets_german_checklist_and_routes(self):
        def ask(question, llm, on_step=None):
            result = fake_ask(question, llm, on_step)
            return {**result, "language": "German"}

        self.bot.ask = ask
        self.bot.handle({"message": {"text": "Ich wohne in Köpenick und habe Knieschmerzen", "chat": {"id": 7}}}).join(5)
        texts = [p.get("text", "") for _, p in self.client.calls]
        self.assertIn("Ich arbeite an Ihrer Frage", texts[0])
        self.assertTrue(any("Prüfung" in t and "1 behalten, 0 entfernt" in t for t in texts))
        self.assertTrue(any("Erwartet: etwa 0 Tage" in t and "Telefon: +49 30 123" in t for t in texts))

    def test_english_question_stays_english(self):
        self.bot.handle({"message": {"text": "knee pain, Köpenick", "chat": {"id": 7}, "from": {"language_code": "de"}}}).join(5)
        texts = [p.get("text", "") for _, p in self.client.calls]
        self.assertIn("Working on your question", texts[0])
        self.assertTrue(any("Expected: about 0 days" in t for t in texts))


class WatchdogTests(unittest.TestCase):
    """The quick tunnel died silently for 17 days; the watchdog warns once, says when it is back,
    and points the menu button at a new hostname without a bot restart."""

    def make(self, chat="42"):
        from fasttrack.telegram_bot import Watchdog

        self.client = FakeClient()
        self.url = "https://old.trycloudflare.com/miniapp"
        self.status = 200

        def get(url, timeout=15):
            if self.status is None:
                raise ConnectionError("tunnel gone")
            return FakeResponse({}, self.status)

        dog = Watchdog(Telegram(TOKEN, self.client), chat=chat, url_fn=lambda: self.url, get=get)
        dog.announced = self.url
        return dog

    def sent(self):
        return [p["text"] for m, p in self.client.calls if m == "sendMessage"]

    def test_three_failures_warn_once_and_recovery_is_reported(self):
        dog = self.make()
        self.status = None
        with redirect_stdout(io.StringIO()):
            for _ in range(5):
                dog.check()
            self.assertEqual(len(self.sent()), 1)
            self.assertIn("unreachable (3 checks in a row)", self.sent()[0])
            self.status = 200
            dog.check()
        self.assertIn("reachable again", self.sent()[-1])
        self.assertEqual(len(self.sent()), 2)

    def test_two_failures_stay_quiet(self):
        dog = self.make()
        self.status = 502
        with redirect_stdout(io.StringIO()):
            dog.check()
            dog.check()
            self.status = 200
            dog.check()
        self.assertEqual(self.sent(), [])

    def test_new_hostname_moves_the_menu_button(self):
        dog = self.make()
        self.url = "https://new.trycloudflare.com/miniapp"
        with redirect_stdout(io.StringIO()):
            dog.check()
        menus = [p for m, p in self.client.calls if m == "setChatMenuButton"]
        self.assertEqual(menus[0]["menu_button"]["web_app"]["url"], "https://new.trycloudflare.com/miniapp")

    def test_without_alert_chat_it_only_logs(self):
        dog = self.make(chat=None)
        self.status = None
        out = io.StringIO()
        with redirect_stdout(out):
            for _ in range(3):
                dog.check()
        self.assertEqual(self.sent(), [])
        self.assertIn("[watchdog] FastTrack mini app unreachable", out.getvalue())
