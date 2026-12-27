# Design

This describes the site as built. All tokens and styles are in `web/src/styles.css`. Shared components are in `web/src/ui.tsx` for the game and `web/src/chain/` for anything that needs a wallet.

## Overview

Tiled Planes is for people who enjoy fitting shapes together, some of whom will want to own what they made. The look is a games table: a deep green surface, cream and bamboo tiles, and plain controls around it.

System-wide rules:

- **The board is the only rich surface.** Everything around it is pale, flat and quiet.
- **Play comes first.** Anything on chain opens in a drawer over the board and never replaces it.
- **One filled button per view.** It is the next step the visitor is most likely to want.
- **Numbers and addresses are content.** They are readable, copyable and never decorative.

- **Scores stay out of the way.** The tally is closed until opened. Only Shatter shows numbers during play, and only Shatter has a clock.

Home runs in this order: board, live market, tile sets, contracts. Who is paid what is shown only in the drawer, beside the action that pays it. The home hero, with its headline beside a live board, belongs to that page and is not a rule for others.

## Colors

Primitives are named by hue (`--green-600`), roles by job. Components use roles. The site has a light theme only.

| Role | Value | Use |
| --- | --- | --- |
| `--bg-page` | `#f6f8f3` | Page |
| `--bg-surface` | `#ffffff` | Buttons, fields, dialogs |
| `--bg-soft` | `#edf3ec` | Wallet summary, empty states, hover |
| `--bg-selected` | `#dbe7da` | Selected or pressed control |
| `--bg-table` | `#1d4a3a` | Board, thumbnails, token art, notices |
| `--text` | `#1f2a24` | Main text |
| `--text-muted` | `#525e56` | Hints, labels, inactive tabs |
| `--text-link`, `--accent` | `#1d6a4c` | Links, the filled button, selection borders, success text |
| `--accent-press` | `#165439` | Filled button on hover |
| `--text-on-accent` | `#ffffff` | Text on the filled button and on notices |
| `--text-danger` | `#a5281c` | Errors, wrong network, failed notices, the last three seconds of the pot |
| `--line` | `#d3dad0` | Row separators, the empty part of the pot bar |
| `--line-control` | `#7f8a81` | Borders of controls and fields |
| `--focus` | `#1f2a24` | Focus ring |
| `--tile-a`, `--tile-b`, `--tile-c` | `#f5f0e2`, `#d4b68a`, `#a3ad84` | Tiles in thumbnails; `--tile-b` also marks sleeper badges |

Tiles on the board and in token art take their colours from the visitor's theme (`web/src/theme.ts`), not from these tokens. Contrast computed from these values: text on a sleeper badge 7.67:1, text on a tier badge 13.17:1, muted text on the page 6.35:1, danger on the page 6.73:1, the pot bar on its track 4.57:1 (5.04:1 when low).

## Typography

One family: **Bricolage Grotesque Variable**, bundled from `@fontsource-variable/bricolage-grotesque`, with system sans-serif fallbacks (`--face`). Addresses use the system monospace stack (`--mono`) so characters can be compared.

| Token | Size | Weight | Line height | Use |
| --- | --- | --- | --- | --- |
| `--t-hero` | 32px, 52px from 960px wide | 800 | 1.08 | `h1`, once per page |
| `--t-title` | 28px | 600 | 1.15 | `h2`, dialog titles, live totals |
| `--t-head` | 20px | 600 | 1.25 | `h3`, `h2` inside the studio panel, pot figures |
| `--t-body` | 16px | 400 or 600 | 1.5 | Text, buttons, fields |
| `--t-small` | 13px | 400, 600 on a sleeper badge | 1.45 | Hints, errors, captions, addresses, badges, pot labels |

- 400 is for reading, 600 for labels, actions and values, 800 for the headline alone.
- Paragraphs stop at 68 characters. Headings balance their lines.
- Changing numbers, including the clock and the seed, use tabular figures.
- Labels are in sentence case. There are no capitals set by CSS and no labels above headings.

## Layout

Spacing tokens: `--s1` 4px, `--s2` 8px, `--s3` 12px, `--s4` 16px, `--s6` 24px, `--s8` 32px, `--s16` 64px. Page edges use `--gutter`: 16px, then 32px from 960px wide.

| Primitive | Does |
| --- | --- |
| `.stack` | One column, 16px gaps |
| `.row`, `.between` | Items on a line that wrap |
| `.band` | A page section: 64px above, at most 1280px wide |
| `.cards`, `.card.wide` | Token lists, stacked or with art on the left |
| `.thirds` | Three columns when there is room |
| `.board-slot` | 64px held open right under the board for what the player must watch: the pot in Shatter, the dealt piece in Locked |

| Width | What changes |
| --- | --- |
| Up to 368px | The brand is the mark alone and drawer tabs use small text |
| Up to 432px | The brand is the mark alone while a wallet is connected |
| Below 960px, in any mode but Grow | The home board is at most 270px tall, so the mode's controls stay on the first screen. In Shatter the pot takes one more row, and at 844px tall the mint button sits across the fold |
| From 960px, studio in Shatter or Locked | The board is 72px shorter, which is the board slot, so the tools and hint stay where they were |
| From 640px | The drawer moves from the bottom to a 480px panel on the right; Swap joins the header |
| From 960px | Home and studio place controls beside the board |

Grid columns are `minmax(0, 1fr)`, never a bare `1fr`, so a long value cannot push the page wider than the screen. Amounts stay on one line; full addresses may break. Widths from 320 to 1440px were checked.

## Elevation & Depth

