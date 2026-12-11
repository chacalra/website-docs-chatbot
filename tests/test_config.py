import pytest

from chatbot import config
from chatbot.config import ConfigError

GOOD = """
[business]
name = "X"
email = "a@b.example"
websites = ["https://a.example"]
"""


def load(tmp_path, text, **env):
    (tmp_path / "c.toml").write_text(text)
    return config.load({"CONFIG_FILE": str(tmp_path / "c.toml"), **env})


def test_the_minimum(tmp_path):
    c = load(tmp_path, GOOD)
    assert c.demo and c.provider == "claude" and c.per_day == 300


@pytest.mark.parametrize(
    "text, hint",
    [
        ("[business", "typing mistake"),
        (GOOD.replace('"X"', '""'), "name"),
        (GOOD.replace('email = "a@b.example"', ""), "email"),
        (GOOD.replace('email = "a@b.example"', 'page = "javascript:alert(1)"'), "https"),
        (GOOD.replace("https://a.example", "https://a.example/shop"), "nothing after"),
        (GOOD.replace("https://a.example", "*"), "websites"),
        (GOOD.replace('["https://a.example"]', "[]"), "website"),
        (GOOD + 'language = "xx"', "language"),
        (GOOD + '[chat]\ncolor = "red"', "color"),
        (GOOD + '[ai]\nprovider = "other"', "provider"),
        (GOOD + "[limits]\nquestions_per_day = 0", "questions_per_day"),
    ],
)
def test_mistakes_are_explained(tmp_path, text, hint):
    with pytest.raises(ConfigError, match=hint):
        load(tmp_path, text)


def test_secrets(tmp_path):
    with pytest.raises(ConfigError, match="12"):
        load(tmp_path, GOOD, OWNER_PASSWORD="short")
    c = load(tmp_path, GOOD, AI_API_KEY="very-secret", OWNER_PASSWORD="very long secret")
    assert "secret" not in repr(c) and not c.demo


def test_the_demo_configuration(settings):
    assert settings().name == "Copper Fern Pottery"


def test_signing_in_instead_of_a_key(tmp_path):
    assert not load(tmp_path, GOOD, AI_SIGN_IN="yes").demo
    assert load(tmp_path, GOOD, AI_SIGN_IN="").demo
    with pytest.raises(ConfigError, match="only works with Claude"):
        load(tmp_path, GOOD + '[ai]\nprovider = "openai"', AI_SIGN_IN="yes")
