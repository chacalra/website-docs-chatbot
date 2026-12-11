"""Reads the documents and cuts them into short passages that can be shown as a source."""

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import docx
from docx.table import Table
from pypdf import PdfReader

PASSAGE = 600  # characters, at most
TYPES = (".pdf", ".docx", ".md", ".txt")


@dataclass(frozen=True)
class Passage:
    document: str  # file name
    section: str  # the heading above the text, if there is one
    page: int | None  # only PDFs have pages
    text: str


def read_folder(folder: Path) -> tuple[list[Passage], list[str]]:
    """All the passages, and the problems found (files that could not be read)."""
    passages, problems = [], []
    for path in sorted(p for p in folder.rglob("*") if p.is_file() and not p.name.startswith(".")):
        name = path.relative_to(folder).as_posix()
        if path.suffix.lower() not in TYPES:
            problems.append(f"{name}: skipped, only {', '.join(TYPES)} can be read")
            continue
        try:
            found = list(read_file(path, name))
        except Exception as e:  # noqa: BLE001 - a damaged file must not stop the others
            problems.append(f"{name}: could not be read ({type(e).__name__})")
            continue
        if not found:
            problems.append(f"{name}: has no text. Is it a scan? Scanned pages need OCR first")
        passages += found
    return passages, problems


def read_file(path: Path, name: str):
    blocks = {".pdf": _pdf, ".docx": _word, ".md": _markdown, ".txt": _text}[path.suffix.lower()](path)
    section, page, text = "", None, ""
    for new_section, new_page, paragraph in blocks:
        for piece in _pieces(" ".join(paragraph.split())):
            same_place = (new_section, new_page) == (section, page)
            if text and same_place and len(text) + 1 + len(piece) <= PASSAGE:
                text += "\n" + piece
                continue
            if text:
                yield Passage(name, section, page, text)
            section, page, text = new_section, new_page, piece
    if text:
        yield Passage(name, section, page, text)


def _pieces(paragraph: str):
    """Cuts a long paragraph at the end of a sentence, or between words if it has to."""
    while len(paragraph) > PASSAGE:
        start = paragraph[:PASSAGE]
        end = max(start.rfind(mark) + 1 for mark in (". ", "? ", "! "))
        if end < PASSAGE // 4:
            end = start.rfind(" ")
        if end <= 0:
            end = PASSAGE
        yield paragraph[:end].strip()
        paragraph = paragraph[end:].strip()
    if paragraph:
        yield paragraph


# Each reader gives (section, page, paragraph), in order.


def _pdf(path: Path):
    for number, page in enumerate(PdfReader(path).pages, 1):
        # A PDF has lines, not paragraphs. A line shorter than the rest, without any stop,
        # after a finished sentence and before a new one, is taken as a heading.
        text = re.sub(
            "[ﬀ-ﬆ]", lambda m: unicodedata.normalize("NFKC", m[0]), page.extract_text() or ""
        )  # joined letters
        lines = [" ".join(line.split()) for line in text.splitlines() if line.strip()]
        short = min(60, 0.8 * max(map(len, lines), default=0))
        section, paragraph, finished = "", "", True
        for i, line in enumerate(lines):
            following = lines[i + 1] if i + 1 < len(lines) else ""
            is_heading = (
                finished and len(line) <= short and not re.search(r"[.!?] |[.,;:!?]$", line) and following[:1].isupper()
            )
            if is_heading:
                if paragraph:
                    yield section, number, paragraph
                section, paragraph = line, ""
            else:
                joined = (
                    paragraph[:-1] + line if paragraph.endswith("-") and line[0].islower() else f"{paragraph} {line}"
                )
                paragraph = joined.strip()
            finished = is_heading or line[-1] in ".!?"
        if paragraph:
            yield section, number, paragraph


def _word(path: Path):
    section = ""
    for block in docx.Document(path).iter_inner_content():
        if isinstance(block, Table):
            for row in block.rows:
                cells = list(dict.fromkeys(c.text.strip() for c in row.cells if c.text.strip()))
                if cells:
                    yield section, None, " · ".join(cells)
        elif block.style and block.style.name.startswith(("Heading", "Title")):
            section = block.text.strip() or section
        elif block.text.strip():
            yield section, None, block.text


def _markdown(path: Path):
    section = ""
    for block in re.split(r"\n\s*\n|\n(?=#)|(?<=\n)(?=[-*] )", path.read_text("utf-8-sig", errors="replace")):
        heading = re.match(r"#+\s*(.+)", block.strip())
        if heading:
            section, block = heading[1].strip(), block.strip()[heading.end() :]
        text = re.sub(r"[*_`]{1,3}(\S(?:.*?\S)?)[*_`]{1,3}", r"\1", block)  # bold, italics, code
        text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)  # links and images
        if re.search(r"\w", text):
            yield section, None, text


def _text(path: Path):
    section = ""
    for block in re.split(r"\n\s*\n", path.read_text("utf-8-sig", errors="replace")):
        lines = [line.strip() for line in block.strip().splitlines()]
        # A short line in capitals is a heading.
        if lines and lines[0].isupper() and len(lines[0]) <= 60:
            section = lines.pop(0).capitalize()
        if lines:
            yield section, None, "\n".join(lines)
