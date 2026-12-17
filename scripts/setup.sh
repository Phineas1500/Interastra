#!/bin/sh
set -eu
npm ci --no-audit --no-fund
if ! test -x .venv/bin/python; then uv venv .venv --python 3.13; fi
uv pip install --python .venv/bin/python 'openai-whisper==20250625' 'yt-dlp[default]>=2026.12.12'
.venv/bin/python -I -c 'import whisper; whisper.load_model("base.en",device="cpu")'
npm run build
npm run preflight
