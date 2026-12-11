#!/bin/sh
# Saves your AI key in .env. It is not shown on the screen.
set -eu
cd "$(dirname "$0")"
umask 077
touch .env
printf 'Paste your AI key and press Enter (you will not see it): '
trap 'stty echo 2>/dev/null' EXIT INT
stty -echo 2>/dev/null || true
read -r key
stty echo 2>/dev/null || true
echo
[ -n "$key" ] || { echo "No key, nothing changed."; exit 1; }
{ grep -v '^AI_API_KEY=' .env || true; echo "AI_API_KEY=$key"; } > .env.new
mv .env.new .env
echo "Saved. Now start the chat again."
