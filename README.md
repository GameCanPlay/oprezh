# OpRendszerek ZH gyakorló

Gyakorló webapp és tananyaggyűjtemény a BME **Operációs rendszerek (VIMIAB03)** ZH-hoz.

Élő oldal: **https://ricola5.github.io/oprezh/**

## A repó felépítése

```
oprezh/
├── anyagok/              tananyagok (az app nem használja őket futás közben)
│   ├── eloadasok/        előadásdiák + OPRE_osszefoglalo.pdf
│   ├── gyakorlolapok/    a ZH-n kiadott feladatmegoldó lapok
│   └── korabbi_zhk/      korábbi ZH-k, beugrók, igaz-hamis gyűjtemények évenként
├── webapp/               az app FORRÁSKÓDJA (ezt szerkesztjük)
│   ├── index.html        HTML-sablon, a Vite ebből indul
│   ├── src/              React komponensek, megoldó-algoritmusok, kérdésbank
│   ├── scripts/          Python szkriptek a kérdésbank előállításához
│   └── public/           változatlanul a buildbe másolt fájlok (.nojekyll)
└── docs/                 a LEBUILDELT app (generált, kézzel nem szerkesztjük)
    ├── index.html
    └── assets/           összecsomagolt JS és CSS
```

## Miért van két `index.html`?

A böngésző nem tudja közvetlenül futtatni a forráskódot (JSX-et, sok külön modult). Ezért két
változat van:

| Fájl | Mi ez | Ki írja |
|------|-------|---------|
| `webapp/index.html` | Sablon. A `/src/main.jsx`-re hivatkozik, ami csak fejlesztés közben működik. | Mi, kézzel |
| `docs/index.html` | Kész oldal. A `/oprezh/assets/index-<hash>.js` fájlra hivatkozik, amiben már minden kód egyben, böngészőbarát formában van. | A `npm run build` |

A `docs/` tehát a `webapp/` lefordított eredménye. A GitHub Pages a `main` ág `/docs` mappáját
szolgálja ki, ezért ennek a mappának committolva kell lennie. A `docs/` tartalmát soha nem
szerkesztjük kézzel, mert a következő build felülírja.

## Hogyan működik egy változtatás

1. A `webapp/src/` alatt módosítjuk a kódot.
2. `cd webapp && npm run build`: a Vite lefordítja a forrást, és a `docs/` mappát újraírja.
3. A `webapp/` és a `docs/` változásait együtt committoljuk és pusholjuk a `main`-re.
4. A GitHub Pages pár percen belül frissíti az oldalt.

Helyi fejlesztéshez: `cd webapp && npm install && npm run dev`.

## Mi hol van a kódban

- `webapp/src/engine/`: a számítási feladatok megoldói, UI nélkül
  (`scheduling.js` ütemezés, `paging.js` lapcsere, `deadlock.js` holtpont).
- `webapp/src/components/`: a nézetek (kezdőlap, igaz-hamis teszt, ütemezés, lapcsere, holtpont).
- `webapp/src/data/questions.json`: az igaz-hamis kérdésbank.
- `webapp/src/theme.js`: sötét/világos téma (a sötét az alapértelmezett).
- `webapp/vite.config.js`: itt van beállítva, hogy a build a `../docs` mappába kerüljön, és hogy
  az oldal a `/oprezh/` útvonal alatt fusson.

## A kérdésbank eredete

A `questions.json` generált fájl, kézzel nem szerkesztjük. A `webapp/scripts/build_bank.py`
állítja elő a `webapp/scripts/sources/` alatti bemenetekből:

| Fájl | Tartalom | Ki írja |
|------|----------|---------|
| `base_ih2025.json` | Az `Opre I-H 2025 indoklásokkal.pdf` 281 állítása (`ih-001`…`ih-281`), a beragadt indoklások kézzel javítva | Egyszer generálva, utána kézzel |
| `pdf_occurrences.json` | Az `Opre_ZH_Igaz-Hamis.pdf`, az `Opre_ZH_Igaz-Hamis-uj.pdf` és a FEHER-féle kidolgozás igaz-hamis tételei | `extract_pdfs.py` |
| `moodle_occurrences.json` | A korábbi ZH-k Moodle-képernyőképeiről átírt igaz-hamis kérdések | Kézzel |
| `merge_overrides.json` | Kézi döntés a hasonló szövegű állításpárokról (azonos / különböző kérdés) | Kézzel |
| `item_meta.json` | Témakör és indoklás az új tételekhez, indoklás az alap üres vagy „^” helyőrzős tételeihez | Kézzel |

Az azonos szövegű (normalizálás után egyező) állítások automatikusan egy tételbe kerülnek, a 0,80
feletti hasonlóságú párokról a `merge_overrides.json` dönt. A 0,80 alatti párokat a szkript nem
jelzi; ha ezek közül kettő mégis azonos kérdés, a `merge_overrides.json` „same” listájába kell
felvenni őket. Ha a források ellentmondanak, a
Moodle-képernyőkép válasza az irányadó.

Újragenerálás:

```bash
cd webapp
# csak ha a PDF-ek változtak (pymupdf kell hozzá):
python3 -m venv /tmp/v && /tmp/v/bin/pip install -q pymupdf && \
  /tmp/v/bin/python scripts/extract_pdfs.py ../anyagok/korabbi_zhk scripts/sources/pdf_occurrences.json
python3 scripts/build_bank.py --strict --stats /tmp/bank_stats.json   # src/data/questions.json
python3 scripts/validate_bank.py --strict src/data/questions.json     # sémaellenőrzés
npm run build                                                          # docs/ újraépítése
```

A `--strict` hibával áll le, ha van eldöntetlen hasonló pár, vagy témakör/indoklás nélküli tétel.
A `--stats` fájl összesíti a forrásonkénti darabszámokat, az ütközéseket és a bizonytalan
válaszokat.

A tételek mezői: `id`, `type`, `topic`, `topicLabel`, `statement`, `answer`, `explanation`,
`source` (a források címkéi `; `-vel elválasztva), valamint:

- `sources`: az összes forrásfájl (`label`, `exam`, `kind`, `year`, `file`); a `kind` értéke
  `zh`, `pzh`, `pluszpont` vagy `gyujtemeny`,
- `exams`: azok a ZH-k (pl. `2024 ZH`, `2025 PZH`), amelyekben a kérdés szerepelt,
- `zhCount`: az `exams` hossza,
- `uncertain: true`: ha a válasz egyik forrásból sem olvasható ki biztosan.

A `parse_ih.py` és a `categorize.py` már csak az alapot tudja újragenerálni
(`scripts/sources/base_ih2025.json`); ez felülírná a kézi javításokat (pl. `ih-012`). A
`categorize.py` kulcsszavak alapján sorolja témakörbe az alap állításait, ezért ott a besorolás nem
tökéletes; az új tételek témakörét kézzel adtuk meg.

> Nem hivatalos, hallgatói segédeszköz. A kérdésbank korábbi hallgatói anyagokból származik,
> hibát tartalmazhat.
