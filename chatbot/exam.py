"""Asks every question in exam.toml and marks the answers, with or without AI."""

import tomllib
from collections import defaultdict
from pathlib import Path

from .ai import AiError, Ask
from .answers import Assistant
from .config import Config
from .documents import Passage

MARKS = {
    "right": "right",
    "missed": "said it doesn't know, but the answer was there",
    "wrong": "gave a wrong answer",
    "error": "the AI failed",
}


def run(config: Config, passages: list[Passage], ask: Ask | None, file: Path) -> int:
    questions = tomllib.loads(file.read_text("utf-8"))["question"]
    assistant = Assistant(config, passages, ask)
    totals = defaultdict(lambda: defaultdict(int))
    for q in questions:
        mark, seen = mark_one(assistant, q)
        totals[q["kind"]][mark] += 1
        totals["all"][mark] += 1
        print(f"{'ok' if mark == 'right' else mark.upper():<7} {q['kind']:<10} {q['ask']}")
        if mark != "right":
            print(f"{'':<18} > {seen}")
    print()
    for kind, marks in totals.items():
        detail = ", ".join(f"{n} {MARKS[m]}" for m, n in marks.items() if m != "right")
        print(f"{kind:<10} {marks['right']}/{sum(marks.values())}{'   (' + detail + ')' if detail else ''}")
    return 1 if totals["all"]["wrong"] or totals["all"]["error"] else 0


def mark_one(assistant: Assistant, q: dict) -> tuple[str, str]:
    try:
        reply = assistant.reply(q["ask"])
    except AiError as e:
        return "error", str(e)
    seen = " ".join([reply.text, *(f"{s.document}: {s.quote}" for s in reply.sources)])
    known = reply.kind == "answer"
    if "document" not in q:  # the right thing is to say "I don't know"
        return ("wrong" if known else "right"), seen
    if not known:
        return "missed", seen
    right_place = any(s.document == q["document"] for s in reply.sources)
    right_words = all(word.lower() in seen.lower() for word in q["says"])
    return ("right" if right_place and right_words else "wrong"), seen
