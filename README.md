# OpRendszerek ZH gyakorló

Gyakorló webapp és tananyaggyűjtemény a BME **Operációs rendszerek (VIMIAB03)** ZH-hoz.

Élő oldal: **https://ricola5.github.io/oprezh/**

Fejlesztési szabályok és parancsok röviden (AI-ügynököknek is): [AGENTS.md](AGENTS.md).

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
│   ├── scripts/          kérdésbank-pipeline (Python) + sync-anyagok.mjs (tananyag-nézegető)
│   └── public/           változatlanul a buildbe másolt fájlok (.nojekyll)
└── docs/                 a LEBUILDELT app (generált, kézzel nem szerkesztjük)
    ├── index.html
    ├── assets/           összecsomagolt JS és CSS
    ├── anyagok/          a nézegetőben megjelenő PDF-ek másolata
    └── pdfjs/            a PDF-nézegető segédfájljai (betűkészletek, dekóderek)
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
3. A `webapp/` és a `docs/` változásait együtt committoljuk egy feature ágon, és PR-t nyitunk a
   `main`-be. A `main` védett, közvetlenül nem lehet rá pusholni.
4. A PR mergelése után a GitHub Pages pár percen belül frissíti az oldalt.

Helyi fejlesztéshez: `cd webapp && npm install && npm run dev`.

## Automatikus ellenőrzés a PR-eken

Minden `main`-be irányuló PR-en (és a `main`-re érkező merge után) a GitHub Actions lefuttatja a
`.github/workflows/pr-ellenorzes.yml`-t. Az eredmény a PR oldalán zöld pipaként vagy piros ✗-ként
látszik, a részletek a „Checks” fülön.

1. **Build és adatellenőrzés** (kb. 2 perc): a két kérdésbank újragenerálása a forrásokból (nem
   térhet el a committolttól), a validátorok, a `npm run check:solvers`, a build, és hogy a committolt
   `docs/` megegyezik a forrásból buildelttel (kiderül, ha valaki elfelejtett újrabuildelni, vagy
   kézzel szerkesztette).
2. **Böngészős tesztek** (kb. 10 perc, csak ha az 1. rendben van): a `webapp/tests/e2e/` alatti
   tesztek Chromiumban végigpróbálják a nézeteket (igaz-hamis teszt, kérdésbank, feladatsor,
   számolós gyakorlók, laptábla, oktató, ZH-szimuláció, tananyag-nézegető, ragadós sáv), sötét és
   világos témában, asztali és mobil szélességben. Hiba esetén a képernyőképek letölthetők
   („e2e-kepernyokepek” artifact).

Helyben ugyanez:

```bash
cd webapp
npx playwright install chromium   # egyszer
npm run build
npm run test:e2e                  # vagy pl.: npm run test:e2e -- quiz zh2
```

A futtatás nem publikál semmit, és nyilvános repóban ingyenes. Külső közreműködő első PR-jénél a
GitHub egy jóváhagyó kattintást kér, mielőtt az ellenőrzés elindul.

## Tananyag-nézegető

A „Tananyagok” oldal az `anyagok/eloadasok/` PDF-jeit mutatja az appon belül (PDF.js, lapozás,
nagyítás, keresés a szövegben).

- Új vagy frissített PDF-et az `anyagok/eloadasok/` mappába kell tenni, máshová nem. Utána egy
  `npm run build` elég: a `webapp/scripts/sync-anyagok.mjs` a `dev` és a `build` előtt magától
  lefut, átmásolja a PDF-eket ASCII fájlnévvel, és frissíti a fájllistát (`src/data/anyagok.json`).
- A listába az `Ea<szám>.*.pdf` előadások és az összefoglaló kerülnek. Az előadások címe a
  szkript `LECTURE_TITLES` táblájából jön. A `vimiab03-2026_osszes_eloadas.pdf` kimarad, mert
  ugyanazokat a diákat tartalmazza, mint a külön fájlok.
- Az `Ea10.virtualizáció.2026.pdf` az összevont PDF utolsó 31 oldala, mert ez az előadás külön
  fájlként nem volt meg.
- A `docs/anyagok/` alatti PDF-ek tartalma azonos az `anyagok/eloadasok/` alattiakkal, ezért a git
  egyszer tárolja őket. A repó mérete emiatt nem nő.

