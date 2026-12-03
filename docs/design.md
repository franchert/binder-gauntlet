# Binder Gauntlet — single-player tribe auto-battler (plan)

## Context
You want a Battlegrounds-style tribe auto-battler you can play solo against computer opponents that get harder, with no ads, no payments and no multiplayer. Binder-war (`c:\Users\franc\code\binder-war`) already has the 3×3 "binder page" layout you liked. But it is a multiplayer boss/PvP draft game with an Express/SQLite server, so the new game will be a **new, offline project**.

**Decisions you made:**
- Each turn is a shop phase followed by an automatic battle.
- A run is 12 turns with 4 lives. *(20 turns since content 0.3.0, still 4 lives — see §10.)*
- The game is an offline PWA (installable web app) with no server.
- Progression is a rating only. No unlocks and no permanent power upgrades, so your rating history stays comparable from run to run.

Working title and folder: `c:\Users\franc\code\binder-gauntlet` (rename freely).

---

## 1. Game design (recommended rules)

### Turn structure
1. **Shop phase.**
   - Gold is `min(2 + turn, 10)`.
   - Buying a unit costs 3, selling one gives back 1, and a reroll costs 1. You can also freeze the shop.
   - There are 6 shop tiers. Upgrading to the next tier gets 1 gold cheaper for each turn you don't upgrade.
   - You have a bench (hand) of 7 slots and a 3×3 board.
   - Three copies of a unit merge into a **Gilded** version with double stats and doubled effects. You also get to pick one card from the next shop tier.
   - Three Gilded copies merge into a **Diamond**: 4× printed stats and 3× effects, plus another next-tier pick (§10).
2. **Battle phase.** Your board automatically fights a ghost opponent (see §3).
   - If you lose, you lose 1 life. A draw costs nothing.
   - A battle that hits 120 activations ends in a draw.
3. The run ends after turn 20 or when your 4 lives run out.

### Grid and positions
The binder-war grid is reused, with 3 rows and 3 lanes:
- **Front row:** your melee fighters. They take hits.
- **Middle row:** flexible. Units here attack only if the cell in front of them in their lane is empty, or if they have Ranged.
- **Back row:** Ranged and support units sit here protected. A melee unit in the back row is a reserve.
- **Column collapse:** when a unit dies, the units behind it in its lane step forward. This keeps all 9 slots meaningful: put tanks in front and carries behind.

### Turn order (which unit acts next)
- The two sides alternate, one activation each.
- Within a side, units act in reading order: front row left to right, then middle row, then back row. A pointer advances and wraps around. Your placement controls who swings first.
- The side with more units goes first. If both sides have the same number, a seeded coin flip decides.
- **Start of Battle** triggers resolve before the first attack, using the same side order.

### Targeting (which enemy unit gets hit)
- **Default:** the attacker hits the frontmost enemy in its own lane. If that lane is empty, it hits the nearest lane instead, with ties broken by a seeded coin flip.
- **Forcing rules, in priority order:**
  1. **Guard.** Enemy front-row Guard units must be attacked first, whatever lane they are in.
  2. **Attacker targeting keywords** apply next:
     - Lunge hits the backmost enemy in its lane.
     - Hunter hits the enemy with the lowest health.
     - Wild hits a random enemy.
- **Damage:**
  - Melee attacks are a simultaneous exchange: each unit deals its attack to the other.
  - Ranged attacks get no retaliation. Ranged units pay for this with lower stats in the cost budget.

### Keywords
| Keyword | Effect |
|---|---|
| Guard | Enemies must attack this unit first (forced targeting) |
| Ward | Blocks the first instance of damage |
| Ranged | Attacks from any row and takes no retaliation |
| Cleave | Also hits the enemies on each side in the same row |
| Pierce | Excess damage carries into the unit behind |
| Venom | Destroys any unit it damages |
| Twin Strike | Attacks twice per activation |
| Rebirth | Returns once with 1 health *(and its battle-start attack, since 0.3.0)* |
| Infiltrate | Ignores Guard when choosing a target *(0.3.0, Corsair counter)* |
| Banish | Units it kills don't Rebirth or trigger On Death *(0.3.0, Wildkin counter)* |

### Ability triggers
Abilities are data, not code. Each one is described as `{trigger, condition?, selector, effect, amount, scaling}`. This is what lets the balance system put a cost on them automatically.

**Shop phase triggers:**
- On Play: when the unit is placed from the bench.
- End of Turn
- On Sell
- On Ally Summoned

