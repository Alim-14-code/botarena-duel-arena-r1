// BotArena duel engine: 30 sealed-bid delivery orders, played twice with
// the seats swapped. Pure and deterministic — the same seed and the same two
// bots always produce exactly the same duel log, byte for byte.
//
// The rules, exactly as the brief states them:
//   * 30 orders; each needs 1-5 capacity units, ceiling 8-28 points.
//   * Each bot starts each playing with 24 capacity units.
//   * A bid is valid only if integer, above cost (3 points per unit),
//     not above the ceiling, and the bot has enough capacity left.
//   * Lowest valid bid wins; equal bids go to the fixed seat priority:
//     SEAT 1 (shown in the arena). No valid bid: the order goes to nobody.
//   * The winner spends the capacity and earns bid - cost.
//   * The sequence is played twice, seats swapped; higher total wins.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 1; // fixed: seat 1 wins equal bids

// xmur3 string hash -> mulberry32 PRNG: tiny, stable across browsers/Node.
export function seededRandomFromString(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders for a seed: size 1-5, ceiling 8-28, same for both playings.
export function createSeededOrderSequence(seed) {
  const rand = seededRandomFromString(`botarena-orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

export function costOfOrder(order) {
  return COST_PER_UNIT * order.size;
}

// Why a bid counts or not — the replay screen shows this verbatim.
export function judgeBidValidity(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not an integer` };
  if (capacityLeft < order.size) {
    return { valid: false, reason: `needs ${order.size} capacity, only ${capacityLeft} left` };
  }
  if (bid <= costOfOrder(order)) {
    return { valid: false, reason: `bid ${bid} not above cost ${costOfOrder(order)} (3×${order.size})` };
  }
  if (bid > order.ceiling) {
    return { valid: false, reason: `bid ${bid} above ceiling ${order.ceiling}` };
  }
  return { valid: true, reason: `valid: cost ${costOfOrder(order)} < ${bid} ≤ ceiling ${order.ceiling}` };
}

// One playing of the sequence. seatBots = [botInSeat1, botInSeat2]; each bot
// is { id, name, bid(visibleState) -> integer bid | null to pass }.
export function playOneSeatedRound(orders, seatBots, seed, playing) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rows = [];
  for (const order of orders) {
    const bids = [null, null];
    const verdicts = [null, null];
    for (let seat = 0; seat < 2; seat++) {
      const visibleState = {
        seed, playing, seat: seat + 1,
        orderIndex: order.index, ordersLeft: ORDERS_PER_DUEL - order.index,
        orderSize: order.size, ceiling: order.ceiling,
        costPerUnit: COST_PER_UNIT, cost: costOfOrder(order),
        myCapacityLeft: capacity[seat], myScore: score[seat],
        opponentScore: score[1 - seat],
        tiePrioritySeat: TIE_PRIORITY_SEAT,
      };
      let raw = null;
      try { raw = seatBots[seat].bid(visibleState); } catch { raw = null; }
      bids[seat] = raw === undefined ? null : raw;
      verdicts[seat] = judgeBidValidity(bids[seat], order, capacity[seat]);
    }
    let winnerSeat = 0; // 0 = nobody
    let why;
    const [v1, v2] = verdicts;
    if (v1.valid && v2.valid) {
      if (bids[0] < bids[1]) { winnerSeat = 1; why = `lowest valid bid ${bids[0]} < ${bids[1]}`; }
      else if (bids[1] < bids[0]) { winnerSeat = 2; why = `lowest valid bid ${bids[1]} < ${bids[0]}`; }
      else { winnerSeat = TIE_PRIORITY_SEAT; why = `equal bids ${bids[0]} — fixed seat priority: seat ${TIE_PRIORITY_SEAT} wins`; }
    } else if (v1.valid || v2.valid) {
      winnerSeat = v1.valid ? 1 : 2;
      const loser = verdicts[2 - winnerSeat];
      why = `only valid bid (${bids[winnerSeat - 1]}); other seat: ${loser.reason}`;
    } else {
      why = `no valid bid — order unfilled (seat 1: ${v1.reason}; seat 2: ${v2.reason})`;
    }
    let profit = 0;
    if (winnerSeat > 0) {
      profit = bids[winnerSeat - 1] - costOfOrder(order);
      capacity[winnerSeat - 1] -= order.size;
      score[winnerSeat - 1] += profit;
    }
    rows.push({
      order: order.index, size: order.size, ceiling: order.ceiling,
      cost: costOfOrder(order),
      bidSeat1: bids[0], bidSeat2: bids[1],
      validSeat1: v1.valid, validSeat2: v2.valid,
      winnerSeat, profit, why,
      capacityAfter: [...capacity], scoreAfter: [...score],
    });
  }
  return { playing, seatBotIds: seatBots.map((b) => b.id), rows, score, capacityLeft: capacity };
}

