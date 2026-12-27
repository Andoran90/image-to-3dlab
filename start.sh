#!/bin/sh
# AssetFurnace studio (our fork). Listens on 127.0.0.1 only; port from $PORT (Service Manager), else 8777.
# Service Manager: working directory = this folder, start script `./start.sh`, no stop script (SIGTERM is enough).
cd "$(dirname "$0")" || exit 1
[ -x .venv/bin/python ] || { echo "start.sh: no .venv here, run ./install.sh first"; exit 1; }
case "$1" in [0-9]*) PORT=$1; shift ;; esac  # `./start.sh 8791` works too
# No usage counts, and no offer to update: upstream's update command would switch this folder off our branch.
export DO_NOT_TRACK=1 I3D_NO_UPDATE_CHECK=1
# Not `--auto`: that one opens a browser window, and listens on every address on some machines.
exec .venv/bin/python -u viewer/serve.py --host 127.0.0.1 --port "${PORT:-8777}" --no-browser "$@"  # -u: lines reach the log at once
