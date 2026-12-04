#!/usr/bin/env bash
# Downloads the third-party sources into sources/ (not committed). Only needed to rebuild data/ (tools/build_data.py,
# tools/build_teach.mjs) or the font subsets (tools/pixel_font.py, tools/kai_font.py, tools/serif_font.py);
# node build.mjs works without them. Licenses: NOTICE.md.
set -euo pipefail
cd "$(dirname "$0")/.."
S=sources
mkdir -p $S/cedict $S/mmah $S/hsk30/whl $S/fonts/fusion12 $S/fonts/wenkai $S/fonts/ebgaramond
get() { echo "→ $2"; curl -fL --retry 3 -o "$2" "$1"; }

get https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz $S/cedict/cedict.txt.gz
gunzip -f $S/cedict/cedict.txt.gz

get https://raw.githubusercontent.com/skishore/makemeahanzi/master/graphics.txt $S/mmah/graphics.txt
get https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt $S/mmah/dictionary.txt

get https://files.pythonhosted.org/packages/f3/f3/dcc5dcd4cb902582b5e770164443dc9ae6985dcad0e0d58db56cb195dee6/hsk30-0.2.1-py3-none-any.whl $S/hsk30/hsk30.whl
echo "0a6973d37dc934a37ff0dea50982de0e597505e04fe264cb43c9bae30d7dd166  $S/hsk30/hsk30.whl" | sha256sum -c -
unzip -oq $S/hsk30/hsk30.whl -d $S/hsk30/whl

get https://github.com/TakWolf/fusion-pixel-font/releases/download/2026.10.25/fusion-pixel-font-12px-proportional-ttf-v2026.10.25.zip $S/fonts/fusion-pixel-font-12px-proportional-ttf-v2026.10.25.zip
unzip -oq $S/fonts/fusion-pixel-font-12px-proportional-ttf-v2026.10.25.zip -d $S/fonts/fusion12

get https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Medium.ttf $S/fonts/wenkai/LXGWWenKai-Medium.ttf

get "https://github.com/google/fonts/raw/main/ofl/ebgaramond/EBGaramond%5Bwght%5D.ttf" "$S/fonts/ebgaramond/EBGaramond[wght].ttf"
get "https://github.com/google/fonts/raw/main/ofl/ebgaramond/EBGaramond-Italic%5Bwght%5D.ttf" "$S/fonts/ebgaramond/EBGaramond-Italic[wght].ttf"
get https://github.com/google/fonts/raw/main/ofl/ebgaramond/OFL.txt $S/fonts/ebgaramond/OFL.txt

echo "Sources ready in $S/."
