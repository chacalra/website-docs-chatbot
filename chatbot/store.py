"""What is kept on disk: how many questions there were today, and the ones without an answer.

Nothing about the visitor is saved: no address, no name, no time of day.
"""

import re
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

KEEP_DAYS = 90
KEEP_QUESTIONS = 500


class Store:
    def __init__(self, path: Path):
        self._path = path
        with self._open() as db:
            db.execute("CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, questions INTEGER NOT NULL)")
            db.execute(
                "CREATE TABLE IF NOT EXISTS unanswered"
                " (question TEXT PRIMARY KEY COLLATE NOCASE, times INTEGER NOT NULL, last_day TEXT NOT NULL)"
            )

    def take_one(self, per_day: int) -> bool:
        """Counts one question, unless today's limit has been reached."""
        with self._open() as db:
            changed = db.execute(
                "INSERT INTO usage VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET questions = questions + 1"
                " WHERE questions < ?",
                (_today(), per_day),
            )
            return changed.rowcount == 1

    def used_today(self) -> int:
        with self._open() as db:
            row = db.execute("SELECT questions FROM usage WHERE day = ?", (_today(),)).fetchone()
            return row[0] if row else 0

    def add_unanswered(self, question: str) -> None:
        with self._open() as db:
            db.execute(
                "INSERT INTO unanswered VALUES (?, 1, ?)"
                " ON CONFLICT (question) DO UPDATE SET times = times + 1, last_day = excluded.last_day",
                (hide_personal_data(question), _today()),
            )
            db.execute("DELETE FROM unanswered WHERE last_day < ?", (_today(-KEEP_DAYS),))
            db.execute(
                "DELETE FROM unanswered WHERE question NOT IN"
                " (SELECT question FROM unanswered ORDER BY last_day DESC, times DESC LIMIT ?)",
                (KEEP_QUESTIONS,),
            )

    def unanswered(self) -> list[tuple[str, int, str]]:
        """(question, how many times, last day), the most asked first."""
        with self._open() as db:
            return db.execute("SELECT * FROM unanswered ORDER BY times DESC, last_day DESC").fetchall()

    def _open(self):
        db = sqlite3.connect(self._path, timeout=10)
        return _Session(db)


class _Session(closing):
    """Saves the changes and closes."""

    def __exit__(self, kind, *rest):
        if kind is None:
            self.thing.commit()
        super().__exit__(kind, *rest)


def hide_personal_data(text: str) -> str:
    """Emails and long numbers (phones, cards, orders) are hidden. Names can't be detected."""
    text = re.sub(r"\S+@\S+", "[email]", text)
    return re.sub(r"\+?\d(?:[\s().-]*\d){6,}", "[number]", text)


def _today(days: int = 0) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).date().isoformat()