The page is flat. Borders mark things that can be used, and thin lines separate rows. Shadow appears in one place: a dialog, over a green-tinted backdrop. Notices stick to the bottom of the drawer on `--bg-table` and need no shadow.

## Shapes

- `--r-control`, 8px: buttons, fields, chips, card art.
- `--r-surface`, 12px: board, previews, summaries, notices, sheets.
- 4px (`--s1`): thumbnails, colour steps and tier badges. The pot bar is 6px tall with fully round ends.

The drawer is square-cornered when docked to the side. The tile outline is the site's only ornament. Icons are 24-unit line drawings with a 1.75 stroke, all in `web/src/ui.tsx`.

## Components

| Component | Source | Use |
| --- | --- | --- |
| `.btn`, `.btn.primary` | `styles.css` | Outlined by default; `primary` for the one main action |
| `IconButton` | `ui.tsx` | Icon with a required `label`; 44px |
| `.link` | `styles.css` | A minor action inside text |
| `Segments` | `ui.tsx` | Pick one of a few; real buttons with `aria-pressed` |
| `Tabs` | `ui.tsx` | Left and right arrow keys move between tabs |
| `Dialog` | `ui.tsx` | Native `<dialog>`: Escape closes it and focus returns |
| `Field` | `chain/format.tsx` | Label, input, hint and error, tied together for screen readers |
| `Addr`, `amount`, `eth` | `chain/format.tsx` | Shortened address with explorer link and copy; formatted values |
| `State` | `chain/Drawer.tsx` | Loading, failed with a retry, empty, or content |
| `PlaneCard` | `chain/Drawer.tsx` | Token art, name, holder, actions |
| `Action` | `chain/tx.tsx` | Every transaction button |
| `NoticeBar`, `setNotice` | `chain/tx.tsx` | A result that outlives its card |
| `Board` | `Board.tsx` | The playing surface, by pointer, touch or keyboard |
| `Tally` | `Tally.tsx` | A native `<details>`, closed by default and again after a mode change. Renders nothing in Fill, Stepped, Clear and Follow |
| `PotMeter`, `.pot` | `Tally.tsx` | Banked, held and clock, with a bar. `.low` below three seconds. The bar is hidden from screen readers; the clock is not announced as it runs |
| `TierBadge`, `.tier`, `.tier.sleeper` | `Tally.tsx` | A set's ladder tier. The words carry the meaning; colour only adds emphasis |
| `TierKey` | `Tally.tsx` | Says what tiers are. Keep it wherever badges appear |
| `BoardSlot` | `Controls.tsx` | Put it directly after every `Board`. It holds `PotMeter` in Shatter and the dealt piece in Locked, and is absent in other modes |
| `Count` | `Controls.tsx` | Tiles on the board. Names the 128-tile minting limit only in Free-Lay, Grow, Fill and Stepped |
| `ModeBar` | `Controls.tsx` | The current mode's controls, in the studio and on home. Any page with a `Board` needs it, or some modes cannot be played |

**`Action`** decides what its button says. Without a wallet it connects; on another network it offers the switch; otherwise it carries `label`, or is disabled with the reason in `blocked` printed below. It simulates first and explains a failure, then follows the transaction. `outcome` builds the success message from the receipt's events, and returns `null` if the expected event is missing. Set `lasting` when success removes the card the button sits on.

**States.** Hover uses `--bg-soft`, pressed uses `--bg-selected`, and disabled controls drop to 55% opacity with a reason nearby. Focus is a 2px dark ring with a white halo; on the board it is bamboo.

**Receipt.** "Copy replay receipt" reports the digest in a status line. If the browser blocks the clipboard, the text appears in a selected, read-only field instead. Both go as soon as the board changes.

**Mode chips.** Pressing the selected mode does nothing. Restarts have their own buttons.

**Motion.** A tile settles in 160ms and shards fly for 420ms. Under reduced motion neither runs, and filling the board happens at once. The pot bar has no transition.

## Do's and Don'ts

- **Do** use a role token. Add a role before using a primitive in a component.
- **Do** put the reason beside a disabled control.
- **Do** make anything that replaces the visitor's board undoable, and say so in the hint line.
- **Do** pass errors through `explain()`. Never print a raw message.
- **Do** name the outcome on the button: "Mint plane for 0.005 ETH".
- **Do** report what the receipt shows after a transaction.
- **Do** keep a running clock on the same screen as the board.
- **Do** tell the player when a pause, a loss or a settlement happens in the hint line, not with motion.
- **Don't** add a clock, a score or a sound to a calm mode.
- **Don't** give an unranked set a tier. `score.ts` reads tiers from the ladder and nowhere else.
- **Don't** describe playing or owning a plane as a way to make money. State costs and fees plainly.
- **Don't** put a second filled button in a view.
- **Don't** put `--bg-table` behind ordinary page content. It means tiles or a notice.
- **Don't** add a type size, a weight or a shadow.
- **Don't** write an address, chain ID or RPC URL in a component. Read it through `useChain()`.

**To add a page**

1. Add its name to `Route` and `readRoute` in `web/src/ui.tsx`, and render it in `App` in `web/src/App.tsx`.
2. Start with `<main id="main">`, one `h1`, then a `.band` section per topic, each with an `h2`.
3. Lay out each section with `.stack` and `.row`.
4. If it reads a contract, render it from `web/src/chain/Root.tsx` through a portal, as `Live` and `Contracts` do. Read with `useRead`, wrap the result in `State`, and write with `Action`.
5. Give it one `.btn.primary`.
6. Add its widths and an `audit()` call to `web/tests/e2e.mjs`.
