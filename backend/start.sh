#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "${DESCHART_IDX_SNAPSHOT:-0}" in
    0) ;;
    1) exec .venv/bin/python -m tools.idx_snapshot serve ;;
    *) echo "DESCHART_IDX_SNAPSHOT must be 0 or 1." >&2; exit 1 ;;
esac
exec .venv/bin/python -m uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${PORT:-3000}" --workers 1
