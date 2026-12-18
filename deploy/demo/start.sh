#!/bin/sh
set -eu
cd /srv/interastra-demo
test -s /srv/interastra/secrets/provider
test -s "releases/$5/service.mjs"
test -s "releases/$5/site/Interastra.zip"
test "$(docker network inspect --format '{{index .Labels "app"}}' interastra-demo)" = interastra-demo
docker image inspect interastra-media:20261212 >/dev/null
# Bind only the shared competition ledger. Each installation keeps its
# separate application data and its existing request limits.
meter=''
if test -d /srv/interastra-competition; then
  test -s /srv/interastra-competition/data/allowance.sqlite
  meter='--env INTERASTRA_METER=shared --mount type=bind,source=/srv/interastra-competition/data,target=/limits'
fi
name=interastra-demo-api
old=interastra-demo-previous
owned() { test "$(docker inspect -f '{{index .Config.Labels "app"}}' "$1")" = interastra-demo; }
if docker inspect "$old" >/dev/null 2>&1; then
  owned "$old"
  test "$(docker inspect -f '{{.State.Running}}' "$old")" = false
  docker rm "$old" >/dev/null
fi
if docker inspect "$name" >/dev/null 2>&1; then
  owned "$name"
  docker stop "$name" >/dev/null
  docker rename "$name" "$old"
fi
# Only the connector on the dedicated bridge can route public requests.
# The existing host API, SSH settings, Nginx and DNS records are untouched.
if docker run -d $meter --name "$name" --label app=interastra-demo --restart unless-stopped \
  --network interastra-demo --ip 172.18.0.10 \
  --user 11003:11003 --cap-drop=ALL --security-opt=no-new-privileges \
  --read-only --tmpfs /tmp:rw,nosuid,nodev,size=255m,mode=1777 \
  --memory=1900m --cpus=2 --pids-limit=192 \
  --log-opt max-size=2m --log-opt max-file=2 \
  --mount type=bind,source="$PWD/releases/$5/service.mjs",target=/app/service.mjs,readonly \
  --mount type=bind,source="$PWD/releases/$5/site",target=/site,readonly \
  --mount type=bind,source="$PWD/data",target=/data \
  --mount type=bind,source=/srv/interastra/secrets/provider,target=/run/secrets/interastra,readonly \
  --env INTERASTRA_DEMO=1 --env "INTERASTRA_ID=$1" --env "INTERASTRA_HASH=$2" \
  --env "INTERASTRA_INVITE_HASH=$3" --env "INTERASTRA_SITE=$4" \
  interastra-media:20261212 >/dev/null &&
  curl -fs --retry 10 --retry-all-errors --retry-delay 1 http://172.18.0.10:47631/health &&
  curl -fs http://172.18.0.10:47631/ | grep -q 'Interastra for Chrome'; then
  echo "Isolated tester service ready."
  exit 0
fi
if docker inspect "$name" >/dev/null 2>&1; then
  owned "$name"
  docker rm -f "$name" >/dev/null
fi
if docker inspect "$old" >/dev/null 2>&1; then
  docker rename "$old" "$name"
  docker start "$name" >/dev/null
fi
echo "Demo release failed its health check." >&2
exit 1
