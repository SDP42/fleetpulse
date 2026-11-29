#!/bin/sh
# Run inside a Condense code-server terminal: copies one transform from the public repo into the workspace.
# usage: curl -sL https://raw.githubusercontent.com/SDP42/fleetpulse/main/scripts/condense-sync.sh | sh -s <transform-dir>
set -e
T="$1"; SRC="$HOME/fp-src"; WS="/home/condense/workspace"
[ -d "$SRC/.git" ] && git -C "$SRC" pull -q || git clone -q --depth 1 https://github.com/SDP42/fleetpulse "$SRC"
[ -d "$SRC/condense/$T" ] || { echo "no transform $T"; exit 1; }
cp -a "$SRC/condense/$T/." "$WS/"
echo "synced $T @ $(git -C "$SRC" rev-parse --short HEAD) into $WS:"; ls "$WS"
