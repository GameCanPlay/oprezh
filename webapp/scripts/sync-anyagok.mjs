// A tananyag-nézegető előkészítése. A `npm run dev` és a `npm run build` előtt fut (predev/prebuild).
//
// 1. Az ../anyagok/eloadasok/ PDF-jeit ASCII fájlnévvel a public/anyagok/ alá másolja.
//    A Vite a public/ tartalmát változatlanul a build kimenetébe (docs/) teszi.
// 2. A PDF.js futásidejű segédfájljait (betűkészletek, wasm-dekóderek, ICC-profilok)
//    a public/pdfjs/ alá másolja.
// 3. Megírja a src/data/anyagok.json fájllistát, amit a nézegető betölt.
//
// A public/anyagok/, a public/pdfjs/ és a src/data/anyagok.json generált, ezért gitignore-ban
// van. A docs/ alá került PDF-ek a gitben ugyanazok a blobok, mint az anyagok/ alattiak,
// így a repó mérete nem nő.

import { readdirSync, statSync, mkdirSync, rmSync, copyFileSync, cpSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const webapp = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(webapp, '..', 'anyagok', 'eloadasok');
const outDir = join(webapp, 'public', 'anyagok');
const pdfjsOut = join(webapp, 'public', 'pdfjs');
const manifestPath = join(webapp, 'src', 'data', 'anyagok.json');

// Előadás-sorszám -> cím (a diák fejlécében szereplő témakörnevek).
const LECTURE_TITLES = {
  1: 'Bevezetés',
  2: 'Felépítés és alapműködés',
  3: 'Felhasználói felületek',
  4: 'Feladatkezelés',
  5: 'Ütemezés',
  6: 'Memóriakezelés',
  7: 'Kommunikáció',
  8: 'Szinkronizáció',
  9: 'Fájl- és tárolórendszerek',
  10: 'A virtualizáció alapjai',
};

function slugify(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.pdf$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function describe(file) {
  if (/osszefoglalo/i.test(file)) {
    return { group: 'Összefoglaló', order: 0, title: 'Összefoglaló jegyzet' };
  }
  const m = file.match(/^Ea(\d+)\./);
  if (!m) return null;
  const num = Number(m[1]);
  const part = file.match(/(\d)\.resz/);
  const base = LECTURE_TITLES[num] ?? file.replace(/\.pdf$/, '');
  return {
    group: 'Előadások',
    order: num * 10 + (part ? Number(part[1]) : 0),
    title: `${String(num).padStart(2, '0')}. ${base}${part ? ` (${part[1]}. rész)` : ''}`,
  };
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const items = [];
for (const file of readdirSync(srcDir)) {
  if (!file.toLowerCase().endsWith('.pdf')) continue;
  // Az összevont, 34 MB-os PDF tartalma a külön fájlokban is megvan, ezért kimarad.
  if (/osszes_eloadas/i.test(file)) continue;
  const info = describe(file);
  if (!info) continue;
  const slug = slugify(file);
  copyFileSync(join(srcDir, file), join(outDir, `${slug}.pdf`));
  items.push({
    id: slug,
    title: info.title,
    group: info.group,
    order: info.order,
    file: `anyagok/${slug}.pdf`,
    source: `anyagok/eloadasok/${file}`,
    sizeBytes: statSync(join(srcDir, file)).size,
  });
}
items.sort((a, b) => a.order - b.order);
writeFileSync(manifestPath, JSON.stringify(items, null, 2) + '\n');

rmSync(pdfjsOut, { recursive: true, force: true });
const pdfjsDir = join(webapp, 'node_modules', 'pdfjs-dist');
for (const sub of ['standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(pdfjsDir, sub), join(pdfjsOut, sub), { recursive: true });
}

console.log(`sync-anyagok: ${items.length} PDF -> public/anyagok, PDF.js segédfájlok -> public/pdfjs`);
