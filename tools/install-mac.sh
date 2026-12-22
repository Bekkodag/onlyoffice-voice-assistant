#!/usr/bin/env bash
# Nutq modelini tayyorlaydi, "Ovoz yordamchisi" dasturini yig'ib, Applications papkasiga o'rnatadi.
# Qayta ishga tushirish xavfsiz: tayyor model va sozlamalar saqlanib qoladi.
set -euo pipefail
cd "$(dirname "$0")/.."

MODEL_REPO="islomov/rubaistt_v2_medium"
MODEL_REV="af4601176140501f8ffbced420f6e2e23c9bb071"
WHISPER_CPP_TAG="v1.9.6"
DATA="$HOME/Library/Application Support/OvozYordamchi"
MODEL="$DATA/model.bin"
APP="/Applications/Ovoz yordamchisi.app"

fail() { echo "XATO: $*" >&2; exit 1; }

[ "$(uname)" = Darwin ] || fail "bu skript faqat macOS uchun."
command -v brew >/dev/null || fail "Homebrew kerak: https://brew.sh"
xcrun --find swiftc >/dev/null 2>&1 || fail "avval 'xcode-select --install' buyrug'ini bajaring."
command -v whisper-server >/dev/null || brew install whisper-cpp
SERVER="$(command -v whisper-server)"

mkdir -p "$DATA"
chmod 700 "$DATA"

if [ ! -s "$MODEL" ]; then
	echo "Nutq modeli tayyorlanmoqda (taxminan 5 GB bo'sh joy kerak, oxirida o'chiriladi)…"
	WORK="$(mktemp -d)"
	trap 'rm -rf "$WORK"' EXIT
	/usr/bin/python3 -m venv "$WORK/venv"
	"$WORK/venv/bin/pip" install -q --upgrade pip
	"$WORK/venv/bin/pip" install -q torch transformers safetensors numpy huggingface_hub
	"$WORK/venv/bin/python" - "$MODEL_REPO" "$MODEL_REV" "$WORK/hf" <<'PY'
import sys
from huggingface_hub import snapshot_download
snapshot_download(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3], allow_patterns=["*.json", "*.txt", "*.safetensors"])
PY
	git clone -q --depth 1 --branch "$WHISPER_CPP_TAG" https://github.com/ggml-org/whisper.cpp "$WORK/whisper.cpp"
	git clone -q --depth 1 https://github.com/openai/whisper "$WORK/whisper"
	mkdir "$WORK/out"
	"$WORK/venv/bin/python" "$WORK/whisper.cpp/models/convert-h5-to-ggml.py" "$WORK/hf" "$WORK/whisper" "$WORK/out"
	RESULT="$WORK/out/ggml-model.bin"
	# Kichraytirilgan model tezroq ochiladi; vosita bo'lmasa, to'liq model ham ishlaydi.
	if command -v whisper-quantize >/dev/null; then
		whisper-quantize "$RESULT" "$WORK/out/q5.bin" q5_0 >/dev/null
		RESULT="$WORK/out/q5.bin"
	fi
	mv "$RESULT" "$MODEL.part"
	mv "$MODEL.part" "$MODEL"
fi

if [ ! -f "$DATA/config.json" ]; then
	( umask 077; printf '{\n  "token" : "%s",\n  "serverPath" : "%s",\n  "modelPath" : "%s"\n}\n' \
		"$(openssl rand -hex 24)" "$SERVER" "$MODEL" > "$DATA/config.json" )
fi

bash tools/build.sh
osascript -e 'quit app id "uz.bekkodag.ovoz-yordamchisi"' >/dev/null 2>&1 || true
sleep 1
rm -rf "$APP"
cp -R "dist/Ovoz yordamchisi.app" "$APP"
open "$APP"

echo
echo "Tayyor. Mikrofonga ruxsat bering, keyin ONLYOFFICE'da dist/ovozli-yordamchi.plugin faylini o'rnating."
