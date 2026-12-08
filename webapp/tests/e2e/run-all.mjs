// A böngészős (end-to-end) tesztek futtatója.
//
// Használat (a webapp/ mappában, a `npm run build` után):
//   npm run test:e2e                 # az összes teszt
//   npm run test:e2e -- quiz zh2     # csak a megnevezettek (a fájlnév eleje)
//
// Minden teszt a lebuildelt ../docs mappát szolgálja ki /oprezh/ alatt egy saját porton
// (E2E_PORT, E2E_BASE_PORT-tól sorban), és Chromiummal végigpróbál egy nézetet. A képernyőképek a
// tests/e2e/screenshots/<teszt>/ alá kerülnek (gitignore-ban van). Ha bármelyik teszt hibával ér
// véget, a futtató 1-es kóddal lép ki.
//
// Előfeltétel: `npx playwright install chromium` (a CI-ban `--with-deps` is).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const webapp = resolve(here, '..', '..');
const docs = resolve(webapp, '..', 'docs');
const shotsRoot = process.env.E2E_SHOTS || join(here, 'screenshots');
const basePort = Number(process.env.E2E_BASE_PORT || 4400);

const TESTS = [
  'quiz-test', // igaz-hamis teszt (1. rész)
  'flashcards-test', // kártyás gyakorló
  'qb-test', // kérdésbank-néző
  'sticky-test', // ragadós „Beadás” sáv a fejléc alatt
  'viewer-test', // tananyag-nézegető (PDF.js)
  'feladatsor-test', // feladatsor-gyakorló (2. rész, nem számolós típusok)
  'szamolos-test', // ütemezés, lapcsere, holtpont: „Oldd meg magad”
  'laptabla-test', // laptábla-gyakorló
  'oktato-test', // oktatófelület
  'zh2-test', // ZH-szimuláció
];

const filters = process.argv.slice(2);
const selected = filters.length ? TESTS.filter((t) => filters.some((f) => t.startsWith(f))) : TESTS;
if (!selected.length) {
  console.error(`Nincs ilyen teszt: ${filters.join(', ')}. Elérhető: ${TESTS.join(', ')}`);
  process.exit(2);
}
if (!existsSync(join(docs, 'index.html'))) {
  console.error(`Nincs lebuildelt oldal: ${docs}. Előbb: npm run build`);
  process.exit(2);
}

function run(name, port) {
  const shots = join(shotsRoot, name);
  mkdirSync(shots, { recursive: true });
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(here, `${name}.mjs`), docs, shots], {
      cwd: webapp,
      env: { ...process.env, E2E_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => {
      const secs = ((Date.now() - started) / 1000).toFixed(0);
      const lines = out.trimEnd().split('\n');
      // Sikernél csak az utolsó sort írjuk ki, hibánál a hibás sorokat és a végét.
      const shown = code === 0 ? lines.slice(-1) : [...lines.filter((l) => l.startsWith('HIBA')), ...lines.slice(-15)];
      console.log(`\n=== ${name} (${secs} s): ${code === 0 ? 'rendben' : `HIBA (kilépési kód: ${code})`}`);
      for (const l of [...new Set(shown)]) console.log(`    ${l}`);
      done(code === 0);
    });
  });
}

const failed = [];
for (const [i, name] of selected.entries()) {
  if (!(await run(name, basePort + i))) failed.push(name);
}
console.log(
  failed.length
    ? `\n${failed.length} / ${selected.length} teszt hibás: ${failed.join(', ')}`
    : `\nMind a ${selected.length} böngészős teszt rendben.`,
);
process.exit(failed.length ? 1 : 0);
