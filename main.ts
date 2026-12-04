// FAR SIGNAL — the hand-in program (Node 22, standard library only).
//
// The game itself is the static folder beside this file: game/index.html plus the ES modules
// under game/src. Nothing is bundled, minified or fetched at runtime, so the same files a
// browser opens from disk are the files the judge sees. This program copies game/ and
// screenshots/ into the output directory and writes dossier.json, the index the grader reads,
// using the vendored make.fun library.
//
// Locally:
//   node serve.ts                      play it on http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Inside the grader the output directory is /output, so MAKEFUN_OUTPUT_DIR only matters here.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The grader's own limits (reference/gate.json). Two of them shape what is written — the text
// budget of the dossier — and the rest refuse an entry the scorer would refuse anyway: more
// than four screenshots, one over 256 KiB, over 993 files in game/, over 48 MiB of them, or a
// path under game/ longer than 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outputRoot, { recursive: true });
cpSync(join(entryRoot, 'game'), join(outputRoot, 'game'), { recursive: true });
mkdirSync(join(outputRoot, 'screenshots'), { recursive: true });
if (existsSync(join(entryRoot, 'screenshots'))) {
  cpSync(join(entryRoot, 'screenshots'), join(outputRoot, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(outputRoot, 'dossier.json'), buildDossier(outputRoot, caps));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  // buildDossier stops at its first refusal and the grader never shows a run's output back, so
  // print every refusal here: the path, the cap it breaks, and the number that was measured.
  const rows: string[] = [];
  rows.push(`dossier refused: ${(error as Error).message}`);
  for (const [key, value] of Object.entries({ DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, INDEX_HTML_MAX_BYTES, GAME_PATH_MAX_BYTES })) {
    rows.push(`  limit ${key} = ${value}`);
  }
  console.error(rows.join('\n'));
  process.exitCode = 1;
}

// A quiet summary when it worked, so a local run says what it handed in.
if (!process.exitCode) {
  console.log(`far-signal: dossier written to ${join(outputRoot, 'dossier.json')}`);
}
