# Binder Gauntlet

Single-player tribe auto-battler (shop phase → automatic battle) on a 3×3 "binder page", played
against rated ghost boards at your skill level. Offline web app; no server, no ads, no multiplayer.
Full design: `docs/design.md` (rules, rating system, balance system, phases).

## Commands

| Command | What it does |
|---|---|
| `npm test` | vitest (engine rules, shop, run loop, rating) |
| `npm run typecheck` | tsc / vue-tsc across all workspaces |
| `npm run dev` | web app on http://localhost:5181 |
| `npm run build` | **bumps the patch version** in every workspace package.json + package-lock (`scripts/bump-version.mjs`), then the production build of `apps/web` (also generates `dist/sw.js`). Never use as a check; `npm run build --workspace apps/web` builds without bumping |
| `npm run preview` | serve the production build on http://localhost:4181 — the only way to test the PWA / offline (no service worker in dev); for a free port: `npx vite preview --port 4193` in `apps/web` |
| `npm run demo -- --seed 42 --policy committed-wildkin --vs value` | headless bot run, board per turn |
| `npm run cards:audit` | static cost-budget sanity check (±30%), exits 1 on outliers |
| `npm run ghosts:build -- --seeds 40` | bot runs → anchors → ratings → `packages/content/generated/ghosts.json` (~4.5 min for 20 turns) |
| `npm run balance -- --seed bal` | head-to-head tribe gate (n=1200 runs, 100 peak boards per tribe) + rating-ladder info + card outliers (~70s on a worker pool), exits 1 on gate fail |
| `npm run balance:tune -- --seed tune7 --write` | automated stat tuner on the gate's head-to-head objective (greedy ±1 attack/health on the cards driving the worst cell); dry run without `--write` |
| `npm run bench` | battle simulation throughput |

## Layout

- `packages/engine` — pure TS, no DOM. `combat.ts` (battle → event log), `shop.ts` (economy,
  triples → Gilded → Diamond, shop triggers), `run.ts` (20 turns / 4 lives), `bots.ts` (drafters + `autoArrange`),
  `rating.ts` (anchors, Board Rating, par, Player Rating, ranks), `opponents.ts`, `value.ts`
  (static budget), `describe.ts` (card text generated from ability data), `serialize.ts`.
- `packages/content` — cards as typed TS data per tribe; `CONTENT_VERSION`, `ACTIVE_TRIBES`;
  `generated/ghosts.json` (committed build output).
- `tools/balance` — CLIs above. `tribeEval.ts` (committed-bot runs → rated checkpoint boards, gate
  table) runs in worker threads via `pool.ts`; `balance` and `balance:tune` share it.
- `apps/web` — Vue 3 + Pinia + Vite. `stores/game.ts` is the only stateful layer; views replay
  engine output. Board rating runs in `lib/rating.worker.ts`. There is no app header: the home screen
  is a full-window pixel-art scene (`public/art/home/home-{landscape,portrait}.png`, picked by window
  orientation, scaled to cover) whose objects are the menu and open modals. Hotspot boxes and label
  anchors are in art pixels in `HomeView.vue` (`ART`), mapped through the cover scale and clamped to
  the window — re-measure them whenever the art changes. Run screens carry their own ☰ Menu button. Drag and drop: `lib/dragDrop.ts`
  (pointer events; touch = press-and-hold) + `data-cell` / `data-zone` drop targets.
- Hosting: `.github/workflows/deploy.yml` typechecks, tests, builds (without bumping) and publishes
  `apps/web` to GitHub Pages on every push to `main`, at `/binder-gauntlet/`. Keep asset URLs relative.
  The origin is shared with any other Pages app: prefix every storage name (`bg:` keys, `bg-` caches).
- PWA: `apps/web/swPlugin.ts` writes `sw.js` at build from the real bundle (cache name = hash of
  files), `public/manifest.webmanifest`, `public/icons/` (PNGs from the SVGs via
  `SHARP=../../../the-runs/node_modules/sharp node scripts/make-icons.cjs` in `apps/web`).

## Rules

- **Engine stays pure and deterministic.** All randomness goes through a seeded `Rng`; battles
  never mutate input boards. UI animates the `BattleEvent[]` log — never re-implement rules in Vue.
