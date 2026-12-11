"""The web server: the chat for the visitors and a page for the owner."""

import base64
import html
import ipaddress
import logging
import secrets
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from dataclasses import asdict
from pathlib import Path
from string import Template

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.security.utils import get_authorization_scheme_param
from pydantic import BaseModel, ConfigDict, ValidationError

from . import ai, documents
from .answers import Assistant
from .config import Config
from .store import Store

log = logging.getLogger("uvicorn.error")
STATIC = Path(__file__).parent / "static"
BODY = 8_000  # bytes: far more than the longest question
EARLIER = 2  # previous questions the AI gets, to understand "and on Sundays?"


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str
    earlier: list[str] = []


class HourlyLimit:
    """So many times an hour for each address. In memory only: nothing is saved about visitors."""

    def __init__(self, times: int):
        self._times = times
        self._seen: dict[str, deque[float]] = defaultdict(deque)

    def reached(self, address: str) -> bool:
        hour_ago = time.monotonic() - 3600
        if len(self._seen) > 10_000:
            self._seen = defaultdict(deque, {a: s for a, s in self._seen.items() if s and s[-1] > hour_ago})
        seen = self._seen[address]
        while seen and seen[0] <= hour_ago:
            seen.popleft()
        return len(seen) >= self._times

    def take_one(self, address: str) -> bool:
        if self.reached(address):
            return False
        self._seen[address].append(time.monotonic())
        return True


def create(config: Config, ask: ai.Ask | None = None) -> FastAPI:
    if ask is None and not config.demo:
        ask = ai.connect(config)
    demo = ask is None

    passages, problems = documents.read_folder(config.documents)
    assistant = Assistant(config, passages, ask)
    store = Store(config.database)
    visitors = HourlyLimit(config.per_visitor_per_hour)
    wrong_passwords = HourlyLimit(10)

    @asynccontextmanager
    async def lifespan(_):
        for problem in problems:
            log.warning("Document problem: %s", problem)
        names = {p.document for p in passages}
        log.info("%d documents read. %s", len(names), "Demo mode, no AI" if demo else f"AI: {config.provider}")
        yield

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(
        CORSMiddleware, allow_origins=config.websites, allow_methods=["GET", "POST"], allow_headers=["Content-Type"]
    )

    @app.get("/health")
    def health():
        return {"ok": True}

    @app.get("/widget.js")
    def widget():
        return FileResponse(
            STATIC / "widget.js", media_type="text/javascript", headers={"Cache-Control": "max-age=300"}
        )

    @app.get("/api/settings")
    def settings():
        """What the chat window needs to draw itself. Nothing here is secret."""
        return {
            "name": config.name,
            "language": config.language,
            "color": config.color,
            "greeting": config.greeting,
            "suggestions": config.suggestions,
            "contact": config.contact,
            "texts": config.texts,
            "question_length": config.question_length,
            "demo": demo,
        }

    @app.post("/api/ask")
    async def answer(request: Request):
        # Browsers always say which website they are on. The limits below cover whoever lies.
        if request.headers.get("origin") not in config.websites:
            raise HTTPException(403, "This website is not allowed to use the chat")
        data = await _read(request, config.question_length)

        if not visitors.take_one(_address(request)) or not store.take_one(config.per_day):
            return JSONResponse({"kind": "busy", "text": config.texts["busy"], "sources": []}, 429)

        earlier = [q[: config.question_length] for q in data.earlier[-EARLIER:]]
        try:
            reply = await run_in_threadpool(assistant.reply, data.question, earlier)
        except ai.AiError as e:
            log.error("The AI could not answer: %s", e)
            return JSONResponse({"kind": "unavailable", "text": config.texts["unavailable"], "sources": []}, 503)
        if reply.kind == "unknown":
            store.add_unanswered(data.question)
        return asdict(reply)

    @app.get("/owner", response_class=HTMLResponse)
    def owner(request: Request):
        if not config.owner_password:
            raise HTTPException(404)
        _check_password(request, config.owner_password, wrong_passwords)
        rows = "".join(
            f"<tr><td>{html.escape(question)}</td><td>{times}</td><td>{day}</td></tr>"
            for question, times, day in store.unanswered()
        )
        notes = "".join(f"<li>{html.escape(p)}</li>" for p in problems)
        page = Template((STATIC / "owner.html").read_text("utf-8")).substitute(
            name=html.escape(config.name),
            color=config.color,
            mode="Demo mode, no AI" if demo else "AI on",
            today=f"{store.used_today()} of {config.per_day}",
            documents=len({p.document for p in passages}),
            rows=rows or '<tr><td colspan="3">Nothing yet.</td></tr>',
            problems=f"<h2>Documents with problems</h2><ul>{notes}</ul>" if notes else "",
        )
        return HTMLResponse(
            page,
            headers={
                "Cache-Control": "no-store",
                "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
            },
        )

    return app


async def _read(request: Request, longest: int) -> Question:
    """Reads the question without letting anybody send something huge."""
    body = b""
    async for chunk in request.stream():
        body += chunk
        if len(body) > BODY:
            raise HTTPException(413, "Too long")
    try:
        data = Question.model_validate_json(body)
    except ValidationError:
        raise HTTPException(400, "Not a valid question")
    data.question = " ".join(data.question.split())
    if not 0 < len(data.question) <= longest:
        raise HTTPException(400, f"A question has 1 to {longest} characters")
    return data


def _address(request: Request) -> str:
    """Who is asking. In IPv6 each home has a whole block of addresses, so the block counts as one."""
    try:
        address = ipaddress.ip_address(request.client.host)
    except (AttributeError, ValueError):
        return "unknown"
    if address.version == 6:
        return str(address.ipv4_mapped or ipaddress.ip_network((address, 64), strict=False))
    return str(address)


def _check_password(request: Request, password: str, wrong: HourlyLimit) -> None:
    address = _address(request)
    if wrong.reached(address):
        raise HTTPException(429, "Too many attempts. Try again in an hour.")
    scheme, value = get_authorization_scheme_param(request.headers.get("authorization"))
    try:
        given = base64.b64decode(value).decode().partition(":")[2] if scheme.lower() == "basic" else ""
    except ValueError:
        given = ""
    if secrets.compare_digest(given.encode(), password.encode()):
        return
    if given:
        wrong.take_one(address)
    raise HTTPException(401, "Password needed", {"WWW-Authenticate": 'Basic realm="Owner"'})