## Mi hol van a kódban

- `webapp/src/engine/`: a számítási feladatok megoldói, UI nélkül
  (`scheduling.js` ütemezés, `paging.js` lapcsere, `deadlock.js` holtpont, `laptabla.js` laptábla:
  a laptábla, a diszk blokk leíró és a kerettábla értelmezése a ZH-konvenciók szerint, indoklás,
  az ábra ellentmondásainak keresése és seedelt feladatgenerátor), valamint a
  feladatsor-gyakorló pontozómotorja (`feladatsor.js`: kitöltős válaszok normalizálása, arányos
  részpont, az azonos promptú helyek felcserélhetősége).
  Az `answers.js` a megoldó eredményéből kiszámítja egy kérdés helyes válaszát, és mezőnként
  összeveti a felhasználó válaszával (ezt használja az „Oldd meg magad” mód és az ellenőrző szkript).
  A gyakorlókban a ZH-szabályok az alapértelmezettek (holtpont: „ZH” szabályok; óra-lapcsere:
  betöltéskor a használt bit 0). A megoldó-függvények paraméter nélküli alapértéke viszont a
  tankönyvi viselkedés marad, így a referenciaértékek nem változnak.
  A megoldók opt-in `trace` kapcsolót kapnak (ütemezés: `opts.trace` / `runScheduler(…, { trace: true })`,
  lapcsere: `options.trace`, holtpont: `simulateDeadlock(tasks, { rules, trace: true })`); bekapcsolva
  az eredmény strukturált eseményekkel bővül (ütemezésnél és lapcserénél egy `trace` tömb, holtpontnál
  a körönkénti `events`, `queues`, `edges`, `cycle` mező), kikapcsolva a kimenet változatlan. Az
  `engine/explain/` (`scheduling.js`, `paging.js`, `deadlock.js`) ebből írja meg a lépésenkénti magyar
  magyarázatot, UI nélkül.
- `webapp/src/components/`: a nézetek (kezdőlap, igaz-hamis teszt, feladatsor-gyakorló, ütemezés,
  lapcsere, holtpont, tananyagok). A `Materials.jsx` a PDF-nézegető; csak megnyitáskor töltődik le.
  A `PracticeShared.jsx` a számolós gyakorlók közös elemei (módváltó, mintaválasztó,
  zsetonsor-bevitel, ellenőrzés eredménye).
  A `LaptablaPractice.jsx` a laptábla-gyakorló (generált és korábbi ZH-feladatok, „Kész megoldás”
  és „Oldd meg magad” mód); a `PageTableFigure.jsx` a laptábla-ábrát rajzolja HTML-táblákkal, ezt
  használja a laptábla-gyakorló és a feladatsor-gyakorló is (a `figureData` mezős kérdéseknél).
  A `FeladatsorPractice.jsx` a ZH 2. részének nem számolós kérdéseit gyakoroltatja (szűrés típus,
  témakör és vizsga szerint, időkorlát nélkül); a típusonkénti beviteli elemek a
  `components/feladatsor/` alatt vannak (`QuestionBody.jsx`, `DragBlanks.jsx` a behúzós és
  kódösszeállítós helyekhez egérrel és érintéssel, `OrderList.jsx` a sorrendhez).
  A `ZhSimulation.jsx` (lusta betöltés) és a `components/zh/` a ZH-szimuláció: véletlen 2. rész
  (30 perc), vagy teljes ZH az 1. résszel (15 igaz-hamis, 10 perc) és a 8 pontos kapuval.
- `webapp/src/engine/zh2.js`: a ZH-szimuláció összeállítója és pontozója. Sablon-módszer: a 2. rész
  egy véletlenül választott valódi 2024–2025-ös feladatsor szerkezetét másolja kérdésről kérdésre
  (sorrend, típus, a nem számolós helyeknél a pontszám; a forrás a
  `scripts/sources/feladatsor_questions.json`), és minden helyre egy azonos típusú feladatot tesz: a
  nem számolós helyekre a `feladatsor.json` valódi ZH-tételeit, az igaz-hamis helyekre a korábbi
  feladatsorok igaz-hamis kérdéseit, a számolós és laptábla-helyekre a `samples.json` mintáit vagy
  (kapcsolhatóan, a helyek felén) generált feladatot. Nincs negatív pont; a több mezőből álló
  feladat arányos részpontot kap (számolósnál: pont × jó mezők / összes mező). A 2. rész eredményét
  45 pontra skálázzuk (a mostani ZH 2. része 45 pontos; az összeállítás nyers maximuma a régi
  feladatok saját pontszámai miatt 32–60 pont is lehet). Teljes ZH-nál a 15 + 45 = 60 pontos
  összegből számolunk; megfelelt: az 1. rész min. 60%-a és az összeg min. 40%-a (24 pont).
