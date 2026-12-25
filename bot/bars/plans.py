"""Prep plans and the reminders they generate.

A plan is the reason someone opens Барс a second time, so it outlives the 3-day
conversation TTL: the chat is disposable, the checklist the teenager agreed to is not.
"""

from __future__ import annotations

import json
import logging
from datetime import date, datetime, time, timedelta
from typing import Any

from .catalog import BISHKEK_TZ, bishkek_today, parse_date
from .db import execute, fetch_all, fetch_one, transaction

logger = logging.getLogger(__name__)

# Nobody wants a push at 3am; 09:00 local is when a reminder is actually actionable.
REMINDER_HOUR = 9

# Days before the registration deadline worth a nudge. 7 to start preparing, 3 to
# finish, 1 because that is when people actually do it.
DEADLINE_OFFSETS = (7, 3, 1)


# A chat may have been linked to another account since the plan was made; tasks of the
# previous one are none of its business.
OWN_TASK = (
    "exists (select 1 from telegram_links l"
    " where l.telegram_id = p.chat_id and l.user_id = t.user_id)"
)


def _fire_at(day: date) -> datetime:
    return datetime.combine(day, time(hour=REMINDER_HOUR), tzinfo=BISHKEK_TZ)


async def create_plan(
    chat_id: int,
    *,
    title: str,
    items: list[dict[str, Any]],
    event: dict[str, Any] | None,
) -> str:
    event_id = event.get("id") if event else None
    today = bishkek_today()

    # Replacing a plan is a delete followed by an insert. Run in autocommit -- which the
    # pool is, because LangGraph's checkpointer needs it -- a failure between the two
    # leaves the chat with no plan at all and its old reminders already gone. One
    # transaction makes the swap all-or-nothing.
    async with transaction() as cur:
        # One plan per chat at a time: a teenager juggling three checklists in a chat
        # window is worse off than one with a clear next step. Already-sent reminders
        # stay as history; only the pending ones belong to the plan being replaced.
        # Steps of the same event's previous plan leave the planner with it, or they would
        # be listed twice. What is done already, or prepares for another event, stays.
        await cur.execute(
            f"""
            delete from planner_tasks t using bot_plan_items i, bot_plans p
            where i.task_id = t.id and p.id = i.plan_id and p.chat_id = %s
              and p.event_id is not distinct from %s and t.done_at is null and {OWN_TASK}
            """,
            (chat_id, event_id),
        )
        await cur.execute("delete from bot_plans where chat_id = %s", (chat_id,))
        await cur.execute(
            # Recommendations, reports, habit and task reminders share this queue but belong to
            # the person, not the plan.
            "delete from bot_reminders where chat_id = %s and sent_at is null"
            " and kind not in ('recommendation', 'habits', 'task', 'agenda', 'report')",
            (chat_id,),
        )

        await cur.execute(
            "insert into bot_plans (chat_id, event_id, title) values (%s, %s, %s) returning id",
            (chat_id, event_id, title),
        )
        plan_id = str((await cur.fetchone())["id"])

        for index, item in enumerate(items, start=1):
            due = parse_date(item.get("due_date"))
            await cur.execute(
                """
                insert into bot_plan_items (plan_id, step_no, title, detail, due_date)
                values (%s, %s, %s, %s, %s)
                """,
                (plan_id, index, item.get("title", "")[:200], (item.get("detail") or "")[:600], due),
            )
            if due and due >= today:
                await _add_reminder(
                    cur,
                    chat_id,
                    _fire_at(due),
                    "plan_step",
                    {"plan_id": plan_id, "step_no": index, "title": item.get("title", "")},
                )

        if event:
            await _schedule_event_reminders(cur, chat_id, plan_id, event, today)

    return plan_id


