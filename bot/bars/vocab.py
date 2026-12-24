"""Category and theme vocabularies, mirrored from frontend/src/data/constants.ts.

Kept in sync by hand: they are short, they change rarely, and the alternative
(another API round-trip on every prompt build) buys nothing. The model must pick
keys from these lists — it must never invent a category the catalogue has no
filter for.
"""

from __future__ import annotations

CATEGORIES: dict[str, str] = {
    "volunteering": "Волонтёрство",
    "social": "Социальные проекты",
    "eduevent": "Образовательные мероприятия",
    "contest": "Конкурсы",
    "hackathon": "Хакатоны",
    "olympiad": "Олимпиады",
    "summer": "Летние программы",
    "internship": "Стажировки",
    "other": "Другое",
}

# The same keys serve as event themes and as user interests; tests/test_interests_sync.py
# holds this list, the backend's and the frontend's together.
THEMES: dict[str, str] = {
    "volunteering": "Волонтёрство и благотворительность",
    "eco": "Экология и защита природы",
    "business": "Предпринимательство и бизнес",
    "it": "IT и программирование",
    "ai": "Искусственный интеллект",
    "media": "Медиа и SMM",
    "design": "Дизайн и творчество",
    "science": "Наука и исследования",
    "mun": "Международные отношения и Модель ООН",
    "speaking": "Публичные выступления и ораторское мастерство",
    "exchange": "Международные обмены",
    "summer": "Летние программы",
    "projects": "Проектная деятельность",
    "innovation": "Инновации и технологии",
    "social_startups": "Стартапы и социальное предпринимательство",
    "cybersecurity": "Кибербезопасность",
    "essay": "Эссе и писательское мастерство",
    "admission": "Поступление за границу",
}

MONTHS_GENITIVE = [
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
]


def category_label(key: str | None) -> str:
    return CATEGORIES.get(key or "", key or "")


def theme_labels(keys: list[str] | None) -> str:
    return ", ".join(THEMES.get(k, k) for k in (keys or []))
