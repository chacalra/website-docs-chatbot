import pytest
from conftest import ROOT, SITE
from fastapi.testclient import TestClient

from chatbot import ai, app
from chatbot.store import Store, hide_personal_data

KEY = "test-key-that-must-stay-secret"
PASSWORD = "a long password"


@pytest.fixture
def chat(settings):
    """chat(...) starts the chat. The values that are not in chatbot.toml go in capitals."""

    def start(ask=None, **changes):
        env = {k: v for k, v in changes.items() if k.isupper()}
        config = settings(**env)
        for k, v in changes.items():
            if not k.isupper():
                object.__setattr__(config, k, v)
        return TestClient(app.create(config, ask))

    return start


def ask(client, question="Can I cancel a class?", origin=SITE, **more):
    return client.post("/api/ask", json={"question": question, **more}, headers={"Origin": origin} if origin else {})


def test_works_without_any_key(chat):
    client = chat()
    reply = ask(client).json()
    assert reply["kind"] == "answer" and reply["sources"][0]["document"] == "class-guide.pdf"
    assert client.get("/api/settings").json()["demo"] is True


def test_the_key_never_reaches_the_browser(chat):
    def ask_ai(*_):
        raise ai.AiError("x")

    client = chat(ask_ai, AI_API_KEY=KEY, OWNER_PASSWORD=PASSWORD)
    pages = [client.get(p) for p in ("/api/settings", "/widget.js", "/health", "/openapi.json", "/docs")]
    pages += [ask(client), client.get("/owner", auth=("owner", PASSWORD))]
    assert pages[0].json()["demo"] is False
    for page in pages:
        assert KEY not in page.text and KEY not in str(page.headers)
        assert PASSWORD not in page.text


@pytest.mark.parametrize("origin", ["https://evil.example", "http://localhost:8112.evil.example", "null", "", None])
def test_only_the_allowed_websites(chat, origin):
    client = chat()
    response = ask(client, origin=origin)
    assert response.status_code == 403
    assert "access-control-allow-origin" not in response.headers


def test_allowed_website_passes_the_browser_check(chat):
    response = chat().options(
        "/api/ask",
        headers={
            "Origin": SITE,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.headers["access-control-allow-origin"] == SITE


def test_limit_for_each_visitor(chat):
    client = chat(per_visitor_per_hour=2)
    assert [ask(client).status_code for _ in range(3)] == [200, 200, 429]
    assert ask(client).json()["kind"] == "busy"


def test_limit_for_the_day_also_after_a_restart(chat):
    assert [ask(chat(per_day=2)).status_code for _ in range(3)] == [200, 200, 429]


def test_two_visitors_and_two_addresses_of_one_home(settings):
    config = settings()
    object.__setattr__(config, "per_visitor_per_hour", 1)
    server = app.create(config)
    asks = lambda address: ask(TestClient(server, client=(address, 1))).status_code
    assert [asks("1.1.1.1"), asks("1.1.1.1"), asks("1.1.1.2")] == [200, 429, 200]
    assert [asks("2001:db8::1"), asks("2001:db8::2"), asks("2001:db8:0:1::1")] == [200, 429, 200]
    assert [asks("::ffff:2.2.2.2"), asks("::ffff:2.2.2.3")] == [200, 200]


@pytest.mark.parametrize("question, status", [("", 400), ("   ", 400), ("x" * 301, 400), ("x" * 20_000, 413), (5, 400)])
def test_questions_that_are_not_accepted(chat, question, status):
    assert ask(chat(), question).status_code == status


def test_a_failure_of_the_ai_is_explained_without_details(chat):
    def fails(*_):
        raise ai.AiError("Claude said no: error 401")

    response = ask(chat(fails))
    assert response.status_code == 503 and response.json()["kind"] == "unavailable" and "401" not in response.text


def test_the_ai_gets_only_the_last_questions(chat):
    got = []

    def answers(question, passages, earlier):
        got.append(earlier)
        return ai.AiAnswer(found=False, answer="", quotes=[], other_words=[])

    ask(chat(answers), earlier=["one", "two", "x" * 5000])
    assert got == [["two", "x" * 300]]


# --- The owner's page


def test_no_password_no_page(chat):
    assert chat().get("/owner").status_code == 404


def test_the_owner_sees_the_questions_without_an_answer(chat):
    client = chat(OWNER_PASSWORD=PASSWORD)
    for question in ("Can I pay with bitcoin?", "can i pay with BITCOIN?", "<script>alert(1)</script> bitcoin"):
        assert ask(client, question).json()["kind"] == "unknown"
    ask(client, "Can I cancel a class?")
    page = client.get("/owner", auth=("owner", PASSWORD))
    assert "<td>Can I pay with bitcoin?</td><td>2</td>" in page.text
    assert "<script>" not in page.text and "&lt;script&gt;" in page.text
    assert "cancel a class" not in page.text


def test_wrong_passwords(chat):
    client = chat(OWNER_PASSWORD=PASSWORD)
    assert client.get("/owner").status_code == 401
    assert client.get("/owner", headers={"Authorization": "Basic ñ".encode()}).status_code == 401
    assert [client.get("/owner", auth=("owner", f"wrong {i}")).status_code for i in range(11)] == [401] * 10 + [429]
    assert client.get("/owner", auth=("owner", PASSWORD)).status_code == 429  # not even the right one, for an hour


# --- What is saved


def test_personal_data_is_not_saved(chat, settings):
    client = chat()
    ask(client, "My email is ana@example.com and my phone +1 (555) 010-9999, do you sell 12 candles?")
    ((question, _, _),) = Store(settings().database).unanswered()
    assert question == "My email is [email] and my phone [number], do you sell 12 candles?"
    raw = settings().database.read_bytes()
    assert b"ana@" not in raw and b"testclient" not in raw


def test_hide_personal_data():
    assert hide_personal_data("Order 12345678 for me@a.b") == "Order [number] for [email]"
    assert hide_personal_data("Open from 10 to 18 on 24 December?") == "Open from 10 to 18 on 24 December?"


# --- The chat window


def test_the_widget_never_writes_html():
    code = (ROOT / "chatbot/static/widget.js").read_text()
    for danger in ("innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "eval("):
        assert danger not in code