- **Unit rank multipliers come from `rankOf` / `statMult` / `abilityMult`** (`types.ts`: plain 1/1,
  Gilded 2/2, Diamond 4/3). Never write `gilded ? 2 : 1`; a Diamond also has `gilded: true`.
- **Card text is generated** from ability data (`describeCard`). Never hand-write ability text.
- **Any card change ⇒ `npm run ghosts:build` then `npm run balance`** (after `balance:tune`, gate on a
  fresh `--seed` — the tuner's own seeds are overfit). Bump `CONTENT_VERSION`
  once content ships to a device (saved runs and local ghosts are keyed by it).
- **Designed counters are intentional.** `ACCEPTED_COUNTERS` in `tools/balance/src/tribeEval.ts` (two
  RPS triangles) may reach 75% head-to-head and are reported with their reason; don't "fix" them.
  Add a pair there (with a reason) when a card is meant to counter a tribe.
- The head-to-head tribe gate (`npm run balance`) is the balance authority; `cards:audit` is a coarse
  sanity check (±30% static budget) that the tuner also respects.
- Persistence: profile + active run → localStorage (synchronous, survives instant close); local
  player ghosts → IndexedDB. Wrap every storage call in try/catch.
- Don't use `\`` backticks inside `node -e "..."` shell one-liners on this machine — bash eats them;
  use the Edit tool or a scratch .cjs file.

## Pitfalls (learned the hard way)

- `solveRating` bounds must come from the ratings faced — a fixed ceiling saturated every strong
  late board at one value and made the gate meaningless.
- Board ratings are calibrated with a fitted stretch factor (battles are far more decisive than
  raw Elo assumes); check the calibration table printed by `ghosts:build` after rule changes.
- **Don't gate tribes on the rating ladder.** Tribe offsets vs the anchor boards moved ~100 points
  whenever `ghosts:build` re-picked anchors (matchups are non-transitive), so tuning against it never
  converged. The gate pits tribes' peak boards against each other directly; the ladder table is info.
- Port 5190 is used by another local project; browser-verify this app on 5193.
- **Keep the `@` alias root-relative (`'/src'`)** in `vite.config.ts`. An absolute alias built from
  `import.meta.url` can differ from other import paths only in drive-letter case (`c:` vs `C:`) on
  Windows; the production bundle then contained Pinia twice and the app crashed on load
  ("reading '_s'"). The dev server hid it — always smoke the production build (`preview`).
- **Run tests with `npm test`, not `npx vitest`.** Vitest 5 loads itself twice and fails every file
  ("reading 'config'") from a lowercase `c:` working directory; `scripts/test.mjs` runs it from the real path.
- Service-worker cache lookups need `ignoreVary: true`: Vite's server sends `Vary: Origin` and module
  scripts are requested with an `Origin` header, so without it every cached script missed offline.
- **Stopping a background `balance:tune --write` on Windows**: killing the shell task leaves the
  `node` process running; it finishes and writes stale stat changes over the card files later.
  Also kill the node processes (`Get-CimInstance Win32_Process` filtered on `tune.ts`).
- Head-to-head noise comes from *which* boards are sampled as peaks: 50 peaks at n=600 swung T12
  cells ±13 points between seeds; 100 peaks at n=1200 (the default) swing ±2–4. Keep samples large.
- **Permanent battle buffs** (`buff` with `permanent: true`) only grow by fighting. `fight()` applies
  `BattleResult.permanent` to the shop board, and `playBotRun` has such boards fight a sparring bot.
  Any new path that plays turns without `fight()` must apply the gains too, or ghosts undervalue the card (docs/design.md §13).
- **Keywords live on `UnitInstance`** (copied at buy, unioned on merge), so editing a card's
  keywords in content doesn't change already-encoded boards (ghosts, peak boards). Ability edits do
  apply, because abilities are looked up from content. A counter ablation must strip keywords from
  the decoded units (docs/design.md §12).
- `cardValue` feeds both `cards:audit` and bot drafting; the tuner refuses moves that leave the
  ±30% budget, so a mis-priced effect (gold was 1.6/gold, now 2.5) blocks the tuner silently.
