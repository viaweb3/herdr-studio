"""Install only Studio-owned files. Never replace a personal layout."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SECTION = "layout:studio"
VERSION = "1.4.7"


def require(ok, detail):
    if not ok:
        raise SystemExit(detail)


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def encode(data):
    return (json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode()


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        f.write(data)
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def profile(path):
    cfg = load(path)
    for key in ("machine", "remoteHome", "projectsDir", "treesDir"):
        v = cfg.get(key)
        require(isinstance(v, str) and v.strip() and v.isprintable(), f"Invalid {key}")
        if key != "machine":
            require(v.startswith("/") and ".." not in v.split("/"), f"Use absolute {key}")
            cfg[key] = v.rstrip("/") or "/"
    validate_agents(cfg.get("agents"))
    return cfg


def validate_agents(agents):
    ids = ["codex", "claude", "antigravity", "antigravity", ""]
    require(isinstance(agents, list) and len(agents) == len(ids), "Expected five session rows")
    for row, ident in zip(agents, ids):
        require(isinstance(row, list) and len(row) == 4, "Invalid session row")
        label, icon, argv, hint = row
        require(isinstance(label, str) and label.strip() and icon == ident
                and isinstance(hint, str), "Invalid agent label, icon or hint")
        if ident:
            require(isinstance(argv, list) and argv and all(isinstance(a, str) and a
                    and a.isprintable() for a in argv), "Use a nonempty argv list")
        else:
            require(argv is None, "Terminal must use the login shell")
    require(agents[0][2][0] == "codex", "Direct launch requires codex")


def payload(cfg):
    files = {}
    for pattern in ["layouts/studio.json", "themes/studio-*.json",
                    "mods/studio-*/*.js", "mods/studio-*/mod.json"]:
        for path in ROOT.glob(pattern):
            files[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    source = "".join(f"export const {k}={json.dumps(cfg[k])};\n"
                     for k in ("machine", "remoteHome", "projectsDir", "treesDir"))
    for path in list(files):
        if path.endswith("/main.js") and b"./profile.js" in files[path]:
            files[path.replace("main.js", "profile.js")] = source.encode()
    files["mods/studio-session/agents.json"] = encode(cfg["agents"])
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["install", "uninstall", "verify"])
    parser.add_argument("--config", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    home = Path(os.environ.get("HERDR_APP_HOME", "~/.config/herdr-app")).expanduser().resolve()
    keys = home / "keys.json"
    state = home / ".studio-install.json"
    require(shutil.which("herdr-app") and keys.is_file(), "Open Herdr first and put herdr-app on PATH")
    require(not keys.is_symlink() and not state.is_symlink(), "Refusing linked configuration")
    old = load(state) if state.exists() else {}
    remove = args.action == "uninstall"
    if not old and remove:
        print("No managed Studio installation.")
        return
    if args.action == "verify":
        require(old, "No managed Studio installation")
    bindings = load(ROOT / "config/keys.json")
    original = keys.read_bytes()
    current = json.loads(original)
    existing = current.get(SECTION, {})
    require(isinstance(existing, dict), "Invalid layout key section")
    expect = old.get("files", {})
    allowed = payload(profile(ROOT / "config/example.json"))
    require(set(expect) <= set(allowed), "Unknown files in manifest. Use the matching installer.")
    for rel in allowed:
        path = home / rel
        require(not path.is_symlink() and path.resolve() == path, f"Refusing symlink: {rel}")
        if rel in expect:
            require(path.is_file() and digest(path.read_bytes()) == expect[rel],
                    f"Locally modified or missing: {rel}")
        elif not remove:
            require(not path.exists(), f"Unmanaged file: {rel}")
            if rel.startswith("mods/"):
                require(not path.parent.exists() or (path.parent.is_dir() and
                        all((f.name in {"gpui-kit.d.ts", "jsconfig.json"}
                             or f.relative_to(home).as_posix() in expect) and f.is_file()
                            and not f.is_symlink() for f in path.parent.iterdir())),
                        f"Unmanaged module: {path.parent.name}")
    prior = old.get("bindings", {})
    require(all(existing.get(k) == v for k, v in prior.items()), "Studio shortcut changed locally")
    require(set(prior) <= set(bindings), "Unknown shortcut in manifest")
    if args.action == "verify":
        require(set(expect) == set(allowed) and prior == bindings and old["version"] == VERSION,
                "Update the installed Studio release")
        validate_agents(load(home / "mods/studio-session/agents.json"))
        for mod in sorted((ROOT / "mods").glob("studio-*")):
            subprocess.run(["herdr-app", "check", str(home / "mods" / mod.name)], check=True)
        print("Studio files, bindings and six modules verified.")
        return
    if not remove:
        require(not ((set(existing) - set(prior)) & set(bindings)), "Conflicting Studio shortcuts")
        config = args.config or ROOT / "config/local.json"
        require(config.is_file(), "Copy config/example.json to config/local.json and edit it first.")
        files = payload(profile(config))
        current[SECTION] = {**existing, **bindings}
    else:
        remaining = {k: v for k, v in existing.items() if k not in prior}
        if remaining or old.get("hadSection"):
            current[SECTION] = remaining
        else:
            current.pop(SECTION, None)
    if args.dry_run:
        print(f"Ready to {args.action} Studio in {home}")
        return
    require(keys.read_bytes() == original, "Herdr keys changed. Retry.")
    if remove:
        write(keys, encode(current))
        for rel in expect:
            (home / rel).unlink()
        for parent in {Path(rel).parent for rel in expect if rel.startswith("mods/")}:
            if not any((home / parent).iterdir()):
                (home / parent).rmdir()
        state.unlink()
    else:
        for rel, data in sorted(files.items(), key=lambda item: item[0].endswith("main.js") or item[0].startswith("layouts/")):
            if expect.get(rel) != digest(data):
                write(home / rel, data)
        if current != json.loads(original):
            write(keys, encode(current))
        write(state, encode(dict(version=VERSION, files={k: digest(v) for k, v in files.items()},
                                 bindings=bindings, hadSection=old.get("hadSection", SECTION in json.loads(original)))))
    print(f"Studio {VERSION} {args.action} complete.")


if __name__ == "__main__":
    main()
