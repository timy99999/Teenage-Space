"""Delivery of scheduled reminders.

The schedule lives in Postgres (bot_reminders), not in the scheduler's memory: Railway
restarts this container on every push to main, and an in-memory jobstore would quietly
drop everything anyone had planned.
"""

from __future__ import annotations

import html
import logging
from datetime import UTC, datetime
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError

from .catalog import bishkek_today, catalog, is_open, parse_date
from .config import get_settings
from .formatting import event_keyboard, site_url, task_keyboard
from .plans import due_reminders, mark_failed, mark_sent, step_done
from .vocab import MONTHS_GENITIVE, THEMES

logger = logging.getLogger(__name__)

RECOMMENDATION = "recommendation"
HABITS = "habits"
TASK = "task"
AGENDA = "agenda"
REPORT = "report"
PLAN_STEP = "plan_step"
# event_keyboard gives each event a button row; past five the message is a wall.
MAX_RECOMMENDED = 5


def _render(kind: str, payload: dict[str, Any]) -> str:
    title = payload.get("title", "мероприятие")
    if kind == "deadline":
        days = payload.get("days_left")
        if days == 1:
            head = f"Завтра закрывается регистрация: <b>{title}</b>."
            tail = "Если ещё не подал заявку — сейчас самое время."
        elif days == 3:
            head = f"Три дня до дедлайна: <b>{title}</b>."
            tail = "Успеешь спокойно всё дособрать."
        else:
            head = f"Неделя до дедлайна: <b>{title}</b>."
            tail = "Хороший момент начать подготовку — загляни в /plan."
        return f"{head}\n{tail}"

    if kind == "event_soon":
        return f"Завтра — <b>{title}</b>. Проверь, всё ли готово: /plan"

    if kind == PLAN_STEP:
        step = payload.get("title", "шаг плана")
        return f"Напоминание по плану: <b>{step}</b>.\nОтметить выполненное можно в /plan"

    if kind == HABITS:
        url = f"{get_settings().site_url.rstrip('/')}/cabinet/habits"
        return (
            "Сегодня в трекере привычек отмечено не всё. Заполни таблицу за день.\n"
            f'<a href="{html.escape(url)}">Открыть трекер</a>'
        )

    if kind == TASK:
        # Typed by the person; a stray "<" would make Telegram reject the message.
        lines = [f"⏰ <b>{html.escape(title)}</b>"]
        if payload.get("when"):
            lines.append(html.escape(payload["when"]))
        return "\n".join(lines)

    if kind == AGENDA:
        lines = ["☀️ <b>План на сегодня</b>"]
        lines += [f"• {html.escape(item)}" for item in payload.get("items") or []]
        if payload.get("more"):
            lines.append(f"…и ещё {payload['more']}")
        if payload.get("overdue"):
            lines.append(f"\nПросрочено: {payload['overdue']}")
        url = f"{get_settings().site_url.rstrip('/')}/cabinet/planner"
        lines.append(f'\n<a href="{html.escape(url)}">Открыть планировщик</a>')
        return "\n".join(lines)

    if kind == REPORT:
        # For admins: a visitor pressed «Сообщить об ошибке» on an event.
        url = f"{get_settings().site_url.rstrip('/')}/admin?tab=checks"
        return (
            f"⚠️ Сообщение об ошибке: <b>{html.escape(title.strip())}</b>\n"
            f"{html.escape(payload.get('message') or '')}\n\n"
            f'<a href="{html.escape(url)}">Открыть проверку</a>'
        )

    return f"Напоминание: {title}"


def _is_stale(kind: str, payload: dict[str, Any]) -> bool:
    """Held up for too long to still make sense, e.g. while the bot was down."""
    if kind == HABITS:
        # Overnight, "today" comes to mean another day.
        return payload.get("day") != bishkek_today().isoformat()
    if kind in (TASK, AGENDA, REPORT) and payload.get("until"):
        return datetime.fromisoformat(payload["until"]) < datetime.now(UTC)
    return False


async def _step_is_done(chat_id: int, payload: dict[str, Any]) -> bool:
    try:
        return await step_done(chat_id, str(payload.get("plan_id")), payload.get("step_no") or 0)
    except Exception:
        # Better a needless reminder than none.
        logger.warning("Could not check a plan step", exc_info=True)
        return False


def _keyboard_url(payload: dict[str, Any]) -> str | None:
    event_id = payload.get("event_id")
    return site_url(event_id) if event_id else None


