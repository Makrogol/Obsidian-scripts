#!/bin/sh
set -eu
cd "$(dirname "$0")"

case "$(/usr/bin/uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *) echo "Этот процессор не поддерживается."; exit 1 ;;
esac
exec "./runtime/$arch/node" ./install.cjs
