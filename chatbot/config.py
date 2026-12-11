"""Reads chatbot.toml (the business) and the environment (the secrets)."""

import os
import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

LANGUAGES = Path(__file__).parent / "languages"
PROVIDERS = ("claude", "openai")


class ConfigError(Exception):
    """Something in the configuration is wrong. The message says what."""


@dataclass(frozen=True)
class Config:
    name: str
    language: str
    websites: list[str]
    contact: list[dict]  # [{"text": "hello@…", "link": "mailto:hello@…"}]
    color: str
    greeting: str
    suggestions: list[str]
    texts: dict[str, str]
    stemmer: str
    ignored_words: set[str]
    greetings: set[str]
    same_meaning: list[list[str]]
    provider: str
    model: str
    per_visitor_per_hour: int
    per_day: int
    question_length: int
    documents: Path
    database: Path
    ai_key: str = field(default="", repr=False)
    ai_sign_in: bool = False  # on this computer, use the Claude sign-in of `ant auth login` instead of a key
    owner_password: str = field(default="", repr=False)

    @property
    def demo(self) -> bool:
        return not (self.ai_key or self.ai_sign_in)


def load(env=os.environ) -> Config:
    path = Path(env.get("CONFIG_FILE", "chatbot.toml"))
    try:
        data = tomllib.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        raise ConfigError(f"{path} does not exist")
    except tomllib.TOMLDecodeError as e:
        raise ConfigError(f"{path} has a typing mistake: {e}")

    business, chat, ai, limits = (data.get(k, {}) for k in ("business", "chat", "ai", "limits"))
    if not business.get("name"):
        raise ConfigError("[business] needs a name")

    language = business.get("language", "en")
    available = sorted(p.stem for p in LANGUAGES.glob("*.toml"))
    if language not in available:
        raise ConfigError(f"language must be one of: {', '.join(available)}")
    words = tomllib.loads((LANGUAGES / f"{language}.toml").read_text("utf-8"))

    contact = []
    if business.get("email"):
        contact.append({"text": business["email"], "link": f"mailto:{business['email']}"})
    if business.get("phone"):
        contact.append({"text": business["phone"], "link": "tel:" + re.sub(r"[^\d+]", "", business["phone"])})
    if business.get("page"):
        if not business["page"].startswith(("https://", "http://")):
            raise ConfigError("the contact page must start with https://")
        contact.append({"text": words["texts"]["contact_page"], "link": business["page"]})
    if not contact:
        raise ConfigError("[business] needs an email, a phone or a page, for the questions the chat can't answer")

    websites = business.get("websites", [])
    for site in websites:
        if not re.fullmatch(r"https?://[^/\s*]+", site):
            raise ConfigError(f"websites: write {site!r} like https://www.yourbusiness.com, with nothing after it")
    if not websites:
        raise ConfigError("[business] needs at least one website")

    color = chat.get("color", "#B84A2B")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        raise ConfigError("the color must look like #B84A2B")

    provider = ai.get("provider", "claude")
    if provider not in PROVIDERS:
        raise ConfigError(f"[ai] provider must be one of: {', '.join(PROVIDERS)}")

    sign_in = env.get("AI_SIGN_IN", "").strip().lower() in ("1", "yes", "true")
    if sign_in and provider != "claude":
        raise ConfigError("AI_SIGN_IN only works with Claude: for OpenAI, use AI_API_KEY")

    def limit(name: str, default: int) -> int:
        value = limits.get(name, default)
        if not isinstance(value, int) or value < 1:
            raise ConfigError(f"[limits] {name} must be a whole number above zero")
        return value

    password = env.get("OWNER_PASSWORD", "").strip()
    if password and len(password) < 12:
        raise ConfigError("OWNER_PASSWORD needs at least 12 characters")

    return Config(
        name=business["name"],
        language=language,
        websites=websites,
        contact=contact,
        color=color,
        greeting=chat.get("greeting", business["name"]),
        suggestions=chat.get("suggestions", [])[:4],
        texts={**words["texts"], **chat.get("texts", {})},
        stemmer=words["stemmer"],
        ignored_words=set(words["search"]["ignore"].split()),
        greetings=set(words["search"]["greetings"]),
        same_meaning=data.get("search", {}).get("same_meaning", []),
        provider=provider,
        model=ai.get("model", ""),
        per_visitor_per_hour=limit("questions_per_visitor_per_hour", 20),
        per_day=limit("questions_per_day", 300),
        question_length=limit("question_length", 300),
        documents=Path(env.get("DOCUMENTS", "documents")),
        database=Path(env.get("DATABASE", "chatbot.db")),
        ai_key=env.get("AI_API_KEY", "").strip(),
        ai_sign_in=sign_in,
        owner_password=password,
    )
