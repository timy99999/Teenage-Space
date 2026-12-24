"""Tasks proposed in the chat: dates, reminders, previews, and who gets to confirm."""

from __future__ import annotations

from datetime import datetime
from types import SimpleNamespace

import pytest

from bars import handlers, tasks
from bars.api_client import ApiError
from bars.catalog import BISHKEK_TZ
from bars.formatting import draft_keyboard
from bars.graph import tools as tools_module
from bars.graph.tools import TOOLS, propose_done, propose_tasks, show_tasks

# A Thursday.
NOW = datetime(2026, 12, 24, 15, 0, tzinfo=BISHKEK_TZ)
LINKED = {"configurable": {"chat_id": 1, "linked": True}}
DRAFT = "0c9d3a52-7a53-4d2f-9d0e-0f5b8a4f3c11"


def build(**raw):
    return tasks.build_task({"title": "Сдать эссе", **raw}, NOW)


class TestBuildTask:
    def test_a_reminder_without_a_time_comes_in_the_morning(self):
        task = build(day="2026-12-25", remind=True)
        assert task["reminders"] == [{"anchor": "day", "daysBefore": 0, "time": "09:00"}]

    def test_a_reminder_at_the_time_of_the_task(self):
        task = build(day="2026-12-25", time="18:00", remind=True)
        assert task["reminders"] == [{"anchor": "day", "minutesBefore": 0}]

    def test_today_after_nine_it_comes_in_an_hour(self):
        assert build(day="2026-12-24", remind=True)["reminders"][0]["time"] == "16:00"

    def test_a_deadline_is_reminded_of_the_evening_before(self):
        task = build(deadline_day="2026-12-28", remind=True)
        assert task["day"] is None
        assert task["reminders"] == [{"anchor": "deadline", "daysBefore": 1, "time": "18:00"}]

    def test_a_weekly_task_gets_a_weekday_and_no_deadline(self):
        task = build(repeat="weekly", deadline_day="2026-12-28")
        assert (task["day"], task["weekdays"], task["deadlineDay"]) == ("2026-12-24", [4], None)

    @pytest.mark.parametrize(
        "raw",
        [
            {"day": "2026-12-23"},
            {"day": "2026-12-24", "time": "14:00"},
            {"day": "в пятницу"},
            {"time": "25:00"},
            {"remind": True},
            {"title": "  "},
        ],
    )
    def test_what_does_not_add_up_goes_back_to_the_model(self, raw):
        with pytest.raises(tasks.TaskProblem):
            build(**raw)


def test_the_preview_escapes_and_shows_the_reminder():
    payload = {"kind": "add", "tasks": [build(title="Эссе <b>", day="2026-12-25", time="18:00", remind=True)]}
    text = tasks.preview(payload)
    assert "Эссе &lt;b&gt;" in text and "пт, 25 декабря; 18:00; напомню в это время" in text


def _task(task_id, title, **extra):
    base = {"time": None, "day": None, "deadlineDay": None, "priority": 2, "repeats": False, "done": False}
    return {"id": task_id, "title": title, **base, **extra}


AGENDA = {
    "today": "2026-12-24",
    "days": [
        {"day": "2026-12-24", "tasks": [_task("aaaaaaaa-1", "Тренировка", repeats=True)]},
        {
            "day": "2026-12-25",
            "tasks": [_task("aaaaaaaa-1", "Тренировка", repeats=True), _task("bbbbbbbb-2", "Эссе")],
        },
    ],
    "overdue": [],
    "undated": [_task("cccccccc-3", "Подарок")],
}


def test_only_real_open_tasks_are_found():
    found = tasks.find_tasks(AGENDA, ["aaaaaaaa", "[task:bbbbbbbb]", "deadbeef", ""])
    assert [(t["title"], t["day"]) for t in found] == [
        ("Тренировка", "2026-12-24"),
        ("Эссе", "2026-12-25"),
    ]


