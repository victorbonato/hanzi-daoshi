# Credits and third-party licenses

Hanzi Daoshi's own code and content are licensed as described in [LICENSE](LICENSE). The parts below come from other projects and keep their own licenses; their texts are in [LICENSES/third-party](LICENSES/third-party).

## Data

| Source | License | What it gives the game | Where it ends up |
|---|---|---|---|
| [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) (MDBG) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Pinyin and English definitions of words and characters | `data/words.json`, `data/hanzi.json`, `data/stages.json` (the `en` and `def` glosses), `dict.json` in the pack |
| [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `graphics.txt`, by Shaunak Kishore, derived from Arphic PL KaitiM GB and Arphic PL UKai | [Arphic Public License](LICENSES/third-party/make-me-a-hanzi/ARPHICPL.TXT) | Stroke order and stroke medians, used to check writing | `data/hanzi.json` (`s`) |
| [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `dictionary.txt`, derived from Unihan and CJKlib | [LGPL 3.0 or later, with the Unicode notice](LICENSES/third-party/make-me-a-hanzi/LGPL) | Decomposition into components, and fallback readings and definitions | `data/hanzi.json` (`rad`, `parts`), `data/teach.json` |
| [hsk30](https://github.com/harukicoder/hsk30) 0.2.1, by Alvaro Serrano | [MIT](LICENSES/third-party/hsk30-MIT.txt) | The HSK 2025 character, word and writing lists | `data/stages.json`, `data/hanzi.json`, `data/words.json` |

Data derived from CC-CEDICT stays under CC BY-SA 4.0, data derived from `graphics.txt` under the Arphic Public License, and data derived from `dictionary.txt` under the LGPL; the NonCommercial terms of this project don't apply to those parts. Corrections to them (`data/fixes.json`, `data/overrides.json`) are released under the same license as the data they correct.

The source files themselves are not in this repository: `tools/fetch_sources.sh` downloads them into `sources/`.

## Fonts

All under the [SIL Open Font License 1.1](https://openfontlicense.org). The game ships subsets of them, cut down to the characters it uses.

| Font | Used for | License text |
|---|---|---|
| [Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font) 12px proportional, by TakWolf, including glyphs from Ark Pixel, Cubic 11 and Galmuri | The pixel text and pinyin (`pixel/art/out/pixel12.ttf`) | [LICENSES/third-party/fusion-pixel](LICENSES/third-party/fusion-pixel) |
| [LXGW WenKai](https://github.com/lxgw/LxgwWenKai) Medium, by LXGW | The brush-style hanzi (`pixel/art/out/kai.woff2`) | [lxgw-wenkai-OFL.txt](LICENSES/third-party/lxgw-wenkai-OFL.txt) |
| [EB Garamond](https://github.com/octaviopardo/EBGaramond12), by the EB Garamond Project Authors | The shadow theatre's English and pinyin (not in the current build) | [eb-garamond-OFL.txt](LICENSES/third-party/eb-garamond-OFL.txt) |

## Art, voices and sound

- The pixel art (sages, demons, worlds, the 学堂) was generated with OpenAI's Codex image generation from the prompts in `pixel/art/prompts` and `art/prompts`, then cut, keyed and reduced to pixel art by `tools/prep_pixel.py`.
- The voice clips were generated with [ElevenLabs](https://elevenlabs.io) (voices Martin Li, LiuPing, Yun and Zi Yue) on a paid plan.
- The sound effects are synthesized in code (`pixel/src/chip.js`); there is no recorded music.

These are released under the project's CC BY-NC-SA 4.0 license (see [LICENSE](LICENSE)), to the extent they are protected by copyright.
