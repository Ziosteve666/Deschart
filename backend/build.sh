#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm exec --yes --package=bun@1.4.5 -- bun install --frozen-lockfile
npm run lint
npm run build
cd backend
uv sync --locked --no-dev --python 3.12
