# Tiled Planes

Lay tiles from 43 tile sets in nine modes, in the browser. The site is plain files and needs no server or account. A drawer connects to the live Tiled Planes contracts on Ethereum for anyone who wants to mint a pattern.

- `dist/` is the finished site. Serve it from any path, IPFS gateway or ENS name.
- `web/` is the source. [`web/README.md`](web/README.md) covers configuration and file layout.
- [`DESIGN.md`](DESIGN.md) describes the design system. [`docs/VALIDATION.md`](docs/VALIDATION.md) records what was checked and what was not.

## Install, preview, rebuild

You need Node 22.12 or later.

```sh
cd web
npm ci                # install
npm run preview       # serve the committed dist/
npm run dev           # develop; minting is off here
npm run build         # typecheck, then rebuild ../dist
npm test              # 233 unit tests, about half a minute
npm run check:export  # dist/ matches its manifest
```

From the repository root, `npm run setup`, `npm test`, `npm run build` and `npm run preview` do the same.

## Scoring

| Mode | What it keeps |
| --- | --- |
| Free-Lay, Grow, Bound, Locked | **Corner Bloom**, untimed, in a Tally that starts closed. A corner counts when tiles close all the way around it. The first of a kind adds 30, the next two 10 each, the three after that 5 each. Corners the board opened with do not count, nor do tiles laid by Fill or Stepped; emptying the board starts from nothing. The tally stays with its board through other modes and reloads. |
| Shatter | **The pot.** 15 seconds, up to 20 (Relaxed: 30, up to 40; or Off). |
| Fill, Stepped, Clear, Follow | Nothing. |

**The pot.** The clock starts on the first tap. Breaking *n* tiles is worth 5*n*(*n* − 1), counting at most seven. Points are held while an island of one or two tiles is left and banked when none is. A break of three or more that leaves no island adds 15. Breaking the last island, even one tile, banks what is held and adds three seconds. When nothing left can split, the rest is counted and the clock stops. The clock also waits while shards fly, while the board is panned or zoomed, while a drawer is open and while the page is hidden.

**Difficulty tiers.** Badges in the set picker come from the published Bound ladder: two scripts, 20 starts a set. They do not measure people. The ladder ranks 25 of the 43 sets. A filled silhouette raises its bloom by the tier's factor, up to 20%.

**Seeds.** Clear, Shatter, Bound and Locked are dealt from a seed. Clear and Shatter show it, and **Same board again** repeats the deal.

The scorer in `web/src/game/scoring/` is copied unchanged from [the design review](https://github.com/identity-md-launches/goal-3931-conduct-multi-agent-game-design-review).

## Replay receipts

**Copy replay receipt**, in the Tally, copies two lines:

```text
{"modeId":7,"setIndex":1,"seed":957979512,"score":165,"taps":1,"tileHash":"0x…"}
bin: 0x…
```

- The first line is canonical JSON: these six fields, in this order, no spaces, whole numbers only.
- `bin` is the KECCAK-256 digest of exactly the bytes of that line. It is the value to pass as `replayHash` to `MasterScoreboardHook`.
- `modeId`: 1 Free-Lay, 2 Grow, 3 Fill, 4 Bound, 5 Stepped, 6 Clear, 7 Shatter, 8 Follow, 9 Locked.
- `seed` is 0 when the board was not dealt from one.
- `score` in Shatter is the banked total. Held points can still be lost, so they are left out.
- `tileHash` is the KECCAK-256 of the tiles on the board: 14 big-endian bytes each (`u16` shape, with bit 15 set when flipped; `i32` x and `i32` y in tenths of a unit; `u32` angle in tenths of a degree), sorted, so the order of laying does not matter. Tenths absorb the drift that a tile's position picks up along the way, at most 0.0004 units measured. A tile that lands within that distance of a rounding edge could still give a second hash; none did in the boards tested.

The site never sends a receipt anywhere. A receipt is not proof of a score: the hook accepts only scores its direct key has signed. The six fields hold neither the list of moves nor the clock setting, so a receipt alone cannot replay a run or tell Standard from Relaxed.

## Where this came from

The app is the one live at `planes-cc01.imd.site`. Its source is [`launch-3905`](https://github.com/identity-md-launches/launch-3905-workflow-frontend-stage-context) at `94de071`, whose export matched the live site byte for byte. The contracts' Solidity stays there. `docs/abi/` holds the five ABIs the build checks against their pinned hashes.
