# BotArena — 30 sealed-bid orders, seat-swap ×2, 6 deterministic bots, seed + log hash on every duel

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Alim-14-code/botarena-duel-arena-r1/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Alim-14-code/botarena-duel-arena-r1/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete, replayable duel arena for autonomous bots. Two bot strategies
compete over delivery orders; you watch the duel live, replay a loss order
by order from its seed, read the round-robin leaderboard, and compare two
versions of your own bot on identical tasks.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity
  units** and pays at most **8–28 points** (the ceiling).
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost (3 points per unit)**, **not
  above the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**. Equal bids go to the **fixed seat
  priority: seat 1** (shown in the arena). No valid bid: nobody gets it.
- The winner spends the capacity and earns **bid − cost**.
- The same order sequence is played **twice with the seats swapped**; the
  higher total wins, equal totals are a draw.
- **Determinism:** same seed + same two bots = exactly the same duel log.
  The seed and a short hash of the log are shown on the arena and replay
  screens (48px on replay, readable at thumbnail size).

Capacity is the real resource: 30 orders demand ~90 units, each bot holds
24 — so *which* orders you contest matters more than bidding low on all.

## The five screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause,
   step forward/back through both seat-swapped playings with both bids,
   the winner, capacity left and running score visible, plus the full
   30-order grid and why each order was won.
2. **Replay** — open any finished duel from its seed, step every order,
   read why it was won or lost (lowest bid, tie priority, invalid, pass),
   with seed + log hash in large type.
3. **Leaderboard** — round-robin of all 6 built-in bots, every pair in
   both seat orders over 3 seeds: W/D/L, league points (3/win, 1/draw),
   average score, and every pair result with its duel-log hash.
4. **Version comparison** — bot version X vs Y against the same three
   opponents on the same seeds: per-opponent scores, the total difference,
   and the list of orders whose outcome changed (bid X→Y, profit X→Y).
   Shipped example: Taktik v1 → v2, +74 over the comparison set.
5. **Developer page** — the bot interface (below), plus JSON export and
   import of a full duel log. Import recomputes the hash and re-runs the
   duel from the seed before trusting it.

## Built-in bots (deterministic)

- **Sprint v1/v2** — volume: bids cost+2; v2 passes fat, thin orders.
- **Marge v1** — margin: bids ceiling−1, few wins, deep profit.
- **Taktik v1/v2** — adaptive: prices by margin per capacity unit, guards
  capacity while orders remain, dumps it in the endgame; v2 tightens the
  bands and undercuts ties from seat 2.
- **Zufall-fix v1** — seeded pseudo-random bids (seeded from the duel
  seed, never `Math.random`), so its duels replay exactly.

## How to open the app

Static files, no build step, no network request. Serve `game/` with any
static server and open it in desktop Chrome, e.g.:

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

Deep links work too: `?screen=replay&seed=arena-1&step=13&a=taktik&b=marge`.

## Bot interface

A bot is a JavaScript object whose `bid` function receives the visible
state of one order and returns one integer bid, or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  blurb: 'what it does, in one line',
  bid(visibleState) {
    // visibleState: { seed, playing, seat, orderIndex, ordersLeft,
    //   orderSize, ceiling, costPerUnit, cost, myCapacityLeft,
    //   myScore, opponentScore, tiePrioritySeat }
    if (visibleState.myCapacityLeft < visibleState.orderSize) return null;
    return visibleState.cost + 3; // engine validates: >cost, ≤ceiling
  },
};
```

## How to add a bot

1. Write your bot object in
   `game/src/builtin-bots-sprint-marge-taktik-zufall.js` (copy Taktik as a
   starting point; `clampBidToValidRange` keeps bids legal).
2. Add it to the `BUILTIN_BOTS` array at the bottom of that file.
3. It immediately appears in the arena, replay, leaderboard and version
   comparison. Keep it deterministic: seed any randomness from
   `visibleState.seed` like Zufall-fix does.

## Layout

- `game/index.html` — page shell + styles (1280×480 dense arena).
- `game/src/duel-engine-sealed-bid-30-orders.js` — seeded orders, bid
  validity, seat-swapped duel, log hash, round-robin, version compare.
- `game/src/builtin-bots-sprint-marge-taktik-zufall.js` — bot interface
  contract + the 6 shipped bots.
- `game/src/duel-log-export-import-json.js` — JSON export, import with
  hash + re-run verification.
- `game/src/arena-replay-leaderboard-compare-developer-screens.js` — the
  five screens, all numbers straight from the engine.
- `main.ts` — Node 22 hand-in: copies `game/` + `screenshots/` to
  `/output`, writes `dossier.json` via the kit's `buildDossier`.
- `screenshots/` — 1-arena (cover), 2-replay, 3-leaderboard,
  4-version-compare (developer strip included), real renders at 1280×480.

## License

MIT — see `LICENSE`.
