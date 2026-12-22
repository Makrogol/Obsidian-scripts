#!/bin/sh
set -eu
cd "$(dirname "$0")"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
    echo "Установи Node.js 22 или новее и повтори установку."
    exit 1
fi
exec node ./install.cjs
