// BotArena built-in bots + the bot interface every developer bot follows.
//
// BOT INTERFACE (the whole contract):
//   a bot is a JavaScript object { id, name, blurb, bid(visibleState) }
//   bid receives ONLY what a bot may see on one order:
//     { seed, playing, seat, orderIndex, ordersLeft, orderSize, ceiling,
//       costPerUnit, cost, myCapacityLeft, myScore, opponentScore,
//       tiePrioritySeat }
//   and returns one integer bid, or null to pass. The engine validates:
//   integer, above cost (3/unit), at or below ceiling, capacity enough.
//   Lowest valid bid wins; equal bids go to seat 1 (fixed priority).
//   Bots must be deterministic: same visible state, same bid. Zufall-fix
//   shows how: its randomness is seeded from the duel seed, never Math.random.
//
// To add a bot: write one object like the ones below and add it to
// BUILTIN_BOTS at the bottom. It then appears in the arena, the replay,
// the round-robin leaderboard and the version comparison automatically.

import { seededRandomFromString } from './duel-engine-sealed-bid-30-orders.js';

// Shared guard: never return a bid the engine would reject as invalid.
export function clampBidToValidRange(wanted, state) {
  if (state.myCapacityLeft < state.orderSize) return null; // cannot carry it
  const lowestValid = state.cost + 1;
  if (state.ceiling < lowestValid) return null; // ceiling at/below cost
  return Math.max(lowestValid, Math.min(state.ceiling, Math.round(wanted)));
}

// Sprint — volume: bids cost+2 on everything it can carry, wins by count.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', version: 'v1',
  blurb: 'volume: bids cost+2, wins orders by count, thin profit each',
  bid(state) {
    return clampBidToValidRange(state.cost + 2, state);
  },
};

// Sprint v2 — volume with a floor: skips fat orders with skinny ceilings.
export const sprintV2Bot = {
  id: 'sprint-v2', name: 'Sprint', version: 'v2',
  blurb: 'volume v2: cost+2, but passes size≥4 when margin/unit < 1.5',
  bid(state) {
    const marginPerUnit = (state.ceiling - state.cost) / state.orderSize;
    if (state.orderSize >= 4 && marginPerUnit < 1.5 && state.ordersLeft > 6) return null;
    return clampBidToValidRange(state.cost + 2, state);
  },
};

// Marge — margin: bids near the ceiling, wins rarely, profits deeply.
export const margeBot = {
  id: 'marge', name: 'Marge', version: 'v1',
  blurb: 'margin: bids ceiling−1, few wins, deep profit per win',
  bid(state) {
    return clampBidToValidRange(state.ceiling - 1, state);
  },
};

// Taktik v1 — adaptive: price by efficiency (margin per capacity unit),
// capacity scarcity and orders left. Efficient orders get sharp bids;
// inefficient ones get a hopeful high bid or a pass while capacity is dear.
export const taktikBot = {
  id: 'taktik', name: 'Taktik', version: 'v1',
  blurb: 'adaptive: efficiency-priced, guards capacity while orders remain',
  bid(state) {
    const margin = state.ceiling - state.cost;
    if (margin < 1) return null;
    const efficiency = margin / state.orderSize; // profit headroom per unit
    // Capacity is the scarce resource (24 units, ~90 demanded): passing a
    // mediocre order keeps capacity for a rich one later in the sequence.
    if (efficiency < 2 && state.ordersLeft > 8) return null;
    let share; // fraction of the margin to keep as profit if it wins
    if (efficiency >= 3) share = 0.8;
    else if (efficiency >= 2) share = 0.65;
    else share = 0.4;
    if (state.ordersLeft <= 3) share = 0.15; // spend capacity or lose it
    return clampBidToValidRange(state.cost + Math.max(1, Math.round(margin * share)), state);
  },
};

// Taktik v2 — the version-comparison showcase: tighter efficiency bands,
// endgame capacity dump, and a seat-aware tie nudge (seat 2 must undercut).
export const taktikV2Bot = {
  id: 'taktik-v2', name: 'Taktik', version: 'v2',
  blurb: 'adaptive v2: tighter bands, endgame dump, seat-2 tie undercut',
  bid(state) {
    const margin = state.ceiling - state.cost;
    if (margin < 1) return null;
    const efficiency = margin / state.orderSize;
    // v2 lesson from v1's losses: capacity spent early on thin orders is
    // capacity missing when the rich orders arrive. Guard it harder, price
    // rich orders near the ceiling, dump only in the true endgame.
    if (efficiency < 2.6 && state.ordersLeft > 10) return null;
    if (efficiency < 1.6 && state.ordersLeft > 5) return null;
    let share;
    if (efficiency >= 3.5) share = 0.92;
    else if (efficiency >= 2.6) share = 0.8;
    else if (efficiency >= 1.6) share = 0.6;
    else share = 0.35;
    if (state.ordersLeft <= 4) share = 0.12; // endgame capacity dump
    let bid = state.cost + Math.max(1, Math.round(margin * share));
    if (state.seat === 2 && bid > state.cost + 1) bid -= 1; // ties go to seat 1
    return clampBidToValidRange(bid, state);
  },
};

// Zufall-fix — seeded pseudo-random: same seed, same bids, every replay.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', version: 'v1',
  blurb: 'seeded pseudo-random bid in the valid range (replayable)',
  bid(state) {
    const rand = seededRandomFromString(
      `zufall:${state.seed}:${state.playing}:${state.orderIndex}:${state.seat}`,
    );
    const lowestValid = state.cost + 1;
    if (state.ceiling < lowestValid) return null;
    if (rand() < 0.12) return null; // seeded pass, ~1 order in 8
    return clampBidToValidRange(
      lowestValid + Math.floor(rand() * (state.ceiling - lowestValid + 1)),
      state,
    );
  },
};

// Every bot the app ships. Add yours here and it joins all five screens.
export const BUILTIN_BOTS = [
  sprintBot, sprintV2Bot, margeBot, taktikBot, taktikV2Bot, zufallFixBot,
];

export function findBotById(botId) {
  return BUILTIN_BOTS.find((b) => b.id === botId) || BUILTIN_BOTS[0];
}

export function botDisplayName(bot) {
  return `${bot.name} ${bot.version}`;
}
