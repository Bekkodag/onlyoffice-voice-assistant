#!/usr/bin/env bash
# whisper.cpp serverini boshqa kutubxonalarga bog'liq bo'lmagan bitta fayl qilib yig'adi. Natija: $1 papkasida.
set -euo pipefail
OUT="$1"; mkdir -p "$OUT"
TAG=v1.9.6
SRC="${ENGINE_SRC:-build/whisper.cpp}"
[ -d "$SRC" ] || git clone -q --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp "$SRC"
FLAGS=(-DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_SDL2=OFF)
build() { # papka, qo'shimcha sozlamalar
	local dir="$1"; shift
	cmake -S "$SRC" -B "$dir" "${FLAGS[@]}" "$@" >/dev/null
	cmake --build "$dir" --config Release -j 4 --target whisper-server >/dev/null
}
case "$(uname)" in
Darwin)
	for arch in arm64 x86_64; do
		build "build/engine-$arch" -DCMAKE_OSX_ARCHITECTURES=$arch -DCMAKE_OSX_DEPLOYMENT_TARGET=13.3 -DGGML_METAL_EMBED_LIBRARY=ON
	done
	lipo -create build/engine-{arm64,x86_64}/bin/whisper-server -output "$OUT/ovoz-engine" ;;
Linux)
	build build/engine -DCMAKE_EXE_LINKER_FLAGS="-static-libstdc++ -static-libgcc"
	cp build/engine/bin/whisper-server "$OUT/ovoz-engine"; strip "$OUT/ovoz-engine" ;;
*)
	build build/engine -DCMAKE_POLICY_DEFAULT_CMP0091=NEW -DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded
	cp build/engine/bin/Release/whisper-server.exe "$OUT/ovoz-engine.exe" ;;
esac