// Full duel: same 30 orders twice, seats swapped, totals decide.
export function runSeatSwappedDuel(botA, botB, seed) {
  const orders = createSeededOrderSequence(seed);
  const first = playOneSeatedRound(orders, [botA, botB], seed, 1);
  const second = playOneSeatedRound(orders, [botB, botA], seed, 2);
  const totalA = first.score[0] + second.score[1];
  const totalB = first.score[1] + second.score[0];
  const log = {
    format: 'botarena-duel-log/1',
    seed: String(seed),
    botA: botA.id, botB: botB.id,
    rules: {
      orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT, tiePrioritySeat: TIE_PRIORITY_SEAT,
      seatSwap: true,
    },
    orderSequence: orders,
    playings: [first, second],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : 'draw',
  };
  log.hash = shortHashOfDuelLog(log);
  return log;
}

// FNV-1a over the canonical JSON (hash field excluded): short, stable.
export function shortHashOfDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (text.charCodeAt(i) + i), 0x85ebca6b) >>> 0;
  }
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 12);
}

// Round-robin league: every pair, both seat orders, fixed seed set.
// League points 3 per duel win, 1 per draw; average score per duel.
export function runRoundRobinLeaderboard(bots, seeds) {
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const pairResults = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [x, y] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const duel = runSeatSwappedDuel(x, y, seed);
          const tx = table.get(x.id), ty = table.get(y.id);
          const sx = duel.totals[x.id], sy = duel.totals[y.id];
          tx.played++; ty.played++;
          tx.scoreFor += sx; tx.scoreAgainst += sy;
          ty.scoreFor += sy; ty.scoreAgainst += sx;
          if (sx > sy) { tx.wins++; ty.losses++; tx.leaguePoints += 3; }
          else if (sy > sx) { ty.wins++; tx.losses++; ty.leaguePoints += 3; }
          else { tx.draws++; ty.draws++; tx.leaguePoints += 1; ty.leaguePoints += 1; }
          pairResults.push({ a: x.id, b: y.id, seed, scoreA: sx, scoreB: sy, hash: duel.hash });
        }
      }
    }
  }
  const standings = [...table.values()]
    .map((r) => ({ ...r, avgScore: r.played ? r.scoreFor / r.played : 0 }))
    .sort((a, b) => b.leaguePoints - a.leaguePoints || b.avgScore - a.avgScore);
  return { standings, pairResults, seeds };
}

// Version comparison: X and Y face the same opponents on the same seeds;
// report totals, the difference, and every order whose outcome changed.
export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0;
  for (const opponent of opponents) {
    let sumX = 0, sumY = 0, sumOppVsX = 0, sumOppVsY = 0;
    for (const seed of seeds) {
      const duelX = runSeatSwappedDuel(versionX, opponent, seed);
      const duelY = runSeatSwappedDuel(versionY, opponent, seed);
      sumX += duelX.totals[versionX.id]; sumOppVsX += duelX.totals[opponent.id];
      sumY += duelY.totals[versionY.id]; sumOppVsY += duelY.totals[opponent.id];
      for (let p = 0; p < 2; p++) {
        for (let r = 0; r < ORDERS_PER_DUEL; r++) {
          const rx = duelX.playings[p].rows[r];
          const ry = duelY.playings[p].rows[r];
          // Normalise to "did the version bot win this order, for how much".
          const versionSeat = p === 0 ? 1 : 2;
          const wonX = rx.winnerSeat === versionSeat ? rx.profit : 0;
          const wonY = ry.winnerSeat === versionSeat ? ry.profit : 0;
          if (wonX !== wonY || rx.winnerSeat !== ry.winnerSeat) {
            changedOrders.push({
              opponent: opponent.id, seed, playing: p + 1, order: rx.order,
              size: rx.size, ceiling: rx.ceiling,
              bidX: versionSeat === 1 ? rx.bidSeat1 : rx.bidSeat2,
              bidY: versionSeat === 1 ? ry.bidSeat1 : ry.bidSeat2,
              profitX: wonX, profitY: wonY,
            });
          }
        }
      }
    }
    totalX += sumX; totalY += sumY;
    perOpponent.push({
      opponent: opponent.id, opponentName: opponent.name,
      scoreX: sumX, scoreY: sumY, diff: sumY - sumX,
      opponentVsX: sumOppVsX, opponentVsY: sumOppVsY,
    });
  }
  return { versionX: versionX.id, versionY: versionY.id, perOpponent, totalX, totalY, diff: totalY - totalX, changedOrders, seeds };
}
