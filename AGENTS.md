# AGENTS.md

Útmutató AI-kódolóügynököknek (és embereknek) a repóhoz. A részletes leírás a
[README.md](README.md)-ben van; ez a fájl a munkához szükséges szabályokat és parancsokat foglalja össze.

## A projekt

Statikus React-app (Vite) a BME Operációs rendszerek (VIMIAB03) ZH-jához: igaz-hamis teszt,
feladatsor-gyakorló (a ZH 2. részének nem számolós kérdései), számolós gyakorlók (ütemezés, lapcsere, laptábla, holtpont), ZH-szimuláció (véletlen 2. rész a korábbi feladatsorok összetételével, opcionálisan teljes ZH) és PDF-tananyagnézegető. Nincs backend.
A GitHub Pages a `main` ág `/docs` mappáját publikálja: https://ricola5.github.io/oprezh/

A felhasználói felület, a kommentek és a commitüzenetek nyelve magyar.

## Környezet

- Node.js 22.13 vagy újabb (a `pdfjs-dist` ezt kéri), npm.
- Python 3 csak a kérdésbank-szkriptekhez. A `build_bank.py`, `validate_bank.py`,
  `build_feladatsor.py` és `validate_feladatsor.py` csak a standard könyvtárat használja; az
  `extract_pdfs.py`, az `extract_feher.py` és a `parse_ih.py` a `pymupdf` csomagot kéri.

## Parancsok

Minden npm-parancs a `webapp/` mappában fut.

```bash
cd webapp
npm install
npm run dev       # fejlesztői szerver (előtte lefut a scripts/sync-anyagok.mjs)
npm run build     # build a ../docs mappába (előtte lefut a scripts/sync-anyagok.mjs)
npm run preview   # a build előnézete
npm run check:solvers   # megoldók és mintafeladatok
npm run test:e2e  # böngészős tesztek a lebuildelt docs/-on (előtte: npm run build)
```

Kérdésbank (csak ha a `webapp/scripts/sources/` vagy a forrás-PDF-ek változtak):

```bash
cd webapp
python3 scripts/build_bank.py --strict --stats /tmp/bank_stats.json
python3 scripts/validate_bank.py --strict src/data/questions.json
# feladatsor-gyakorló (2. rész, nem igaz-hamis típusok):
python3 scripts/build_feladatsor.py --strict --stats /tmp/fs_stats.json
python3 scripts/validate_feladatsor.py --strict src/data/feladatsor.json
```

## Szerkezet

| Útvonal | Mi ez | Szerkeszthető? |
|---------|-------|----------------|
| `webapp/src/engine/` | Megoldó-algoritmusok (`scheduling.js`, `paging.js`, `deadlock.js`, `laptabla.js` a laptábla-értelmezéssel és a seedelt feladatgenerátorral) és a feladatsor pontozómotorja (`feladatsor.js`), a ZH-szimuláció összeállítója és pontozója (`zh2.js`) és számolós generátorai (`zhgen.js`), UI nélkül; `engine/explain/` a megoldók opt-in `trace` kimenetének magyar magyarázata | igen |
| `webapp/src/data/samples.json` | Korábbi ZH-k számolós feladatai mintafeladatként, Moodle-válaszokkal | igen, utána `npm run check:solvers` |
| `webapp/src/components/` | React nézetek; `Materials.jsx` a PDF-nézegető (lusta betöltés); `FeladatsorPractice.jsx` és `components/feladatsor/` a feladatsor-gyakorló; `ZhSimulation.jsx` és `components/zh/` a ZH-szimuláció (lusta betöltés) | igen |
| `webapp/src/components/oktato/` | Az oktatófelület („Oktató: hogyan számoljuk?”): `OktatoView.jsx`, `Stepper.jsx`, `RagGraph.jsx`, a `topics.js` témakör-regiszter és a `topics/<név>.jsx` témakörök; új témakör = új `topics/<név>.jsx` + egy sor a `topics.js`-ben | igen |
| `webapp/src/styles.css`, `webapp/src/theme.js` | Stílus CSS-változókkal; a sötét téma az alap (`:root`), a világos a `[data-theme='light']` | igen |
| `webapp/scripts/sources/` | A kérdésbank kézi és kinyert bemenetei | igen, lásd lent |
| `webapp/src/data/questions.json` | Igaz-hamis kérdésbank | **nem**, a `build_bank.py` generálja |
| `webapp/src/data/feladatsor.json` | A feladatsor-gyakorló bankja (kitöltős, legördülős, behúzós, feleletválasztós, sorrend, kódösszeállítás) | **nem**, a `build_feladatsor.py` generálja |
| `webapp/scripts/sources/feher_blocks.json` | A FEHER-kidolgozás 76 blokkja | **nem**, az `extract_feher.py` generálja |
| `webapp/src/data/anyagok.json`, `webapp/public/anyagok/`, `webapp/public/pdfjs/` | A nézegető fájllistája és fájljai | **nem**, a `sync-anyagok.mjs` generálja, gitignore-ban van |
| `webapp/tests/e2e/` | Böngészős tesztek (nézetenként egy szkript) és a futtatójuk (`run-all.mjs`) | igen |
| `.github/workflows/pr-ellenorzes.yml` | A PR-eken futó ellenőrzés | igen |
| `docs/` | A lebuildelt oldal, ezt publikálja a Pages | **nem**, a `npm run build` teljesen újraírja |
| `anyagok/` | Tananyagok, korábbi ZH-k (PDF, képek) | csak a felhasználó kérésére |

