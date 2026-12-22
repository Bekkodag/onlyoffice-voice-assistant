#!/usr/bin/env bash
# O'rnatilgan dasturni ochib, panel qo'yilgani, API va nutq modeli ishlashini tekshiradi. $1: dastur fayli, qolgani: argumentlar.
set -euo pipefail
export OVOZ_DATA="${RUNNER_TEMP:-/tmp}/ovoz-smoke"
mkdir -p "$OVOZ_DATA"; cp "$OVOZ_TEST_MODEL" "$OVOZ_DATA/model.bin"
case "$(uname)" in
Darwin) OO="$HOME/Library/Application Support/asc.onlyoffice.ONLYOFFICE/data" ;;
Linux) OO="$HOME/.local/share/onlyoffice/desktopeditors" ;;
*) OO="$LOCALAPPDATA/ONLYOFFICE/DesktopEditors/data"; export OVOZ_DATA="$(cygpath -w "$OVOZ_DATA")" ;;
esac
mkdir -p "$OO"
"$@" & PID=$!
API=http://127.0.0.1:47820
for _ in $(seq 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' $API/status)" = 401 ] && break; sleep 1; done
P="$OO/sdkjs-plugins/{8F3C2A61-6E0D-4B7A-9C55-2D41B0E7A913}/scripts/pairing.js"
TOKEN="$(sed 's/.*"\(.*\)".*/\1/' "$P")"
for _ in $(seq 90); do S="$(curl -s -H "X-Ovoz-Token: $TOKEN" $API/status)"; case "$S" in *'"engine":"ready"'*) break ;; esac; sleep 1; done
echo "$S"
case "$S" in *'"engine":"ready"'*) ;; *) exit 1 ;; esac
curl -s -X POST -H "X-Ovoz-Token: $TOKEN" "$API/autostart?on=1" | grep -q '"autostart":true'
curl -s -X POST -H "X-Ovoz-Token: $TOKEN" "$API/autostart?on=0" | grep -q '"autostart":false'
# Mashinada mikrofon yo'q: dastur yiqilmay, tushunarli xato qaytarishi kerak (macOS'da ruxsat so'raladi, shuning uchun o'tkazamiz).
[ "$(uname)" = Darwin ] || curl -s -X POST -H "X-Ovoz-Token: $TOKEN" $API/start
curl -s -X POST -H "X-Ovoz-Token: $TOKEN" $API/cancel | grep -q idle
if [ "$(uname)" = Darwin ] || [ "$(uname)" = Linux ]; then
	kill $PID; sleep 2
	if pgrep -f ovoz-engine; then echo "nutq serveri yopilmadi"; exit 1; fi
else
	taskkill //F //IM ovozli-yordamchi.exe; sleep 2
	if tasklist | grep -i ovoz-engine; then echo "nutq serveri yopilmadi"; exit 1; fi
fi
echo "smoke: ok"