**Battle triggers:**
- Start of Battle
- On Attack
- On Hurt: the unit takes damage and survives.
- On Death
- On Ally Death
- On Kill
- Enemy Summoned: an enemy unit is summoned mid-battle (only Wildkin summons in battle; Rebirth doesn't count)

**Effects:**
- Buffing attack or health (temporary or permanent). Shop-phase buffs are always permanent. A battle-trigger buff marked `permanent` also stays on the unit after the battle (Bone Pile; §13).
- Summoning a token
- Dealing damage
- Granting a keyword
- Gaining gold
- Adding a card to the bench

**Selectors:**
- The unit itself
- Adjacent units
- The unit's lane or row
- Random ally or enemy
- All allies of a tribe
- Leftmost or rightmost unit

### Starting tribes (original concepts; 4 for the first playable version, 6 at launch)
| Tribe | Identity |
|---|---|
| **Wildkin** (beasts) | Go wide with On Death summons and token payoffs |
| **Ironclad** (constructs) | Guard and Ward walls, and scaling a single big unit |
| **Restless** (undead) | Rebirth, On Ally Death snowballing, reserve units in the back row |
| **Emberkin** (elementals) | Shop-phase scaling: On Play and End of Turn buffs |
| **Corsairs** | Gold and reroll economy, Lunge assassins |
| **Arcanists** | Ranged back row, On Attack damage and spell-like pings |

Neutral units fill every shop tier. Each tribe has about 3 units per tier across 6 tiers, so roughly 18 per tribe plus about 12 neutrals.

---

## 2. Balance system

- **Cost budget (static).** `value = a·attack + h·health + Σ keyword cost + Σ trigger cost (effect × selector multiplier × trigger frequency)`. Each shop tier has a target budget. `npm run cards:audit` flags any card more than ±10% away from its tier's budget, so new cards start out balanced.
- **Bot drafters.** These are computer players that run the same shop logic you use.
  - **Value bot:** buys the best value-per-gold unit.
  - **Tempo bot:** upgrades its shop tier early.
  - **Committed bots:** one per tribe. Each takes its tribe's units whenever possible and places them sensibly, so we see each tribe at its best.
  - All bots use seeded randomness, so results are reproducible.
- **Tribe balance gate** *(superseded in Phase 5 by the head-to-head gate — see §7)*. `npm run balance -- --tribes --n 5000` runs N bot runs per committed bot. It compares each tribe's **90th-percentile board rating** (see §3) at checkpoint turns 4, 8 and 12.
  - **It passes** when every tribe is within **±50 rating points** of the cross-tribe mean at every checkpoint. That is about a ±7% win-rate swing.
  - **When it fails**, it exits with a non-zero code and prints the offending tribe and turn.
- **Head-to-head matrix.** Each tribe's peak boards fight each other at matched turns. This catches counter-relationships the averages hide.
- **Card outliers.** For each card, the CLI compares win rates of boards containing it against matched-rating boards without it, then lists the top and bottom 10 cards.

---

## 3. Run ranking and opponents

### Board Rating (BR) — one rating scale for every board on every turn
- **Anchor ladder.** About 60 frozen anchor boards are drawn from bot runs, covering everything from a weak turn-1 board to a strong turn-12 board.
  - A round-robin of 200 simulated fights per pair fits Elo ratings to all the anchors at once (Bradley-Terry fit).
  - The scale is pinned so the median turn-1 board is 1000.
  - The anchors are rebuilt only when the content version changes.
- **Rating any board.** A board fights about 12 anchors chosen adaptively near its estimated level, 20 fights each, and the rating that best fits those results becomes its BR.
  - That is roughly 240 small simulations, so it runs in a Web Worker in well under a second.
- **Par curve.** `Par_t` is the median bot board rating at turn t.
  - **Board offset** = `BR − Par_t`, meaning "how strong this board is for its turn."
  - Offsets can be compared across runs and turns. That gives you the turn-by-turn power curve for any run.

### Ghost pool
- A bundled JSON file holds bot boards for each turn, generated by `npm run ghosts:build`. There are about 300 boards per turn, spread across offset bands.
- Your own boards are snapshotted after every battle and added to a local pool in IndexedDB.

### Opponent selection ("same scale as the run")
- When a run starts, its **Run Scale** = your Player Rating (PR).
- On turn t, the target opponent rating is `Par_t + PR_offset + ramp(t)`.
  - `ramp(t)` is a gentle climb (default +8 per turn) so later fights feel tougher.
- The game picks a random ghost from turn t whose rating is within ±40 of the target. If none is found, the window widens.
- **Overwhelm margin:** after a battle, the summed tiers of your surviving units. A big margin counts as a decisive win.

### Player Rating (progression)
- PR is measured on the offset scale. A starting PR of 0 means "plays at par." It is shown as a ranked number, `1500 + PR`, with rank bands Bronze to Mythic.
- **After every battle:**
  - Expected score: `E = 1 / (1 + 10^((oppOffset − PR) / 400))`.
  - **Actual score S:**
    - A win scores 0.75–1.0, scaled by the overwhelm margin.
    - A draw scores 0.5.
    - A loss scores 0.0–0.25, scaled by how close it was.
  - Update: `PR += K·(S − E)` with `K = 20`.
- **Run summary screen:**
  - Wins and losses
  - Run performance: average board offset across the run
  - A chart of your board's BR against Par for each turn
  - The change in your rating
- **Positive run:** you finished above the offset your opponents were drawn at.

### Unranked runs (added 2026-11-29)
- From the home screen you can start an **unranked run** at a difficulty you pick: one of the rank tiers (Bronze to Mythic).
- The run's scale is fixed at that rank for all 20 turns: `rankScale(rank)` is the middle of the rank's displayed band.
  - Bronze and Mythic have open ends, so they sit one band width (150) inside their edge: Bronze 1325, Silver 1475, Gold 1625, Platinum 1775, Diamond 1925, Mythic 2075.
  - Opponents are picked exactly as in ranked play (`Par_t + scale + ramp(t)`), only with that scale.
- **The Player Rating never moves** in an unranked run. Battles store no `ratingDelta`, and `bestPr` is untouched.
- Your boards are still rated and added to the local ghost pool, because Board Rating doesn't depend on PR.
- `RunState.unranked = { rank }` marks the run, and the history entry copies it. The field is optional, so runs saved before this feature still load as ranked and no schema bump was needed.
- Only one run can be active at a time, ranked or unranked.

---

## 4. Architecture (volleyball-manager monorepo pattern)
```
binder-gauntlet/
  packages/engine/        pure TS, no DOM; vitest
    src/rng.ts            port of binder-war/server/services/rng.js (FNV-1a + mulberry32, seeded)
    src/types.ts, schemas.ts (Zod content + save schemas)
    src/effects.ts        trigger/selector/effect interpreter (data-driven)
    src/combat.ts         activation order, targeting, collapse, keywords → BattleEvent[] log
    src/shop.ts           economy, tiers, triples, bench
    src/run.ts            12-turn/4-life run state machine
    src/rating.ts         anchors, BR estimation, par curve, PR update
    src/opponents.ts      ghost selection
    src/bots.ts           Value/Tempo/Committed drafters
  packages/content/       tribes/*.json, neutrals.json, keywords.json, CONTENT_VERSION
  tools/balance/          CLIs: balance, cards:audit, ghosts:build (writes apps/web/public/data/*.json)
  apps/web/               Vue 3 + Vite + Pinia + TS, PWA
    components/BinderGrid.vue   adapted from binder-war/src/components/BinderPage.vue (3 rows, collapse anim)
    components/UnitCard.vue     attack/health card (adapt binder-war CardComponent.vue)
    views/Home, Shop, Battle (replays the combat event log), RunSummary (BR vs Par chart), History
    workers/rating.worker.ts
    public/manifest.webmanifest, sw.js   (pattern from _untracked/wordgames)
```
- **Combat log, not combat state.** The engine returns a list of events, and the battle view only plays them back. The game itself, the simulations and the balance CLI therefore all run the identical engine.
- **Persistence.** Ratings, run history and the local ghost pool live in IndexedDB, with settings in localStorage. Saves carry a schema version, and every read is wrapped in try/catch.
- **Rating stays valid when content changes.**
  - Every ghost and every PR entry is tagged with the `CONTENT_VERSION` it was rated under.
  - When the version changes, your local ghosts are re-rated lazily in the worker.
  - PR is kept as-is, because offsets are relative to par.

## 5. Build phases
0. **Scaffold.** Workspaces, TypeScript configs, vitest, a CLAUDE.md and a design doc in `docs/`. Git init.
1. **Engine combat.**
   - RNG port, combat order, targeting, collapse, all keywords, the trigger interpreter.
   - 2 tribes plus neutrals.
   - Tests for determinism, Guard forcing, collapse, Rebirth/Ward, and On Death chains.
2. **Shop and run loop.** Economy, triples, bots, the run state machine, and a headless `npm run demo` that plays a bot run.
3. **Rating system.** Anchor fitting, BR estimation, par curve, `ghosts:build`, PR update, and the balance CLI gates.
4. **Web app.** Shop and board drag-and-drop, battle replay, run summary chart, home screen with rating and rank, history.
5. **Content and balance pass.** Grow to 6 tribes (about 120 units), get `cards:audit` and the tribe gate green, and rebuild the ghosts.
6. **PWA and polish.** Manifest, service worker, icons, safe-area CSS for mobile, animations.

## 6. Verification
- **Engine tests:** `npm test` (vitest).
  - The same seed must produce an identical event log.
  - There are targeted rule tests for every keyword and trigger.
- **Headless run:** `npm run demo -- --seed 42` prints a full bot run with turn-by-turn BR and offset.
- **Balance:**
  - `npm run cards:audit` and `npm run balance -- --tribes` must both exit 0.
  - The rating sanity check confirms that a board rated +200 above another wins about 76% of 1,000 simulated fights.
- **UI:** use the browser-verify skill (Playwright) to play a full 12-turn run on the Vite dev server. It checks:
  - buying, placing and selling units
  - the battle replay
  - the PR update on the summary screen
  - IndexedDB persistence across a reload
  - zero console errors
- **PWA:** check in system Chrome that it works offline after the first load, as wordgames was checked.

---

## 7. Implementation notes (2026-11-23, Phases 0–4)

What changed from the plan above while building, and why:

- **Content is typed TS, not JSON** (`packages/content/src/*.ts`) — compile-time checking of
  ability data; still pure data.
- **Lane collapse happens before the battle too**, so "middle row attacks if the cell in front is
  empty" reduces to: only the front unit of each lane attacks unless it has Ranged.
- **Board Rating calibration**: Elo fitted on anchors is compressed (battles are near-deterministic),
  so `ghosts:build` fits a stretch factor (~×2.3–2.6) on simulated pairs and re-pins turn-1 par to
  1000. After calibration a +200 gap predicts 76% and wins ~76% in simulation.
- **Adaptive rating**: `rateBoard` keeps adding anchor rounds until a round has mixed results
  (bracketed); 7 anchors per turn (quantiles 2–98%).
- **Tribe gate statistic**: top-quartile mean instead of p90 (p90 at n=300 had ~±40 seed noise;
  top-quartile mean ~±25). Default n=400.
- **Static audit tolerance**: ±30% (was ±10%). Sims showed the static weights mis-price several
  effects (End of Turn buffs overvalued, Guard overvalued, Ally Dies undervalued); the sim gate is
  the authority, the audit catches typos and wild outliers.
- **Persistence**: profile + active run use synchronous localStorage (an async IndexedDB write was
  lost when the page closed immediately after an action — found in browser verification);
  local player ghosts use IndexedDB.
- **Committed bots** take tribe cards with a +10 bias and penalise other tribes' cards by 10, so
  they genuinely represent "the tribe at its best".

### Balance status at end of Phase 4 (4 tribes)
Gate not yet green. After 7 hand-tuning passes the worst cell went from ±222 to ±81; 9 of 12
cells pass. Out of gate on the final run (n=400): Wildkin T8 −54, Wildkin T12 +60, Restless T12 −81.
Head-to-head, Wildkin's top-decile turn-12 boards beat every other tribe's ~75% of the time (wide
boards of summons absorb the other tribes' single big threats) — a counter-structure the
anchor-based rating doesn't fully capture, worth watching. Hand-tuning four coupled tribes
oscillates, so Phase 5 should add an **automated tuner**: nudge stats of the cards the outlier
report flags for the out-of-gate tribe/turn, rebuild, rerun, repeat until green.

## 8. Phase 5 notes (2026-11-24): six tribes, head-to-head gate, auto-tuner

**Content 0.2.0** — 82 cards: Corsair and Arcanist added (12 each), all six tribes in the shop.
- New shop trigger **On Reroll** (fires on board units per reroll, `limit` is per turn). Bots spend
  leftover gold on rerolls when a board unit grows from them (otherwise the gold is lost anyway).
- Corsair = gold (On Sell / On Play), On Reroll growth, Lunge assassins. Arcanist = Ranged back row
  pinging On Attack, Guard wardens, Runescribe granting Ranged.
- Static gold value raised 1.6 → 2.5 per gold: Corsair's early gold cards were strong at turn 4 but
  priced cheap, which also blocked the tuner from trimming them.
- Card text now says "(N× per turn)" for limited shop triggers.

**Balance gate redefined (user decision 2026-11-24): head-to-head, not the rating ladder.**
- Why: tribe offsets measured against the ladder's anchor boards moved ~100 points every time
  `ghosts:build` re-picked anchors — matchups are non-transitive (Ironclad walls beat some board
  shapes, lose to others). The tuner kept chasing a moving target (Ironclad T12 +79 on the tuner's
  ladder, −58 after the rebuild).
- Gate now: each committed bot plays 1200 runs; its top-quartile boards at turns 4/8/12 are its
  peak; 100 peaks per tribe fight every other tribe's peaks (each pairing from both sides). PASS when
  every tribe's mean win rate vs the field is 40–60% and no single matchup exceeds 70%.
- Peaks are picked with a quick rating (only the ranking matters). Sampling noise: 50 peaks at
  n=600 swung T12 cells ±13 points between seeds; 100 at n=1200 swing ±2–4.
- The ladder table and card outliers are still printed, as information.

**Auto-tuner** (`npm run balance:tune`): greedy hill-climb on attack/health only, same objective as
the gate (Σ (field − 50)² + penalty for matchups over 65%). Worst cell → candidate cards of that
tribe ranked by presence on its peak boards → ±1 keeping the card's shape, inside the ±30% static
budget and ±4 drift; group moves for far-off cells; recently rejected moves are skipped. Runs on a
worker pool (`tools/balance/src/pool.ts`, 11 workers here). Stat-only tuning can't fix a tribe whose
*curve* is wrong (Corsair early-strong/late-weak, Emberkin abilities squeezed to 2/3 bodies) — those
got ability changes (Dread Captain aura, Inferno Djinn +1/+1, Ember Lord, Cutthroat).

**Result** (`npm run balance`, two fresh seeds, field win rate %):

| tribe | T4 | T8 | T12 |
|---|---|---|---|
| Wildkin | 41–43 | 47–49 | 54–57 |
| Ironclad | 50–51 | 54–55 | 41–44 |
| Restless | 52–54 | 50–51 | 51–54 |
| Emberkin | 50–54 | 45–50 | 53–54 |
| Corsair | 50–53 | 49–50 | 51–52 |
| Arcanist | 51–52 | 48–51 | 43–45 |

Both PASS; no matchup above 70%. Weakest margins: Wildkin T4, Ironclad T12, Arcanist T12.

**UI**: the selection's Buy / Sell button moved into the sticky bottom bar (replacing Auto-arrange
while something is selected) — on a phone it used to sit below the fold behind the bar.

## 9. Phase 6 notes (2026-11-24): PWA, drag and drop, animation

**PWA.** `public/manifest.webmanifest` (standalone, portrait, maskable icon), icons in
`public/icons/`, theme-color per colour scheme, `base: './'` so the build runs from any path.
`swPlugin.ts` generates `sw.js` at build time from the real bundle (hashed JS/CSS, rating worker,
ghost bundle, public files); cache name = content hash, old `bg-*` caches dropped on activate.
Pages are network-first (new builds arrive when online), everything else cache-first. Registered only
in production builds. Verified in headless Chrome on `vite preview`: manifest has no errors (the only
installability note is "in-incognito", from the throwaway profile), page controlled, 12 files cached,
then offline: reload → start/continue → buy → place → fight (board rating in the worker) → next turn,
no console errors. Installing on a phone needs HTTPS hosting.

GitHub Pages (2026-12-03): `.github/workflows/deploy.yml` publishes on push to `main`. Pages sends
`max-age=600`, so the precache fetches with `cache: 'reload'`; otherwise an install right after a deploy
could keep the previous page or art offline. Cache writes now clone the response before returning it.

Two production-only bugs found on the way (the dev server hid both):
- The bundle contained **Pinia twice** (app crashed on load) because the `@` alias was an absolute
  path whose drive letter case differed from other imports on Windows. Alias is now `'/src'`.
- Offline, every cached script **missed** because of `Vary: Origin`; lookups use `ignoreVary`.

**Drag and drop** (`lib/dragDrop.ts`), alongside tap-to-select: shop → page (buy + play) or hand
(buy), hand → page (play), page → page (move/swap), hand/page → shop row (sell, the row turns into a
"Drop here to sell" zone). Pointer events, so it works with touch: press-and-hold ~200 ms starts a drag
and a quick swipe still scrolls. Verified with mouse and with CDP-emulated touch; **not yet tried on a
real phone**.

**Animation.** Units land when they appear on a page (played, summoned), shop/hand cards deal in after
rerolls, attackers lunge toward the other page instead of just growing. All motion is disabled under
`prefers-reduced-motion`.

**Shop layout (revised 2026-11-24).** Shop row on top, then the binder page with a narrow 104px
column beside it: turn, lives, gold, tier, Tier up / Reroll / Freeze, the contextual Buy · Sell ·
Auto-arrange button and Fight. The sticky bottom bar is gone, and Fight is visible without scrolling
on a 375×667 phone. Card inspection is a popover next to the tapped card (`components/CardPopover.vue`):
- below shop offers and above hand cards; for board cells, above (front row: below), anchored to the
  static slot so move animations don't drag it;
- kept within the binder's width when the card is over it, so the side column stays visible;
- `pointer-events: none`, so taps on slots it covers still play/move (only × is clickable; Esc closes).

**Battle layout (same day).** Both pages share one width computed from the viewport height
(`.field` in `BattleView.vue`), so the bar, two pages and the result banner fit on one screen with no
scrolling (checked at 375×667, 480×900, 1280×720). The result is a compact one-row banner with
`z-index` above the units (it used to render underneath them). Battle inspection uses the same
`CardPopover`. `UnitCard` has a container query that drops to a one-line name and smaller rows when a
card is under 74px tall.

## 10. Diamonds, 20-turn runs, Unit Library (2026-11-24, content 0.3.0)

**Diamond.** Three Gilded copies of one card merge into a Diamond (user's call: **4× printed stats,
3× ability strength**; Gilded stays 2×/2×). Buffs above each copy's own base carry over, keywords
are unioned, and the merge queues a next-tier discover. The modal says "Diamond!". Engine:
`UnitInstance.diamond` (implies `gilded`), with `rankOf` / `statMult` / `abilityMult` in
`types.ts` used everywhere the old `gilded ? 2 : 1` was. Battle margin counts Diamond as tier + 2. The
board encoding's last field is now the rank 0/1/2 (old 0/1 still decodes).

**Diamonds are rare by construction.** At tier 6 the shop draws evenly from ~82 cards, 6 per roll,
so a specific card appears ~0.07 times per roll; nine copies inside 20 turns seldom happens. Bot
runs: boards average 3.3 Gilded units at T20, but only 0.6% of runs ever make a Diamond. A much
stronger bot chase bonus didn't change that, so bots got only a mild one (+2 per Gilded copy, +8 when
the buy completes a Diamond). A focused human (freeze, hold copies in hand) does better. If Diamonds
should be common, the lever is shop supply (e.g. weighting offers toward cards you own), not stats.

