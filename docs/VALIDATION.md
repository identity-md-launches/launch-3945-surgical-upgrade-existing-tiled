# Validation

Checked on 27 December 2026 with Node 24.11.1 on Linux (2 cores), against the committed `dist/`. This is the builder's own report.

## Scope and assumptions

- **Source.** The assignment's repository was empty. The app was taken from [`launch-3905`](https://github.com/identity-md-launches/launch-3905-workflow-frontend-stage-context) at `94de071`. Its `index.html`, main script, stylesheet, favicon and share image matched `planes-cc01.imd.site` byte for byte, and it contained the lines the brief names.
- **Left alone.** `web/src/chain/` (the wallet drawer), `geo/catalog.ts`, `geo/generators.ts`, `geo/codec.ts`, `game/sound.ts`, `theme.ts`, `render.ts`, `config.ts`, `ui.tsx`, `deployment.lock.json` and the exported ABIs are identical to that source (`diff -r`).
- **Scorer.** Copied from `goal-3931` at `ac0d8e0`. A test compares each file's SHA-256.
- **Reviewed.** Home and studio, all nine modes, the set picker, tallies, the pot, receipts. The drawer was opened and closed but not changed.

## Commands and results

| Command, from `web/` | Result |
| --- | --- |
| `npm run build` (includes `tsc --noEmit`) | Passed. 18 assets, 1,333 KiB |
| `npm run typecheck` | Passed |
| `npm test` | 184 of 184 passed, 27 s |
| `npm run check:export` | Passed: file hashes, ABI hashes, deployment identity |
| `node --test ../test/codec.test.mjs` | 4 of 4 passed |
| `npm run e2e play` | 84 of 84 passed |
| `npm run e2e modes` | 55 of 55 passed |
| `npm run e2e scoring` (new) | 46 of 46 passed |
| `npm run e2e failure` | 12 of 12 passed |
| `taste.mjs` design probe, at 320, 390 and 1440 | 16 of 16 passed |

The browser was Playwright's headless Chromium 156, with RPC calls blocked. The `play` and `failure` parts once timed out when every check ran at the same time on two cores. Both passed when rerun two at a time.

## The four engine fixes

| Fix | Now | Test (`web/tests/store.test.ts`) |
| --- | --- | --- |
| (a) Scan limits | `targets()` and `deal()` try every open side. "Fill" also tries every side before it says nothing fits | A triangle at a fixed angle fits only the last of 142 open sides: the old limits find nothing, the new scan finds it. In three sets, "blocked" is confirmed against every piece |
| (b) Win rule | Every tile inside the outline, and at least 99.5% covered, measured by area with overlaps removed | Three false Floret boards that the old rule accepts are refused. In all 43 sets the true solution can be laid and wins |
| (c) Deals | A seed picks one of the 120 inner reference tiles. The seed is shown | Same seed, same board, on all 43 sets; "Same board again" and "New board" through the store and in the browser |
| (d) Undo and redo | `blocked`, `solved`, seed, tally and pot are part of each step. Emptying a filled silhouette clears "solved" | Filled, blocked and pot states survive undo and redo |

Three details about these fixes:

- **The Floret false win was built, not met.** A five-second run of random games on Floret (199 at most) never reached one, so the test constructs the cases: a tile pushed 1.1 units out, a 1.2% gap, and a doubled tile.
- **Minted levels keep some give.** They are stored in whole units, so their outline is up to 0.7 units off. Tiles may cross it by 1.2 units, as before, and the coverage rule allows for the rounding, up to half of the smallest tile. Six rounded outlines per set were tested: the solution wins, and it does not with the smallest tile missing.
- **A full board is slower to scan.** The worst case measured, 360 Dog or Spectre tiles, took about half a second for the first arrow key. The answer is kept until the board changes.

## Better Interface review

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked | axe-core audits with no violations on home, every studio tab, the open tally, Shatter's rules and the badges; Tab walk with visible focus; keyboard play; reduced motion |
| Layout | Checked | No sideways scroll from 320 to 1440px; 200% text at 1280px; screenshots viewed at 390, 1280 and 1440px |
| Writing | Checked | Labels, hints and status lines read in place |
| Typography | Checked | Four sizes in regular use, five with the headline; tabular figures on the clock and seed |
| Colors | Checked | axe-core contrast, and ratios computed from the token values, listed in `DESIGN.md` |
| UI | Checked | Pressed, disabled, open and closed states; low-clock state from source only, not seen in a screenshot |

| Severity | Finding | Fix |
| --- | --- | --- |
| Medium | `web/src/Controls.tsx:72` "Same board again" carried the Undo icon, beside a real Undo button | Icon removed |
| Medium | `web/src/game/engine.ts:15` Shatter's hint promised a clock even when the clock was off | Hint now describes scoring; `web/src/Tally.tsx:25` labels the clock "Starts on a tap" |
| Medium | `web/src/game/store.ts:214` Without the old limit, arrow keys stopped six times on each hexagon place | One stop per place |
| Medium | `web/src/App.tsx:29` Home had a section on who earns what | Now "Where the fees go": the same shares, stated as fees |
| Low | `web/src/styles.css:96` Rules in the tally had lost their bullets | Restored |
| Low | `web/src/Tally.tsx:15` The tier key said every sleeper was hard, though one is unmeasured | Reworded |
| Low, open | In Shatter on a 390 by 844 screen, home's mint button sits across the fold. The board and all Shatter controls fit | Left. The default screen shows the mint button in full |

## Limits

- **Truncated hexagonal has no tier.** The brief calls it one of five tier 4 sleepers, but the published ladder lists it as unplayed. It is highlighted with the other four and labelled "Sleeper, no tier yet". It gets no bonus.
- **The ladder covers 25 sets, not 43.** The other 18 have no badge, except Truncated hexagonal.
- **The drawer still speaks of earning.** It has an "Earnings" tab and lines such as "the level's holder earns 25%" (`web/src/chain/Drawer.tsx:76`, `:211`). The brief asks both for no earning copy and for an untouched drawer. The drawer was left as it was.
- **Receipts are commitments, not replays.** The six fields leave out the moves and the clock setting.
- **Holding the board still stops the clock.** The brief asks for a pause while panning, so a player can buy thinking time that way.
- **Not run:** `e2e chain` and `e2e swap` (they need Foundry's `anvil` and an Ethereum RPC), any live transaction, WebKit or Firefox, a physical phone, a screen reader, browser zoom, and listening to the sound.

Status: complete for the stated scope, with the limits above.
