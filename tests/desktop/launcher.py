"""Linux loopback smoke test. Supply the path to the built launcher or extracted Redlibe."""

import errno
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request


def main():
    exe = Path(sys.argv[1]).resolve(strict=True)
    saved = exe.with_name("Open Saved")
    stop = exe.with_name("Stop Redlibe")
    launch_saved = [saved] if exe.name == "Redlibe" and saved.exists() else [exe, "--saved"]
    stop_server = [stop] if exe.name == "Redlibe" and stop.exists() else [exe, "--stop"]
    get = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
    with tempfile.TemporaryDirectory() as work, socket.socket() as reserved:
        # Force a fallback port unless another process is already using the default.
        try:
            reserved.bind(("127.0.0.1", 18080))
            reserved.listen()
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE:
                raise
        base = Path(work)
        stub = base / "xdg-open"
        stub.write_text('#!/bin/sh\nprintf "%s\\n" "$1" >> "$HOME/opens"\n')
        stub.chmod(0o700)
        env = {k: v for k, v in os.environ.items() if not k.startswith(("REDLIB", "LIBREDDIT"))}
        env.update(HOME=work, XDG_CONFIG_HOME=work, PATH=work + ":" + env["PATH"],
                   REDLIB_REQUIRE_REGISTERED_ACCESS="on")
        urls = base / "opens"
        previous = None
        for _ in range(2):
            urls.unlink(missing_ok=True)
            proc = subprocess.Popen(launch_saved, start_new_session=True, cwd=work, env=env,
                                    stdout=subprocess.DEVNULL)
            try:
                for _ in range(160):
                    if urls.exists() and urls.read_text().strip():
                        break
                    if proc.poll() is not None:
                        raise RuntimeError("Launcher exited before opening Saved")
                    time.sleep(0.1)
                url = urls.read_text().splitlines()[0]
                assert url.endswith("/saved") and url.startswith("http://127.0.0.1:")
                root = url.removesuffix("saved")
                assert root != "http://127.0.0.1:18080/"
                for page in (url, root + "settings"):
                    with get(page, timeout=4) as response:
                        assert response.status == 200
                with get(root + "info.json", timeout=4) as response:
                    info = json.load(response)
                assert "config" not in info
                print(info["git_commit"], info["compile_mode"], url, flush=True)
                if len(sys.argv) > 2:
                    assert info["git_commit"] == sys.argv[2]
                path = base / "redlibe/session_secret"
                assert path.stat().st_mode & 0o777 == 0o600
                secret = path.read_bytes()
                assert len(secret) >= 32
                if previous:
                    assert previous == (secret, root)
                previous = (secret, root)
                subprocess.run([exe], cwd=work, env=env, timeout=6, check=True)
                assert urls.read_text().splitlines() == [url, root]
                subprocess.run(stop_server, cwd=work, env=env, timeout=5, check=True)
                assert proc.wait(timeout=5) == 0
                assert not (base / "redlibe/launcher.port").exists()
                with socket.socket() as check:
                    assert check.connect_ex(("127.0.0.1", int(root.split(":")[-1].strip("/")))) != 0
            finally:
                if proc.poll() is None:
                    os.killpg(proc.pid, signal.SIGTERM)
                    proc.wait()
            time.sleep(0.2)


if __name__ == "__main__":
    main()
