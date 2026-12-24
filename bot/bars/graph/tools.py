"""What Барс can actually do.

Every tool is read-only against the catalogue or writes only bot-owned state. Nothing
here can create or edit an event: the bot is a guide, not an editor. Changes to the
person's planner are only proposed; a button under the answer makes them. The one
exception is a prep plan, whose steps the person has agreed to in words.

Per-chat context (chat_id, whether the account is linked, the user's age) arrives
through the RunnableConfig rather than the model, so the model cannot act on behalf of
a different chat by making up an id.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Annotated, Any, Literal

from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from ..api_client import ApiError, api
from ..catalog import age_fits, bishkek_today, catalog, is_open, parse_date
from ..plans import create_plan, get_plan, link_tasks
from ..retrieval import age_mismatch_note, describe, find_by_title, search
from ..tasks import (
    TaskProblem,
    build_task,
    find_tasks,
    now_in_bishkek,
    render_agenda,
    save_draft,
)
from ..vocab import CATEGORIES, THEMES

logger = logging.getLogger(__name__)

# What to say when the catalogue genuinely has nothing, keyed by why. Being specific is
# the point: "ничего не найдено" is what let the bot claim an empty catalogue while
# holding two olympiads the user was simply too young for.
NO_RESULTS = {
    "empty_catalog": (
        "В каталоге сейчас нет ни одного открытого мероприятия — всё либо прошло, "
        "либо в архиве. Скажи об этом честно и предложи вернуться позже."
    ),
    "filters": (
        "Ничего не найдено по этим условиям. Стоит расширить поиск: убрать фильтр по "
        "дате, теме или цене."
    ),
}


# The planner takes this many at a time, and nobody follows a longer plan.
MAX_PLAN_STEPS = 20
MAX_TASKS_AT_ONCE = 10
NEEDS_LINK = "Аккаунт не привязан, планировщик недоступен. Предложи команду /link."


def _ctx(config: RunnableConfig) -> dict[str, Any]:
    return (config or {}).get("configurable", {})


class PlanStep(BaseModel):
    """One step of a prep plan. Typed rather than a free-form dict so Gemini gets a
    real schema and cannot invent extra fields."""

    title: str = Field(description="Что нужно сделать, коротко")
    detail: str | None = Field(default=None, description="Пояснение: как именно сделать шаг")
    due_date: str | None = Field(default=None, description="Срок шага, ISO YYYY-MM-DD")


@tool
async def search_events(
    query: str,
    config: RunnableConfig,
    category: str | None = None,
    themes: list[str] | None = None,
    age: int | None = None,
    price: str | None = None,
    level: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> str:
    """Найти мероприятия в каталоге Teenage Space.

    Args:
        query: свободное описание того, что ищет пользователь, его словами.
        category: одна из категорий каталога (volunteering, social, eduevent, contest,
            hackathon, olympiad, summer, internship, other). Не указывай, если пользователь не сузил тему.
        themes: темы каталога (volunteering, eco, business, it, ai, media, design, science, mun,
            speaking, exchange, summer, projects, innovation, social_startups, cybersecurity,
            essay, admission). Можно несколько близких сразу: для «IT» — it, ai, cybersecurity. Тема
            проставлена не у всех мероприятий, поэтому указывай её, только если она явно названа.
        age: возраст участника в годах.
        price: 'free' или 'paid'.
        level: 'local' или 'intl'.
        date_from: не раньше этой даты, ISO YYYY-MM-DD.
        date_to: не позже этой даты, ISO YYYY-MM-DD.
    """
    if category and category not in CATEGORIES:
        category = None
    if themes:
        themes = [t for t in themes if t in THEMES] or None
    if price not in (None, "free", "paid"):
        price = None
    if level not in (None, "local", "intl"):
        level = None
    if age is None:
        age = _ctx(config).get("age")

    result = await search(
        query,
        category=category,
        themes=themes,
        age=age,
        price=price,
        level=level,
        date_from=parse_date(date_from),
        date_to=parse_date(date_to),
        limit=5,
    )
    matched = list(result.matched)
    near_miss = list(result.near_miss)

    # Someone who typed an event's name gets that card even when a filter or the ranker
    # buried it. This is the "Fiolimp" -> "FinOlimp 2026" rescue.
    known = {event["id"] for event in [*matched, *near_miss]}
    for event in await find_by_title(query):
        if event["id"] in known or not is_open(event):
            continue
        known.add(event["id"])
        (matched if age_fits(event, age) else near_miss).insert(0, event)

    blocks: list[str] = []
    if matched:
        blocks.append("ПОДХОДЯЩИЕ:\n\n" + "\n\n---\n\n".join(describe(event) for event in matched))
    if near_miss:
        blocks.append(
            "НЕ ПО ВОЗРАСТУ — покажи их пользователю с пометкой, не скрывай и не говори,"
            " что ничего нет:\n\n"
            + "\n\n---\n\n".join(describe(e, age_mismatch_note(e, age)) for e in near_miss)
        )
    if not blocks:
        return NO_RESULTS.get(result.reason, NO_RESULTS["filters"])
    return "\n\n===\n\n".join(blocks)


@tool
async def get_event(event_id: str) -> str:
    """Показать полную карточку одного мероприятия по его id."""
    event = await catalog().get(event_id)
    if not event:
        # Deliberately offers no explanation. The old wording ("возможно, оно уже в
        # архиве") was a guess, and when the id was one the model had invented, that
        # guess came back to the user as a fact: a fabricated event with a fabricated
        # reason for being gone.
        return (
            f"Мероприятия с id {event_id} в каталоге нет. Не называй его пользователю и не "
            "объясняй, куда оно делось — найди реальные варианты через search_events."
        )
    if not is_open(event):
        return describe(event, "ЗАКРЫТО: мероприятие в архиве или его дата уже прошла. "
                        "Не предлагай его как доступное — скажи, что оно уже неактуально.")
    return describe(event)


def _plan_horizon(event: dict[str, Any]) -> date | None:
    """The last day a step can sensibly fall on: registration closes, or failing that,
    the event happens."""
    return parse_date(event.get("deadlineDate")) or parse_date(event.get("eventDate"))


def _clean_due_date(raw: str | None, today: date, horizon: date | None) -> str | None:
    """Keep a step's deadline inside the window the event actually allows.

    A plan written on 29 August once opened with "определиться до 31 августа" for an
    event whose registration ran to 12 September -- the model had confused two similarly
    named olympiads. A date in the past is dropped (the step stays, undated); a date past
    the event's own deadline is pulled back to it.
    """
    due = parse_date(raw)
    if due is None or due < today:
        return None
    if horizon and due > horizon:
        return horizon.isoformat()
    return due.isoformat()


@tool
async def save_plan(
    title: str,
    steps: list[PlanStep],
    event_id: str,
    config: RunnableConfig,
) -> str:
    """Сохранить план подготовки к мероприятию и включить напоминания.

    Вызывай ТОЛЬКО после того, как пользователь прямо согласился на план («да»,
    «давай», «составь»). Не вызывай в том же ходе, где ищешь мероприятия. Один план на
    чат: новый заменяет старый.

    Args:
        title: короткое название плана, например «Подготовка к хакатону DevFest».
        steps: шаги по порядку, каждый с title, detail и (если есть срок) due_date.
            Сроки не раньше сегодня и не позже дедлайна регистрации мероприятия.
        event_id: id мероприятия из каталога, к которому относится план. Обязателен.
    """
    chat_id = _ctx(config).get("chat_id")
    if not chat_id:
        return "Не удалось сохранить план: не определён чат."

    # A plan is always about one event. Requiring it is also the structural guard against
    # the failure seen in the transcripts, where save_plan fired mid-search-spray across
    # five unrelated queries the user had never agreed to a plan for.
    event = await catalog().get(event_id)
    if not event:
        return (
            f"Мероприятие {event_id} не найдено — план не сохранён. Сначала найди "
            "мероприятие через search_events и уточни у пользователя, к чему готовимся."
        )

    today = bishkek_today()
    horizon = _plan_horizon(event)

    # ToolNode hands over whatever the model produced: pydantic objects when the
    # schema validated, plain dicts when it came back as raw JSON.
    normalised = [s if isinstance(s, dict) else s.model_dump() for s in steps]
    clean_steps = [
        {
            "title": str(step.get("title") or "").strip(),
            "detail": str(step.get("detail") or "").strip(),
            "due_date": _clean_due_date(step.get("due_date"), today, horizon),
        }
        for step in normalised
        if str(step.get("title") or "").strip()
    ]
    if not clean_steps:
        return "План пустой — нужен хотя бы один шаг."

    clean_steps = clean_steps[:MAX_PLAN_STEPS]
    plan_id = await create_plan(chat_id, title=title, items=clean_steps, event=event)
    in_planner = await _steps_to_planner(chat_id, plan_id, clean_steps, event["id"])
    return (
        f"План «{title}» сохранён, шагов: {len(clean_steps)}. Напоминания о дедлайнах "
        "включены. Пользователь может открыть его командой /plan."
        + (" Шаги появились и в планировщике на сайте." if in_planner else "")
    )


async def _steps_to_planner(
    chat_id: int, plan_id: str, steps: list[dict[str, Any]], event_id: str
) -> bool:
    """The plan itself is saved by now, so a failure here costs only the copy on the site.
    No reminders on the tasks: the plan has its own."""
    tasks = [
        {
            "title": step["title"][:120],
            "notes": step["detail"][:2000],
            "day": step["due_date"],
            "startTime": None,
            "deadlineDay": None,
            "deadlineTime": None,
            "priority": 2,
            "repeat": "none",
            "weekdays": [],
            "repeatUntil": None,
            "subtasks": [],
            "reminders": [],
            "eventId": event_id,
        }
        for step in steps
    ]
    try:
        created = await api().create_tasks(chat_id, tasks)
        await link_tasks(plan_id, created["ids"])
    except Exception:
        logger.warning("Could not copy a plan to the planner", exc_info=True)
        return False
    return True


@tool
async def show_plan(config: RunnableConfig) -> str:
    """Показать текущий сохранённый план подготовки пользователя."""
    chat_id = _ctx(config).get("chat_id")
    plan = await get_plan(chat_id) if chat_id else None
    if not plan:
        return "У пользователя пока нет сохранённого плана."

    lines = [f"План: {plan['title']}"]
    for item in plan["items"]:
        mark = "выполнено" if item["done"] else "не выполнено"
        due = f", срок {item['due_date'].isoformat()}" if item.get("due_date") else ""
        lines.append(f"{item['step_no']}. {item['title']} ({mark}{due})")
    return "\n".join(lines)


class NewTask(BaseModel):
    """One task for the planner, as the person put it."""

    title: str = Field(description="Что сделать, коротко, без даты и слова «напомни»")
    day: str | None = Field(default=None, description="Когда делать, ISO YYYY-MM-DD")
    time: str | None = Field(default=None, description="Во сколько, ЧЧ:ММ. Только если названо")
    deadline_day: str | None = Field(
        default=None, description="Крайний срок («до пятницы», «сдать к 10-му»), ISO YYYY-MM-DD"
    )
    deadline_time: str | None = Field(default=None, description="Время крайнего срока, ЧЧ:ММ")
    priority: Literal["high", "medium", "low"] = Field(
        default="medium", description="high — только если пользователь сказал, что это важно или срочно"
    )
    repeat: Literal["none", "daily", "weekly", "monthly"] = "none"
    weekdays: list[int] = Field(
        default_factory=list, description="Дни недели для weekly: 1 — понедельник … 7 — воскресенье"
    )
    remind: bool = Field(default=False, description="true, если просят напомнить")
    remind_at: str | None = Field(
        default=None, description="Во сколько напомнить, ЧЧ:ММ, если это не время самого дела"
    )
    remind_minutes_before: int | None = Field(
        default=None, description="За сколько минут до time напомнить, если названо"
    )


@tool(response_format="content_and_artifact")
async def propose_tasks(
    tasks: list[NewTask], config: RunnableConfig
) -> tuple[str, dict[str, Any] | None]:
    """Предложить пользователю добавить задачи в его планировщик на сайте.

    Вызывай, когда просят о чём-то напомнить, записать дело, добавить задачу или дедлайн.
    Задача не создаётся сразу: пользователь увидит её под твоим ответом и подтвердит кнопкой.
    Если не ясно, что именно сделать, сначала спроси. Дату без уточнения не выдумывай.

    Args:
        tasks: задачи, все сразу одним вызовом.
    """
    ctx = _ctx(config)
    if not ctx.get("linked"):
        return NEEDS_LINK, None
    raw = [t if isinstance(t, dict) else t.model_dump() for t in tasks][:MAX_TASKS_AT_ONCE]
    if not raw:
        return "Ни одной задачи не передано.", None
    now = now_in_bishkek()
    try:
        payload = {"kind": "add", "tasks": [build_task(t, now) for t in raw]}
    except TaskProblem as problem:
        return f"Черновик не создан. {problem}", None
    draft_id = await save_draft(ctx["chat_id"], payload)
    return (
        "Черновик готов: под ответом пользователь увидит задачи и кнопку «Добавить». Ответь одной "
        "короткой фразой. Не перечисляй задачи и не говори, что они уже добавлены.",
        {"draft_id": draft_id, "payload": payload},
    )


@tool
async def show_tasks(config: RunnableConfig) -> str:
    """Показать задачи пользователя из планировщика на сайте: просроченные, на сегодня и на
    ближайшую неделю. Вызывай на вопросы вроде «что у меня сегодня», «какие дела», «мои задачи»."""
    ctx = _ctx(config)
    if not ctx.get("linked"):
        return NEEDS_LINK
    try:
        return render_agenda(await api().tasks(ctx["chat_id"]))
    except ApiError as error:
        logger.warning("show_tasks failed: %s", error)
        return "Планировщик сейчас недоступен, предложи попробовать позже."


@tool(response_format="content_and_artifact")
async def propose_done(
    task_ids: list[str], config: RunnableConfig
) -> tuple[str, dict[str, Any] | None]:
    """Предложить отметить задачи планировщика выполненными («я сдал эссе», «отметь тренировку»).

    Сначала узнай id через show_tasks. Отметка ставится, когда пользователь нажмёт кнопку.

    Args:
        task_ids: id задач из show_tasks, то, что стоит после «task:».
    """
    ctx = _ctx(config)
    if not ctx.get("linked"):
        return NEEDS_LINK, None
    try:
        items = find_tasks(await api().tasks(ctx["chat_id"]), task_ids[:MAX_TASKS_AT_ONCE])
    except ApiError as error:
        logger.warning("propose_done failed: %s", error)
        return "Планировщик сейчас недоступен, предложи попробовать позже.", None
    if not items:
        return "Таких невыполненных задач нет. Посмотри список через show_tasks.", None
    payload = {"kind": "done", "items": items}
    draft_id = await save_draft(ctx["chat_id"], payload)
    return (
        "Под ответом пользователь увидит задачи и кнопку «Да». Ответь одной короткой фразой и не "
        "говори, что они уже отмечены.",
        {"draft_id": draft_id, "payload": payload},
    )


@tool
async def toggle_favorite(event_id: str, config: RunnableConfig) -> str:
    """Добавить мероприятие в избранное пользователя на сайте (или убрать оттуда).

    Работает только для чатов с привязанным аккаунтом Teenage Space.
    """
    ctx = _ctx(config)
    if not ctx.get("linked"):
        return (
            "Аккаунт не привязан, избранное недоступно. Предложи пользователю команду "
            "/link, чтобы связать Telegram с профилем Teenage Space."
        )
    try:
        result = await api().toggle_favorite(ctx["chat_id"], event_id)
    except ApiError as error:
        logger.warning("toggle_favorite failed: %s", error)
        return "Не получилось изменить избранное, попробуйте позже."
    return "Добавлено в избранное." if result.get("favorited") else "Убрано из избранного."


@tool
async def link_hint(config: RunnableConfig) -> str:
    """Объяснить, как привязать аккаунт Teenage Space, и зачем это нужно."""
    if _ctx(config).get("linked"):
        return "Аккаунт уже привязан: доступны избранное и подбор по профилю."
    return (
        "Аккаунт не привязан. Привязка даёт избранное и подбор по возрасту из профиля. "
        "Скажи пользователю открыть Профиль на сайте Teenage Space, нажать «Привязать "
        "Telegram» и перейти по ссылке. Команда /link показывает ту же инструкцию."
    )


TOOLS: list[Annotated[Any, "langchain tool"]] = [
    search_events,
    get_event,
    save_plan,
    show_plan,
    propose_tasks,
    show_tasks,
    propose_done,
    toggle_favorite,
    link_hint,
]