- `webapp/src/engine/zhgen.js`: seedelt, ZH-szerű számolós feladatok (ütemezés, lapcsere, holtpont
  a ZH-szabályokkal, laptábla) a samples.json mintáinak szövegével és kérdéseivel.
- `webapp/src/components/oktato/`: az oktatófelület („Oktató: hogyan számoljuk?”). Az `OktatoView.jsx`
  a témakör- és altémaválasztó, az adatszerkesztő és az „Oldd meg magad a gyakorlóban” átlépés; a
  `Stepper.jsx` a közös léptető, a `RagGraph.jsx` az erőforrás-foglalási gráf. A témakörök
  (ütemezés, lapcsere, holtpont) a `topics/` alatt vannak, a `topics.js` regiszterben felsorolva; a
  fájl fejkommentje írja le a témakör- és altéma-szerződést. Új témakör felvétele: új
  `topics/<név>.jsx`, amely egy témakör-objektumot exportál, és egy sor a `topics.js` `TOPICS`
  tömbjében; a gyakorlókhoz nem kell nyúlni.
- `webapp/src/data/questions.json`: az igaz-hamis kérdésbank.
- `webapp/src/data/samples.json`: a korábbi ZH-k számolós feladatai (ütemezés, lapcsere, holtpont,
  laptábla) mintafeladatként, forrással (év, ZH vagy pót ZH, kérdésszám) és a Moodle-képernyőképeken
  beadott válaszokkal. A laptábla-minták az ábrát (`figure`) és a feladatsor-bank megfelelő tételét
  (`feladatsorId`, a kérdéseknél `feladatsorBlank`) is megadják.
- `webapp/scripts/check-solvers.mjs` (`npm run check:solvers`): ellenőrzi a megoldók
  referenciaértékeit (a laptáblánál az Ea06 21. diájának példáját), és hogy minden mintafeladat
  Moodle-válasza egyezik a megoldó kimenetével. A laptábla-mintáknál azt is, hogy az ábra azonos a
  `feladatsor.json` tételének `figureData`-jával, és a bank helyes válasza a motoréval; végül a
  generátort az 1…300. seedre (ellentmondásmentes ábra, minden kérdésre van válasz, a válasz a
  választékban van, ugyanaz a seed ugyanazt adja). A ZH-szimuláció generátorait és a 2. rész
  összeállítóját is 300 seedre ellenőrzi (generálással és anélkül).
  A „Magyarázó nyomkövetés” szakasza (ütemezés, lapcsere, holtpont; fix magos véletlen bemenetekkel
  és a mintákkal) azt ellenőrzi, hogy a `trace` nem változtat a kimeneten, a nyomkövetésből
  visszaépített idővonal, keretállapot és holtpont-kör egyezik a megoldóéval, és a magyarázó
  formázók nem dobnak hibát.
- `webapp/src/data/feladatsor.json`: a ZH 2. részének (feladatsor) nem számolós, nem igaz-hamis
  kérdései (lásd „A feladatsor-gyakorló bankja”).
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
| `feladatsor_questions.json` | A ZH-feladatsorok (2. rész) minden nem számolós kérdése, típustól függetlenül, a helyes válasszal; a számolós feladatok jegyzéke (lásd lent) | Kézzel |
| `feher_blocks.json` | A FEHER-féle kidolgozás mind a 76 blokkja (kérdés, helyes válasz(ok), magyarázat, `trueFalse`); a feladatsor-gyakorló bankja használja | `extract_feher.py` |
| `feladatsor_meta.json` | A feladatsor-gyakorló bankjához: témakör, elfogadott változatok, legördülő-választék kiegészítés, a FEHER-blokkok döntései; a `figures` objektumban a laptábla-ábrák strukturáltan, a tételeknél `figureId` hivatkozik rájuk | Kézzel |
| `merge_overrides.json` | Kézi döntés a hasonló szövegű állításpárokról (azonos / különböző kérdés) | Kézzel |
| `item_meta.json` | Témakör és indoklás az új tételekhez, indoklás az alap üres vagy „^” helyőrzős tételeihez | Kézzel |
| `variant_groups.json` | Változatcsoportok: külön tételként megtartott, de ugyanazt kérdező állítások id-listái (pl. `ih-087`, `ih-283`, `ih-329`) | Kézzel |

