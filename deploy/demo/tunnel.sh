#!/bin/sh
set -eu
cd /srv/interastra-demo
test -s secrets/tunnel
test -x /usr/bin/cloudflared
test "$(docker network inspect --format '{{index .Labels "app"}}' interastra-demo)" = interastra-demo
name=interastra-demo-tunnel
if docker inspect "$name" >/dev/null 2>&1; then
  test "$(docker inspect -f '{{ index .Config.Labels "app" }}' "$name")" = interastra-demo
  docker start "$name" >/dev/null
  exit 0
fi
# No host ports or public ingress. A single VPC Service binds to the API on
# this network. The connector does not get the provider or any user data.
docker run -d --name "$name" --label app=interastra-demo --restart unless-stopped \
  --network interastra-demo --user 11004:11004 --cap-drop=ALL --security-opt=no-new-privileges \
  --read-only --tmpfs /tmp:rw,nosuid,nodev,size=32m,mode=1777 --memory=256m --cpus=0.5 --pids-limit=96 \
  --log-opt max-size=2m --log-opt max-file=2 \
  --mount type=bind,source=/usr/bin/cloudflared,target=/usr/local/bin/cloudflared,readonly \
  --mount type=bind,source="$PWD/secrets/tunnel",target=/run/secrets/tunnel,readonly \
  --entrypoint /usr/local/bin/cloudflared interastra-media:20261212 tunnel --no-autoupdate run --token-file /run/secrets/tunnel >/dev/null
echo 'Dedicated demo connector started.'
