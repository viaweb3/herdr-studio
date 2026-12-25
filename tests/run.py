"""Offline regression checks. Never use the active Herdr configuration."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="herdr-studio-") as tmp:
    home = Path(tmp)
    env = dict(os.environ, HERDR_APP_HOME=tmp)
    keys = home / "keys.json"
    original = {"global": {"cmd-9": "custom"}, "layout:studio": {"cmd-8": "custom"}}
    keys.write_text(json.dumps(original))
    cfg = root / "config/example.json"

    def run(*args, error=None):
        r = subprocess.run(args, env=env, cwd=root, text=True, capture_output=True)
        if error:
            if r.returncode == 0 or error not in r.stderr:
                raise RuntimeError(r.stderr or "Expected refusal")
        elif r.returncode:
            raise RuntimeError(r.stdout + r.stderr)
        else:
            print(r.stdout.strip())
        return r.stdout + r.stderr

    install = ("scripts/install", "--config", cfg)
    run(*install, "--dry-run")
    assert list(home.iterdir()) == [keys]
    keys.write_text(json.dumps({"layout:studio": {"cmd-n": "custom"}}))
    run(*install, error="Conflicting")
    keys.write_text(json.dumps(original))
    layout = home / "layouts/studio.json"
    layout.parent.mkdir()
    layout.write_text("personal")
    run(*install, error="Unmanaged")
    assert layout.read_text() == "personal"
    layout.unlink()
    run(*install)
    run(*install)
    manifest = home / ".studio-install.json"
    prior = json.loads(manifest.read_text())
    added = "mods/studio-project/profile.js"
    del prior["files"][added]
    (home / added).unlink()
    manifest.write_text(json.dumps(prior))
    run(*install)
    assert (home / added).is_file()
    run("node", "tests/behavior.cjs")
    report = run("scripts/verify")
    for marker in ("stranded script tasks", "check: mod exec"):
        if marker in report:
            raise RuntimeError(report)
    print("PASS native check without pending tasks or process launches")
    changed = json.loads(cfg.read_text())
    changed["machine"] = "secondary"
    custom = home / "custom.json"
    custom.write_text(json.dumps(changed))
    run("scripts/install", "--config", custom)
    mod = home / "mods/studio-session"
    assert "secondary" in (mod / "profile.js").read_text()
    generated = mod / "jsconfig.json"
    generated.write_text("{}")
    raw = layout.read_bytes()
    layout.write_text("edited")
    run("scripts/uninstall", error="Locally modified")
    run(*install, error="Locally modified")
    layout.write_bytes(raw)
    run("scripts/uninstall")
    assert generated.exists() and json.loads(keys.read_text()) == original
    run(*install)
    run("scripts/uninstall")
    assert not layout.exists() and json.loads(keys.read_text()) == original
    print("PASS installation, conflicts, profile update, removal and reinstall")
