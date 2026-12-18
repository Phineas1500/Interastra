#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ $# == 0 ]] && {
  ! command -v npm >/dev/null ||
  ! command -v node >/dev/null ||
  [[ ! -d node_modules/playwright ]]
}; then
  exec /usr/bin/open 'https://interastra.dev/'
fi
exec npm run competition -- "$@"
