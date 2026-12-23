#!/bin/sh
# Dasturni administrator huquqisiz, faqat joriy foydalanuvchi uchun o'rnatadi.
set -eu
cd "$(dirname "$0")"
DIR="$HOME/.local/opt/ovozli-yordamchi"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$DIR" "$APPS"
for f in ovozli-yordamchi ovoz-engine icon.png; do
	cp "$f" "$DIR/$f.new"
	mv -f "$DIR/$f.new" "$DIR/$f"
done
sed -e "s#^Exec=.*#Exec=\"$DIR/ovozli-yordamchi\"#" -e "s#^Icon=.*#Icon=$DIR/icon.png#" ovozli-yordamchi.desktop > "$APPS/ovozli-yordamchi.desktop"
echo "Tayyor. Dasturlar ro'yxatidan «Ovoz yordamchisi»ni oching."
