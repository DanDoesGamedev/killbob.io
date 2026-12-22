# KiLLBOB — Design

> **One line:** Bob runs the level. You're an invisible god with a small, cooldown-limited toolbox (trap, meteor, boulder). Stop him before he reaches the exit. Bob learns new moves as you go.

| Status | Size | Players | Stack | Based on |
|---|---|---|---|---|
| Active | evening–weekend | solo; 2p asymmetric later | Vanilla JS + canvas; Bob's behaviour as tunables | Reverse platformer (you are the level), Lemmings, Trap Adventure |

**Kill if:** a playtester wins every level with the first tool and never reads Bob's stamina.

---

## 1. Core loop

```mermaid
flowchart LR
  S[Level starts, Bob runs] --> W[Watch Bob's stats]
  W --> U[Use a tool]
  U --> C[Cooldowns escalate]
  C --> B[Bob reacts: dodge, jump, tire]
  B --> X{Outcome}
  X -- Bob dead --> V[Win → next level, Bob learns a move]
  X -- Bob exits --> L[Lose]
  X -- tools gone --> L
  X -- still running --> W
```

- **Hook:** the AI does the platforming. You just click, but timing and reading Bob is everything.
- **Fail state:** Bob reaches the exit, **or** you run out of tools.
- **Win state:** Bob dies.

## 2. Rules

### Bob (finite state machine)

```mermaid
stateDiagram-v2
  [*] --> Run
  Run --> Think: threat seen
  Think --> Dodge: has stamina
  Think --> Panic: no stamina
  Dodge --> Run
  Panic --> Run: stamina back
  Run --> Exit: reaches door
  Dodge --> Dead
  Panic --> Dead
  Run --> Dead
```

- **Two beats per decision:** *think* (a delay that sets the difficulty), then *act*.
- **Stamina:** every dodge costs stamina. At 0 he can't dodge, so overwhelming him is the strategy.
- **Reaction-driven:** Bob reacts to threats he can see (falling meteor, boulder sound). It's "GOAP-style but not quite", per the Masterfile note.

### You (the god)
- **13 tools**, met a few at a time: trap, meteor, boulder, pit trap, girder, spike plate, flame vent, swinging axe, goomba, goblin, turret, sheep bomb, banana rain. How each works: `data/tools.json`, or the knowledge book in the game.
- **Limited uses** per level. Out of tools = lose.
- **Setup (World 6):** you place tools before Bob arrives; cooldowns run 3x faster meanwhile.
- **Shared cooldown escalation:** using any tool puts the others on a short cooldown. Chain several and the cooldown grows.

### Edge cases
- Two tools hit at once → Bob takes the first and dodges the second only if he has stamina.

## 3. Content as data

| File | One row is | Key fields |
|---|---|---|
| `data/tools.json` | a god tool | `id`, `name`, `kind` (entry in `src/hazards.js` `KINDS`), `cooldown`, `telegraph_ms`, `hitbox`, `effect`, `color`, `hint` (how to use it), `about` (how it behaves) |
| `data/worlds.json` | a world | `id`, `name`, `blurb`, `groups[]` (in play order) |
| `data/levels.json` | a level, any size, in play order | `id`, `name`, `group`, `tiles[]` (legend: `TILES` in `src/level.js`), `tools{}` (id → uses), optional `prompts[]` (tutorial), `prep`, `tunables{}` |
| `data/bob.json` | one of Bob's abilities | `id`, `label`, `about`, `unlock_group` (gained when that group is finished), `stamina_cost`, `stamina_per_s`, `trigger[]` (tool ids), `action` (entry in `src/bob.js` `ACTIONS`), `add{}` / `mul{}` (passives: change a tunable) |
| `data/barks.json` | what makes Bob talk | trigger → lines |
| `data/sounds.json` | a sound effect | event → notes (`wave`, `from`, `to`, `secs`, `gain`, `at`, `wobble`) |

**Code map**

