# Decisions (append-only)

Newest at the bottom. Never edit an old entry; add a new one that supersedes it.

| Date | Decision | Why | Supersedes |
|---|---|---|---|
| 2026-12-04 | Repo created from the hub epic; design plan in `design.md` | Do-first shortlist (Dec 2026) | |
| 2026-12-05 | Rules live in `src/sim.js` (pure: no DOM, seeded RNG); `game.js` only draws and handles input | Same code runs headless in `npm test` (CI already runs it) | |
| 2026-12-05 | Spawn and exit are `S` and `E` in the ASCII rows, not separate `spawn`/`exit` fields | One place to edit a level; can't drift apart | |
| 2026-12-05 | `tools.json` rows add `kind` (behaviour: trap/meteor/boulder), `color`, `hint`; a level's `tools{}` maps tool id → uses | New tools can reuse a kind as data only | |
| 2026-12-05 | `bob.json` moves add `action` (`jump_over`, `clear_zone`); MVP moves are `jump` (trap, boulder) and `backstep` (meteor) | Unlock issues add rows plus one action each | |
| 2026-12-05 | Tool uses are per level (Dan) | Spec open question; playtest | |
| 2026-12-05 | Panic picks randomly: blind (keeps running, ignores threats) or flee (runs away from the exit); `panic_flee_chance` 0.5 (Dan) | Dan's answer "1 or 3; rnd" | |
| 2026-12-05 | Bob keeps running while he thinks; think delay is reaction time | Makes `bob_think_ms` a real difficulty knob | |
| 2026-12-05 | Bob ignores new threats while dodging; he re-scans when the dodge ends | Spec edge case "takes the first, dodges the second only if stamina"; this is how you overwhelm him | |
| 2026-12-05 | Steps and pits are auto-jumped for free (no stamina) | "The AI does the platforming" | |
| 2026-12-05 | Trap arm time 800 ms (first draft 500) | Bot sweep: at 500 a trap-only bot won levels 1 and 2 by trapping Bob's landing; at 800 it wins only level 2. Bots are crude timing scripts, so this is a sanity check, not balance | |
| 2026-12-05 | "Out of tools" loses only once nothing in play can still hit Bob (no meteor/boulder live, no trap ahead of him) | Losing the moment the last tool is used would cancel its own hit | |
| 2026-12-05 | Title and level select are one screen | One fewer tap; level list is three buttons | |
| 2026-12-05 | Mobile: levels are landscape (640×384), so on a portrait phone the play area is ~370×220 px. Playable by touch, but the floating text over Bob is small | Desktop-first limitation; landscape phone is fine | |
| 2026-12-05 | Pushed straight to `main` (Dan) | | |
| 2026-12-05 | Stats panel (#44) is a DOM overlay at the top-left of the play area; taps pass through it | Text stays readable on phones (canvas text scales down) | |
| 2026-12-05 | "Overwhelmed" flashes when stamina is below the cheapest known dodge, not exactly 0 | Stamina regenerates continuously, so it is rarely exactly 0; below the cost is when he can't dodge | |
| 2026-12-05 | Mobile: the panel covers roughly the top-left 45% × 35% of the play area (sky in all three levels) | Keep level art out of that corner, or move the panel above the canvas if it gets in the way | |
| 2026-12-05 | `window.__killbob()` returns the live game (read-only debug and Playwright hook) | Lets the screenshot checks force states like 0 stamina | |
| 2026-12-05 | Status `live`; `shots` block starts level 1, rolls a boulder, then drops meteors at the canvas centre (hub steps can only click a selector, not aim); `og.jpg` added | Dan: put it live | |
| 2026-12-05 | `version: "1.0"` in `ddgd.json`; hub `/ddgd-version.js` shows tiny "Title v1.0" bottom-right while playing. Checked at 1440×900 and 390×844 touch: no sideways scroll, no overlap | Dan: version every game. Rule: live 1.0, wip/with repo 0.2, other 0.1 | |
| 2026-12-22 | Stamina is 5 pips; costs live only in `bob.json` (`stamina_cost`, plus `stamina_per_s` for held moves like sprint). Overwhelmed = cannot afford the cheapest triggered move | #11: stamina is the core resource and moves differ in price | 3 pips, 1 per dodge |
| 2026-12-22 | Bob is drawn from joints in `src/bob-art.js` (no sprites): one pose per state, body tinted by state colour; stamina is a pip arc over his head and is gone from the stats panel | #10: read stamina off Bob. Abstract style kept, so the template's optional art modules (`stack/art`) are not used | Boxed pips in the panel (2026-12-05) |
| 2026-12-22 | Bob's abilities come from finished groups (`bob.json` `unlock_group`); replaying an old level gives him the abilities he had there | #12. Tutorial unlocks after single levels, later worlds per group (Dan) | Per-level `bob_moves`, `unlock_level` |
| 2026-12-22 | Survival instinct (free, waits outside a landing zone) and Step back (1 pip, leaves the zone) are two rows; a tired Bob uses neither and panics | Waiting must be free per #17, but standing under a meteor still has to cost him, or meteors never wear him down | Single `backstep` move |
| 2026-12-22 | What Bob cannot cross, he turns back from (no jump: any step or ledge; with jump: walls over `jump_tiles_up`, gaps he cannot clear) | Lemming rule from #12, applied to everything | Always runs toward the exit |
| 2026-12-22 | Rules split into `src/{level,world,hazards,bob,sim}.js` with one registry entry per tool kind and per action; sim runs at 60 Hz | Later issues add an entry instead of editing a switch; half the cost for the balance bots | Everything in `src/sim.js` at 120 Hz |
| 2026-12-22 | Camera (`src/camera.js`) follows Bob by default; any pan releases the lock; F / Space / the Follow button toggles it | #9: levels can now be any size |  |
| 2026-12-22 | Touch: one-finger drag pans, tap places (on finger lift, if it moved less than `tap_slop_px`); pinch zooms. Mouse: left click places at once, right/middle drag pans | Dan chose drag = pan. A mouse has spare buttons, so it keeps instant placement |  |
| 2026-12-22 | `bob_speed` 90 → 76; trap 26 → 20 px wide; `dodge_jump_ttc` 0.12 → 0.07 | #9 asks for a slower Bob; his jump is shorter at that speed and must still clear a trap he sees | Earlier values |
| 2026-12-22 | Bob notices the next threat while dodging the current one, so he needs less thinking time when he lands | Trap-only bot beat every level by placing a second trap one jump ahead. Chaining now drains him instead of killing him outright | Ignores new threats while dodging (2026-12-05) |
| 2026-12-22 | Boulders enter `boulder_entry_px` from Bob on the side you tap, not from the level's edge | In a long level the edge is many seconds away | Rolls from an edge |
| 2026-12-22 | Out of tools: anything in flight lands first (`inFlight` in `KINDS`), then 3-2-1 over Bob's head and he wins. Same countdown if he has not moved for `stuck_s` | #14. Starting the clock while the last meteor is falling would cancel its own hit; placed traps do not hold the clock | "Nothing can still hit him" rule (2026-12-05) |
| 2026-12-22 | In the air Bob is committed: he keeps his take-off speed until he lands | Makes the landing trick readable (#13) and stops him braking in mid-air |  |
| 2026-12-22 | Tutorial prompts are data (`levels.json` `prompts[]`, run by `src/prompts.js`): the game freezes, a spotlight shows where, and `do` prompts only continue when that tool is used there (near taps snap to the light). Shown until the level is beaten; Skip tips always available | #13. Freezing plus snapping means a new player's first try works; a test plays exactly what the prompts say and must win |  |
| 2026-12-22 | 1-3 is meteor only, 1-4 trap + meteor, 1-5 is a closed tunnel where he cannot jump a boulder | #13 table. Checked with the planning bot over 20 games: trap-only never wins 1-5, meteor-only 10%, boulder-only always | Old tool sets of the first three levels |
| 2026-12-22 | Balance bots (`test/bots.mjs`): masher, and a planner that plays placements forward at novice / regular / expert skill. `npm run balance` prints win rates per level | Every level needs a winnable + not-by-one-tool test, and hand-written timing bots do not survive rule changes | Crude timing bots |
| 2026-12-22 | Breakable tile is `%`. Tools have `crater_px` (digs `%`) and `blast_px` (hurts Bob); a meteor digs but still only kills by touch | #22. Per-tool radii are data; tests cover holes he can climb and holes he cannot (countdown ends it) |  |
| 2026-12-22 | Terrain traps live in `src/traps.js`: pit, girder, spike plate, flame vent, swinging axe. Timers and sizes in tunables | #21 |  |
| 2026-12-22 | Pit trap: Bob only knows about it if he was in sight while it was arming; it opens `pit_delay_s` after he steps on it | A hidden drop with no tell would win every level; now it rewards placing it early |  |
| 2026-12-22 | Girders are 3 tiles tall and crumble after `girder_life_s` | Until Bob can climb or dig they would wall him in for good |  |
| 2026-12-22 | Bob waits for anything on a timer only if running through now would hurt (`safeToRun` plays the hazard forward); after `dodge_timeout_s` he goes anyway | One rule covers vents and axes; no stand-offs |  |
| 2026-12-22 | After waiting for a meteor he stands `wait_linger_s` longer | Gives the spike plate a fair window: shadow in front of him, he stops dead on the plate |  |
| 2026-12-22 | Units live in `src/units.js` (goomba, goblin, turret). Bob backs off from a walker once for free, then pays to jump it; hemmed in = he must pay at once | #19 / 2-2 "he turns back, sandwich him". Backing off for ever would stall the level |  |
| 2026-12-22 | Goblins only hurt with the swing, which has a wind-up; units fade after `unit_life_s`, turrets after `turret_bursts` bursts | Readable tell, and no level fills up for good |  |
| 2026-12-22 | Tool art moved to `src/hazard-art.js`; one entry per kind | Same registry idea as the rules |  |
| 2026-12-22 | Banana rain tuned so a fresh Bob survives about 70% and a tired one about 35% (200 seeds each) | First numbers killed a fresh Bob two times in three: a win button |  |
| 2026-12-22 | Tapping a sheep lights it (5 s) instead of placing a tool; unlit it goes off after 15 s | #20 |  |
| 2026-12-22 | Movement abilities live in `src/moves.js`: ACTS (slide, roll, wall run, wall kick) take Bob over until done; reflexes (roll, second jump) are checked every tick | #15. Folds in #4 (double jump) |  |
| 2026-12-22 | Gaps: he picks the cheapest crossing he can afford (plain jump free, then double jump, sprint, both); if tired he turns back and returns with more stamina | One planner, no per-level scripting |  |
| 2026-12-22 | Roll is a reflex for 2 pips when something is about to touch him on the ground; under 2 pips he is hit | Drain-then-hit is the puzzle of 3-4 |  |
| 2026-12-22 | New tile `=`: low barrier, solid top half | Something to slide under |  |
| 2026-12-22 | Combat lives in `src/combat.js`: stomp, sword, deflect (reflex, like roll), mining | #16 |  |
| 2026-12-22 | Sword recovery (0.2 s standing still) is the player's window | Source notes ask for it; it stops the sword being free |  |
| 2026-12-22 | Deflected bullets kill any unit they hit; deflected bananas vanish | Answers "bananas?" in #16 simply |  |
| 2026-12-22 | Smash (#6) and Mining both stay | Dan, 2026-12-22. Smash is a costly instant answer; mining is cheap and slow |  |
| 2026-12-22 | Smash needs 3 pips in hand (`min_stamina`) and costs 2; below that he jumps boulders again | #6: chooses smash or jump by stamina, as data, not a script |  |
| 2026-12-22 | Rope swing: Bob simulates the pendulum first and only swings if some release lands on ground; a falling Bob throws the rope regardless | First version fell short of about half the gaps |  |
| 2026-12-22 | New tile `o`: grapple point (air). Constants: `rope_*` in tunables | #5 |  |
| 2026-12-22 | Passives: numbers are data (`add`, `mul`); judgement is in `src/wits.js` | #17 |  |
| 2026-12-22 | See The Code: before a gap jump he waits while a tool of yours is ready and your cursor (or last tap) is near his landing; gives up after `hold_max_s` | Counter-play: look away, or waste a tool to make him go |  |
| 2026-12-22 | Big Brain: sees armed trapdoors; if his landing is baited he drops to the lower path, or waits | Alternative route as a rule, no fork tile needed |  |
| 2026-12-22 | With HP to spare, a fall costs 1 HP and puts him back on the last ground that is still there | Otherwise +1 HP means nothing against pits |  |
| 2026-12-22 | Setup phase: tools placed before Bob arrives are frozen until he clocks in; cooldowns run 3x faster meanwhile | #18. A gauntlet that burns out before he comes would be pointless |  |
| 2026-12-22 | Space = hold to skip during setup, camera lock otherwise | One key, never both at once |  |
| 2026-12-22 | Barks have their own randomness and never touch the rules | Same seed, same Bob, whether he talks or not (tested) |  |
| 2026-12-22 | Axe hangs shorter (90 px) and swings slower (3.6 s) so a patient Bob can also run past it; vents and axes are judged with a 0.05 s margin | Without Slide an axe was a certain kill, and vents killed him by rounding error |  |
| 2026-12-22 | A goomba won't climb out while Bob is standing on it; a cornered Bob jumps at once instead of backing into the wall | Dropping one at his feet was a free kill |  |
| 2026-12-22 | Worlds 2 to 6 are generated as stairs, valleys, ledges and tunnels on the same tile rules as World 1; tool counts are set so tapping at random usually loses and planning wins | #25 to #29. Measured with npm run balance, not guessed |  |
| 2026-12-22 | World 1 is always fully open; after it the next 2 unbeaten levels are open (`open_ahead`) | #24. A single hard level never blocks you, and the hub's screenshot steps still reach 1-5 in a fresh browser |  |
| 2026-12-22 | Holding a tool on touch pauses the game while its help is up; hovering with a mouse does not | #24. The finger that would play is busy holding |  |
| 2026-12-22 | The panel lists Bob's newest 5 moves and counts the rest | #24. By World 6 he has 21, which covered the level |  |
| 2026-12-22 | The editor's level is exactly a row of data/levels.json; Play this runs it through the same createGame | #7. Nothing to convert, so an export can't differ from what was tested |  |
| 2026-12-22 | In the editor, dragging paints and a Scroll brush pans; pasted levels can't set tunables, and their text is escaped | #7. Painting needs the drag. A level from a stranger should not be able to hang or script the page |  |
| 2026-12-22 | Difficulty limits are tested on every push: random tapping wins at most 2 in 3 on any level, a beginner at least 1 in 4, a regular or expert planner at least 7 in 10 | Asked for in the update. Fixed seeds, so the numbers never wobble; levels run in parallel (about 10 s) |  |
| 2026-12-22 | Sound effects are synthesised from notes in data/sounds.json; no audio files | Nothing to download or license, and a new sound is a data row |  |
| 2026-12-22 | Settings (sound, Bob talks, shake and slow motion) sit on the title screen and in the pause menu; motion follows the device's reduced-motion setting until changed | Polish pass |  |
| 2026-12-22 | Background blocks, dust, shake and slow motion live in src/backdrop.js and src/effects.js and only read the game | Polish pass. Tested: same game with or without them |  |
| 2026-12-22 | The play area on a phone may be up to 1.45x as tall as it is wide (was 1.15) | It left a quarter of the screen empty |  |
| 2026-12-22 | Hub screenshots use level 1-4: a trap and one meteor, then three quick frames with no clicks in between | In 1-5 Bob could die mid-capture and the result card blocked the next click. 12 fresh runs, 36 clean frames |  |
| 2026-12-22 | Art modules (stack/art) are not used: KiLLBOB is drawn from shapes in code, with its palette in data/tunables.json | Template check. There are no image files to manage |  |
| 2026-12-22 | Version 1.1 | Asked for with this update |  |
| 2026-12-23 | PR checks and live deploys use separate queues in deploy.yml | They shared one, so opening a PR cancelled the deploy that was running |  |
