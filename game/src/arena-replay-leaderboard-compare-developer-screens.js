// BotArena screens: (1) Arena live duel, (2) Replay from seed,
// (3) Leaderboard round-robin, (4) Version comparison, (5) Developer page
// (bot interface + JSON export/import). Every number on every screen comes
// from the real engine in duel-engine-sealed-bid-30-orders.js — no mock data.

import {
  runSeatSwappedDuel, runRoundRobinLeaderboard, compareBotVersions,
  ORDERS_PER_DUEL, START_CAPACITY, COST_PER_UNIT, TIE_PRIORITY_SEAT,
} from './duel-engine-sealed-bid-30-orders.js';
import { BUILTIN_BOTS, findBotById, botDisplayName } from './builtin-bots-sprint-marge-taktik-zufall.js';
import {
  exportDuelLogAsJson, importAndVerifyDuelLogJson, duelLogDownloadFilename,
} from './duel-log-export-import-json.js';

const LEAGUE_SEEDS = ['arena-1', 'arena-2', 'arena-3'];
const COMPARE_SEEDS = ['arena-1', 'arena-2'];

export const appState = {
  screen: 'arena',
  botAId: 'taktik', botBId: 'marge',
  seed: 'arena-1',
  playing: 1, step: 16, playingLive: false, timer: null,
  versionXId: 'taktik', versionYId: 'taktik-v2',
  importedNote: '',
};

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function botOptions(selectedId) {
  return BUILTIN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? ' selected' : ''}>${esc(botDisplayName(b))}</option>`,
  ).join('');
}

function currentDuel() {
  return runSeatSwappedDuel(findBotById(appState.botAId), findBotById(appState.botBId), appState.seed);
}

// Seat bot ids for a playing: playing 1 = [A,B], playing 2 = [B,A] (swap).
function seatBotIds(duel, playing) {
  return duel.playings[playing - 1].seatBotIds;
}

function capacityBar(label, left, score, colourClass) {
  const pct = Math.round((left / START_CAPACITY) * 100);
  return `<div class="caprow"><span class="caplabel">${esc(label)}</span>
    <span class="capbar"><i class="${colourClass}" style="width:${pct}%"></i></span>
    <b>${left}/${START_CAPACITY} cap</b><span class="score">${score} pts</span></div>`;
}

// The 30-order strip: size, ceiling, winner colour, current highlighted.
function orderGridHtml(duel, playing, step) {
  const rows = duel.playings[playing - 1].rows;
  return `<div class="ordergrid">${rows.map((r) => {
    const cls = r.winnerSeat === 1 ? 'won1' : r.winnerSeat === 2 ? 'won2' : 'won0';
    const cur = r.order === step ? ' current' : '';
    const future = r.order > step ? ' future' : '';
    return `<div class="ordercell ${cls}${cur}${future}" title="order ${r.order}: size ${r.size}, ceiling ${r.ceiling}">
      <b>${r.order}</b><span>${r.size}u·≤${r.ceiling}</span>
      <em>${r.order <= step ? (r.winnerSeat ? `S${r.winnerSeat} +${r.profit}` : '—') : ''}</em></div>`;
  }).join('')}</div>`;
}

function bidCardHtml(seat, botId, bid, valid, isWinner, step) {
  const bot = findBotById(botId);
  return `<div class="bidcard seat${seat}${isWinner ? ' winner' : ''}">
    <div class="bidhead">SEAT ${seat}${seat === TIE_PRIORITY_SEAT ? ' · tie priority' : ''}</div>
    <div class="bidbot">${esc(botDisplayName(bot))}</div>
    <div class="bidvalue">${step === 0 ? 'sealed' : bid === null ? 'PASS' : bid}</div>
    <div class="bidvalid">${step === 0 ? 'hidden bid' : valid ? 'valid bid' : 'invalid / pass'}${isWinner ? ' · WINS ORDER' : ''}</div>
    <div class="bidblurb">${esc(bot.blurb)}</div></div>`;
}

export function renderArenaScreen(root) {
  const duel = currentDuel();
  const playing = duel.playings[appState.playing - 1];
  const step = Math.max(0, Math.min(ORDERS_PER_DUEL, appState.step));
  const row = step > 0 ? playing.rows[step - 1] : null;
  const [seat1Id, seat2Id] = seatBotIds(duel, appState.playing);
  const cap = row ? row.capacityAfter : [START_CAPACITY, START_CAPACITY];
  const score = row ? row.scoreAfter : [0, 0];
  const other = duel.playings[2 - appState.playing];
  root.innerHTML = `
  <section class="screen arena">
    <div class="col controls">
      <label>Bot A <select id="botA">${botOptions(appState.botAId)}</select></label>
      <label>Bot B <select id="botB">${botOptions(appState.botBId)}</select></label>
      <label>Seed <input id="seed" value="${esc(appState.seed)}" size="10"></label>
      <div class="btnrow">
        <button id="playBtn">${appState.playingLive ? '⏸ Pause' : '▶ Play'}</button>
        <button id="backBtn">◀ Step</button><button id="fwdBtn">Step ▶</button>
        <button id="swapBtn">Playing ${appState.playing}/2 ⇄</button>
      </div>
      <div class="rulesbox">
        <b>Rules fidelity</b> · 30 orders, size 1–5, ceiling 8–28 ·
        start ${START_CAPACITY} capacity · cost ${COST_PER_UNIT}/unit ·
        bid valid iff integer, &gt;cost, ≤ceiling, capacity enough ·
        <b>lowest valid bid wins</b> · equal bids → <b>seat ${TIE_PRIORITY_SEAT} priority</b> ·
        winner spends capacity, profit = bid − cost ·
        sequence played <b>twice, seats swapped</b>, higher total wins.
      </div>
      <div class="seedhash">seed <b>${esc(duel.seed)}</b> · log hash <b>${duel.hash}</b></div>
      <div class="totals">Totals both playings: <b>${esc(duel.botA)} ${duel.totals[duel.botA]}</b> —
        <b>${esc(duel.botB)} ${duel.totals[duel.botB]}</b> · ${duel.winner === 'draw' ? 'DRAW' : `winner ${esc(duel.winner)}`}
        <span class="dim">(other playing ${other.score[0]}–${other.score[1]})</span></div>
    </div>
    <div class="col centre">
      <div class="orderhead">${row
        ? `Order <b>${row.order}/30</b> · size <b>${row.size}</b> units · ceiling <b>${row.ceiling}</b> · cost <b>${row.cost}</b> (3×${row.size}) · playing ${appState.playing} of 2 (seats ${appState.playing === 1 ? 'A,B' : 'B,A — swapped'})`
        : 'Press Play or Step — both bids stay sealed until the order resolves'}</div>
      <div class="bidrow">
        ${bidCardHtml(1, seat1Id, row?.bidSeat1 ?? null, row?.validSeat1, row?.winnerSeat === 1, step)}
        <div class="vs">${row ? (row.winnerSeat ? `S${row.winnerSeat}<br>+${row.profit}` : 'no<br>winner') : 'VS'}</div>
        ${bidCardHtml(2, seat2Id, row?.bidSeat2 ?? null, row?.validSeat2, row?.winnerSeat === 2, step)}
      </div>
      <div class="why">${row ? `Why: ${esc(row.why)}${row.winnerSeat ? ` · profit ${row.bidSeat1 !== null && row.winnerSeat === 1 ? row.bidSeat1 : row.bidSeat2} − cost ${row.cost} = +${row.profit}` : ''}` : 'Sealed bids: neither bot sees the other bid, only size, ceiling and its own capacity.'}</div>
      ${orderGridHtml(duel, appState.playing, step)}
    </div>
    <div class="col side">
      ${capacityBar(`S1 ${botDisplayName(findBotById(seat1Id))}`, cap[0], score[0], 'fill1')}
      ${capacityBar(`S2 ${botDisplayName(findBotById(seat2Id))}`, cap[1], score[1], 'fill2')}
      <table class="logtable"><thead><tr><th>#</th><th>sz</th><th>ceil</th><th>bid S1</th><th>bid S2</th><th>win</th><th>+</th><th>cap</th><th>score</th></tr></thead>
      <tbody>${playing.rows.slice(Math.max(0, step - 9), step).map((r) => `<tr class="${r.order === step ? 'cur' : ''}">
        <td>${r.order}</td><td>${r.size}</td><td>${r.ceiling}</td>
        <td class="${r.validSeat1 ? '' : 'bad'}">${r.bidSeat1 ?? 'pass'}</td>
        <td class="${r.validSeat2 ? '' : 'bad'}">${r.bidSeat2 ?? 'pass'}</td>
        <td>${r.winnerSeat ? 'S' + r.winnerSeat : '—'}</td><td>${r.profit || ''}</td>
        <td>${r.capacityAfter.join('/')}</td><td>${r.scoreAfter.join('–')}</td></tr>`).join('')}
      </tbody></table>
      <div class="devstrip"><b>Developer:</b> bot = <code>bid(visibleState) → int | null</code> ·
        export/import full duel log as JSON · 6 deterministic bots shipped</div>
    </div>
  </section>`;
  wireArenaControls(root);
}

function wireArenaControls(root) {
  const rerender = () => renderApp(root.closest('#app') || document.getElementById('app'));
  root.querySelector('#botA').onchange = (e) => { appState.botAId = e.target.value; rerender(); };
  root.querySelector('#botB').onchange = (e) => { appState.botBId = e.target.value; rerender(); };
  root.querySelector('#seed').onchange = (e) => { appState.seed = e.target.value || 'arena-1'; appState.step = 0; rerender(); };
  root.querySelector('#fwdBtn').onclick = () => { appState.step = Math.min(30, appState.step + 1); rerender(); };
  root.querySelector('#backBtn').onclick = () => { appState.step = Math.max(0, appState.step - 1); rerender(); };
  root.querySelector('#swapBtn').onclick = () => { appState.playing = appState.playing === 1 ? 2 : 1; rerender(); };
  root.querySelector('#playBtn').onclick = () => {
    appState.playingLive = !appState.playingLive;
    clearInterval(appState.timer);
    if (appState.playingLive) {
      appState.timer = setInterval(() => {
        if (appState.step >= 30) {
          if (appState.playing === 1) { appState.playing = 2; appState.step = 0; }
          else { appState.playingLive = false; clearInterval(appState.timer); }
        } else appState.step++;
        rerender();
      }, 650);
    }
    rerender();
  };
}

export function renderReplayScreen(root) {
  const duel = currentDuel();
  const playing = duel.playings[appState.playing - 1];
  const step = Math.max(1, Math.min(ORDERS_PER_DUEL, appState.step || 1));
  const row = playing.rows[step - 1];
  const [seat1Id, seat2Id] = seatBotIds(duel, appState.playing);
  root.innerHTML = `
  <section class="screen replay">
    <div class="replayhash">seed ${esc(duel.seed)} · hash ${duel.hash}</div>
    <div class="replaymeta">Replay: ${esc(botDisplayName(findBotById(duel.botA)))} vs ${esc(botDisplayName(findBotById(duel.botB)))}
      · playing ${appState.playing}/2 (seat 1 = ${esc(seat1Id)}, seat 2 = ${esc(seat2Id)}, tie → seat ${TIE_PRIORITY_SEAT})
      · totals ${duel.totals[duel.botA]}–${duel.totals[duel.botB]} · ${duel.winner === 'draw' ? 'draw' : 'winner ' + esc(duel.winner)}
      · same seed + same bots = identical log, every time</div>
    <div class="btnrow replaycontrols">
      <label>Seed <input id="seed" value="${esc(appState.seed)}" size="10"></label>
      <button id="backBtn">◀ Prev order</button>
      <b>Order ${step}/30</b>
      <button id="fwdBtn">Next order ▶</button>
      <button id="swapBtn">Playing ${appState.playing}/2 ⇄</button>
      <input id="stepRange" type="range" min="1" max="30" value="${step}">
    </div>
    <div class="replaymain">
      <div class="replaywhy">
        <div class="orderhead">Order ${row.order}: size ${row.size} · ceiling ${row.ceiling} · cost ${row.cost}</div>
        <p><b>Seat 1 ${esc(seat1Id)}</b> bid <b>${row.bidSeat1 ?? 'PASS'}</b> (${row.validSeat1 ? 'valid' : 'invalid/pass'}) ·
           <b>Seat 2 ${esc(seat2Id)}</b> bid <b>${row.bidSeat2 ?? 'PASS'}</b> (${row.validSeat2 ? 'valid' : 'invalid/pass'})</p>
        <p class="whybig">${row.winnerSeat ? `Seat ${row.winnerSeat} wins` : 'Nobody wins'} — ${esc(row.why)}.</p>
        <p>${row.winnerSeat
          ? `Winner spends ${row.size} capacity, earns bid − cost = +${row.profit}.`
          : 'No capacity spent, no profit.'}
           Capacity now ${row.capacityAfter.join(' / ')}, running score ${row.scoreAfter.join('–')}.</p>
        ${orderGridHtml(duel, appState.playing, step)}
      </div>
      <table class="logtable replaytable"><thead><tr><th>#</th><th>sz</th><th>ceil</th><th>cost</th><th>S1 bid</th><th>S2 bid</th><th>winner</th><th>profit</th><th>cap</th><th>score</th></tr></thead>
      <tbody>${playing.rows.slice(Math.max(0, step - 6), Math.min(30, step + 5)).map((r) => `<tr class="${r.order === step ? 'cur' : ''}">
        <td>${r.order}</td><td>${r.size}</td><td>${r.ceiling}</td><td>${r.cost}</td>
        <td class="${r.validSeat1 ? '' : 'bad'}">${r.bidSeat1 ?? 'pass'}</td>
        <td class="${r.validSeat2 ? '' : 'bad'}">${r.bidSeat2 ?? 'pass'}</td>
        <td>${r.winnerSeat ? 'S' + r.winnerSeat : '—'}</td><td>${r.profit || ''}</td>
        <td>${r.capacityAfter.join('/')}</td><td>${r.scoreAfter.join('–')}</td></tr>`).join('')}
      </tbody></table>
    </div>
  </section>`;
  const rerender = () => renderApp(document.getElementById('app'));
  root.querySelector('#seed').onchange = (e) => { appState.seed = e.target.value || 'arena-1'; rerender(); };
  root.querySelector('#fwdBtn').onclick = () => { appState.step = Math.min(30, step + 1); rerender(); };
  root.querySelector('#backBtn').onclick = () => { appState.step = Math.max(1, step - 1); rerender(); };
  root.querySelector('#swapBtn').onclick = () => { appState.playing = appState.playing === 1 ? 2 : 1; rerender(); };
  root.querySelector('#stepRange').oninput = (e) => { appState.step = Number(e.target.value); rerender(); };
}

export function renderLeaderboardScreen(root) {
  const { standings, pairResults } = runRoundRobinLeaderboard(BUILTIN_BOTS, LEAGUE_SEEDS);
  root.innerHTML = `
  <section class="screen leaderboard">
    <div class="screenhead">Leaderboard — round-robin, all ${BUILTIN_BOTS.length} built-in bots ·
      every pair, both seat orders, seeds ${LEAGUE_SEEDS.join(', ')} ·
      each duel = 30 orders ×2 seat-swapped · league points 3/win, 1/draw</div>
    <div class="leadgrid">
      <table class="logtable bigtable"><thead><tr><th>#</th><th>bot</th><th>P</th><th>W</th><th>D</th><th>L</th><th>league pts</th><th>avg score</th><th>for–against</th></tr></thead>
      <tbody>${standings.map((s, i) => `<tr class="${i === 0 ? 'cur' : ''}"><td>${i + 1}</td>
        <td><b>${esc(botDisplayName(findBotById(s.id)))}</b> <span class="dim">${esc(findBotById(s.id).blurb)}</span></td>
        <td>${s.played}</td><td>${s.wins}</td><td>${s.draws}</td><td>${s.losses}</td>
        <td><b>${s.leaguePoints}</b></td><td>${s.avgScore.toFixed(1)}</td><td>${s.scoreFor}–${s.scoreAgainst}</td></tr>`).join('')}
      </tbody></table>
      <div class="pairlist"><b>Pair results</b> <span class="dim">(both seat orders shown; hash = duel log)</span>
        <div class="pairscroll">${pairResults.map((p) =>
          `<div>${esc(p.a)} <b>${p.scoreA}–${p.scoreB}</b> ${esc(p.b)} <span class="dim">${esc(p.seed)} · ${p.hash}</span></div>`).join('')}
        </div></div>
    </div>
  </section>`;
}

export function renderVersionCompareScreen(root) {
  const versionX = findBotById(appState.versionXId);
  const versionY = findBotById(appState.versionYId);
  const opponents = BUILTIN_BOTS.filter((b) => b.id !== versionX.id && b.id !== versionY.id).slice(0, 3);
  const cmp = compareBotVersions(versionX, versionY, opponents, COMPARE_SEEDS);
  root.innerHTML = `
  <section class="screen compare">
    <div class="screenhead">Version comparison — same 3 opponents, same seeds (${COMPARE_SEEDS.join(', ')}),
      both seat orders: <label>X <select id="versionX">${botOptions(appState.versionXId)}</select></label>
      vs <label>Y <select id="versionY">${botOptions(appState.versionYId)}</select></label>
      · <b>${esc(botDisplayName(versionY))} ${cmp.diff >= 0 ? '+' : ''}${cmp.diff}</b> vs ${esc(botDisplayName(versionX))}
      (${cmp.totalX} → ${cmp.totalY}) · ${cmp.changedOrders.length} orders changed outcome</div>
    <div class="leadgrid">
      <table class="logtable bigtable"><thead><tr><th>opponent</th><th>X score</th><th>Y score</th><th>diff Y−X</th><th>opp vs X</th><th>opp vs Y</th></tr></thead>
      <tbody>${cmp.perOpponent.map((r) => `<tr><td><b>${esc(r.opponentName)}</b> <span class="dim">${esc(r.opponent)}</span></td>
        <td>${r.scoreX}</td><td>${r.scoreY}</td><td class="${r.diff >= 0 ? 'good' : 'bad'}"><b>${r.diff >= 0 ? '+' : ''}${r.diff}</b></td>
        <td>${r.opponentVsX}</td><td>${r.opponentVsY}</td></tr>`).join('')}
        <tr class="cur"><td><b>Total</b></td><td><b>${cmp.totalX}</b></td><td><b>${cmp.totalY}</b></td>
        <td><b>${cmp.diff >= 0 ? '+' : ''}${cmp.diff}</b></td><td></td><td></td></tr></tbody></table>
      <div class="pairlist"><b>Orders where the result changed</b> <span class="dim">(first 14 of ${cmp.changedOrders.length})</span>
        <div class="pairscroll">${cmp.changedOrders.slice(0, 14).map((c) =>
          `<div>vs ${esc(c.opponent)} ${esc(c.seed)} play${c.playing} #${c.order} (${c.size}u≤${c.ceiling}):
           bid X ${c.bidX ?? 'pass'}→Y ${c.bidY ?? 'pass'}, profit ${c.profitX}→<b>${c.profitY}</b></div>`).join('') || '<div>No order changed.</div>'}
        </div></div>
    </div>
    <div class="devstrip"><b>Developer page (screen 5):</b> bot interface
      <code>{ id, name, bid(visibleState) → integer | null }</code> — visibleState =
      orderSize, ceiling, cost, myCapacityLeft, ordersLeft, seat, scores ·
      JSON export/import of the full duel log with hash verification ·
      add a bot in <code>builtin-bots-sprint-marge-taktik-zufall.js</code> → BUILTIN_BOTS</div>
  </section>`;
  const rerender = () => renderApp(document.getElementById('app'));
  root.querySelector('#versionX').onchange = (e) => { appState.versionXId = e.target.value; rerender(); };
  root.querySelector('#versionY').onchange = (e) => { appState.versionYId = e.target.value; rerender(); };
}

export function renderDeveloperScreen(root) {
  const duel = currentDuel();
  root.innerHTML = `
  <section class="screen developer">
    <div class="screenhead">Developer page — write a bot, export / import a duel log</div>
    <div class="leadgrid">
      <pre class="codebox">// Bot interface: a JavaScript function/object.
