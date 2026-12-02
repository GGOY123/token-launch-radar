// Token Radar entrypoint (Node 22, no dependencies beyond the kit vendor lib).
//
// Reads the sealed snapshot at /input/snapshot.json (or --input <file|dir>), scores every
// pre-token protocol with the comps model in lib/model.ts, and writes the entry outputs:
// board.json, data.js, dashboard/, screenshots/ and dossier.json. Two runs over the same
// snapshot produce identical bytes: no clock, no random, stable ordering everywhere.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot, SnapshotError } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = dirname(fileURLToPath(import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals ? withEquals.slice(name.length + 3) : fallback;
}

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = arg('input', '/input');
const inputFile = existsSync(inputArg) && statSync(inputArg).isDirectory() ? join(inputArg, 'snapshot.json') : inputArg;
if (!existsSync(inputFile)) {
  fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input`);
}

const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

let snapshot;
try {
  snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
} catch (error) {
  if (error instanceof SnapshotError) fail(error.message);
  throw error;
}

const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue) fail(`board failed its own gate: ${issue}`);

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), JSON.stringify({ rows: board }) + '\n');
writeFileSync(join(out, 'data.js'), dataScript(radar));

const dashboardSrc = join(here, 'dashboard');
if (!existsSync(join(dashboardSrc, 'index.html'))) fail('dashboard/index.html is missing next to main.ts');
const dashboardOut = join(out, 'dashboard');
mkdirSync(dashboardOut, { recursive: true });
const dashboardFiles = readdirSync(dashboardSrc).filter((f) => statSync(join(dashboardSrc, f)).isFile()).sort();
for (const file of dashboardFiles) copyFileSync(join(dashboardSrc, file), join(dashboardOut, file));

const screenshotsSrc = join(here, 'screenshots');
const screenshots = readdirSync(screenshotsSrc)
  .filter((f) => /\.(png|jpe?g)$/i.test(f) && statSync(join(screenshotsSrc, f)).isFile())
  .sort();
// The dossier reads screenshots in filename order (board, detail, filtered), so the
// names must sort the way the judge should see them: a leading number, then a slug.
for (const file of screenshots) {
  if (!/^\d+-[a-z0-9-]+\.(png|jpe?g)$/i.test(file)) {
    fail(`screenshot name ${file} does not sort into reading order (want like 1-board.png)`);
  }
}
if (screenshots.length < 3 || screenshots.length > 4) {
  fail(`expected 3-4 screenshots in screenshots/, found ${screenshots.length}`);
}
const screenshotsOut = join(out, 'screenshots');
mkdirSync(screenshotsOut, { recursive: true });
for (const file of screenshots) copyFileSync(join(screenshotsSrc, file), join(screenshotsOut, file));

const dossier = buildDossier(out, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
});
writeFileSync(join(out, 'dossier.json'), dossier);

process.stdout.write(
  `token radar: ${radar.protocols_total} protocols, ${radar.watchlist_size} on the watchlist, ` +
    `${radar.board_size} rows scored (${radar.early_size} early, ${radar.peers_n} scale peers, ${radar.live_total} live-token set aside)\n`,
);
process.stdout.write(
  `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${dashboardOut} (${dashboardFiles.length} files), ` +
    `${screenshotsOut} (${screenshots.length} images) and ${join(out, 'dossier.json')}\n`,
);
