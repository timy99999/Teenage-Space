"""Tasks of the planner on the site, as Барс sees them.

The model never writes to the planner itself. It proposes, the proposal is kept as a draft,
and the person taps a button under a preview built here from the very data that will be
saved: what they confirm is what they get, whatever the model says around it.
"""

from __future__ import annotations

import html
import json
import re
from datetime import date, datetime, timedelta
from typing import Any

from .catalog import BISHKEK_TZ, parse_date
from .db import execute, fetch_one
from .vocab import MONTHS_GENITIVE

WEEKDAYS = ("пн", "вт", "ср", "чт", "пт", "сб", "вс")
PRIORITIES = {"high": 1, "medium": 2, "low": 3}
REPEATS = ("none", "daily", "weekly", "monthly")
MAX_TITLE = 120
# Enough of a uuid to tell one person's tasks apart, short enough for a model to copy.
ID_LENGTH = 8
TIME = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")


class TaskProblem(ValueError):
    """Something in the request does not add up; the text goes back to the model."""


def now_in_bishkek() -> datetime:
    return datetime.now(BISHKEK_TZ)


def _time(raw: Any) -> str | None:
    if not raw:
        return None
    match = TIME.match(str(raw).strip())
    if not match:
        raise TaskProblem(f"Непонятное время «{raw}», нужен формат ЧЧ:ММ.")
    return f"{int(match[1]):02d}:{match[2]}"


def _date(raw: Any, today: date) -> date | None:
    if not raw:
        return None
    day = parse_date(str(raw))
    if day is None:
        raise TaskProblem(f"Непонятная дата «{raw}», нужен формат ГГГГ-ММ-ДД.")
    if day < today:
        raise TaskProblem(f"Дата {day.isoformat()} уже прошла. Уточни день у пользователя.")
    return day


def _reminder(
    day: date | None, time: str | None, deadline: date | None, remind_at: str | None,
    minutes_before: int | None, now: datetime,
) -> dict[str, Any]:
    """The reminder asked for or, if no time was named, a sensible one."""

    def ahead(on: date, at: str) -> bool:
        return datetime.fromisoformat(f"{on.isoformat()}T{at}:00").replace(tzinfo=BISHKEK_TZ) > now

    if day and time and not remind_at:
        return {"anchor": "day", "minutesBefore": max(0, min(minutes_before or 0, 7 * 24 * 60))}
    if day:
        if not remind_at and not ahead(day, "09:00"):
            # Asked for today without a time, when the morning is over.
            later = now + timedelta(hours=1)
            if later.date() != day:
                raise TaskProblem("Сегодня напоминать уже поздно. Спроси, на какое время поставить.")
            remind_at = later.strftime("%H:%M")
        return {"anchor": "day", "daysBefore": 0, "time": remind_at or "09:00"}
    if deadline:
        at = remind_at or "18:00"
        if ahead(deadline - timedelta(days=1), at):
            return {"anchor": "deadline", "daysBefore": 1, "time": at}
        return {"anchor": "deadline", "daysBefore": 0, "time": remind_at or "09:00"}
    raise TaskProblem("Чтобы напомнить, нужен день. Спроси, когда напомнить.")


def build_task(raw: dict[str, Any], now: datetime) -> dict[str, Any]:
    """The shape POST /api/bot/tasks takes, or TaskProblem."""
    today = now.date()
    title = " ".join(str(raw.get("title") or "").split())[:MAX_TITLE]
    if not title:
        raise TaskProblem("У задачи нет названия.")
    repeat = raw.get("repeat") if raw.get("repeat") in REPEATS else "none"
    day = _date(raw.get("day"), today)
    time = _time(raw.get("time"))
    deadline = _date(raw.get("deadline_day"), today) if repeat == "none" else None
    deadline_time = _time(raw.get("deadline_time")) if deadline else None
    if time and not day or repeat != "none" and not day:
        day = today
    if repeat == "none" and day and time and f"{day.isoformat()} {time}" <= now.strftime("%Y-%m-%d %H:%M"):
        raise TaskProblem(f"Сегодня {time} уже прошло. Уточни время у пользователя.")

    weekdays = sorted({d for d in raw.get("weekdays") or [] if isinstance(d, int) and 1 <= d <= 7})
    if repeat == "weekly" and not weekdays:
        weekdays = [day.isoweekday()]
    remind_at = _time(raw.get("remind_at"))
    minutes_before = raw.get("remind_minutes_before")
    reminders = []
    if raw.get("remind") or remind_at or minutes_before is not None:
        reminders.append(_reminder(day, time, deadline, remind_at, minutes_before, now))
    return {
        "title": title,
        "notes": "",
        "day": day.isoformat() if day else None,
        "startTime": time,
        "deadlineDay": deadline.isoformat() if deadline else None,
        "deadlineTime": deadline_time,
        "priority": PRIORITIES.get(raw.get("priority") or "", 2),
        "repeat": repeat,
        "weekdays": weekdays if repeat == "weekly" else [],
        "repeatUntil": None,
        "subtasks": [],
        "reminders": reminders,
    }


def day_label(value: str) -> str:
    day = date.fromisoformat(value)
    return f"{WEEKDAYS[day.weekday()]}, {day.day} {MONTHS_GENITIVE[day.month - 1]}"


