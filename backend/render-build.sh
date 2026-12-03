#!/bin/sh
# Build one native Node Render service with a pinned, managed Python runtime.
set -eu
cd "$(dirname "$0")/.."

case "${DESCHART_B4_ENABLED:-0}:${VITE_DESCHART_B4:-0}" in
    0:0) ;;
    1:1)
        if [ -z "${DESCHART_SUPABASE_URL:-}" ] ||
           [ -z "${DESCHART_SUPABASE_PUBLISHABLE_KEY:-}" ] ||
           [ "${VITE_DESCHART_SUPABASE_URL:-}" != "$DESCHART_SUPABASE_URL" ] ||
           [ "${VITE_DESCHART_SUPABASE_PUBLISHABLE_KEY:-}" != "$DESCHART_SUPABASE_PUBLISHABLE_KEY" ]; then
            echo "B4 frontend and backend need the same Supabase URL and publishable key." >&2
            exit 1
        fi
        ;;
    *)
        echo "DESCHART_B4_ENABLED and VITE_DESCHART_B4 must match." >&2
        exit 1
        ;;
esac

case "${DESCHART_IDX_SNAPSHOT:-0}" in
    0) ;;
    1)
        if [ "${DESCHART_B4_ENABLED:-0}" != 1 ] || [ -n "${DESCHART_IDX_DATABASE:-}" ]; then
            echo "Historical IDX snapshot mode requires B4 and its own temporary database." >&2
            exit 1
        fi
        export VITE_DESCHART_IDX=1 VITE_DESCHART_IDX_SNAPSHOT=1
        ;;
    *)
        echo "DESCHART_IDX_SNAPSHOT must be 0 or 1." >&2
        exit 1
        ;;
esac

if [ "$(uname -m)" != x86_64 ]; then
    echo "The Render build bootstrap targets Linux x86_64." >&2
    exit 1
fi
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT
uv_version=0.13.9
archive="$workdir/uv.tar.gz"
release="uv-x86_64-unknown-linux-gnu"
curl --fail --silent --show-error --location --retry 2 --max-time 90 \
    "https://github.com/astral-sh/uv/releases/download/$uv_version/$release.tar.gz" -o "$archive"
printf '%s  %s\n' 'a7fbaff2b9a271d85c1bdb540941090fd1ce011797b4abeb48e4dcd39c2471d5' "$archive" |
    sha256sum --check --status
tar -xzf "$archive" -C "$workdir" "$release/uv"
export PATH="$workdir/$release:$PATH"

# The interpreter is part of the build artifact and is available after spin-up.
export UV_PYTHON_INSTALL_DIR="$PWD/backend/.render-python"
# Render can inject UV_NO_MANAGED_PYTHON; it conflicts with the managed interpreter choice.
unset UV_NO_MANAGED_PYTHON
# Render disables managed Python downloads by default; allow the pinned interpreter.
export UV_PYTHON_DOWNLOADS=automatic
export UV_PYTHON_PREFERENCE=only-managed
export UV_LINK_MODE=copy
export DESCHART_PYTHON_VERSION=3.12.14
export VITE_DESCHART_B3=1

node --version
uv --version
sh backend/build.sh
backend/.venv/bin/python --version
if [ "${DESCHART_IDX_SNAPSHOT:-0}" = 1 ]; then
    (cd backend && .venv/bin/python -m tools.idx_snapshot build)
fi
