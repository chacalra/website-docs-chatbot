import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

from chatbot import config

ROOT = Path(__file__).parent.parent
SITE = "http://localhost:8112"


@pytest.fixture
def settings(tmp_path):
    """Loads the demo configuration. settings(AI_API_KEY="...") changes the environment."""

    def load(**env):
        files = {
            "CONFIG_FILE": ROOT / "chatbot.toml",
            "DOCUMENTS": ROOT / "documents",
            "DATABASE": tmp_path / "test.db",
        }
        return config.load({**{k: str(v) for k, v in files.items()}, **env})

    return load


@pytest.fixture
def fake_ai():
    """A server that takes the place of Claude and OpenAI: it keeps the requests and gives the reply it is told."""

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            server.requests.append({"path": self.path, "headers": dict(self.headers), "body": body})
            data = json.dumps(server.reply).encode()
            self.send_response(server.status)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    server.requests, server.reply, server.status = [], {}, 200
    server.url = f"http://127.0.0.1:{server.server_port}"
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()
    server.server_close()