Az azonos szövegű (normalizálás után egyező) állítások automatikusan egy tételbe kerülnek, a 0,80
feletti hasonlóságú párokról a `merge_overrides.json` dönt. A 0,80 alatti párokat a szkript nem
jelzi; ha ezek közül kettő mégis azonos kérdés, a `merge_overrides.json` „same” listájába kell
felvenni őket. Ha a források ellentmondanak, a
Moodle-képernyőkép válasza az irányadó.

Ha két tétel ugyanazt kérdezi, de külön tétel marad (mert alap-tételek, vagy a `merge_overrides.json`
„different” listáján vannak), a `variant_groups.json` egy csoportba teszi őket. A csoport tagjai a
`questions.json`-ban `variantGroup` mezőt kapnak (a csoport legkisebb id-je), és az igaz-hamis teszt
meg a ZH-szimuláció egy tesztben legfeljebb egyet ad fel közülük. Csak az azonos választ adó, csak a
megfogalmazásban eltérő állítások kerüljenek egy csoportba; az egy kulcsszóban eltérők (pl. Linux /
Windows, SJF / SRTF) külön kérdések. A `feladatsor_questions.json`-ból összevont tételek `fsIds`
mezője a feladatsor-id-ket sorolja fel; ezzel azonosítja a ZH-szimuláció a 2. rész igaz-hamis
kérdéseit a bankban.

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

### A feladatsor-kérdések forrásfájlja

A `scripts/sources/feladatsor_questions.json` a korábbi ZH-feladatsorok Moodle-képernyőképeiről
(`anyagok/korabbi_zhk/*/…feladat…`, `2023/Pót/*`, `2023/ZH feladatok/*.pdf`) kézzel átírt kérdéseket
tartalmazza. A `build_bank.py` ebből csak az `inBank: true` igaz-hamis kérdéseket olvassa be, a többi
kérdéstípusból a `build_feladatsor.py` készíti a feladatsor-gyakorló bankját. A fájl három listából áll:

- `questions`: a nem számolós kérdések,
- `computational`: a kihagyott számolós feladatok jegyzéke (`file`, `label`, `exam`, `kind`, `year`, `q`,
  `type` = rövid típus, pl. „holtpont”, `note`),
- `skippedFiles`: a feldolgozásból kihagyott fájlok és az okuk.

Egy kérdés mezői:

