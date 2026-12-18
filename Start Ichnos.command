#!/bin/zsh
set -eu
cd "${0:A:h}"
if curl -fsS --max-time 1 'http://127.0.0.1:8764/?v5' 2>/dev/null | grep -q '<title>Ichnos'; then
  open -a 'Google Chrome' 'http://127.0.0.1:8764/?v5'
else
  python3 server.py --open
fi
