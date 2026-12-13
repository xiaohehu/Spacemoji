#!/bin/sh
# Build the Chrome Web Store upload: only the files the extension loads at runtime.
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -p 'require("./manifest.json").version')
OUT="dist/spacemoji-$VERSION.zip"
mkdir -p dist
rm -f "$OUT"
zip -rq "$OUT" manifest.json _locales icons src -x '*.DS_Store'
echo "$OUT ($(du -h "$OUT" | cut -f1))"
