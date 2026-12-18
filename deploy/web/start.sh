#!/bin/sh
set -eu
cd /srv/interastra-web
release="$PWD/releases/$1"
test -s "$release/service.mjs"
test -s "$release/site/index.html"
test -s "$release/site/Interastra-for-Chrome.zip"
test -s data/allowance.sqlite
test -s /srv/interastra/secrets/provider
test "$(docker network inspect --format '{{index .Labels "app"}}' interastra-demo)" = interastra-demo
docker image inspect interastra-media:20261212 >/dev/null
extension_id="$2"
set --
if test -f source/ready && test -s source/client/signing.pem && test -s source/client/address; then
  set -- --mount "type=bind,source=$PWD/source/client,target=/run/interastra-source,readonly" \
    --env INTERASTRA_SOURCE_DIR=/run/interastra-source
fi
name=interastra-web-api
old=interastra-web-previous
owned() { test "$(docker inspect -f '{{index .Config.Labels "app"}}' "$1")" = interastra-web; }
if docker inspect "$old" >/dev/null 2>&1; then
  owned "$old"
  test "$(docker inspect -f '{{.State.Running}}' "$old")" = false
  docker rm "$old" >/dev/null
fi
if docker inspect "$name" >/dev/null 2>&1; then
  owned "$name"
  docker stop -t 30 "$name" >/dev/null
  docker rename "$name" "$old"
fi
if docker run -d --name "$name" --label app=interastra-web --restart unless-stopped \
  --network interastra-demo --ip 172.18.0.11 \
  --user 11003:11003 --cap-drop=ALL --security-opt=no-new-privileges \
  --read-only --tmpfs /tmp:rw,nosuid,nodev,size=255m,mode=1777 \
  --memory=2900m --cpus=2 --pids-limit=256 \
  --log-opt max-size=2m --log-opt max-file=2 \
  --mount type=bind,source="$release/service.mjs",target=/app/service.mjs,readonly \
  --mount type=bind,source="$release/site",target=/site,readonly \
  --mount type=bind,source="$PWD/data",target=/data \
  --mount type=bind,source=/srv/interastra/secrets/provider,target=/run/secrets/interastra,readonly \
  --env INTERASTRA_DEMO=1 --env INTERASTRA_WEB=1 --env "INTERASTRA_ID=$extension_id" "$@" \
  interastra-media:20261212 >/dev/null &&
  curl -fs --retry 8 --retry-all-errors --retry-delay 1 http://172.18.0.11:47631/health &&
  curl -fs http://172.18.0.11:47631/ | grep -q 'Interastra'; then
  echo 'Web service ready.'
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
echo 'Web release failed its health check.' >&2
exit 1
