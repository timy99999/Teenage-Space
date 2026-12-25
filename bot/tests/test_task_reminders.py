"""Planner reminders: what they say, their buttons, and when they are dropped."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from bars import reminders
from bars.formatting import task_keyboard

TASK_ID = "0c9d3a52-7a53-4d2f-9d0e-0f5b8a4f3c11"


class FakeBot:
    def __init__(self):
        self.messages = []

    async def send_message(self, chat_id, text, **kwargs):
        self.messages.append((chat_id, text, kwargs.get("reply_markup")))


def _row(minutes_left: int, title: str = "Сдать <эссе>"):
    until = datetime.now(UTC) + timedelta(minutes=minutes_left)
    payload = {
        "task_id": TASK_ID,
        "day": "2026-12-25",
        "title": title,
        "when": "Сегодня в 18:00",
        # The way the backend writes it.
        "until": until.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
    }
    return {"id": "r1", "chat_id": 1, "kind": "task", "payload": payload}


@pytest.fixture
def run(monkeypatch):
    async def go(row):
        sent = []

        async def due(limit=20):
            return [row]

        async def mark_sent(row_id):
            sent.append(row_id)

        monkeypatch.setattr(reminders, "due_reminders", due)
        monkeypatch.setattr(reminders, "mark_sent", mark_sent)
        bot = FakeBot()
        await reminders.dispatch(bot)
        return bot.messages, sent

    return go


async def test_a_task_is_sent_with_its_buttons(run):
    messages, sent = await run(_row(60))
    [(chat_id, text, keyboard)] = messages
    assert chat_id == 1 and sent == ["r1"]
    assert "Сдать &lt;эссе&gt;" in text and "Сегодня в 18:00" in text
    assert [len(line) for line in keyboard.inline_keyboard] == [1, 2]


async def test_a_task_held_up_too_long_is_dropped(run):
    messages, sent = await run(_row(-1))
    assert messages == [] and sent == ["r1"]


@pytest.mark.parametrize("day", ["2026-12-25", None])
def test_button_data_fits_telegrams_limit(day):
    buttons = [b for line in task_keyboard(TASK_ID, day).inline_keyboard for b in line]
    assert all(len(b.callback_data.encode()) <= 64 for b in buttons)


async def test_a_report_reaches_an_admin_escaped_and_with_a_link(run):
    row = _row(60, title="Хакатон <b>")
    row["kind"] = "report"
    row["payload"]["message"] = "Дата < неверная"
    [(_, text, keyboard)] = (await run(row))[0]
    assert "Хакатон &lt;b&gt;" in text and "Дата &lt; неверная" in text
    assert "/admin?tab=checks" in text and keyboard is None
