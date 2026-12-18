#!/bin/sh
set -eu
cd /srv/interastra
test -s secrets/provider
test -s app/service.mjs
docker image inspect interastra-media:20261212 >/dev/null
# Only replace our dedicated container. Keep any existing HTTPS sites intact.
# Bind only the shared competition ledger. Each installation keeps its
# separate application data and its existing request limits.
meter=''
if test -d /srv/interastra-competition; then
  test -s /srv/interastra-competition/data/allowance.sqlite
  meter='--env INTERASTRA_METER=shared --mount type=bind,source=/srv/interastra-competition/data,target=/limits'
fi
name=interastra-private
if docker inspect "$name" >/dev/null 2>&1; then
  test "$(docker inspect -f '{{ index .Config.Labels "app" }}' "$name")" = interastra
  docker stop "$name" >/dev/null
  docker rm "$name" >/dev/null
fi
docker run -d $meter --name "$name" --label app=interastra --restart unless-stopped \
  --user 11003:11003 --cap-drop=ALL --security-opt=no-new-privileges \
  --read-only --tmpfs /tmp:rw,nosuid,nodev,size=255m,mode=1777 \
  --memory=1900m --cpus=2 --pids-limit=192 \
  --log-opt max-size=2m --log-opt max-file=2 \
  --mount type=bind,source="$PWD/app",target=/app,readonly \
  --mount type=bind,source="$PWD/data",target=/data \
  --mount type=bind,source="$PWD/secrets/provider",target=/run/secrets/interastra,readonly \
  --env "INTERASTRA_ID=$1" --env "INTERASTRA_HASH=$2" \
  --publish 127.0.0.1:47631:47631 interastra-media:20261212 >/dev/null
curl -sf --retry 10 --retry-all-errors --retry-delay 1 http://127.0.0.1:47631/health
if tailscale serve status | grep -q ':10443'; then
  tailscale serve status | grep -A1 ':10443' | grep -q '127.0.0.1:47631'
else
  tailscale serve --bg --https=10443 http://127.0.0.1:47631
fi
echo 'Backend ready on the private network.'
