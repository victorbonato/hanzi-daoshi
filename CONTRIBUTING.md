# Contributing to Hanzi Daoshi

Thank you for helping. Hanzi Daoshi is a small project and every kind of help counts, from one wrong tone reported to a whole new region.

## What helps most right now

- **Listening to the voice clips (native and fluent speakers).** Every HSK 1 word and many single characters were recorded with AI voices, and a speech recognizer flagged about 700 clips as doubtful across four voices (`audio/qa/doubtful.json`). Most are fine, but a TTS voice can misread a polyphonic character or get a tone wrong. Open an issue with the word, the voice, and what you hear.
- **Glosses and teaching lines.** The short meanings (`data/short.json`) and the master's lines about parts and origins (`data/teach.json`) were reviewed for HSK 1 only, and some hints are folk etymology. Corrections are welcome.
- **Playing and reporting bugs.** Say which game (学堂, lanterns, crane, letter writer, boss, Tower), the device and browser, and what happened. Etude's debug mode records strokes, which helps with writing bugs.
- **HSK 2 and 3.** Stages 32–83 are listed in `data/stages.json`; they need voice clips, worlds, demons and their bosses ([PLAN.md](PLAN.md), roadmap).
- **Art.** The lanterns, the crane, the clouds and the villagers are still drawn in code as placeholders. Art must look Chinese (ink wash, paper-cut, shadow puppets, gongbi or pixel art in that spirit).
- **Translations.** The glosses are English only; the data keeps a `pt` field for Portuguese, and other languages can follow.

## Working on it

[DESIGN.md](DESIGN.md) explains how the game works and lists every tool; [PLAN.md](PLAN.md) has the design reasoning and the roadmap.

```sh
node build.mjs                          # dist/pack.json, the deck to import into Etude
tools/fetch_sources.sh                  # only to rebuild data/ or the fonts: downloads CC-CEDICT, Make Me a Hanzi, hsk30 and the fonts into sources/
node tools/test_recog.cjs               # the stroke checker on all 655 characters
node tools/test_schedule.mjs            # the scheduler
```

Import `dist/pack.json` into a scratch collection to try it, so your own collection isn't touched:

```sh
export ETUDE_HOME=$PWD/.scratch/etude
etude pack import dist/pack.json
etude serve
```

You need [Etude](https://github.com/Zibhelina/etude) 3.2.1 or later. The game is an Etude card type: the card's code runs in a sandboxed frame and talks to Etude only through its card runtime.

- Keep pull requests focused: one fix or feature each.
- The shadow theatre (`theatre/`, `pixel/src/games/theatre.js`) is a shelved idea: it stays in the code but out of the build (`THEATRE=1 node build.mjs` turns it on). Please don't spend time on it without opening an issue first.
- Don't commit API keys. The voice tools read `ELEVENLABS_API_KEY` from the environment.

## License of contributions

By opening a pull request you agree that:

1. your contribution is your own work (or you have the right to submit it), and it is licensed under this project's licenses ([LICENSE](LICENSE)): PolyForm Noncommercial 1.0.0 for code, CC BY-NC-SA 4.0 for everything else; and
2. you also grant Victor Bonato a perpetual, worldwide, royalty-free, irrevocable license to use, change, sublicense and distribute your contribution under other terms, including commercial ones, so the project can be relicensed or published elsewhere later without tracking down every contributor.

You keep the copyright of what you contribute, and you are credited in the history of the project.
