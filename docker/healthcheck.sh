#!/bin/sh
set -e

address="127.0.0.1:${PORT:-51831}/healthz"
probe() {
  status=$(curl -fsSk --max-time 3 -o /dev/null -w '%{http_code}' "$1") || return 1
  [ "$status" = 200 ]
}
if ! probe "https://$address" 2>/dev/null; then
  probe "http://$address"
fi

wg show wg0 listen-port >/dev/null
