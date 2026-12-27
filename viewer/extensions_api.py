"""Local extensions: a folder in `extensions/` adds its own page and API to the studio.

Only three lines elsewhere know about them (two routes in generate_api.py, one script tag in
studio.html), so pulling a new upstream version rarely conflicts. See extensions/README.md.
"""

from __future__ import annotations

import functools
import importlib.util
import json
import re
import sys
import traceback
from collections.abc import Callable
from pathlib import Path
from types import ModuleType
from typing import Any

ROOT = Path(__file__).resolve().parents[1] / "extensions"
NAME = re.compile(r"[a-z0-9][a-z0-9_-]{0,40}")
Answer = tuple[int, dict[str, Any]]


def listing(root: Path = ROOT) -> list[dict[str, str]]:
    """Every extension with a page: what the studio's top bar links to. A broken one is named, not fatal."""
    found = []
    for manifest in sorted(root.glob("*/extension.json")):
        name = manifest.parent.name
        if not NAME.fullmatch(name):
            continue
        try:
            label = json.loads(manifest.read_text(encoding="utf-8"))["label"]
            if not isinstance(label, str) or not label.strip():
                raise ValueError("label must be text")
        except (OSError, ValueError, KeyError, TypeError) as exc:
            found.append({"id": name, "error": f"extension.json: {exc!r}"})
            continue
        found.append({"id": name, "label": label.strip(), "url": f"/extensions/{name}/index.html"})
    return found


@functools.cache
def _load(file: Path) -> ModuleType:
    # ponytail: loaded once, so an edited api.py needs a studio restart, like the rest of viewer/
    spec = importlib.util.spec_from_file_location(f"studio_extension_{file.parent.name.replace('-', '_')}", file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _call(name: str, function: str, root: Path, *args: Any) -> Answer:
    file = root / name / "api.py"
    if not NAME.fullmatch(name) or not file.is_file():
        return 404, {"error": f"no such extension: {name}"}
    try:
        handler = getattr(_load(file), function, None)
        return handler(*args) if handler else (405, {"error": f"{name} does not answer {function.upper()}"})
    except Exception as exc:     # an extension must never take the studio down with it
        traceback.print_exc(file=sys.stderr)
        return 500, {"error": f"{name}: {exc}"}


def get(output: Path, parts: list[str], query: dict[str, list[str]], root: Path = ROOT) -> Answer:
    """`GET /api/ext` lists the extensions; `GET /api/ext/<name>/...` is that extension's `get`."""
    if not parts:
        return 200, {"extensions": listing(root)}
    return _call(parts[0], "get", root, output, parts[1:], query)


def post(output: Path, parts: list[str], query: dict[str, list[str]], length: int,
         read: Callable[[int], bytes], root: Path = ROOT) -> Answer:
    """`POST /api/ext/<name>/...` is that extension's `post`; it checks `length` before it calls `read`."""
    if not parts:
        return 404, {"error": "name an extension"}
    return _call(parts[0], "post", root, output, parts[1:], query, length, read)