**20 turns, 4 lives** (user kept 4 lives). `RUN_TURNS = 20`, `RUN_SCHEMA = 2`.
- Ghosts and anchors cover T1–20 (140 anchors, ~4.3 min build).
- Par keeps rising ~300 BR/turn through T20: buffs keep compounding after the tier cap.
- The decisive margin is capped at its turn-12 value (20), because surviving-tier margins plateau
  once tiers do.
- Gate checkpoints are now T5/10/15/20.

**Unit Library.** On Home, "Unit library" opens `views/LibraryView.vue`:
- one tab per tribe plus Neutral;
- one row of card tiles per tier, plus a "Summoned" row for tokens;
- rows aren't interactive; tapping a card opens the shared `CardPopover` with `CardDetail show-ranks`
  (Gilded and Diamond stats).

**Shop gold** is on its own line at 1.7rem (twice the status text).

## 11. Designed counters (2026-11-24, content 0.3.0)

The user wants rock-paper-scissors texture between tribes: a readable mechanic that beats one tribe is a
strategic challenge, not a balance bug. There are two triangles, and matchups between them stay neutral:

- **Walls vs reach**: Arcanist ▶ Ironclad ▶ Corsair ▶ Arcanist
- **Death vs growth**: Wildkin ▶ Restless ▶ Emberkin ▶ Wildkin