## Szabályok

- **A `docs/`-t sosem szerkeszd kézzel.** Minden olyan változtatás után, ami az oldalt érinti
  (`webapp/` alatt bármi, vagy új PDF az `anyagok/eloadasok/` alatt), futtasd a `npm run build`-et,
  és a `docs/` változásait ugyanabban a commitban add hozzá, mint a forrásét. Ha a `docs/`
  egy merge vagy rebase során ütközik, ne kézzel oldd fel: vedd bármelyik oldalt, majd buildelj újra.
- **A `questions.json`-t ne szerkeszd közvetlenül.** Kérdést a `scripts/sources/` fájljaiban vegyél
  fel vagy javíts (`moodle_occurrences.json`, `feladatsor_questions.json`, `item_meta.json`,
  `merge_overrides.json`, a változatcsoportokat a `variant_groups.json`-ban), aztán
  futtasd a `build_bank.py --strict`-et és a `validate_bank.py --strict`-et. A meglévő id-k
  (`ih-001`…) nem változhatnak. Ha források ellentmondanak, a Moodle-képernyőkép válasza az irányadó.
- **A `feladatsor.json`-t se szerkeszd kézzel.** A feladatsor-kérdéseket a
  `feladatsor_questions.json`-ban, a témakört, az elfogadott változatokat, a legördülő-választék
  kiegészítését és a FEHER-blokkok döntéseit a `feladatsor_meta.json`-ban javítsd, aztán futtasd a
  `build_feladatsor.py --strict`-et és a `validate_feladatsor.py --strict`-et. Ez az igaz-hamis bankot
  nem érinti, de a `build_bank.py` is olvassa a `feladatsor_questions.json` igaz-hamis tételeit.
- **A `parse_ih.py`-t és a `categorize.py`-t ne futtasd** a `base_ih2025.json` felülírására: elvesznének
  a kézi javítások.
- Új tananyag-PDF az `anyagok/eloadasok/` alá kerül. Előadásnál a fájlnév `Ea<szám>.<név>.pdf`
  legyen; a megjelenő címet a `scripts/sync-anyagok.mjs` `LECTURE_TITLES` táblája adja.
- A Vite `base` értéke `/oprezh/` (`webapp/vite.config.js`). Abszolút útvonalat ne írj be kézzel;
  futásidőben az `import.meta.env.BASE_URL`-t használd.
- A Pages óránként legfeljebb kb. 10 buildet enged, és minden `main`-be kerülő merge egy buildet
  indít. Kis lépéseket egy ágon és egy PR-ben gyűjts, ne nyiss sok apró PR-t egymás után.

## Ellenőrzés egy változtatás után

Minden `main`-be irányuló PR-en a GitHub Actions lefuttatja a `.github/workflows/pr-ellenorzes.yml`
ellenőrzéseit; a PR csak zöld ellenőrzéssel mergelhető. Helyben ugyanezek:

