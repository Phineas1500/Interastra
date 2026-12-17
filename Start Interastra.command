#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo 'Install Node 24 or newer first. See README.md.'
  exit 1
fi
if curl --fail --silent --max-time 2 http://127.0.0.1:47631/ | grep -q '<title>Interastra</title>'; then
  echo 'Interastra is already running.'
  open http://127.0.0.1:47631/
  exit 0
fi
npm run build
echo "Keep this terminal open while using the extension. Control-C stops the companion."
npm start
