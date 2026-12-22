// BotArena entry hand-in (Node 22, standard library only).
// The app is plain static files under game/ — index.html plus ES modules,
// no build step, no network request — so this program's whole job is a
// faithful copy of game/ and screenshots/ to /output (or MAKEFUN_OUTPUT_DIR
// outside the grader) plus dossier.json via the kit's buildDossier,
// vendored unchanged in vendor/makefun-game.ts.
//
// BotArena itself: 30 sealed-bid delivery orders played twice with seats
// swapped, 6 deterministic built-in bots, arena / replay / leaderboard /
// version-compare / developer screens, seed + duel-log hash on every duel.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const MAX_SHOT_BYTES = 262144; // 256 KiB per screenshot, the scorer's cap

function fail(message: string): never {
  console.error(`BotArena main.ts: ${message}`);
  process.exit(1);
}

// Pre-flight: refuse early with the reason rather than mid-copy.
if (!existsSync(join(here, 'game', 'index.html'))) {
  fail('game/index.html is missing — nothing to hand in');
}
const shotsDir = join(here, 'screenshots');
if (!existsSync(shotsDir)) fail('screenshots/ is missing — the judge needs 3 or 4 renders');
const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
if (shots.length < 3 || shots.length > 4) {
  fail(`screenshots/ holds ${shots.length} files (${shots.join(', ')}); it must hold 3 or 4`);
}
for (const name of shots) {
  const bytes = statSync(join(shotsDir, name)).size;
  if (bytes > MAX_SHOT_BYTES) fail(`screenshots/${name} is ${bytes} bytes, over the ${MAX_SHOT_BYTES} cap`);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: MAX_SHOT_BYTES },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const dossier = buildDossier(out, caps);
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(
  `BotArena: handed in game/ + ${shots.length} screenshots (${shots.join(', ')}) ` +
  `-> ${join(out, 'dossier.json')} (${dossier.length} bytes)`,
);
