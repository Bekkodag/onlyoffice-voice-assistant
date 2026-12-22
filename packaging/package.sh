#!/usr/bin/env bash
# Joriy tizim uchun o'rnatish faylini dist/ ichida yig'adi. Avval build-engine.sh build/bin ishlagan bo'lishi kerak.
set -euo pipefail
cd "$(dirname "$0")/.."
V="$(sed -n 's/.*"version": "\([0-9.]*\)".*/\1/p' package.json)"
LD="-s -w -X main.version=$V"
BIN=build/bin
rm -rf dist; mkdir -p dist
case "$(uname)" in
Darwin)
	for a in arm64:arm64 amd64:x86_64; do
		CGO_ENABLED=1 GOARCH=${a%:*} MACOSX_DEPLOYMENT_TARGET=13.0 CC="clang -arch ${a#*:}" go build -trimpath -ldflags "$LD" -o "build/ovoz-${a%:*}" ./cmd/ovoz
	done
	APP="build/dmg/Ovoz yordamchisi.app"
	rm -rf build/dmg build/icon.iconset; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build/icon.iconset
	lipo -create build/ovoz-arm64 build/ovoz-amd64 -output "$APP/Contents/MacOS/ovozli-yordamchi"
	cp $BIN/ovoz-engine "$APP/Contents/MacOS/"
	sed "s/@VERSION@/$V/g" packaging/Info.plist > "$APP/Contents/Info.plist"
	for s in 16 32 128 256 512; do
		sips -z $s $s packaging/icon.png --out build/icon.iconset/icon_${s}x$s.png >/dev/null
		sips -z $((s*2)) $((s*2)) packaging/icon.png --out build/icon.iconset/icon_${s}x$s@2x.png >/dev/null
	done
	iconutil -c icns build/icon.iconset -o "$APP/Contents/Resources/icon.icns"
	codesign --force --sign - "$APP/Contents/MacOS/ovoz-engine"
	codesign --force --sign - "$APP"
	ln -s /Applications build/dmg/Applications
	hdiutil create -quiet -volname "Ovozli yordamchi" -srcfolder build/dmg -ov -format UDZO dist/ovozli-yordamchi-macos.dmg ;;
Linux)
	CGO_ENABLED=1 go build -trimpath -ldflags "$LD" -o $BIN/ovozli-yordamchi ./cmd/ovoz
	R=build/deb; rm -rf $R
	install -Dm755 -t $R/opt/ovozli-yordamchi $BIN/ovozli-yordamchi $BIN/ovoz-engine
	install -Dm644 packaging/ovozli-yordamchi.desktop $R/usr/share/applications/ovozli-yordamchi.desktop
	install -Dm644 packaging/icon.png $R/usr/share/pixmaps/ovozli-yordamchi.png
	install -Dm644 LICENSE $R/usr/share/doc/ovozli-yordamchi/copyright
	mkdir $R/DEBIAN
	printf 'Package: ovozli-yordamchi\nVersion: %s\nArchitecture: amd64\nMaintainer: Bekkodag <48095527+Bekkodag@users.noreply.github.com>\nDepends: libc6 (>= 2.35)\nRecommends: libpulse0 | libasound2\nSection: utils\nPriority: optional\nHomepage: https://github.com/Bekkodag/onlyoffice-voice-assistant\nDescription: ONLYOFFICE uchun ovozli yordamchi\n Masalani ovoz bilan tushuntirasiz, AI hujjatga yozib beradi.\n' "$V" > $R/DEBIAN/control
	dpkg-deb --root-owner-group --build $R dist/ovozli-yordamchi-linux-amd64.deb >/dev/null
	T=build/ovozli-yordamchi; rm -rf $T; mkdir $T
	cp $BIN/ovozli-yordamchi $BIN/ovoz-engine packaging/icon.png packaging/ovozli-yordamchi.desktop LICENSE $T/
	install -m755 packaging/linux-install.sh $T/install.sh
	tar czf dist/ovozli-yordamchi-linux-amd64.tar.gz -C build ovozli-yordamchi ;;
*)
	CGO_ENABLED=1 go build -trimpath -ldflags "$LD -H windowsgui -extldflags -static" -o $BIN/ovozli-yordamchi.exe ./cmd/ovoz
	cp cmd/ovoz/icons/tray.ico $BIN/icon.ico
	MSYS2_ARG_CONV_EXCL='*' "/c/Program Files (x86)/Inno Setup 6/ISCC.exe" /Qp "/DAppVersion=$V" packaging/windows.iss ;;
esac
( cd plugin && if command -v zip >/dev/null; then zip -qr -X ../dist/ovozli-yordamchi.plugin . -x '.*'; fi )
ls -l dist
