#!/usr/bin/env bash
# dist/ ichiga ONLYOFFICE plaginini va (macOS'da) yordamchi dasturni yig'adi.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/ovozli-yordamchi.plugin
( cd plugin && zip -qr -X ../dist/ovozli-yordamchi.plugin . -x '.*' )
if [ "$(uname)" = Darwin ]; then
	APP="dist/Ovoz yordamchisi.app"
	rm -rf "$APP"
	mkdir -p "$APP/Contents/MacOS"
	cp helper/Info.plist "$APP/Contents/Info.plist"
	swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos13.0" helper/main.swift -o "$APP/Contents/MacOS/OvozYordamchisi"
	codesign --force --sign - "$APP"
fi
ls -d dist/*
