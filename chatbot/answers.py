"""Turns a question into an answer with its source, or into "I don't know"."""

import re
from dataclasses import dataclass, field
from typing import Literal

from .ai import AiAnswer, Ask
from .config import Config
from .documents import Passage
from .search import Library

# Demo mode answers when a passage covers at least this much of the question.
ENOUGH = 0.5
# With AI: up to this many passages, the AI reads them all. With more, only the best ones found.
READ_ALL = 60
READ_FOUND = 15


@dataclass(frozen=True)
class Source:
    document: str
    section: str
    page: int | None
    quote: str  # word for word, as it is in the document


@dataclass(frozen=True)
class Reply:
    kind: Literal["answer", "unknown", "greeting"]
    text: str
    sources: list[Source] = field(default_factory=list)


class Assistant:
    def __init__(self, config: Config, passages: list[Passage], ask: Ask | None):
        self._config = config
        self._library = Library(config, passages)
        self._ask = ask
        self._unknown = Reply("unknown", config.texts["unknown"])

    def reply(self, question: str, earlier: list[str] = ()) -> Reply:
        if _letters(question) in self._config.greetings:
            return Reply("greeting", self._config.greeting)
        return self._with_ai(question, list(earlier)) if self._ask else self._demo(question)

    def _demo(self, question: str) -> Reply:
        found = self._library.search(question, 1)
        if not found or found[0][1] < ENOUGH:
            return self._unknown
        passage = found[0][0]
        return Reply("answer", passage.text, [_source(passage, "")])

    def _with_ai(self, question: str, earlier: list[str]) -> Reply:
        passages = self._library.passages
        read_all = len(passages) <= READ_ALL
        if not read_all:
            passages = self._find(" ".join([question, *earlier]))
        answer = self._ask(question, passages, earlier)
        if not answer.found and answer.other_words and not read_all:
            # The document may say it in other words: "dogs", when the visitor asked about a "puppy".
            passages = self._find(" ".join(answer.other_words))
            if passages:
                answer = self._ask(question, passages, earlier)
        sources = _checked(answer, passages)
        return Reply("answer", answer.answer.strip(), sources) if sources else self._unknown

    def _find(self, words: str) -> list[Passage]:
        return [passage for passage, _ in self._library.search(words, READ_FOUND)]


def _checked(answer: AiAnswer, passages: list[Passage]) -> list[Source]:
    """The sources of an answer, or none if it can't be trusted.

    The AI has to prove its answer: every quote must be in the document, word for
    word, and every number in the answer must be in the passages it quotes.
    """
    if not answer.found or not answer.answer.strip() or not answer.quotes:
        return []
    quoted = []
    for quote in answer.quotes:
        if not 1 <= quote.passage <= len(passages):
            return []
        passage = passages[quote.passage - 1]
        words = _letters(quote.text)
        if len(words) < 8 or f" {words} " not in f" {_letters(passage.text)} ":
            return []
        quoted.append((passage, quote.text))
    evidence = set().union(*(_numbers(f"{p.section} {p.text}") for p, _ in quoted))
    if not _numbers(answer.answer) <= evidence:
        return []
    return [_source(passage, text) for passage, text in quoted]


def _source(passage: Passage, quote: str) -> Source:
    return Source(passage.document, passage.section, passage.page, " ".join(quote.split()))


def _letters(text: str) -> str:
    """Only the words, so that a different space, comma or capital letter doesn't matter."""
    return " ".join(re.findall(r"\w+", text.lower()))


def _numbers(text: str) -> set[str]:
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)  # 1,000 and 1000 are the same
    return {n.lstrip("0") for n in re.findall(r"\d+", text)} - {""}
