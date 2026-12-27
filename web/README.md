# Tiled Planes: the site

A tiling game that runs entirely in the browser, with a drawer for the five Tiled Planes contracts on Ethereum. The site is plain files. It needs no server, account or API key, and it works from any subpath, IPFS gateway or ENS name.

## Run it

You need Node 22.12 or later; the committed export was built with Node 24. Run everything from `web/`.

```sh
npm ci
npm run dev          # develop at http://localhost:5173
npm run build        # typecheck, export to ../dist, write the manifest
npm run preview      # serve ../dist
```

`npm run dev` has no deployment file, so minting and trading are off there and the game still plays. Use `build` and `preview` to work on the contract side.

## Configuration

`dist/imd-deployment.json` is the only deployment configuration. The page loads it at runtime, and `src/config.ts` is the only code that reads it.

| In the file | Used for |
| --- | --- |
| `contracts` | The address and ABI file of each contract |
| `poolKey` | The PLANES/IMD Uniswap v4 pool |
| `network` | Public RPC URLs, explorer, Uniswap addresses, the paired token |
| `walletAddChain` | What a wallet is offered when it does not know the network |

Do not edit the file by hand. `scripts/manifest.mjs` writes it at the end of every build:

1. It takes the identity from `.imd/reads/` when that exists, and from the committed `deployment.lock.json` when it does not.
2. It copies each ABI from the pinned source commit, or from `docs/abi/` if the commit is not in the clone, and stops if a hash differs.
3. It records the SHA-256 of every exported file.

After changing anything in `dist/`, run the build again. `npm run check:export` compares the export with its manifest and the deployment.

The RPC URLs are public endpoints. No key or WalletConnect project ID is used.

## Check it

```sh
npm run typecheck
npm test                      # geometry, encoding, themes, engine rules, scoring, receipts
npm run check:export          # file hashes, ABI hashes, deployment identity

npx playwright install chromium
npm run e2e play              # the game, layout, exports, accessibility audit
npm run e2e modes             # home in every mode, undoing a replaced board, palettes
npm run e2e scoring           # tallies, the pot and its pauses, seeds, badges, receipts
npm run e2e failure           # RPC down, no wallet, missing file, phone, reduced motion
FORK_RPC=<Ethereum RPC URL> npm run e2e chain   # mint, market, spotlight, withdraw
FORK_RPC=<Ethereum RPC URL> npm run e2e swap    # approvals, buy, sell
```

The six `e2e` parts test the finished export, so build first. They use separate ports and can run at the same time, though more than two at once can time out on a two-core machine. `chain` and `swap` also need Foundry's `anvil`: they run on a local fork with a test wallet and never send anything to Ethereum. Screenshots go to `test/scratch/e2e/`, or to the folder in `SHOTS`.

Results are in [`docs/VALIDATION.md`](../docs/VALIDATION.md). The design system is in [`DESIGN.md`](../DESIGN.md).

## Where things are

| Path | What it holds |
| --- | --- |
| `src/geo/` | The 43 tilings as mathematics, and the contracts' byte encoding |
| `src/game/` | Board state, the nine modes, seeds, scores, receipts, sound |
| `src/game/scoring/` | The vendored scorer. Do not edit it |
| `src/theme.ts`, `src/render.ts` | Themes, and the same SVG the contracts draw |
| `src/App.tsx`, `Board.tsx`, `Controls.tsx`, `Tally.tsx`, `ui.tsx` | The game's pages and shared controls |
| `src/chain/` | Everything that needs a wallet or an RPC, loaded after the game |
| `src/styles.css` | Tokens and all styles |

The game never waits for `src/chain/`. If that code or the RPC fails, play continues.

## Tile set numbers

A minted plane stores its set as a number from 1 to 43, and the contract stores no names. The order in `src/geo/catalog.ts` is therefore permanent once planes exist. **Never reorder it or replace an entry.** Sets 1 to 17 are the ones named in the brief. Sets 18 to 43 were chosen while building the site. The full list is in `src/geo/catalog.ts`.

## Links

- `?ref=0x…` fills in the referrer for mints and purchases.
- `#/studio` opens the studio.

## Third-party assets

The typeface is Bricolage Grotesque (SIL Open Font License), bundled from Fontsource. The MetaMask and Phantom marks come from RainbowKit 2.2.11 (MIT).
