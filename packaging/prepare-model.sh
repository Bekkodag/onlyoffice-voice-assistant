#!/usr/bin/env bash
# rubaiSTT modelini whisper.cpp formatiga o'tkazadi. Natija: $1
set -euo pipefail
OUT="$(realpath -m "$1")"
MODEL_REPO="islomov/rubaistt_v2_medium"
MODEL_REV="af4601176140501f8ffbced420f6e2e23c9bb071"
WHISPER_CPP="v1.9.6"
OPENAI_WHISPER="v20250625"

W="$(mktemp -d)"
trap 'rm -rf "$W"' EXIT
python3 -m venv "$W/venv"
"$W/venv/bin/pip" install -q torch --index-url https://download.pytorch.org/whl/cpu
"$W/venv/bin/pip" install -q "transformers<5" safetensors numpy huggingface_hub
"$W/venv/bin/python" - "$MODEL_REPO" "$MODEL_REV" "$W/hf" <<'PY'
import sys
from huggingface_hub import snapshot_download
snapshot_download(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3], allow_patterns=["*.json", "*.txt", "*.safetensors"])
PY
git clone -q --depth 1 --branch "$WHISPER_CPP" https://github.com/ggml-org/whisper.cpp "$W/cpp"
git clone -q --depth 1 --branch "$OPENAI_WHISPER" https://github.com/openai/whisper "$W/whisper"
mkdir "$W/out"
"$W/venv/bin/python" "$W/cpp/models/convert-h5-to-ggml.py" "$W/hf" "$W/whisper" "$W/out"
cmake -S "$W/cpp" -B "$W/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF >/dev/null
cmake --build "$W/build" -j --target whisper-quantize >/dev/null
"$W/build/bin/whisper-quantize" "$W/out/ggml-model.bin" "$OUT" q5_0
