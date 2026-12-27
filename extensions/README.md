# Extensions

This is a fork of [image-to-3dlab](https://github.com/Bingeljell/image-to-3dlab) (AssetFurnace, Apache-2.0). An extension is a folder here that gives the studio its own tab, page and API. The studio's built-in Add-ons can only make a GLB from a form; use an add-on for that, and an extension for anything with a page.

## Adding one

```
extensions/<name>/        lowercase letters, digits, - and _
  extension.json          { "label": "Tab name" }
  index.html              the page, opened by the tab
  api.py                  optional, answers /api/ext/<name>/...
```

`api.py` has either or both of these; each returns `(status, dict)`:

```python
def get(output: Path, route: list[str], query: dict[str, list[str]]): ...
def post(output: Path, route: list[str], query: dict[str, list[str]], length: int, read): ...
```

- `output` is the studio's `output/` folder. Write only inside it, and check names that come from the page.
- `post` checks `length` itself before it calls `read(length)`.
- Pages load `../../viewer/request-header.js` before their own scripts, and three.js from `../../viewer/vendor/`.
- An edited page needs a refresh, an edited `api.py` a studio restart.

## What the fork changes in upstream files

Keep this list short: these are the only places that can conflict.

| File | Change |
|---|---|
| `viewer/generate_api.py` | import and two `/api/ext` routes |
| `viewer/studio.html` | one script tag, `studio/extensions.js` |
| `viewer/studio/viewer.js` | playback speed |
| `scripts/kimodo_retarget.py`, `image_to_3dlab/motions/presets.json`, `tests/test_autorig_api.py` | shoulders, heel strike, loops, `--lean`, `--smooth`, `--fist`; idle moves are not kept in place |

New files: `start.sh` (starts the studio for Service Manager), `extensions/`, `viewer/extensions_api.py`, `viewer/studio/extensions.js`, `tests/test_extensions.py`.

## Taking a new upstream version

`main` mirrors upstream and gets no commits of ours; our work is on `studio`, and the studio runs from it. Do not use the update command the studio offers: it switches this folder to upstream's version.

1. `git fetch upstream --tags`
2. `git switch studio`, then `git merge <tag>`, for example `v0.10.0`.
3. Run the tests without touching the studio's environment (`GIT_CONFIG_GLOBAL` keeps a personal tag-signing setting out of the installer tests):
   `GIT_CONFIG_GLOBAL=/dev/null uv run --no-sync --with 'pytest>=8.2' --with pytest-xdist python -m pytest -q -n 2`
   On v0.9.0, four tests fail on this Mac with upstream's own code too: `test_glb_views` (1), `test_matte` (2), `test_setup_available_reports_missing_uv`.
4. Restart the studio (`./start.sh`, or Service Manager) and open every extension tab.