| Mező | Jelentés |
|------|----------|
| `id` | `fs-001`…, a fájlon belüli azonosító |
| `file`, `label`, `exam`, `kind`, `year` | ugyanaz, mint a `moodle_occurrences.json`-ban (a `file` az `anyagok/korabbi_zhk/`-hoz képest) |
| `part` | `feladatsor` vagy `beugro` |
| `q` | a kérdés száma a Moodle-tesztben |
| `type` | `igaz-hamis`, `feleletvalasztos`, `kitoltos` (szabad szöveges beírás), `legordulo` (legördülő lista, párosítás is), `behuzos` (elemek behúzása a szövegbe), `sorrend`, `kodosszeallitas` (kódrészletek behúzása) |
| `text` | a kérdés szövege; a kitöltendő helyek `{1}`, `{2}` … jelöléssel, a kód sortörésekkel |
| `figure` | ha a kérdés ábrára hivatkozik, az ábra tartalma szövegesen |
| `options` | a felkínált elemek, ha látszanak, egyébként `null` |
| `status`, `score` | a Moodle értékelése (`helyes`, `hibas`, `reszben`, `nincs-valasz`) és a pontszám, ahogy a képen áll |
| `given` | a vizsgázó válasza (igaz-hamisnál `true`/`false`, egyébként szöveg; `null`, ha nem válaszolt) |
| `answer` | a helyes válasz (igaz-hamisnál `true`/`false`, feleletválasztósnál az opció szövege, sorrendnél lista); igaz-hamisnál `null`, ha nem dönthető el |
| `blanks` | a `kitoltos`, `legordulo`, `behuzos` és `kodosszeallitas` típusnál az `answer` helyett: a helyek sorrendben, mindegyiknél `prompt` (párosításnál a bal oldal), `given`, `mark` (`ok`, `wrong`, `reszben` vagy `null`, ha a kép nem jelöli), `answer`, `answerSource`, `uncertain`, `note` |
| `answerSource` | honnan jön a helyes válasz: `moodle` (a kép jelöli helyesnek, vagy igaz-hamisnál ✗ mellett a másik opció), `moodle-kizaras` (a ✗ után egyetlen szóba jövő elem maradt), `moodle-masik` (ugyanez a kérdés egy másik képen helyesként jelölve), `eloadas` (az `anyagok/eloadasok/OPRE_osszefoglalo.pdf` alapján) |
| `uncertain` | `true`, ha a válasz nem a képekből jön (`eloadas`), vagy igaz-hamisnál nincs válasz; kérdésszinten akkor `true`, ha bármely hely bizonytalan |
| `feedback` | a Moodle visszajelzése, ha van |
| `inBank`, `duplicateOf` | igaz-hamisnál: bekerül-e a bankba; `false`, ha ugyanez az előfordulás már a `moodle_occurrences.json`-ban van (`duplicateOf` = `fájl#kérdésszám`) |
| `note` | megjegyzés az átíráshoz |

A feladatsor-előfordulásokat a `build_bank.py` a Moodle- és a PDF-előfordulások után dolgozza fel, ezért
az új tételek id-je a meglévők után következik. Moodle-forrásként a válaszuk az irányadó.

A `parse_ih.py` és a `categorize.py` már csak az alapot tudja újragenerálni
(`scripts/sources/base_ih2025.json`); ez felülírná a kézi javításokat (pl. `ih-012`). A
`categorize.py` kulcsszavak alapján sorolja témakörbe az alap állításait, ezért ott a besorolás nem
tökéletes; az új tételek témakörét kézzel adtuk meg.

## A feladatsor-gyakorló bankja

A `webapp/src/data/feladatsor.json` generált fájl, kézzel nem szerkesztjük. A
`webapp/scripts/build_feladatsor.py` állítja elő a `feladatsor_questions.json` nem igaz-hamis
kérdéseiből, a `feher_blocks.json`-ból és a `feladatsor_meta.json`-ból. Az igaz-hamis bankot
(`questions.json`) nem érinti.

Újragenerálás:

```bash
cd webapp
# csak ha a FEHER-PDF változott (pymupdf kell hozzá):
python3 -m venv /tmp/v && /tmp/v/bin/pip install -q pymupdf && \
  /tmp/v/bin/python scripts/extract_feher.py ../anyagok/korabbi_zhk scripts/sources/feher_blocks.json
python3 scripts/build_feladatsor.py --strict --stats /tmp/fs_stats.json   # src/data/feladatsor.json
python3 scripts/validate_feladatsor.py --strict src/data/feladatsor.json  # sémaellenőrzés
npm run build                                                              # docs/ újraépítése
```

A `--strict` hibával áll le, ha egy tételnek nincs témaköre, egy nem igaz-hamis FEHER-blokkhoz nincs
döntés, egy legördülő helyen 2-nél kevesebb a választék, egy kitöltős helyen üres az elfogadott
változatok listája, vagy a meta nem létező id-re hivatkozik. A `--stats` fájl összesíti a darabszámokat
típusonként és forrásonként, az összevonásokat, a FEHER-döntéseket, a bizonytalan helyeket, a
választék-kiegészítéseket és az azonos szövegű, de eltérő válaszú kérdéseket.

Szabályok röviden:

