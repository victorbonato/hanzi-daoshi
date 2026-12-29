# Hanzi Daoshi 汉字道士 & Shanshui 3D 山水

A 3D ink-painting game (**Shanshui**, `3d/`) and the original 16-bit deck edition (`src/`, `pixel/`) for learning Chinese characters: build radicals, write characters stroke by stroke in 3D air-ink, trace tones, and seal demons.

## Play the 3D Edition (Shanshui)

The 3D edition is built directly into **[Etude](https://github.com/Zibhelina/etude)** under the **Games** tab (`/games/shanshui`) — no Market deck install required.

Four purpose-built 3D worlds, tied together by a per-skill **Daily Path (`修`)** with spaced repetition and calibrated difficulty tiers (`Calm 柔`, `Steady 稳`, `Storm 烈`, `Auto`):

- **道 Journey (Jade Ink Valley):** forge radicals, paint glowing 3D ink strokes with a floating jade spirit brush, and master tones across six chapter biomes.
- **妖 Demon Seal (Burning Pagoda Courtyard):** seal approaching ink demons, elites, and the Mountain Demon boss by writing the missing character in stroke order, with Qi Thunder (`雷`).
- **听 Listening (Rainy Scholar's Study):** hear spoken Mandarin words and write the missing character from memory.
- **灯 Lanterns (Midnight Canal Market):** read rising 3D festival lanterns before they drift into the night, lighting waterfront lamps and fireworks.

| 山水 · Jade Valley | 妖 · Demon Seal | 灯 · Lanterns | 听 · Listening |
|:---:|:---:|:---:|:---:|
| <img src="docs/media/shanshui-3d.webp" alt="Shanshui 3D Jade Valley" width="220"> | <img src="docs/media/shanshui-demons.webp" alt="Demon Seal in the Burning Pagoda Courtyard" width="180"> | <img src="docs/media/shanshui-lanterns.webp" alt="Lantern Riddles in the Midnight Canal Market" width="180"> | <img src="docs/media/shanshui-study.webp" alt="Listening Scribe in the Rainy Scholar's Study" width="180"> |

### Run the 3D Edition standalone

```sh
cd 3d
npm install
npm run dev       # local Vite dev server
npm run build     # production bundle
npm test          # unit tests (engine, modes, SRS, daily path)
```

## Legacy 16-bit Deck Edition

The original 16-bit HSK 1 deck (`build.mjs`, `src/`, `pixel/`, `data/`, `audio/`) remains in this repository for reference and local builds:

- **学堂, the schoolhouse:** character parts, origins, red-model tracing, and memory writing.
- **灯谜, lantern riddles · 仙鹤, the crane · 代书, the letter writer · The boss & Tower.**

| 学堂 · lesson | 灯谜 · reading | 仙鹤 · tones |
|:---:|:---:|:---:|
| <img src="docs/media/schoolhouse.webp" alt="The 学堂: the master introduces 一" width="240"> | <img src="docs/media/lanterns.webp" alt="Lantern riddles: read the marked character" width="240"> | <img src="docs/media/crane.webp" alt="The crane flies the tones of 一下" width="240"> |

```sh
node build.mjs     # writes dist/pack.json, the legacy deck as an Etude pack
```

[DESIGN.md](DESIGN.md) explains the 16-bit architecture and [PLAN.md](PLAN.md) the original roadmap.

## Help wanted

Native speakers, learners, artists, and developers are welcome — especially reviewing Mandarin voice clips, glosses, and expanding HSK 2–3 characters. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Free to play, change and share, not to sell: the code is under the [PolyForm Noncommercial License 1.0.0](LICENSES/PolyForm-Noncommercial-1.0.0.md), and the art, voices and texts under [CC BY-NC-SA 4.0](LICENSES/CC-BY-NC-SA-4.0.txt). Dictionary data, stroke data and fonts come from other projects and keep their own licenses. Details in [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