| Part | Files in `src/` |
|---|---|
| Rules (no browser) | `sim` loop, cooldowns, outcome · `level` data, progression · `world` tiles, boxes, RNG |
| Bob | `bob` state machine · `moves` slide, roll, walls · `combat` sword, smash, dig · `rope` · `wits` Big Brain, See The Code · `barks` |
| Tools | `hazards` registry · `traps` · `units` · `thrown` · `hazard-util` |
| Drawing | `draw` · `bob-art` · `hazard-art` · `backdrop` · `effects` · `camera` · `levelup` |
| Screens | `menu` title, stage select, book · `editor` + `editor-model` · `tip` · `prompts` tutorial · `progress` saves, locks · `settings` · `sound` · `input` |

`game.js` is the browser shell that joins them.

```json
{ "id": "meteor", "uses": 3, "cooldown": 1.2, "telegraph_ms": 600,
  "hitbox": { "w": 24, "h": 24 }, "effect": "kill_on_hit" }
```

Levels are **ASCII tile maps** in JSON, so people, agents and the in-game editor all write the same thing.

### Tunables (`data/tunables.json`)

| Key | Meaning | Start |
|---|---|---|
| `bob_speed` | run speed (slow, so you plan ahead) | 76 |
| `bob_think_ms` | reaction delay (difficulty) | 350 |
| `bob_stamina_max` | pips; each move costs `stamina_cost` (and `stamina_per_s` while held) from `bob.json` | 5 |
| `stamina_regen` | per second | 0.5 |
| `cooldown_escalation` | extra cooldown per chained use | 0.4 |
| `shared_cooldown` | cooldown put on the *other* tools by any use | 0.5 |
| `chain_window_s` | uses closer than this count as a chain | 2.5 |
| `bob_sight_px` / `bob_hear_px` | how far ahead he sees traps/shadows / hears boulders | 170 / 420 |
| `dodge_jump_ttc` | jumps when contact is this many seconds away | 0.07 |
| `panic_flee_chance` | chance a tired Bob flees instead of running blind | 0.5 |
| `panic_recover_stamina` | stamina needed to stop panicking | 1 |

All other feel numbers (gravity, jump, speeds, sizes) are in the same file.

## 4. Screens

```mermaid
flowchart LR
  T[Title: name Bob, stage select, settings] --> P[Play] --> R[Result] --> P
  P --> U[Bob levels up] --> R
  T --> K[Knowledge book]
  T --> E[Level editor] --> P
```

**Bob's stats panel** (stamina, health, current state) sits top-left. Reading it is the skill.

## 5. MVP (first build)

- [x] One screen, Bob as a state-machine runner with jump and stamina
- [x] 3 tools with shared cooldown escalation
- [x] Lose when tools run out or Bob exits; win when Bob dies
- [x] 3 levels from `levels.json`

**Tests** (`npm test`, in CI): the rules, each tool and each ability; every level escapable with no input; no single tool wins every level (kill-criterion check); difficulty limits per level, from pretend players of four skill levels (`npm run balance` prints the table).

## 6. Roadmap

| What | Status |
|---|---|
| MVP, stats panel | Done (1.0) |
| 6 worlds, 35 levels, 13 tools, 21 abilities | Done (1.1) |
| Tutorial prompts, stage select, knowledge book, barks | Done (1.1) |
| Level editor | Done (1.1) |
| Sound, settings, graphics pass | Done (1.1) |
| 2p: human Bob vs human god (PeerJS) | Not planned |

## 7. Inspiration

- **Masterfile › Platformer › KiLLBOB:** everything above. FSM with think/act, reaction AI, stamina "can get overwhelmed", unlocks (rope swing, smash, energy blasts, double jump), the tool list, cooldown escalation, "player can see stamina/health".
- **Not in the note (marked):** 2p mode (human Bob vs human god) and the level editor are suggestions.
- **Prior art:**
  - **Trap Adventure / Level Devil:** the *victim's* side of troll platformers. KiLLBOB is the troll's side.
  - **Lemmings:** watching an AI walk into your level.
  - **Dungeon Keeper / Evil Genius:** playing the villain's tools.
  - **Kill the Hero-style flash games:** a crowded niche. Bob learning moves is the differentiator.

## 8. Open questions

- [ ] Energy blasts (in the note): Bob attacks *you*, by destroying tools? → after unlocks
- [ ] Does Bob remember what killed him last attempt? → strong idea, test after MVP
- [ ] Tool uses per level vs one shared pool for the run → playtest

---

Decisions go in [`decisions.md`](decisions.md) (append-only).