def _day(value: str | None) -> str | None:
    day = parse_date(value)
    return f"{day.day} {MONTHS_GENITIVE[day.month - 1]}" if day else None


def render_recommendations(items: list[tuple[dict[str, Any], list[str]]]) -> str:
    """One message for (event, matched interest keys) pairs."""
    head = "Новая возможность для тебя:" if len(items) == 1 else "Новые возможности для тебя:"
    blocks = []
    for event, matched in items:
        # Titles are typed by people; a stray "<" would make Telegram reject the message.
        lines = [f"<b>{html.escape((event.get('title') or '').strip())}</b>"]
        if deadline := _day(event.get("deadlineDate")):
            lines.append(f"Регистрация до {deadline}")
        elif starts := _day(event.get("eventDate")):
            lines.append(f"Когда: {starts}")
        if reasons := [THEMES[key] for key in matched if key in THEMES]:
            lines.append(f"Твои интересы: {html.escape(', '.join(reasons))}")
        lines.append(f'<a href="{html.escape(site_url(event["id"]))}">Подробнее</a>')
        blocks.append("\n".join(lines))
    profile = f"{get_settings().site_url.rstrip('/')}/profile"
    footer = f'Изменить интересы или отключить уведомления можно в <a href="{profile}">профиле</a>.'
    return "\n\n".join([head, *blocks, footer])


async def _send_recommendations(bot: Bot, chat_id: int, rows: list[dict[str, Any]]) -> int:
    """Everything due for one chat as a single message, so a batch of new events is
    one notification rather than five."""
    batch, items = [], []
    for row in rows[:MAX_RECOMMENDED]:
        payload = row.get("payload") or {}
        try:
            event = await catalog().get(payload.get("event_id") or "")
        except Exception:
            # Catalogue unreachable: leave the row queued for the next poll.
            logger.warning("Catalogue unavailable; postponing recommendation %s", row["id"])
            continue
        if event is None or not is_open(event):
            # Archived, deleted or expired while it waited (possibly overnight).
            await mark_sent(str(row["id"]))
            continue
        batch.append(str(row["id"]))
        items.append((event, payload.get("matched") or []))
    if not items:
        return 0

    try:
        await bot.send_message(
            chat_id,
            render_recommendations(items),
            parse_mode="HTML",
            disable_web_page_preview=True,
            reply_markup=event_keyboard([event for event, _ in items], linked=True),
        )
    except TelegramForbiddenError:
        logger.info("Chat %s is unreachable; dropping recommendations", chat_id)
        sent = 0
    except Exception as error:
        logger.warning("Recommendations for chat %s failed: %s", chat_id, error)
        for row_id in batch:
            await mark_failed(row_id, str(error))
        return 0
    else:
        sent = 1
    for row_id in batch:
        await mark_sent(row_id)
    return sent


async def dispatch(bot: Bot) -> int:
    sent = 0
    recommendations: dict[int, list[dict[str, Any]]] = {}
    for row in await due_reminders():
        if row["kind"] == RECOMMENDATION:
            recommendations.setdefault(row["chat_id"], []).append(row)
            continue
        payload = row.get("payload") or {}
        if _is_stale(row["kind"], payload):
            await mark_sent(str(row["id"]))
            continue
        if row["kind"] == PLAN_STEP and await _step_is_done(row["chat_id"], payload):
            await mark_sent(str(row["id"]))
            continue
        text = _render(row["kind"], payload)
        url = _keyboard_url(payload)
        if url:
            text = f"{text}\n\n{url}"
        try:
            keyboard = (
                task_keyboard(payload["task_id"], payload.get("day")) if row["kind"] == TASK else None
            )
            await bot.send_message(row["chat_id"], text, parse_mode="HTML", reply_markup=keyboard)
        except TelegramForbiddenError:
            # Blocked the bot or deleted the chat: retrying forever helps nobody.
            logger.info("Chat %s is unreachable; dropping reminder", row["chat_id"])
            await mark_sent(str(row["id"]))
        except Exception as error:
            logger.warning("Reminder %s failed: %s", row["id"], error)
            await mark_failed(str(row["id"]), str(error))
        else:
            await mark_sent(str(row["id"]))
            sent += 1
    for chat_id, rows in recommendations.items():
        sent += await _send_recommendations(bot, chat_id, rows)
    return sent