def _reminder_label(task: dict[str, Any]) -> str:
    reminder = task["reminders"][0]
    if "minutesBefore" in reminder:
        minutes = reminder["minutesBefore"]
        return f"напомню за {minutes} мин" if minutes else "напомню в это время"
    if reminder["anchor"] == "deadline" and reminder["daysBefore"]:
        return f"напомню накануне в {reminder['time']}"
    return f"напомню в {reminder['time']}"


def describe_task(task: dict[str, Any]) -> str:
    parts = []
    if task["repeat"] == "daily":
        parts.append("каждый день")
    elif task["repeat"] == "weekly":
        parts.append("по дням: " + ", ".join(WEEKDAYS[d - 1] for d in task["weekdays"]))
    elif task["repeat"] == "monthly":
        parts.append(f"каждый месяц {date.fromisoformat(task['day']).day} числа")
    elif task["day"]:
        parts.append(day_label(task["day"]))
    if task["startTime"]:
        parts.append(task["startTime"])
    if task["deadlineDay"]:
        at = f" {task['deadlineTime']}" if task["deadlineTime"] else ""
        parts.append(f"дедлайн {day_label(task['deadlineDay'])}{at}")
    if task["priority"] == 1:
        parts.append("важно")
    if task["reminders"]:
        parts.append(_reminder_label(task))
    return f"• <b>{html.escape(task['title'])}</b>\n   {'; '.join(parts) or 'без даты'}"


def preview(payload: dict[str, Any]) -> str:
    if payload["kind"] == "done":
        lines = [f"• {html.escape(item['title'])}" for item in payload["items"]]
        return "Отметить выполненным?\n\n" + "\n".join(lines)
    return "Добавить в планировщик?\n\n" + "\n".join(describe_task(t) for t in payload["tasks"])


async def save_draft(chat_id: int, payload: dict[str, Any]) -> str:
    row = await fetch_one(
        "insert into bot_drafts (chat_id, payload) values (%s, %s) returning id",
        (chat_id, json.dumps(payload, ensure_ascii=False)),
    )
    return str(row["id"])


async def take_draft(chat_id: int, draft_id: str) -> dict[str, Any] | None:
    """Deleting is what claims it, so a double tap cannot add the tasks twice."""
    row = await fetch_one(
        "delete from bot_drafts where id = %s and chat_id = %s returning payload", (draft_id, chat_id)
    )
    return row["payload"] if row else None


async def put_back(chat_id: int, draft_id: str, payload: dict[str, Any]) -> None:
    await execute(
        "insert into bot_drafts (id, chat_id, payload) values (%s, %s, %s)",
        (draft_id, chat_id, json.dumps(payload, ensure_ascii=False)),
    )


def render_agenda(agenda: dict[str, Any]) -> str:
    """The planner for the model to read."""

    def line(task: dict[str, Any], *, with_day: bool = False) -> str:
        notes = [task["time"]] if task.get("time") else []
        if with_day and task.get("day"):
            notes.append(f"было на {day_label(task['day'])}")
        if task.get("deadlineDay"):
            notes.append(f"дедлайн {day_label(task['deadlineDay'])}")
        if task.get("priority") == 1:
            notes.append("важно")
        if task.get("done"):
            notes.append("выполнено")
        tail = f" ({', '.join(notes)})" if notes else ""
        return f"- [task:{task['id'][:ID_LENGTH]}] {task['title']}{tail}"

    blocks = []
    if agenda["overdue"]:
        blocks.append("ПРОСРОЧЕНО:\n" + "\n".join(line(t, with_day=True) for t in agenda["overdue"][:20]))
    for index, day in enumerate(agenda["days"]):
        if day["tasks"]:
            name = "СЕГОДНЯ, " if index == 0 else "ЗАВТРА, " if index == 1 else ""
            blocks.append(f"{name}{day_label(day['day'])}:\n" + "\n".join(line(t) for t in day["tasks"]))
    if agenda["undated"]:
        blocks.append("БЕЗ ДАТЫ:\n" + "\n".join(line(t) for t in agenda["undated"][:20]))
    return "\n\n".join(blocks) or "На ближайшую неделю задач нет, просроченных тоже."


def find_tasks(agenda: dict[str, Any], refs: list[str]) -> list[dict[str, Any]]:
    """Tasks by the ids shown to the model. Anything it made up is simply not found."""
    today = agenda["days"][0]
    # Today's occurrence first: a repeating task can be marked for no later day.
    pool = [{**t, "on": today["day"]} for t in [*today["tasks"], *agenda["overdue"], *agenda["undated"]]]
    pool += [
        {**t, "on": d["day"]} for d in agenda["days"][1:] for t in d["tasks"] if not t["repeats"]
    ]
    found = {}
    for ref in refs:
        short = ref.strip("[] ").removeprefix("task:")[:ID_LENGTH]
        match = next((t for t in pool if len(short) == ID_LENGTH and t["id"].startswith(short)), None)
        if match and not match["done"]:
            found[match["id"]] = {"id": match["id"], "title": match["title"], "day": match["on"]}
    return list(found.values())
