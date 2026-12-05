# Hanzi Daoshi 汉字道士

A 16-bit game for learning Chinese characters: write them stroke by stroke to seal demons.

Hanzi Daoshi takes you from no Chinese to reading, hearing and writing the 246 characters of HSK 1 (HSK 2025), with their tones. It runs inside [Etude](https://github.com/Zibhelina/etude), a free study app, which schedules every stage with spaced repetition so you come back to each character just before you'd forget it.

Each stage brings four new characters, and each skill has its own game:

- **学堂, the schoolhouse**: an old master introduces each character, its parts and where it comes from; you watch it written and trace it over a red model, then write the stage's characters from memory. Untimed, about three minutes.
- **灯谜, lantern riddles**: reading. Pick the reading of the marked character.
- **仙鹤, the crane**: tones. Hear a word and swipe each syllable's tone; the crane flies the contour through gates of cloud.
- **代书, the letter writer**: listening. Write the character of a word you only hear.
- **The boss and the Tower**: demons close in, each carrying a word with one character missing. Write the missing character anywhere on the scene, in stroke order, and your sage strikes the demon it belongs to.

Every HSK 1 word has a recorded voice clip, the sound effects are Chinese instruments (each stroke plucks a guzheng note), and coins earned in runs buy new sages and inks.

| 学堂 · lesson | 灯谜 · reading | 仙鹤 · tones |
|:---:|:---:|:---:|
| <img src="docs/media/schoolhouse.webp" alt="The 学堂: the master introduces 一" width="240"> | <img src="docs/media/lanterns.webp" alt="Lantern riddles: read the marked character" width="240"> | <img src="docs/media/crane.webp" alt="The crane flies the tones of 一下" width="240"> |
| **代书 · listening** | **The boss** | **The Tower** |
| <img src="docs/media/letter-writer.webp" alt="The letter writer: write the character of a word you hear" width="240"> | <img src="docs/media/boss.webp" alt="The Black Bear Spirit: writing 西 to seal the demon carrying 东西" width="240"> | <img src="docs/media/tower.webp" alt="The Tower: writing 菜 in the bamboo forest" width="240"> |

## Play

1. Open Etude: [in the browser](https://etude.study/app/) with nothing to install, or the desktop app.
2. Go to **Market**, find **Hanzi Daoshi** and install it.
3. Study the deck. On a phone or a tablet, writing with a finger or a stylus feels best.

Status: region 1 (HSK 1) is complete: 62 stages, the boss and the Tower. HSK 2 and 3 are planned.

## Help wanted

Hanzi Daoshi is made by one person, and it needs native speakers, learners, artists and developers. The most useful help right now is **listening to voice clips**: a speech recognizer flagged clips of 195 words as doubtful, and only a human ear can tell which ones are actually wrong. See [CONTRIBUTING.md](CONTRIBUTING.md) for this and the other things that help, and open an issue for anything you notice while playing.

## For developers

```sh
node build.mjs     # writes dist/pack.json, the deck as an Etude pack
```

[DESIGN.md](DESIGN.md) explains how everything works, [PLAN.md](PLAN.md) the reasoning and the roadmap.

## License

Free to play, change and share, not to sell: the code is under the [PolyForm Noncommercial License 1.0.0](LICENSES/PolyForm-Noncommercial-1.0.0.md), and the art, voices and texts under [CC BY-NC-SA 4.0](LICENSES/CC-BY-NC-SA-4.0.txt). Dictionary data, stroke data and fonts come from other projects and keep their own licenses. Details in [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
