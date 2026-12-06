// Igaz-hamis kérdések kiválasztása tesztekhez (UI nélkül).
// A questions.json `variantGroup` mezője az ugyanazt kérdező, de külön tételként megtartott
// változatokat köti össze (forrás: scripts/sources/variant_groups.json). Egy tesztben egy
// csoportból legfeljebb egy kérdés szerepel.

// A kérdés csoportkulcsa: a változatcsoport, csoport nélkül a saját id.
export const variantKey = (q) => q.variantGroup ?? q.id;

// Az (előre megkevert) listából az első legfeljebb n kérdés úgy, hogy ne legyen köztük kettő egy
// csoportból. A `taken` csoportkulcsai eleve kimaradnak.
export function pickDistinct(list, n, taken = []) {
  const used = new Set(taken);
  const out = [];
  for (const q of list) {
    if (out.length >= n) break;
    const k = variantKey(q);
    if (used.has(k)) continue;
    used.add(k);
    out.push(q);
  }
  return out;
}

// Ennyi kérdés adható fel a listából ismétlés nélkül (a csoportok száma).
export const distinctCount = (list) => new Set(list.map(variantKey)).size;