- **Összevonás:** azonos típusú, normalizálás után azonos szövegű, azonos ábrájú és azonos válaszú
  előfordulások egy tételbe kerülnek (párosításnál a (prompt, válasz) párok halmaza számít). Az eltérő
  prompt-részhalmazú változatok (pl. „milyen hiba generálódik, amikor …”) külön tételek maradnak.
- **Bizonytalan hely:** ha a válaszát egyik előfordulás sem igazolja Moodle-képből (mind
  `answerSource: "eloadas"`), illetve minden csak a FEHER-ből jövő új tétel minden helye.
- **Pontszám:** a Moodle-pontszám nevezője (`"2,25/3,00"` → 3, `"1,00"` → 1).
- **Legördülő választék:** az azonos szövegű (párosításnál legalább egy közös promptú) előfordulások
  helyes és beírt válaszainak uniója, plusz a meta `choices` kiegészítése (csak az összefoglalóban
  szereplő pár, pl. IaaS/PaaS/SaaS).
- **Behúzós és kódösszeállítós paletta:** a felkínált elemek, a helyes és a beírt válaszok,
  kisbetű-érzéketlen duplikátumszűréssel (a helyes válasz írásmódja marad).
- **Kitöltős elfogadott változatok (`accept`):** a válasz; zárójeles rész nélkül; a zárójel tartalma
  vesszőnél és a kezdő „vagy ” után szétvágva; plusz a meta `accept` kiegészítései (ragozott alak,
  az összefoglalóban szereplő megfelelő). Az összehasonlítás kis-/nagybetűt, ékezetet, idézőjelet,
  szóközt, kötőjelet és záró pontot nem nézi; a többi írásjel számít (`|` ≠ `||`).
- **FEHER-blokkok:** az igaz-hamis blokkok (31) nem kerülnek ide (azok a `questions.json`-ban vannak);
  a többi blokkról a meta `feher` része dönt: `merge` (forrásként egy vagy több fs-tételhez, a FEHER
  magyarázata csak `useExplanation: true` esetén), `new` (új kitöltős tétel) vagy `skip` (ok megadva).
- **Magyarázat:** meta `explanation` > FEHER-magyarázat > a Moodle visszajelzése (ha nincs
  `useFeedback: false`); lehet üres.
- **Id:** `fq-001`…, a csoport első fs-előfordulásának sorrendjében, utána a FEHER-újak blokksorrendben.

A tételek mezői:

| Mező | Jelentés |
|------|----------|
| `id`, `type`, `topic`, `topicLabel`, `text`, `figure`? | mint a forrásban; a `type` `kitoltos`, `legordulo`, `behuzos`, `feleletvalasztos`, `sorrend` vagy `kodosszeallitas` |
| `figureData`? | a laptábla-ábra strukturáltan (a meta `figures` bejegyzése a tétel `figureId`-je szerint): `pages` [{`page`, `frame`, `valid`, `device`, `block`}], `frames` [{`frame`, `state`, `acc`, `dirty`}], `vaddr`?; a `--strict` build ellenőrzi, hogy a belőle visszaállított szöveg azonos a `figure`-rel |
| `blanks` | a helyes típusoknál a helyek sorrendben: `prompt`? (párosításnál a bal oldal; az azonos promptú helyek egymás közt felcserélhetők), `answer`, `accept` (kitöltős), `choices` (legördülős), `uncertain`?, `uncertainReason`?, `note`? |
| `options` | behúzós/kódösszeállítós: a paletta (egy elem több helyre is behúzható); feleletválasztós: az opciók; sorrend: az elemek |
| `answer` | feleletválasztós: a helyes opció szövege; sorrend: a helyes sorrend listája |
| `points` | a kérdés pontszáma; a szerzett pont `points × jó helyek / összes hely` |
| `explanation` | magyarázat (lehet üres) |
| `sources`, `exams`, `zhCount` | mint a `questions.json`-ban; a `sources` elemeiben a `q` a kérdés száma (FEHER-nél a blokk sorszáma) |
| `origIds` | a forrás-előfordulások: `fs-NNN` (feladatsor_questions.json) és `feher-NN` (feher_blocks.json) |
| `uncertain` | `true`, ha legalább egy hely bizonytalan |

> Nem hivatalos, hallgatói segédeszköz. A kérdésbank korábbi hallgatói anyagokból származik,
> hibát tartalmazhat.
