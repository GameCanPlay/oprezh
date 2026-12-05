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
npm run build    # produkciós build a dist/ mappába
npm run preview  # a build előnézete
```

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

A `.github/workflows/deploy.yml` minden `main`-re pusholt `webapp/` változásnál buildel és
publikál. Egyszeri teendő a repó beállításaiban: **Settings → Pages → Source: GitHub Actions**.

> Nem hivatalos, hallgatói segédeszköz. A kérdésbank korábbi anyagokból származik, hibát tartalmazhat.
