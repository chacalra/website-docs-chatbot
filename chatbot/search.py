"""Finds the passages that talk about a question."""

import math
import re
import threading
import unicodedata

import snowballstemmer

from .config import Config
from .documents import Passage


class Library:
    """All the passages, with the root of every word in them: "classes" also finds "class"."""

    def __init__(self, config: Config, passages: list[Passage]):
        self.passages = passages
        self._ignored = config.ignored_words
        self._stemmer = snowballstemmer.stemmer(config.stemmer)
        self._lock = threading.Lock()
        self._meanings: dict[str, frozenset[str]] = {}
        for group in config.same_meaning:
            roots = self._all_roots(" ".join(group))
            self._meanings.update((root, roots) for root in roots)
        self._headings = [self._all_roots(p.section) for p in passages]
        self._words = [self._all_roots(f"{p.document.rsplit('.', 1)[0]} {p.section} {p.text}") for p in passages]

    def search(self, question: str, count: int) -> list[tuple[Passage, float]]:
        """The best passages. With each one, how much of the question it covers, from 0 to 1.

        A rare word counts more than a common one, and a word that is in no document
        counts the most: a question about something else gets a low number.
        """
        asked = [(roots, self._weight(roots)) for roots in self._question(question)]
        total = sum(weight for _, weight in asked)

        def coverage(words: frozenset[str]) -> float:
            return sum(weight for roots, weight in asked if roots & words) / total

        if not asked:
            return []
        found = []
        for passage, words, heading in zip(self.passages, self._words, self._headings):
            if covered := coverage(words):
                # With the same coverage, the one with the best heading, and then the shortest.
                found.append(((covered, coverage(heading), -len(words)), passage))
        found.sort(key=lambda x: x[0], reverse=True)
        return [(passage, order[0]) for order, passage in found[:count]]

    def _question(self, question: str) -> set[frozenset[str]]:
        groups = set()
        for word in _split(question):
            if word not in self._ignored and _plain(word) not in self._ignored:
                roots = self._roots(word)
                groups.add(roots.union(*(self._meanings.get(root, ()) for root in roots)))
        return groups

    def _roots(self, word: str) -> frozenset[str]:
        """The root of a word, also as people type it without accents."""
        with self._lock:
            roots = self._stemmer.stemWords([word, _plain(word)])
        return frozenset(_plain(root) for root in roots)

    def _all_roots(self, text: str) -> frozenset[str]:
        return frozenset().union(*(self._roots(word) for word in _split(text)))

    def _weight(self, roots: frozenset[str]) -> float:
        having = sum(1 for words in self._words if words & roots)
        return math.log(1 + (len(self._words) - having + 0.5) / (having + 0.5))


def _split(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())


def _plain(word: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", word) if not unicodedata.combining(c))
