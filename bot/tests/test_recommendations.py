"""Delivery of recommendation messages, and their independence from prep plans."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import timedelta
from types import SimpleNamespace

import pytest

from bars import plans, reminders
from bars.reminders import MAX_RECOMMENDED, render_recommendations


class FakeBot:
    def __init__(self, error: Exception | None = None):
        self.error = error
        self.messages: list[tuple[int, str]] = []

    async def send_message(self, chat_id, text, **_):
        if self.error:
            raise self.error
        self.messages.append((chat_id, text))


def _row(row_id, event_id, chat_id=1, kind="recommendation"):
    return {
        "id": row_id,
        "chat_id": chat_id,
        "kind": kind,
        "payload": {"event_id": event_id, "title": event_id, "matched": ["it"]},
    }


@pytest.fixture
def queue(monkeypatch, today):
    """A due queue over a tiny catalogue; records what gets marked."""
    state = SimpleNamespace(rows=[], sent=[], failed=[], events={}, down=False)
    for i in range(7):
        state.events[f"e{i}"] = {"id": f"e{i}", "title": f"Событие {i}"}
    state.events["closed"] = {
        "id": "closed",
        "title": "Прошло",
        "deadlineDate": (today - timedelta(days=1)).isoformat(),
    }

    async def due(limit=20):
        return state.rows

    async def mark_sent(row_id):
        state.sent.append(row_id)

    async def mark_failed(row_id, _error):
        state.failed.append(row_id)

    async def get(event_id):
        if state.down:
            raise RuntimeError("API down")
        return state.events.get(event_id)

    monkeypatch.setattr(reminders, "due_reminders", due)
    monkeypatch.setattr(reminders, "mark_sent", mark_sent)
    monkeypatch.setattr(reminders, "mark_failed", mark_failed)
    monkeypatch.setattr(reminders, "catalog", lambda: SimpleNamespace(get=get))
    return state


class TestDispatch:
    async def test_one_chat_gets_one_message_for_several_events(self, queue):
        queue.rows = [_row("a", "e0"), _row("b", "e1"), _row("c", "e2", chat_id=2)]
        bot = FakeBot()

        assert await reminders.dispatch(bot) == 2
        assert [chat for chat, _ in bot.messages] == [1, 2]
        assert "Событие 0" in bot.messages[0][1] and "Событие 1" in bot.messages[0][1]
        assert sorted(queue.sent) == ["a", "b", "c"]

    async def test_closed_and_deleted_events_are_dropped_silently(self, queue):
        queue.rows = [_row("a", "closed"), _row("b", "gone")]
        bot = FakeBot()

        assert await reminders.dispatch(bot) == 0
        assert bot.messages == []
        assert sorted(queue.sent) == ["a", "b"]

    async def test_overflow_waits_for_the_next_poll(self, queue):
        queue.rows = [_row(str(i), f"e{i}") for i in range(7)]

        await reminders.dispatch(FakeBot())
        assert len(queue.sent) == MAX_RECOMMENDED

    async def test_a_catalogue_outage_loses_nothing(self, queue):
        queue.rows, queue.down = [_row("a", "e0")], True

        await reminders.dispatch(FakeBot())
        assert queue.sent == queue.failed == []

    async def test_a_send_failure_is_retried_later(self, queue):
        queue.rows = [_row("a", "e0")]

        await reminders.dispatch(FakeBot(RuntimeError("boom")))
        assert queue.failed == ["a"] and queue.sent == []

    async def test_plan_reminders_still_go_out_on_their_own(self, queue):
        queue.rows = [_row("a", "e0", kind="event_soon"), _row("b", "e1")]
        bot = FakeBot()

        assert await reminders.dispatch(bot) == 2
        assert bot.messages[0][1].startswith("Завтра")


    async def test_habit_reminder_goes_out_only_on_its_own_day(self, queue, today):
        fresh = {"id": "a", "chat_id": 1, "kind": "habits", "payload": {"day": today.isoformat()}}
        stale = {**fresh, "id": "b", "payload": {"day": (today - timedelta(days=1)).isoformat()}}
        queue.rows = [fresh, stale]
        bot = FakeBot()

        assert await reminders.dispatch(bot) == 1
        assert "/cabinet/habits" in bot.messages[0][1]
        assert sorted(queue.sent) == ["a", "b"]


def test_titles_are_escaped():
    text = render_recommendations([({"id": "x", "title": "A <b> & B"}, ["it"])])
    assert "A &lt;b&gt; &amp; B" in text
    assert "IT и программирование" in text


async def test_a_new_plan_keeps_pending_recommendations(monkeypatch):
    statements: list[str] = []

    class Cursor:
        async def execute(self, sql, _params=()):
            statements.append(sql)

        async def fetchone(self):
            return {"id": "plan"}

    @asynccontextmanager
    async def transaction():
        yield Cursor()

    monkeypatch.setattr(plans, "transaction", transaction)
    await plans.create_plan(1, title="План", items=[], event=None)

    delete = next(s for s in statements if s.startswith("delete from bot_reminders"))
    assert "kind not in ('recommendation', 'habits', 'task', 'agenda', 'report')" in delete
