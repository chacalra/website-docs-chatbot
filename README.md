# Website chat that answers from your documents

A chat window for any website. Visitors ask, and it answers with what the
business's own documents say: PDF, Word, Markdown or plain text.

- **Every answer shows its source**: the document, the section and the page.
- **When it doesn't find the answer, it says so** and gives the business's
  contact details.
- The owner gets a list of the questions it could not answer.
- Added to a website with one line, no plugins:
  `<script src="https://your-chat-address/widget.js" defer></script>`

## Try it

You need [Docker](https://docs.docker.com/get-docker/). No keys, no accounts.

```
docker compose up --build
```

Open http://localhost:8112, the website of a pottery studio that doesn't exist, and
ask something. This is **demo mode, without AI**: the chat finds the paragraph that
best matches the question and shows it word for word.

## Turn the AI on

With AI it understands questions asked in other words and writes a short answer.
You need your own key from [Claude](https://platform.claude.com) or
[OpenAI](https://platform.openai.com), which you pay for directly. Set a monthly
limit there first.

1. `./set-key.sh` asks for the key without showing it and saves it in `.env`.
2. Choose `claude` or `openai` in [chatbot.toml](chatbot.toml).
3. `docker compose up -d`

The key stays on your server: the browser never receives it. Visitors' questions
and the relevant passages are sent to the AI you choose. Each question uses it once,
or twice when the first search finds nothing.

## Make it yours

1. Put your documents in [documents/](documents).
2. Edit [chatbot.toml](chatbot.toml): name, color, greeting, language, contact,
   limits and the websites that may use the chat.
3. `docker compose restart`

`docker compose exec chatbot python -m chatbot check` lists what could be read
from each document. Scanned pages have no text and can't be read.

## Put it online

On a server with Docker and a web address pointing to it:

1. `cp .env.example .env`, then write your `DOMAIN` and an `OWNER_PASSWORD`.
2. `docker compose -f compose.production.yaml up --build -d`
   (the HTTPS certificate is automatic)
3. Add the line above to your website, and your website to `chatbot.toml`.

The owner's page is at `https://your-chat-address/owner`, user `owner`.

## Does it answer well?

[exam.toml](exam.toml) has 25 questions with their right answers: direct ones,
reworded ones, traps and some that have nothing to do with the business.

```
docker compose exec chatbot python -m chatbot exam
```

In demo mode it gets 16 of 25. It misses 9, all of them by saying "I don't know"
when the answer was there in other words, and gives no wrong answers. That is what
the AI is for.

With Claude (`claude-haiku-5-5`, December 2026) it gets 24 of 25, three times out of
three, with no wrong answers: the one it misses, it says "I don't know". Your
documents and your questions are different, so write your own exam. The connection
to OpenAI has only been tested against a simulated server.

On your own computer you can take it without a key, with
[uv](https://docs.astral.sh/uv/) and the `ant auth login` sign-in of the
[Claude CLI](https://github.com/anthropics/anthropic-cli):

```
AI_SIGN_IN=yes uv run python -m chatbot exam
```

## How it avoids making things up

With AI, the program doesn't trust the answer until it is proven:

- Each answer must come with quotes, and each quote must be in the document, word
  for word.
- Every number in the answer (prices, hours, days) must be in the passage it quotes.

If not, the visitor gets "I don't know". This catches most inventions, not all of
them: the AI can still misread a real paragraph, which is why the source is shown.

## How it is built

Python (FastAPI) and SQLite, in one container. The chat window is plain JavaScript.

| File | What it does |
|---|---|
| `documents.py` | Reads the documents and cuts them into passages |
| `search.py` | Finds the passages that talk about a question |
| `ai.py` | Asks Claude or OpenAI |
| `answers.py` | Checks the answer and adds its source, or says "I don't know" |
| `store.py` | Saves the daily count and the unanswered questions, nothing about visitors |
| `app.py` | The web server, with the limits |
| `static/widget.js` | The chat window |

Run the tests with `uv run pytest`.

The [video](video/demo.mp4) is recorded from the real chat with one command:
`cd video && pnpm install && pnpm make demo` (or `pnpm make ai`, with a key). It
stops if an answer is not the one expected in [script.json](video/script.json).
It needs Node, pnpm, ffmpeg, poppler, the Fira Sans font and
`pnpm exec playwright-core install chromium`.

[Copper Fern Pottery](website) is an invented business. Photos and fonts:
[credits](website/CREDITS.md).
