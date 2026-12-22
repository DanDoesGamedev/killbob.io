# KiLLBOB

> Bob runs the level. You're an invisible god with a toolbox. Stop him.

**[▶ Play in your browser](https://dandoesgamedev.github.io/killbob.io/)** · [Hub](https://dandoesgamedev.github.io/) · [Roadmap & issues](https://github.com/DanDoesGamedev/killbob.io/issues)

![KiLLBOB gameplay](docs/screenshot.jpg)

## How it works

- A reverse platformer: the AI does the platforming, you set the traps.
- 35 levels in 6 worlds. 13 tools, from trapdoors to sheep bombs.
- Every tool you use puts the others on a cooldown, and chaining makes it longer.
- Read Bob's stamina: a tired Bob can't dodge. He learns a new move every few levels.
- Name him, read up on him in the knowledge book, or build your own level in the editor.

Inspired by *Lemmings* and *Trap Adventure*.

## At a glance

| | |
|---|---|
| **Status** | Live (v1.1) |
| **Players** | Solo |
| **Stack** | Vanilla JS + canvas |

## Development

| Need | Where |
|---|---|
| Design | `specs/design.md` |
| Decisions (append-only) | `specs/decisions.md` |
| Project rules for agents | `CLAUDE.md` |
| Run tests | `npm test` |
| Difficulty table | `npm run balance` |
| New level | build it in the game's editor, paste the JSON into `data/levels.json` |
| Hub card | `ddgd.json` (synced hourly by the hub) |

Static site with no build step, deployed to GitHub Pages on push to `main`.

---
Part of [DanDoesGamedev](https://dandoesgamedev.github.io/) · Built from the [DDGD.io template](https://github.com/DanDoesGamedev/DDGD.io).
