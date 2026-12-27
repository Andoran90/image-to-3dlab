"""Примерочная внутри студии AssetFurnace: список тел, деталей и нарядов, сохранение. Всё лежит в output/fitting/."""
import json
import re
from pathlib import Path

NAME = re.compile(r"[\w .-]{1,60}", re.UNICODE)
PART_LIMIT, OUTFIT_LIMIT = 200 * 1024 * 1024, 1024 * 1024


def _folder(output: Path, kind: str) -> Path:
    path = output / "fitting" / kind
    path.mkdir(parents=True, exist_ok=True)
    return path


def _url(output: Path, path: Path) -> str:
    return "/output/" + path.relative_to(output).as_posix()


def listing(output: Path) -> dict:
    bodies, parts, outfits = [], [], []
    for rigged in sorted(output.glob("animate/*/*_rigged.glb"), key=lambda p: p.stat().st_mtime, reverse=True):
        base = rigged.name.removesuffix("_rigged.glb")
        clips = [{"name": c.stem.removeprefix(base + "_"), "url": _url(output, c)}
                 for c in sorted(rigged.parent.glob(f"{base}_*.glb")) if c != rigged]
        bodies.append({"name": base, "run": rigged.parent.name, "url": _url(output, rigged), "clips": clips})
    for glb in sorted(_folder(output, "parts").glob("*.glb")):
        parts.append({"name": glb.stem, "url": _url(output, glb), "from": "детали"})
    for glb in sorted(output.glob("finish/*__finish__*/*.glb")):
        parts.append({"name": glb.stem, "url": _url(output, glb), "from": "библиотека"})
    for file in sorted(_folder(output, "outfits").glob("*.json")):
        try:
            outfits.append(json.loads(file.read_text(encoding="utf-8")))
        except ValueError:
            continue
    return {"bodies": bodies, "parts": parts, "outfits": outfits}


def _name(value) -> str:
    name = str(value or "").strip()
    if not NAME.fullmatch(name) or name.startswith("."):
        raise ValueError("Имя: буквы, цифры, пробел, точка, дефис, до 60 знаков")
    return name


def save_outfit(output: Path, data: bytes) -> dict:
    outfit = json.loads(data)
    if not isinstance(outfit, dict) or not isinstance(outfit.get("parts"), list):
        raise ValueError("В наряде нет списка деталей")
    outfit["name"] = _name(outfit.get("name"))
    file = _folder(output, "outfits") / f"{outfit['name']}.json"
    if file.exists():  # прошлая версия остаётся рядом
        file.with_suffix(".bak").write_bytes(file.read_bytes())
    file.write_text(json.dumps(outfit, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"saved": outfit["name"]}


def save_part(output: Path, name: str, data: bytes) -> dict:
    if data[:4] != b"glTF":
        raise ValueError("Это не GLB")
    name, folder = _name(name), _folder(output, "parts")
    file, number = folder / f"{name}.glb", 2
    while file.exists():
        file, number = folder / f"{name}-{number}.glb", number + 1
    file.write_bytes(data)
    return {"name": file.stem, "url": _url(output, file), "from": "детали"}


def get(output: Path, route: list, query: dict) -> tuple:
    return (404, {"error": "Нет такого списка"}) if route else (200, listing(output))


def post(output: Path, route: list, query: dict, length: int, read) -> tuple:
    limit = {"outfit": OUTFIT_LIMIT, "part": PART_LIMIT}.get(route[0] if len(route) == 1 else "")
    if limit is None:
        return 404, {"error": "Нет такого действия"}
    if not 0 < length <= limit:
        return 413, {"error": "Файл пустой или слишком большой"}
    try:
        data = read(length)
        return 200, save_outfit(output, data) if route[0] == "outfit" else save_part(output, query.get("name", [""])[0], data)
    except ValueError as error:
        return 422, {"error": str(error)}


if __name__ == "__main__":  # самопроверка: python3 api.py
    import tempfile
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        ok = lambda route, data, **query: post(root, [route], {k: [v] for k, v in query.items()}, len(data), lambda n: data[:n])
        assert ok("part", b"glTF123", name="шлем")[0] == 200 and ok("part", b"glTF123", name="шлем")[1]["name"] == "шлем-2"
        assert ok("part", b"nope", name="x")[0] == 422 and ok("part", b"glTF", name="../x")[0] == 422
        assert ok("outfit", '{"name":"воин","parts":[]}'.encode())[0] == 200 and ok("outfit", b'{"name":"a"}')[0] == 422
        assert ok("nope", b"x")[0] == 404
        found = listing(root)
        assert len(found["parts"]) == 2 and found["outfits"][0]["name"] == "воин"
        print("ok")