1. `npm run build` hiba nélkül lefut.
2. Ha a kérdésbank változott: `validate_bank.py --strict` és `validate_feladatsor.py --strict` „OK”-t ír.
3. Ha a megoldó-algoritmusok vagy a `src/data/samples.json` változtak: `npm run check:solvers`
   (`scripts/check-solvers.mjs`) 0-s kóddal fut, és a végén „Minden ellenőrzés rendben.”-t ír.
   Ellenőrzi a tankönyvi referenciaértékeket (FCFS átlagos várakozás T1=24, T2=3, T3=3 löketekkel,
   mind 0-kor érkezik: 17, SJF-fel 3; a `7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1` hivatkozási sorozat
   3 kerettel FIFO 15, LRU 12, OPT 9 laphiba; az Ea08 holtpont-példa holtpontra fut, a „Biztonságos
   példa” nem; az Ea06 21. diájának laptábla-példájában a 2. lap a 43. keretben van, a fizikai cím
   43/489, a 4. lap zero-fill, a 6. lap a háttértáron, swap 13. blokk, az 1. lap fill-from-text, az 57.
   keret egy másik taszké, a 36. szabad), és hogy a korábbi ZH-feladatok (mintafeladatok) minden
   Moodle-válaszán a megoldó kimenete egyezik a helyesnek jelölt válasszal, a hibásnak jelöltön eltér.
   A laptábla-mintáknál a `feladatsor.json` megfelelő tételével is összevet (ábra, prompt, választék,
   helyes válasz), és a feladatgenerátort 300 seedre ellenőrzi. A ZH-szimuláció számolós
   generátorait (`zhgen.js`) és a 2. rész összeállítóját (`zh2.js`) is 300 seedre ellenőrzi.
   Ugyanez a parancs a „Magyarázó nyomkövetés” szakaszban azt is ellenőrzi, hogy a `trace` kapcsoló nem változtat a
   megoldók kimenetén, a nyomkövetésből visszaépített idővonal / keretállapot / kör egyezik a
   kimenettel, és az `engine/explain/` formázói nem dobnak hibát. A megoldók meglévő kimenete nem
   változhat; új mezőt csak opt-in kapcsolóval adj hozzá.
4. A kérdésbankok a forrásokból újragenerálva nem változnak (`build_bank.py --strict` és
   `build_feladatsor.py --strict` után a `git diff` üres a `questions.json`-ra és a `feladatsor.json`-ra),
   és a `npm run build` után a `docs/`-ban nincs eltérés a committolthoz képest.
5. `npm run test:e2e`: a böngészős tesztek (`webapp/tests/e2e/`, Playwright + Chromium; először
   `npx playwright install chromium`) mind rendben. Egy-egy teszt név szerint is futtatható
   (`npm run test:e2e -- quiz zh2`). Ha egy nézet viselkedését vagy egy adatformátumot szándékosan
   változtatod, a hozzá tartozó tesztet ugyanabban a PR-ben igazítsd hozzá; új nézethez vagy
   funkcióhoz írj tesztet, és vedd fel a `tests/e2e/run-all.mjs` `TESTS` listájába. A hibás teszt
   képernyőképei a `tests/e2e/screenshots/` alá kerülnek (a CI-ban letölthető artifact).
6. UI-változásnál nézd meg az érintett nézetet sötét és világos témában, valamint keskeny (mobil)
   szélességben is.

## Munkamód

- **A `main` védett** (ruleset: „main védelem”): közvetlen push, force push és törlés tilos, minden
  változás PR-en keresztül kerül be. Jóváhagyás nem kell, a PR-t a repó gazdája mergeli. Ne próbáld
  megkerülni, és ne mergeld a saját PR-edet.
- Egy téma egy ág és egy PR a `main`-be; az ugyanahhoz a témához tartozó javítások ugyanarra az
  ágra mennek. Ha a PR-t már mergelték vagy lezárták, a folytatás új ágon, új PR-ben megy.
- Ha két nyitott PR is újraépíti a `docs/`-t, a később mergelendőt a másik merge-e után rebase-eld
  a friss `main`-re, buildelj újra, és a saját ágadra `--force-with-lease`-szel pusholj.
- Commitüzenet: magyar, egysoros összefoglaló, alatta felsorolás a lényeges változásokról.
