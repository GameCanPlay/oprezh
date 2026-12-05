# OpRendszerek ZH gyakorló

Interaktív gyakorló webapp a BME **Operációs rendszerek (VIMIAB03)** tárgy zárthelyijéhez.
Statikus kliensoldali alkalmazás (Vite + React), GitHub Pages-en futtatható, backend nélkül.

## Funkciók

- **Igaz-hamis teszt** — a ZH 1. részének szimulációja: 15 kérdés, 10 perces időkorlát,
  `+1 / −0.5 / 0` pontozás, 60%-os megfelelési küszöb. Témakör szerint is szűrhető.
  A kérdésbank jelenleg 281 korábbi hallgatói igaz-hamis állításból áll, indoklásokkal.
- **Ütemezés** — FCFS, SJF, SRTF, Round-Robin, prioritásos ütemezés. Gantt-diagram,
  várakozási / körülfordulási / válaszidő, véletlen feladatgenerátor.
- **Lapcsere** — FIFO, LRU, OPT (optimális), Óra / Second Chance. Lépésenkénti keretállapot,
  laphibaszám, véletlen hivatkozási sorozat.
- **Holtpont** — erőforrás-allokációs gráf lépésenkénti szimulációja egypéldányos
  erőforrásokra, körkörös várakozás detektálása.

## Fejlesztés

```bash
cd webapp
npm install
npm run dev      # fejlesztői szerver
npm run build    # produkciós build a repó gyökerének docs/ mappájába
npm run preview  # a build előnézete
```

> A `npm run build` a repó gyökerének `docs/` mappájába ír (`vite.config.js` → `build.outDir`),
> mert a GitHub Pages a `main` ág `/docs` mappáját publikálja. A `docs/` **verziókövetett**,
> ezért build után commitold a `docs/` változásait is.

## Felépítés

```
webapp/
  src/
    engine/            # tiszta JS megoldó-algoritmusok (UI nélkül)
      scheduling.js    # FCFS, SJF, SRTF, RR, prioritásos
      paging.js        # FIFO, LRU, OPT, Óra
      deadlock.js      # erőforrás-allokációs gráf szimuláció
    components/        # React nézetek
    data/
      questions.json   # igaz-hamis kérdésbank
```

## Telepítés GitHub Pages-re

A build a repó gyökerének `docs/` mappájába kerül, amit a GitHub Pages közvetlenül publikál.

1. Fejlesztés után: `cd webapp && npm run build`, majd commitold a `docs/` változásait a `main`-re.
2. Egyszeri beállítás a repóban: **Settings → Pages → Branch: `main`, mappa: `/docs`**, majd **Save**.

Az oldal ezután a `https://<felhasználónév>.github.io/oprezh/` címen érhető el. Ha a repó neve
megváltozik, igazítsd a `vite.config.js` `base` értékét (`/oprezh/`) az új névhez.

> Nem hivatalos, hallgatói segédeszköz. A kérdésbank korábbi anyagokból származik, hibát tartalmazhat.
