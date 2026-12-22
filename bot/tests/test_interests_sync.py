"""The interest vocabulary is written out in three services that deploy separately.

A key missing from one of them fails quietly -- an interest nobody can match, or a raw
key shown to a user -- so CI compares the lists here.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from bars.graph.tools import search_events
from bars.vocab import THEMES

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend/src/common/interests.ts"
FRONTEND = ROOT / "frontend/src/data/constants.ts"

pytestmark = pytest.mark.skipif(
    not (BACKEND.exists() and FRONTEND.exists()), reason="needs the whole repository"
)


def _block(path: Path, start: str, end: str) -> str:
    return path.read_text(encoding="utf-8").split(start, 1)[1].split(end, 1)[0]


def test_backend_keys_match():
    keys = re.findall(r"'(\w+)'", _block(BACKEND, "INTEREST_KEYS = [", "]"))
    assert keys == list(THEMES)


def test_frontend_keys_and_labels_match():
    block = _block(FRONTEND, "INTERESTS: CategoryDef[] = [", "];")
    assert dict(re.findall(r"key: '(\w+)', label: '([^']+)'", block)) == THEMES


def test_filter_chips_only_use_known_themes():
    block = _block(FRONTEND, "THEME_FILTERS", "\n];")
    groups = re.findall(r"themes: \[([^\]]*)\]", block)
    used = {key for group in groups for key in re.findall(r"'(\w+)'", group)}
    assert used and used <= set(THEMES)


def test_the_search_tool_offers_every_theme():
    assert all(key in search_events.description for key in THEMES)
