#!/bin/bash
cd "$(dirname "$0")" || exit 1

# Stop any stale listener on port 8765 so updated server.py runs cleanly
PIDS=$(lsof -ti :8765 2>/dev/null)
if [ -n "$PIDS" ]; then
  kill $PIDS 2>/dev/null
  sleep 1
fi

echo "Starting AstroQuant Studio on http://127.0.0.1:8765 ..."
(sleep 1.5 && open "http://127.0.0.1:8765") &

if [ -x ".venv/bin/python" ]; then
  exec .venv/bin/python server.py
else
  exec python3 server.py
fi
