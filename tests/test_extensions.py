"""The fork's extension layer: a folder in extensions/ gives the studio a page and an API."""

from __future__ import annotations

import functools
import http.client
import json
import runpy
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "viewer"))
import extensions_api
import generate_api

API = '''
def get(output, route, query):
    if route == ["boom"]:
        raise RuntimeError("broken inside")
    return 200, {"output": str(output), "route": route, "query": query}

def post(output, route, query, length, read):
    return 200, {"body": read(length).decode()}
'''


@pytest.fixture
def root(tmp_path):
    for name, manifest, api in (("good-one", '{"label": "Good"}', API), ("broken", "{", None), ("page_only", '{"label": "Page"}', None),
                                ("Bad.Name", '{"label": "x"}', API)):
        folder = tmp_path / "extensions" / name
        folder.mkdir(parents=True)
        (folder / "extension.json").write_text(manifest, encoding="utf-8")
        if api:
            (folder / "api.py").write_text(api, encoding="utf-8")
    return tmp_path / "extensions"


def test_a_broken_manifest_is_named_and_the_others_still_load(root):
    status, answer = extensions_api.get(root.parent, [], {}, root)
    found = {e["id"]: e for e in answer["extensions"]}
    assert status == 200 and set(found) == {"good-one", "broken", "page_only"}
    assert found["good-one"] == {"id": "good-one", "label": "Good", "url": "/extensions/good-one/index.html"}
    assert "error" in found["broken"]


def test_requests_reach_the_extension_with_the_rest_of_the_path(root):
    status, answer = extensions_api.get(root.parent, ["good-one", "a", "b"], {"q": ["1"]}, root)
    assert (status, answer) == (200, {"output": str(root.parent), "route": ["a", "b"], "query": {"q": ["1"]}})
    assert extensions_api.post(root.parent, ["good-one"], {}, 2, lambda n: b"hi"[:n], root) == (200, {"body": "hi"})


def test_an_error_inside_an_extension_is_its_own(root):
    status, answer = extensions_api.get(root.parent, ["good-one", "boom"], {}, root)
    assert status == 500 and "broken inside" in answer["error"]


@pytest.mark.parametrize("name", ["missing", "page_only", "..", "../good-one", "Bad.Name"])
def test_only_a_real_extension_with_an_api_is_called(root, name):
    assert extensions_api.get(root.parent, [name], {}, root)[0] == 404


def test_the_studio_serves_the_shipped_extensions(tmp_path, monkeypatch):
    """Through the real handler: the page list, a page, and a forged POST that must not get in."""
    monkeypatch.setattr(generate_api, "OUTPUT_ROOT", tmp_path)
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(generate_api.Handler, directory=str(REPO)))
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def ask(method, path, headers=None, body=None):
        connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=10)
        connection.request(method, path, body=body, headers=headers or {})
        answer = connection.getresponse()
        return answer.status, answer.read()

    try:
        status, body = ask("GET", "/api/ext")
        shipped = json.loads(body)["extensions"]
        assert status == 200 and "fitting" in [e["id"] for e in shipped]
        for extension in shipped:
            assert "error" not in extension and ask("GET", extension["url"])[0] == 200
        assert ask("GET", "/api/ext/fitting")[0] == 200
        assert ask("POST", "/api/ext/fitting/outfit", {"Origin": "https://evil.test"}, b"{}")[0] == 403
        assert not (tmp_path / "fitting" / "outfits" / "x.json").exists()
    finally:
        server.shutdown()
        server.server_close()


def test_the_studio_page_loads_the_extension_tabs():
    assert 'src="./studio/extensions.js"' in (REPO / "viewer" / "studio.html").read_text(encoding="utf-8")


def test_the_fitting_rooms_own_check(capsys):
    runpy.run_path(str(REPO / "extensions" / "fitting" / "api.py"), run_name="__main__")
    assert capsys.readouterr().out.strip() == "ok"
