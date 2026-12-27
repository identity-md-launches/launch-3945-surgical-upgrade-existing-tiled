# Validation

Checked on 27 December 2026 with Node 22.23.2 on Linux (8 cores), against the committed `dist/`. This is the builder's own report.

## Scope and assumptions

- **Source.** The assignment's repository was empty. The app was taken from [`launch-3905`](https://github.com/identity-md-launches/launch-3905-workflow-frontend-stage-context) at `94de071`. Its `index.html`, main script, stylesheet, favicon and share image matched `planes-cc01.imd.site` byte for byte, and it contained the lines the brief names.
- **Left alone.** `web/src/chain/` (the wallet drawer), `geo/catalog.ts`, `geo/generators.ts`, `geo/codec.ts`, `game/sound.ts`, `theme.ts`, `render.ts`, `config.ts`, `ui.tsx`, `deployment.lock.json` and the exported ABIs are identical to that source (`diff -r`).
- **Scorer.** Copied from `goal-3931` at `ac0d8e0`. A test compares each file's SHA-256.
- **Reviewed.** Home and studio, all nine modes, the set picker, tallies, the pot, receipts. The drawer was opened and closed but not changed.
- **Revision.** This is the second round. An independent review reported nine defects; see "Review findings" below. Every result here was measured again on the revised build.

## Review findings

Each was reproduced on the previous build first, then checked on this one with the same script.

| Finding | Before | Now |
| --- | --- | --- |
| Pot out of sight in the studio | At 390 by 844 the pot began at y 935; at 320 by 640, 885 | 542 to 601, and 492 to 551: right under the board. Locked's dealt piece moved to the same place. Checked on both pages at 320, 390, 1280 and 1440 |
| No bloom after "Empty the board" | A 3 by 3 block: 0 points | 55 points |
| Tally lost on reload or mode change | 5 points became 0 | 5 stays 5. The opening tiles are saved with the board. Tiles laid by Fill or Stepped still do not count, and the hint line says so |
| Payout tables on home | "Where the fees go" | Section removed. The drawer still shows the split beside each payment |
| Old receipt left on screen | Digest stayed after a new tile and a new set | Cleared by either |
| One board, two hashes | Heptagonal at 14 tiles. Also found: Hendecagonal at 40, and both at 128 | One hash on all 43 sets at 14 tiles, and on those two at 128 |
| Selected mode restarts the game | New board, no undo | Nothing happens |
| "of 128" where it means nothing | "48 of 128 tiles" beside "48 left" in Shatter | "48 tiles", once |

**The hash fix differs from the one suggested.** Shifting the rounding point by 0.137 cured the reported 14-tile board, but at 128 tiles 3 Heptagonal and 4 Hendecagonal coordinates still fell on both sides of an edge. Positions drift by up to 0.0004 units, too much for a step of 0.01. The step is now 0.1. Receipts copied from the earlier build therefore have different hashes.

## Commands and results

| Command, from `web/` | Result |
| --- | --- |
| `npm run build` (includes `tsc --noEmit`) | Passed. 18 assets, 1,332 KiB |
| `npm run typecheck` | Passed |
| `npm test` | 233 of 233 passed |
| `npm run check:export` | Passed: file hashes, ABI hashes, deployment identity |
| `node --test ../test/codec.test.mjs` | 4 of 4 passed |
| `npm run e2e play` | 84 of 84 passed |
| `npm run e2e modes` | 56 of 56 passed |
| `npm run e2e scoring` | 68 of 68 passed |
| `npm run e2e failure` | 12 of 12 passed |
| `taste.mjs` design probe, at 320, 390 and 1440 | 16 of 16 passed |

The browser was Playwright's headless Chromium 156, with RPC calls blocked. `failure` timed out once while three other jobs ran beside it, and passed when run alone. WebKit could not start here, so its part used Chromium with phone emulation.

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
| UI | Checked | Pressed, disabled, open and closed states; the low clock, seen in a screenshot at 1.9 s |

| Severity | Finding | Fix |
| --- | --- | --- |
| Medium | `web/src/Controls.tsx:80` "Same board again" carried the Undo icon, beside a real Undo button | Icon removed |
| Medium | `web/src/game/engine.ts:15` Shatter's hint promised a clock even when the clock was off | Hint now describes scoring; `web/src/Tally.tsx:25` labels the clock "Starts on a tap" |
| Medium | `web/src/game/store.ts:224` Without the old limit, arrow keys stopped six times on each hexagon place | One stop per place |
| Medium | `web/src/App.tsx:29` (since deleted) Home had a section on who earns what | Renamed at first; now removed |
| Low | `web/src/styles.css:96` Rules in the tally had lost their bullets | Restored |
| Low | `web/src/Tally.tsx:15` The tier key said every sleeper was hard, though one is unmeasured | Reworded |
| High | `web/src/Controls.tsx:80` (line 72 before) In the studio on a phone the running clock was below the fold | `BoardSlot`, under the board on both pages |
| Low, open | In Shatter on a 390 by 844 screen, home's mint button sits across the fold. The board and all Shatter controls fit | Left. The default screen shows the mint button in full |

## Limits

- **Truncated hexagonal has no tier.** The brief calls it one of five tier 4 sleepers, but the published ladder lists it as unplayed. It is highlighted with the other four and labelled "Sleeper, no tier yet". It gets no bonus.
- **The ladder covers 25 sets, not 43.** The other 18 have no badge, except Truncated hexagonal.
- **The drawer still speaks of earning.** It has an "Earnings" tab and lines such as "the level's holder earns 25%" (`web/src/chain/Drawer.tsx:76`, `:211`). The brief asks both for no earning copy and for an untouched drawer. The drawer was left as it was.
- **Receipts are commitments, not replays.** The six fields leave out the moves and the clock setting.
- **Holding the board still stops the clock.** The brief asks for a pause while panning, so a player can buy thinking time that way.
- **Not run:** `e2e chain` and `e2e swap` (they need Foundry's `anvil` and an Ethereum RPC), any live transaction, WebKit or Firefox, a physical phone, a screen reader, browser zoom, and listening to the sound.

Status: complete for the stated scope, with the limits above.
