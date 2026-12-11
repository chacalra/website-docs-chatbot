"""Commands:

python -m chatbot              start the chat
python -m chatbot check        list the documents and what could be read from each one
python -m chatbot exam         ask all the questions in exam.toml and mark the answers
python -m chatbot unanswered   list the questions the chat could not answer
"""

import os
import sys
from collections import Counter
from pathlib import Path

from . import ai, config, documents


def main() -> int:
    command = sys.argv[1] if len(sys.argv) > 1 else "start"
    commands = {"start": start, "check": check, "exam": take_exam, "unanswered": unanswered}
    if command not in commands:
        print(__doc__)
        return 2
    try:
        return commands[command](config.load()) or 0
    except config.ConfigError as e:
        print(f"Configuration problem: {e}", file=sys.stderr)
        return 2


def start(settings: config.Config) -> None:
    import uvicorn

    from . import app

    # The log has no list of visits, so it doesn't keep the visitors' addresses.
    uvicorn.run(app.create(settings), host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", 8000)), access_log=False)


def check(settings: config.Config) -> int:
    passages, problems = documents.read_folder(settings.documents)
    for name, count in Counter(p.document for p in passages).items():
        letters = sum(len(p.text) for p in passages if p.document == name)
        print(f"  ok   {name}: {count} passages, {letters} characters")
    for problem in problems:
        print(f"  ??   {problem}")
    return 1 if problems or not passages else 0


def take_exam(settings: config.Config) -> int:
    from . import exam

    passages, _ = documents.read_folder(settings.documents)
    ask = None if settings.demo else ai.connect(settings)
    print(f"Exam {'in demo mode, no AI' if ask is None else 'with ' + settings.provider}\n")
    return exam.run(settings, passages, ask, Path(os.environ.get("EXAM_FILE", "exam.toml")))


def unanswered(settings: config.Config) -> None:
    from .store import Store

    rows = Store(settings.database).unanswered()
    for question, times, day in rows:
        print(f"{times:>4} × {question}   (last: {day})")
    if not rows:
        print("Nothing yet.")


if __name__ == "__main__":
    sys.exit(main())