async def _schedule_event_reminders(
    cur: Any, chat_id: int, plan_id: str, event: dict[str, Any], today: date
) -> None:
    deadline = parse_date(event.get("deadlineDate"))
    if deadline:
        for offset in DEADLINE_OFFSETS:
            day = deadline - timedelta(days=offset)
            if day >= today:
                await _add_reminder(
                    cur,
                    chat_id,
                    _fire_at(day),
                    "deadline",
                    {
                        "plan_id": plan_id,
                        "event_id": event["id"],
                        "title": event.get("title", ""),
                        "days_left": offset,
                    },
                )

    starts = parse_date(event.get("eventDate"))
    if starts and starts - timedelta(days=1) >= today:
        await _add_reminder(
            cur,
            chat_id,
            _fire_at(starts - timedelta(days=1)),
            "event_soon",
            {"plan_id": plan_id, "event_id": event["id"], "title": event.get("title", "")},
        )


async def _add_reminder(
    cur: Any, chat_id: int, fire_at: datetime, kind: str, payload: dict[str, Any]
) -> None:
    await cur.execute(
        "insert into bot_reminders (chat_id, fire_at, kind, payload) values (%s, %s, %s, %s)",
        (chat_id, fire_at, kind, json.dumps(payload, ensure_ascii=False)),
    )


async def get_plan(chat_id: int) -> dict[str, Any] | None:
    plan = await fetch_one(
        "select id, event_id, title, created_at from bot_plans where chat_id = %s"
        " order by created_at desc limit 1",
        (chat_id,),
    )
    if not plan:
        return None
    plan["items"] = await fetch_all(
        # A step that is a task of the planner is done when the task is.
        f"""
        select i.step_no, i.title, i.detail, i.due_date,
               case when t.id is null then i.done else t.done_at is not null end as done
        from bot_plan_items i
        join bot_plans p on p.id = i.plan_id
        left join planner_tasks t on t.id = i.task_id and {OWN_TASK}
        where i.plan_id = %s
        order by i.step_no
        """,
        (plan["id"],),
    )
    return plan


async def mark_done(chat_id: int, step_no: int, done: bool = True) -> bool:
    plan = await fetch_one(
        "select id from bot_plans where chat_id = %s order by created_at desc limit 1", (chat_id,)
    )
    if not plan:
        return False
    await execute(
        "update bot_plan_items set done = %s where plan_id = %s and step_no = %s",
        (done, plan["id"], step_no),
    )
    await execute(
        f"""
        update planner_tasks t set done_at = case when %s then now() end
        from bot_plan_items i, bot_plans p
        where i.task_id = t.id and p.id = i.plan_id and i.plan_id = %s and i.step_no = %s
          and t.repeat = 'none' and {OWN_TASK}
        """,
        (done, plan["id"], step_no),
    )
    return True


async def link_tasks(plan_id: str, task_ids: list[str]) -> None:
    """Ties the steps, in order, to the planner tasks made from them."""
    await execute(
        "update bot_plan_items i set task_id = x.id"
        " from unnest(%s::uuid[]) with ordinality as x (id, step_no)"
        " where i.plan_id = %s and i.step_no = x.step_no",
        (task_ids, plan_id),
    )


async def step_done(chat_id: int, plan_id: str, step_no: int) -> bool:
    plan = await get_plan(chat_id)
    if not plan or str(plan["id"]) != plan_id:
        return False
    return any(item["done"] for item in plan["items"] if item["step_no"] == step_no)


async def due_reminders(limit: int = 20) -> list[dict[str, Any]]:
    return await fetch_all(
        """
        select id, chat_id, kind, payload
        from bot_reminders
        where sent_at is null and attempts < 3 and fire_at <= now()
        order by fire_at
        limit %s
        """,
        (limit,),
    )


async def mark_sent(reminder_id: str) -> None:
    await execute("update bot_reminders set sent_at = now() where id = %s", (reminder_id,))


async def mark_failed(reminder_id: str, error: str) -> None:
    await execute(
        "update bot_reminders set attempts = attempts + 1, last_error = %s where id = %s",
        (error[:500], reminder_id),
    )
