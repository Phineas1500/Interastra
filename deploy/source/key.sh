#!/bin/sh
# Only the public half of this dedicated, one-purpose key can leave Oracle.
set -eu
umask 077
cd /srv/interastra-web
test -s data/allowance.sqlite
install -d -m 0700 source
install -d -m 0750 -o root -g 11003 source/client
cd source/client
if ! test -s signing.pem; then
  openssl genpkey -algorithm ED25519 -out signing.new
  mv signing.new signing.pem
fi
chown root:11003 signing.pem
chmod 0440 signing.pem
openssl pkey -in signing.pem -pubout
