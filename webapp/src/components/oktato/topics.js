// Az oktatófelület témakör-regisztere.
//
// Új témakör felvétele: új `topics/<név>.jsx` fájl, amely egy témakör-objektumot exportál, és egy
// sor ebbe a tömbbe. A gyakorlókhoz nem kell hozzányúlni.
//
// Témakör: { id, title, practiceView, intro (JSX), subtopics: [altéma] }
// Altéma:  { id, title, Intro, example, sampleId?, exampleSource, exampleText?, params?, dataLabel?,
//            toText(data), parseText(text, data) → { data } | { error }, random(),
//            run(data) → { steps, final }, StepView({ step }), FinalView({ final }),
//            practice(data) → a gyakorló `preset`-je }
// A `params` (nem kötelező) a szövegmező mellett megjelenő számmezőket írja le:
//   [{ key, label, min, max }] – az értékek a `data` ugyanilyen kulcsú mezőiben vannak.
// A `dataLabel` (nem kötelező) a szövegmező felirata; a `data.note` (nem kötelező) a szövegmező
//   alatt megjelenő megjegyzés (pl. a véletlen példa keresésének eredménye).

import utemezes from './topics/utemezes.jsx';
import lapcsere from './topics/lapcsere.jsx';
import holtpont from './topics/holtpont.jsx';

export const TOPICS = [utemezes, lapcsere, holtpont];

export const topicById = (id) => TOPICS.find((t) => t.id === id) ?? TOPICS[0];
