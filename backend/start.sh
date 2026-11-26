#!/bin/sh
set -eu
cd "$(dirname "$0")"
exec .venv/bin/python -m uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${PORT:-3000}" --workers 1
