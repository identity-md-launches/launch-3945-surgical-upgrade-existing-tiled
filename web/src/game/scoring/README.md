# Latch & Pot scorer (vendored)

The `.mjs` files are byte-for-byte copies of `scoring/*.mjs` from
<https://github.com/identity-md-launches/goal-3931-conduct-multi-agent-game-design-review>
at commit `ac0d8e0915f7c398461f9afe69f939ab7ddfc40b`. They have no dependencies. Do not edit them here:
`tests/scoring.test.ts` compares their SHA-256 hashes. `index.d.mts` holds local types.

How the game uses them: `../score.ts` (Corner Bloom and difficulty tiers), `../pot.ts` (the Shatter pot and its clock).
