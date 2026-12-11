FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.11.7 /uv /bin/
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 PATH=/app/.venv/bin:$PATH \
    HOST=0.0.0.0 CONFIG_FILE=/business/chatbot.toml EXAM_FILE=/business/exam.toml \
    DOCUMENTS=/business/documents DATABASE=/data/chatbot.db
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY chatbot chatbot
COPY demo-site demo-site

# Not root, and it can only write in /data.
RUN useradd --uid 10001 chatbot && mkdir /data && chown chatbot /data
USER chatbot
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=10s --start-period=20s CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health')"
CMD ["python", "-m", "chatbot"]