// bid() sees ONLY the visible state of one order and
// returns one integer bid, or null to pass.
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  blurb: 'what it does, in one line',
  bid(visibleState) {
    // visibleState: { seed, playing, seat, orderIndex,
    //   ordersLeft, orderSize, ceiling, costPerUnit, cost,
    //   myCapacityLeft, myScore, opponentScore,
    //   tiePrioritySeat }  // seat 1 wins equal bids
    if (visibleState.myCapacityLeft &lt; visibleState.orderSize)
      return null;                 // cannot carry it
    return visibleState.cost + 3;  // valid: &gt;cost, ≤ceiling?
  },
};
// Add myBot to BUILTIN_BOTS in
// builtin-bots-sprint-marge-taktik-zufall.js and it joins
// arena, replay, leaderboard and version comparison.
// Deterministic only: seed any randomness from
// visibleState.seed (see Zufall-fix), never Math.random.</pre>
      <div class="exportbox">
        <b>Export duel log (JSON)</b> — ${esc(duel.botA)} vs ${esc(duel.botB)},
        seed ${esc(duel.seed)}, hash ${duel.hash}
        <div class="btnrow"><button id="downloadBtn">⬇ Download ${esc(duelLogDownloadFilename(duel))}</button>
        <button id="copyBtn">Copy JSON</button></div>
        <textarea id="logText" rows="9" spellcheck="false">${esc(exportDuelLogAsJson(duel).slice(0, 1400))}…</textarea>
        <b>Import + verify</b> <span class="dim">(paste a full log; hash recomputed and duel re-run from seed)</span>
        <div class="btnrow"><button id="importBtn">Import &amp; verify hash</button>
        <span id="importNote">${esc(appState.importedNote)}</span></div>
      </div>
    </div>
  </section>`;
  root.querySelector('#downloadBtn').onclick = () => {
    const blob = new Blob([exportDuelLogAsJson(duel)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = duelLogDownloadFilename(duel);
    a.click();
    URL.revokeObjectURL(a.href);
  };
  root.querySelector('#copyBtn').onclick = () => navigator.clipboard?.writeText(exportDuelLogAsJson(duel));
  root.querySelector('#importBtn').onclick = () => {
    const result = importAndVerifyDuelLogJson(root.querySelector('#logText').value);
    appState.importedNote = result.ok
      ? `✓ verified: hash ${result.duelLog.hash}, re-run identical`
      : `✗ ${result.problems.join('; ')}`;
    if (result.ok) {
      appState.botAId = result.duelLog.botA;
      appState.botBId = result.duelLog.botB;
      appState.seed = result.duelLog.seed;
      appState.screen = 'replay';
    }
    renderApp(document.getElementById('app'));
  };
}

const SCREENS = [
  ['arena', '1 Arena'], ['replay', '2 Replay'], ['leaderboard', '3 Leaderboard'],
  ['compare', '4 Version compare'], ['developer', '5 Developer'],
];

export function renderApp(root) {
  root.innerHTML = `
    <header>
      <div class="title">BOT<span>ARENA</span></div>
      <div class="auditstrip">30 sealed-bid orders · 24 capacity · cost 3/unit · lowest valid bid wins ·
        seat-1 tie priority · seat-swap ×2 · 6 deterministic bots · seed + log hash on every duel</div>
      <nav>${SCREENS.map(([id, label]) =>
        `<button data-screen="${id}" class="${appState.screen === id ? 'active' : ''}">${label}</button>`).join('')}
      </nav>
    </header>
    <main id="screenRoot"></main>
    <footer>Static app, no network, no build step — open game/index.html via any static server.
      Engine: duel-engine-sealed-bid-30-orders.js · Bots: builtin-bots-sprint-marge-taktik-zufall.js ·
      Log: duel-log-export-import-json.js</footer>`;
  root.querySelectorAll('[data-screen]').forEach((btn) => {
    btn.onclick = () => { appState.screen = btn.dataset.screen; renderApp(root); };
  });
  const screenRoot = root.querySelector('#screenRoot');
  if (appState.screen === 'replay') renderReplayScreen(screenRoot);
  else if (appState.screen === 'leaderboard') renderLeaderboardScreen(screenRoot);
  else if (appState.screen === 'compare') renderVersionCompareScreen(screenRoot);
  else if (appState.screen === 'developer') renderDeveloperScreen(screenRoot);
  else renderArenaScreen(screenRoot);
}

// Screenshot / deep-link state: ?screen=replay&seed=arena-1&step=17&playing=2&a=taktik-v2&b=sprint
export function applyUrlParamsToState() {
  const params = new URLSearchParams(location.search);
  if (params.get('screen')) appState.screen = params.get('screen');
  if (params.get('seed')) appState.seed = params.get('seed');
  if (params.get('a')) appState.botAId = params.get('a');
  if (params.get('b')) appState.botBId = params.get('b');
  if (params.get('x')) appState.versionXId = params.get('x');
  if (params.get('y')) appState.versionYId = params.get('y');
  if (params.get('step')) appState.step = Number(params.get('step'));
  if (params.get('playing')) appState.playing = Number(params.get('playing'));
}
