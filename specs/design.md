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
- **3 tools** in the MVP: **trap** (place on floor), **meteor** (drop from above), **boulder** (roll from an edge).
- **Limited uses** per level. Out of tools = lose.
- **Shared cooldown escalation:** using any tool puts the others on a short cooldown. Chain several and the cooldown grows.

### Edge cases
- Two tools hit at once → Bob takes the first and dodges the second only if he has stamina.

## 3. Content as data

| File | One row is | Key fields |
|---|---|---|
| `data/tools.json` | a god tool | `id`, `name`, `kind` (entry in `src/hazards.js` `KINDS`), `cooldown`, `telegraph_ms`, `hitbox`, `effect`, `color`, `hint` |
| `data/worlds.json` | a world | `id`, `name`, `blurb`, `groups[]` (in play order) |
| `data/levels.json` | a level, any size, in play order | `id`, `name`, `group`, `tiles[]` (legend: `TILES` in `src/level.js`), `tools{}` (id → uses), optional `tunables{}` |
| `data/bob.json` | one of Bob's abilities | `id`, `label`, `about`, `unlock_group` (gained when that group is finished), `stamina_cost`, `stamina_per_s`, `trigger[]` (tool ids), `action` (entry in `src/bob.js` `ACTIONS`), `add{}` (passives: tunable += value) |

**Code map:** `src/level.js` data + progression · `src/world.js` tiles, boxes, RNG · `src/hazards.js` tools in play · `src/bob.js` Bob's state machine · `src/sim.js` game loop, cooldowns, outcome · `game.js` browser shell.

```json
{ "id": "meteor", "uses": 3, "cooldown": 1.2, "telegraph_ms": 600,
  "hitbox": { "w": 24, "h": 24 }, "effect": "kill_on_hit" }
```

Levels are **ASCII tile maps** in JSON, so the editor can come later and agents can write levels now.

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
  T[Title] --> L[Level select 1-3] --> P[Play] --> R[Result + Bob learned X] --> L
```

**Bob's stats panel** (stamina, health, current state) sits top-left. Reading it is the skill.

## 5. MVP (first build)

- [x] One screen, Bob as a state-machine runner with jump and stamina
- [x] 3 tools with shared cooldown escalation
- [x] Lose when tools run out or Bob exits; win when Bob dies
- [x] 3 levels from `levels.json`

**Tests** (`npm test`): every level is escapable with no input; dodge costs stamina; tired Bob panics; cooldowns escalate; no single tool wins every level (kill-criterion check); every level winnable by mixing tools.

## 6. Roadmap

| Issue | Status |
|---|---|
| MVP | Done |
| Visible Bob stats panel | Done |
| Bob unlocks double jump | Pending |
| Bob unlocks rope-swing | Pending |
| Bob unlocks smash | Pending |
| Level editor | Not planned |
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