| Owner | Card (T4) | Mechanic | Beats |
|---|---|---|---|
| Arcanist | Dispeller | Start of Battle: remove Ward from 2 random warded enemies (plus Storm Weaver's all-enemy ping) | Ironclad |
| Ironclad | Thornplate | Guard; On Hurt: 1 damage to the attacker (3× per battle) | Corsair |
| Corsair | Sapper | Lunge + Infiltrate (ignores Guard) | Arcanist |
| Wildkin | Stalker | Hunter + Banish; On Kill: +1/+1 (3× per battle); Start of Battle: give adjacent Wildkin Banish | Restless |
| Restless | Blight Wisp | Wild + Venom | Emberkin |
| Emberkin | Ashbringer (5/7) | Enemy Summoned: deal 3 damage to it | Wildkin |

The engine gained the `infiltrate` and `banish` keywords, an `attacker` selector (the last enemy that
hurt the unit) and a `removeKeyword` effect. The Triangle B fix added the `onEnemySummoned` battle
trigger with a `summoned` selector (the unit just summoned). Enemy selectors for the effect only pick units that have
the keyword. The battle log has a new `unkeyword` event.

**Gate.** `ACCEPTED_COUNTERS` in `tools/balance/src/tribeEval.ts` lists each pair with its reason. A
listed matchup may reach **75%** (user's choice) instead of 70%. Between 70% and 75% the gate marks it
† and reports "accepted at T…: <reason>"; above 75% it still fails. Every tribe's field win rate must
still be 40–60%. The tuner's matchup penalty for these pairs starts at 70% (65% otherwise), so it
doesn't fight them.

## 12. 20-turn balance pass (2026-11-25, content 0.3.0)

**Result: the gate passes on two fresh seeds, `c12` and `c13`, with ghosts rebuilt.** Every field
rate is within 40–60% at T5/10/15/20, every plain matchup is ≤ 70%, and designed counters are ≤ 75%.
Worst cells:

| Seed | Low field | High field | Highest counter |
|---|---|---|---|
| c12 | Arcanist T15 42% | Wildkin T15 58% | Ironclad ▶ Corsair T20 72% † |
| c13 | Arcanist T15 42% | Arcanist T20 59%, Emberkin T15 59% | Ironclad ▶ Corsair T15 74% † |

Margins are thin. T15 is the crowded checkpoint, and seed noise is ±2–4 points per cell.

**How we got here:**
1. Ability changes for 20 turns (Corsair and Emberkin shop-scaling nerfs, Arcanist and Restless late
   hooks, and Rebirth returning with its battle-start attack).
2. Four `balance:tune` passes (the last on seed `tune11`, n=1200).
3. Hand passes driven by the gate.

**Hand changes after tuner pass 4:**
- **Overseer** grants Ward to Ironclad allies in its **lane**, not adjacent (see the ablation below).
- **Thornplate:** reflect 2 → 1, 4/8 → 4/9.
- **Bastion Prime** 10/13 → 9/13.
- **Foreman** 2/6 → 3/6; **Plating Smith** 3/4 → 3/5.
- **Sapper** 5/7 → 6/7; **Buccaneer** 6/8 → 6/9; **Pirate King** 8/11 → 9/11.
- **Archmage** 4/5 → 5/6; **Lorekeeper** 4/6 → 5/7; **Spellblade** 6/7 → 7/8; **Storm Weaver** stays 6/9.
- **Blaze Wyrm** 7/9 → 6/9; **Living Volcano** 6/7 → 6/6.
- **Primal Behemoth** 8/8 → 8/9.

**Ablation is how counter reasons get checked.** Strip one mechanic, then re-fight the *same* peak
boards (200 runs per tribe, 40 peaks). Keywords live on `UnitInstance`, not just `CardDef`, so a
keyword ablation must strip them from the decoded units; editing the content index does nothing.
Findings:
- **Ironclad ▶ Corsair** (74% at T15): Ward is the whole counter. Without Ward (keyword and grants)
  Ironclad drops to 24%; without Overseer's grant alone, 61%. Guard *hurts* Ironclad here (79%
  without it), and giving every Corsair Infiltrate also raises Ironclad to 78%. Thornplate's reflect
  changed nothing, and it appears on only 5–19 of 100 peak boards.
- **Corsair ▶ Arcanist** (72% at T15): Pirate King's On Kill team buff drives it (64% without it),
  and Lunge is second (67%). Sapper's Infiltrate is worth under 1 point. Arcanist's own Guard and
  Ward are what hold it back (79% / 77% without them).
- **Arcanist ▶ Ironclad** (59% at T20): Storm Weaver's all-enemy ping pops Ward (44% without it),
  then Grand Magus (51%) and Dispeller (55%).

So the T4 counter cards are mostly not what produces the counters. Bots rarely keep T4 cards into
T15+ boards. The reasons in `ACCEPTED_COUNTERS` now name the mechanics measured above.

**Triangle B fix (2026-11-25).** Before the fix, Triangle B didn't work:
- Wildkin ▶ Restless ran *backwards* (36–43% at T15/T20).
- Restless ▶ Emberkin was 37–47%.
- Emberkin ▶ Wildkin was 42–58%.

Cause: design overlap. Banish sat on Emberkin but naturally beats Restless's Rebirth, and Hunter
finishing reborn 1-health units fed Restless's Ally Dies buffs. The user approved moving Banish to
Wildkin.

Area damage failed as the anti-Wildkin tool:
- A 1-damage ping on attack added 2–4 points.
- A 2-damage ping went over budget and pushed Emberkin to 77% vs Arcanist, yet still lost to Wildkin at T20.
- Board-wide pings pop Ward and kill casters. Every summon they kill also fires Wildkin's Ally Dies buffs.
- "Give adjacent Emberkin Cleave" was far worse (Emberkin 76% field at T15, 88% vs Arcanist).

The user then chose a new **Enemy Summoned** trigger. Only Wildkin summons in battle, so it touches
nothing else.

Quick matrix (200 runs, 40 peaks, quick ratings), with ablation backing each reason:
- **Wildkin ▶ Restless 57–59%.** Removing Banish drops Wildkin to 38–44%. Hunter is worth nothing.
- **Restless ▶ Emberkin 67%.** Rebirth is everything (under 10% without it). Blight Wisp's Venom adds about 5 points.
- **Emberkin ▶ Wildkin 70%.** Ashbringer (2 damage) was worth about 10 points. Raising it to 3
  damage at 5/7 (kills Wolves, keeps it in bot drafts) took the matchup from 55% to 70%.
  Emberkin's other matchups didn't move.

Final gate after rebuilding ghosts: **PASS on fresh seeds `c18` and `c19`.** Getting there took
three small stat moves: Smuggler 5/7 → 5/8 and Hoard Wyrm 7/9 → 8/9 (Ironclad ▶ Corsair had touched
75% at T15 on c14), and Blaze Wyrm 6/9 → 6/8 (Emberkin T15 field hit 60% on c17).

Designed counters at T15 / T20 across c18 and c19:

| Counter | T15 | T20 |
|---|---|---|
| Arcanist ▶ Ironclad | 56–58% | 66–67% |
| Ironclad ▶ Corsair | 63–68% | 61–63% |
| Corsair ▶ Arcanist | 68–70% | 61–63% |
| Wildkin ▶ Restless | 60–63% | 60% |
| Restless ▶ Emberkin | 63–68% | 65–69% |
| Emberkin ▶ Wildkin | 57–63% | 68–71% † |

Every designed winner now wins its matchup late.

## 13. Tier 1 pass and permanent battle buffs (2026-11-25, content 0.3.0)

A turn-1 matchup table (every buyable Tier 1 unit vs every other, one unit per side, since turn 1 has 3 gold and a unit costs 3) showed Apprentice winning 94% and never losing. Turn 2 (the turn-1 unit plus a second Tier 1 buy, leftover gold spent on a reroll) was the same story: 83%, and 13 of 14 units' best turn-2 board included Apprentice.

**Judging turns 1–2.** Units split into *tempo* units, which should land near the middle, and *payoff* units (Bone Pile, Lookout, Deckhand, Ember Mote), which trade early fights for growth or gold later. A low turn-1/2 score for a payoff unit is the price of a deliberate choice, not a balance problem (user decision).

**Engine: permanent battle buffs.** `buff` effects take `permanent?: boolean`.
- Combat records the gains per board unit uid in `BattleResult.permanent` (per side). Summoned tokens have no uid and keep nothing. Rebirth doesn't erase recorded gains. The `buff` event carries `permanent: true`, and the battle view captions it.
- `fight()` applies side 0's gains to `run.shop.board` via `applyPermanent`. The locked battle board is untouched.
- **Bot runs never fought**, so a permanent buff would never grow on ghosts. `playBotRun` now has a board holding a permanent-buff card fight a sparring `value` bot (its own seed, advanced lazily) each turn and keep the gains. Boards without one skip the fight, so other tribes' runs are unchanged.
- `value.ts`: a permanent battle buff is priced at `PERMANENT_BATTLE_BUFF = 3`× (vs 0.7 for a one-fight buff).

**Bone Pile: Ally Dies: Gain +1/+0 permanently (1×).** Uncapped, Bone Pile reached a median 25 attack by turn 15 and 38 by turn 20 in Restless bot runs. Capped at once per battle it grows about +1 per fight: median 4 at T10, 11 at T15, 16 at T20, still on 1 health. That is close to Ember Mote's End of Turn growth.

**Stat changes.** These were picked on the turn-1 and turn-2 tables. Before → after:

| Unit | Stats | Turn 1 | Turn 2 |
|---|---|---|---|
| Apprentice | 1/4 → **1/2** | 94% → 67% | 83% → 57% |
| Grave Rat | 2/2 → **2/1** | 83% → 67% | 67% → 58% |
| Militia | 2/3 → **3/2** | 79% → 63% | 61% → 51% |
| Spark Adept | 2/2 → **2/1** | 65% → 48% | 56% → 48% |
| Ember Mote (payoff) | 1/3 → **0/3** (fights as 1/3 on turn 1) | 79% → 56% | 65% → 55% |
| Lookout (payoff) | 1/1 → **1/2** | 8% → 15% | 38% → 67% |

- Tempo units now span 48–75% on turn 1 (was 38–94%) and 43–61% on turn 2 (was 38–83%).
- Den Mother (1/1, On Death: 2 Cubs) is the turn-1 leader at 75%, and 61% on turn 2. At 0/1 it fell to 38% and pushed Grave Rat to 71%, so it stays.
- Lookout tops turn 2 (67%) because the leftover-gold reroll grows it. That is its payoff arriving early.
- Rejected: Apprentice 1/3 (still 90% on turn 1). Apprentice 1/2 with Militia unchanged made Militia and Ember Mote 85% and unbeaten.

**Gate.** After `ghosts:build`, the gate PASSES on fresh seeds c20 and c21:
- field 42–58% everywhere;
- designed counters ≤ 70%;
- Arcanist T15 at 43–44% (it was 42%).

Info: Bone Pile is the weakest card outlier on ghost boards (−134 vs par, n=270). A 1/1 on late boards is weak unless it has grown. Watch it if Restless drifts low.

### Remaining / ideas
- Try drag and drop and installation on a real phone (on the GitHub Pages site).
- Sound; richer battle effects (projectiles for Ranged, death particles).
- More cards per tribe (design targeted ~18; each tribe has 12) — re-run `balance:tune` + gate after.
