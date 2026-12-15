"""Build a clean app and an isolated fixture copy, then test both in Chromium."""
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time

from fixtures import install

REPO = Path(__file__).resolve().parents[2]
EXE = ".exe" if os.name == "nt" else ""


def build(app, directory, name):
    target = directory / "target"
    env = {**os.environ, "CARGO_TARGET_DIR": str(target), "CARGO_PROFILE_DEV_DEBUG": "0", "CARGO_INCREMENTAL": "0"}
    subprocess.run(["cargo", "build", "--locked", "--bin", "redlib"], check=True, env=env, cwd=app)
    return shutil.copy2(target / "debug" / ("redlib" + EXE), directory / (name + EXE))


def start(directory, binary, port, processes, **settings):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("REDLIB", "LIBREDDIT"))}
    env.update(HOME=str(directory), REDLIB_SKIP_ANONYMOUS_OAUTH="true", REDLIB_OAUTH_CLIENT_ID="local-demo",
               REDLIB_OAUTH_CLIENT_SECRET="test-only", REDLIB_SESSION_SECRET=secrets.token_hex(32),
               REDLIB_OAUTH_REDIRECT_URI=f"http://127.0.0.1:{port}/auth/callback", **settings)
    if not settings.get("SAMPLE_READER"):
        env.pop("SAMPLE_READER", None)
    if port == 18564:
        env = {key: value for key, value in env.items() if not key.startswith("REDLIB_OAUTH_")}
        env.pop("REDLIB_SKIP_ANONYMOUS_OAUTH")
        env["REDLIB_REQUIRE_REGISTERED_ACCESS"] = "on"
    with socket.socket() as check:
        check.bind(("127.0.0.1", port))
    proc = subprocess.Popen([binary, "--address", "127.0.0.1", "--port", str(port)], cwd=directory, env=env)
    processes.append(proc)
    for _ in range(150):
        if proc.poll() is not None:
            raise RuntimeError(f"Server on port {port} exited")
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError(f"Server on port {port} did not start")


def main(directory):
    app = directory / "app"
    app.mkdir()
    for item in ("Cargo.lock", "Cargo.toml", "build.rs"):
        shutil.copy2(REPO / item, app)
    for item in ("src", "static", "templates"):
        shutil.copytree(REPO / item, app / item)
    original = build(app, directory, "original")
    install(app / "src")
    fixture = build(app, directory, "fixture")
    processes = []
    try:
        start(directory, original, 18561, processes)
        start(directory, original, 18564, processes)
        start(directory, fixture, 18562, processes)
        start(directory, fixture, 18563, processes, SAMPLE_READER="1", REDLIB_ENABLE_LOCAL_STATE="on",
              REDLIB_DB_PATH=str(directory / "reader.sqlite"))
        subprocess.run(["node", str(Path(__file__).with_name("journeys.cjs").resolve())], check=True)
    finally:
        for proc in processes:
            proc.terminate()
        for proc in processes:
            try:
                proc.wait(5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="redlibe-ui-") as work:
        main(Path(work))
