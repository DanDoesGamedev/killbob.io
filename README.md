# KiLLBOB

> Bob runs the level. You're an invisible god with a toolbox. Stop him.

**[▶ Play in your browser](https://dandoesgamedev.github.io/killbob.io/)** · [Hub](https://dandoesgamedev.github.io/) · [Roadmap & issues](https://github.com/DanDoesGamedev/killbob.io/issues)

![KiLLBOB gameplay](docs/screenshot.jpg)

## How it works

- A reverse platformer: the AI does the platforming, you set the traps.
- Tools like boulders and meteors have escalating cooldowns.
- Read Bob's stamina and time your strikes before he reaches the exit.

Inspired by *Lemmings* and *Trap Adventure*.

## At a glance

| | |
|---|---|
| **Status** | Live (v1.0) |
| **Players** | Solo |
| **Stack** | Vanilla JS + canvas |

## Development

| Need | Where |
|---|---|
| Design | `specs/design.md` |
| Decisions (append-only) | `specs/decisions.md` |
| Project rules for agents | `CLAUDE.md` |
| Run tests | `npm test` |
| Hub card | `ddgd.json` (synced hourly by the hub) |

Static site with no build step, deployed to GitHub Pages on push to `main`.

---
Part of [DanDoesGamedev](https://dandoesgamedev.github.io/) · Built from the [DDGD.io template](https://github.com/DanDoesGamedev/DDGD.io).
