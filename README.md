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
│   ├── scripts/          Python szkriptek a kérdésbank PDF-ből generálásához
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

A `questions.json` a `anyagok/korabbi_zhk/Opre I-H 2025 indoklásokkal.pdf`-ből készült
(281 állítás, helyes válasz, indoklás). Újragenerálás (a `pymupdf` Python-csomag kell hozzá):

```bash
cd webapp
python3 scripts/parse_ih.py "../anyagok/korabbi_zhk/Opre I-H 2025 indoklásokkal.pdf" /tmp/ih.json
python3 scripts/categorize.py /tmp/ih.json src/data/questions.json
```

A `categorize.py` kulcsszavak alapján sorolja témakörbe az állításokat, ezért a besorolás nem
tökéletes.

> Nem hivatalos, hallgatói segédeszköz. A kérdésbank korábbi hallgatói anyagokból származik,
> hibát tartalmazhat.
