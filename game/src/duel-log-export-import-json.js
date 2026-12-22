// Duel-log export / import (developer page): a full duel as one JSON
// document — seed, both bots, the 30-order sequence, every bid of both
// seat-swapped playings, totals, winner and the short log hash. Import
// re-runs the duel from the seed and verifies the hash before trusting it,
// so an imported log is proven identical, not just displayed.

import { runSeatSwappedDuel, shortHashOfDuelLog } from './duel-engine-sealed-bid-30-orders.js';
import { findBotById } from './builtin-bots-sprint-marge-taktik-zufall.js';

// Serialize a duel log for download / clipboard (stable key order).
export function exportDuelLogAsJson(duelLog) {
  return JSON.stringify(duelLog, null, 2);
}

export function duelLogDownloadFilename(duelLog) {
  return `botarena-${duelLog.botA}-vs-${duelLog.botB}-seed-${duelLog.seed}-${duelLog.hash}.json`;
}

// Parse + verify an imported log. Returns { ok, duelLog, problems[] }.
// Verification: format tag, hash recomputes, and re-running seed+bots
// reproduces the identical hash (determinism check, not a display trick).
export function importAndVerifyDuelLogJson(jsonText) {
  const problems = [];
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, duelLog: null, problems: [`not JSON: ${err.message}`] };
  }
  if (parsed.format !== 'botarena-duel-log/1') {
    problems.push(`format is "${parsed.format}", expected "botarena-duel-log/1"`);
  }
  if (!parsed.seed || !parsed.botA || !parsed.botB) {
    problems.push('log is missing seed / botA / botB');
    return { ok: false, duelLog: null, problems };
  }
  const recomputed = shortHashOfDuelLog(parsed);
  if (recomputed !== parsed.hash) {
    problems.push(`hash mismatch: file says ${parsed.hash}, content hashes to ${recomputed}`);
  }
  const rerun = runSeatSwappedDuel(findBotById(parsed.botA), findBotById(parsed.botB), parsed.seed);
  if (rerun.hash !== parsed.hash) {
    problems.push(`re-run from seed ${parsed.seed} gives hash ${rerun.hash}, not ${parsed.hash} — log was edited or bots changed`);
  }
  if (!Array.isArray(parsed.playings) || parsed.playings.length !== 2) {
    problems.push('log must hold exactly 2 playings (seat-swapped)');
  } else {
    for (const playing of parsed.playings) {
      if (!Array.isArray(playing.rows) || playing.rows.length !== 30) {
        problems.push(`playing ${playing.playing} must hold exactly 30 order rows`);
      }
    }
  }
  return { ok: problems.length === 0, duelLog: problems.length === 0 ? rerun : parsed, problems };
}

// One-line human summary used by arena / replay headers.
export function summariseDuelLog(duelLog) {
  const [a, b] = [duelLog.botA, duelLog.botB];
  const verdict = duelLog.winner === 'draw'
    ? `draw ${duelLog.totals[a]}–${duelLog.totals[b]}`
    : `${duelLog.winner} wins ${duelLog.totals[a]}–${duelLog.totals[b]}`;
  return `seed ${duelLog.seed} · hash ${duelLog.hash} · ${a} vs ${b} · ${verdict}`;
}
