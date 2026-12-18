#!/bin/sh
# Only a release with a signed health check can become a rollback target.
set -eu
cd /srv/interastra-source
unit=/etc/systemd/system/interastra-source.service
link=/etc/systemd/system/interastra-source-link.service
for config in "$unit" "$link"; do
  if test -e "$config"; then grep -qx '# Managed by Interastra' "$config"; fi
done
if docker inspect interastra-source >/dev/null 2>&1; then
  test "$(docker inspect -f '{{index .Config.Labels "app"}}' interastra-source)" = interastra-source
fi
activate() {
  ln -sfn "$1" current.next
  mv -Tf current.next current
  install -m 0644 current/interastra-source.service "$unit"
  install -m 0644 current/interastra-source-link.service "$link"
  systemctl daemon-reload
  systemctl enable interastra-source.service >/dev/null 2>&1
  systemctl restart interastra-source.service
}
restore() {
  if test -L stable; then
    activate "$(readlink stable)"
  else
    systemctl disable --now interastra-source.service >/dev/null 2>&1
    systemctl stop interastra-source-link.service
  fi
}
case "$1" in
  rollback) restore; exit ;;
  confirm) ln -sfn "$(readlink current)" stable; exit ;;
esac
test -x /usr/bin/socat
test -x /usr/bin/setpriv
if getent passwd 11004 >/dev/null || getent group 11004 >/dev/null; then
  echo "The worker identity is already assigned." >&2
  exit 1
fi
docker image inspect interastra-media:20261212 >/dev/null
release="releases/$1"
test -s "$release/verify.pub"
test -s "$release/worker.mjs"
test -s "$release/peer.env"
systemd-analyze verify "$release/interastra-source.service" "$release/interastra-source-link.service"
trap 'trap - EXIT; restore' EXIT
activate "$release"
trap - EXIT
