#!/usr/bin/env bash
# Downloads the third-party sources into sources/ (not committed). Only needed to rebuild data/ (tools/build_data.py,
# tools/build_teach.mjs) or the font subsets (tools/pixel_font.py, tools/kai_font.py, tools/serif_font.py);
# node build.mjs works without them. Licenses: NOTICE.md.
set -euo pipefail
cd "$(dirname "$0")/.."
S=sources
mkdir -p $S/cedict $S/mmah $S/hsk30/whl $S/fonts/fusion12 $S/fonts/wenkai $S/fonts/ebgaramond
get() {
  local url="$1" out="$2" sha="$3" tmp="${2}.tmp"
  echo "→ $out"
  rm -f "$tmp"
  curl -fL --proto '=https' --tlsv1.2 --retry 3 -o "$tmp" "$url"
  if ! printf '%s  %s\n' "$sha" "$tmp" | sha256sum -c -; then
    rm -f "$tmp"
    return 1
  fi
  mv -f "$tmp" "$out"
}

# CC-CEDICT is a rolling export from MDBG; update this SHA-256 intentionally when refreshing the dictionary.
get https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz "$S/cedict/cedict.txt.gz" \
  b56226f37b9264c87d5cb31d7e0bd257d44740a45ee9e818aa47b1fbfdc79e45
gunzip -f "$S/cedict/cedict.txt.gz"

MMAH_SHA=bddc96d41bef78427ed0e034e9f7e31d71fd1b92
get "https://raw.githubusercontent.com/skishore/makemeahanzi/${MMAH_SHA}/graphics.txt" "$S/mmah/graphics.txt" \
  a28c478b5178e98f67f510b2d52fde08a69dc664654ef43498253b9b764d46ee
get "https://raw.githubusercontent.com/skishore/makemeahanzi/${MMAH_SHA}/dictionary.txt" "$S/mmah/dictionary.txt" \
  744bb05d5b0742e9ee35c37791f94d56a173349b3367569e7ca11e510364d203

get https://files.pythonhosted.org/packages/f3/f3/dcc5dcd4cb902582b5e770164443dc9ae6985dcad0e0d58db56cb195dee6/hsk30-0.2.1-py3-none-any.whl "$S/hsk30/hsk30.whl" \
  0a6973d37dc934a37ff0dea50982de0e597505e04fe264cb43c9bae30d7dd166
unzip -oq "$S/hsk30/hsk30.whl" -d "$S/hsk30/whl"

get https://github.com/TakWolf/fusion-pixel-font/releases/download/2026.10.25/fusion-pixel-font-12px-proportional-ttf-v2026.10.25.zip "$S/fonts/fusion-pixel-font-12px-proportional-ttf-v2026.10.25.zip" \
  3d9b1b1a603919efe393ac17cbbb2ec7e33d5da619da23495998b48a1a7e6d90
unzip -oq "$S/fonts/fusion-pixel-font-12px-proportional-ttf-v2026.10.25.zip" -d "$S/fonts/fusion12"

get https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Medium.ttf "$S/fonts/wenkai/LXGWWenKai-Medium.ttf" \
  f4b8a34d1f838fe411540cb7c97b1c384ac9738a876c4104500bc42508b2312a

GF_SHA=d50d12f162efc7bde4ce60f64b03949c56c9f317
get "https://raw.githubusercontent.com/google/fonts/${GF_SHA}/ofl/ebgaramond/EBGaramond%5Bwght%5D.ttf" "$S/fonts/ebgaramond/EBGaramond[wght].ttf" \
  ef9512f92f6d579e5dc75af59a5a4b1b8b47d2eda89e00b954d44520e5369027
get "https://raw.githubusercontent.com/google/fonts/${GF_SHA}/ofl/ebgaramond/EBGaramond-Italic%5Bwght%5D.ttf" "$S/fonts/ebgaramond/EBGaramond-Italic[wght].ttf" \
  bba2c4499c93c9612b90b9825d32b07da52fce2fe57562a1eb6b833553f93c4e
get "https://raw.githubusercontent.com/google/fonts/${GF_SHA}/ofl/ebgaramond/OFL.txt" "$S/fonts/ebgaramond/OFL.txt" \
  098506662eb755ed3683ae5482a1a9195b49ce3f7e165cc2388b3dbece7dd7

echo "Sources ready in $S/."