@pytest.fixture
def drafts(monkeypatch):
    saved = {}

    async def save(chat_id, payload):
        saved[DRAFT] = (chat_id, payload)
        return DRAFT

    async def take(chat_id, draft_id):
        owner, payload = saved.get(draft_id, (None, None))
        return saved.pop(draft_id)[1] if owner == chat_id else None

    async def put_back(chat_id, draft_id, payload):
        saved[draft_id] = (chat_id, payload)

    monkeypatch.setattr(tools_module, "save_draft", save)
    monkeypatch.setattr(tools_module, "now_in_bishkek", lambda: NOW)
    monkeypatch.setattr(tasks, "take_draft", take)
    monkeypatch.setattr(tasks, "put_back", put_back)
    return saved


@pytest.fixture
def backend(monkeypatch):
    calls = SimpleNamespace(created=[], finished=[], error=None)

    class Api:
        async def tasks(self, _chat):
            return AGENDA

        async def create_tasks(self, chat, items):
            if calls.error:
                raise calls.error
            calls.created.append((chat, items))
            return {"ids": ["x"], "remindBot": True, "remindPush": False}

        async def finish_task(self, chat, task_id, day):
            if task_id.startswith("bbbbbbbb"):
                raise ApiError(404, "нет")
            calls.finished.append((task_id, day))

    monkeypatch.setattr(tools_module, "api", Api)
    monkeypatch.setattr(handlers, "api", Api)
    return calls


def _tool_call(tool, args):
    return tool.ainvoke({"type": "tool_call", "name": tool.name, "id": "1", "args": args}, config=LINKED)


class Callback:
    def __init__(self, data, chat_id=1):
        self.data = data
        self.answers = []
        self.edited = []
        self.message = SimpleNamespace(
            chat=SimpleNamespace(id=chat_id), html_text="предложение", edit_text=self._edit
        )

    async def _edit(self, text, **_):
        self.edited.append(text)

    async def answer(self, text, **_):
        self.answers.append(text)


async def test_nothing_is_created_before_the_button(drafts, backend):
    task = {"title": "Эссе", "day": "2026-12-25", "remind": True}
    message = await _tool_call(propose_tasks, {"tasks": [task]})
    assert message.artifact["draft_id"] == DRAFT and backend.created == []

    callback = Callback(f"draft:yes:{DRAFT}")
    await handlers.on_draft(callback)
    assert backend.created[0][0] == 1 and "Напомню здесь" in callback.edited[0]

    again = Callback(f"draft:yes:{DRAFT}")
    await handlers.on_draft(again)
    assert len(backend.created) == 1 and "не действует" in again.answers[0]


async def test_a_problem_makes_no_draft(drafts, backend):
    message = await _tool_call(propose_tasks, {"tasks": [{"title": "Эссе", "day": "2020-01-01"}]})
    assert message.artifact is None and drafts == {} and "прошла" in message.content


async def test_another_chat_cannot_confirm(drafts, backend):
    drafts[DRAFT] = (1, {"kind": "add", "tasks": []})
    await handlers.on_draft(Callback(f"draft:yes:{DRAFT}", chat_id=2))
    assert backend.created == [] and DRAFT in drafts


async def test_no_means_no(drafts, backend):
    drafts[DRAFT] = (1, {"kind": "add", "tasks": [build()]})
    await handlers.on_draft(Callback(f"draft:no:{DRAFT}"))
    assert backend.created == [] and drafts == {}


async def test_after_a_failure_the_button_still_works(drafts, backend):
    drafts[DRAFT] = (1, {"kind": "add", "tasks": [build()]})
    backend.error = RuntimeError("down")
    await handlers.on_draft(Callback(f"draft:yes:{DRAFT}"))
    assert DRAFT in drafts


async def test_marking_goes_on_past_a_deleted_task(drafts, backend):
    await _tool_call(propose_done, {"task_ids": ["bbbbbbbb", "aaaaaaaa"]})
    await handlers.on_draft(Callback(f"draft:yes:{DRAFT}"))
    assert backend.finished == [("aaaaaaaa-1", "2026-12-24")]


async def test_an_unlinked_chat_has_no_planner(drafts, backend):
    assert "/link" in await show_tasks.ainvoke({}, config={"configurable": {"chat_id": 1}})


def test_button_data_fits_telegrams_limit():
    buttons = draft_keyboard(DRAFT, "Да").inline_keyboard[0]
    assert all(len(b.callback_data.encode()) <= 64 for b in buttons)


def test_the_tools_are_offered_to_the_model():
    assert {"propose_tasks", "show_tasks", "propose_done"} <= {t.name for t in TOOLS}
