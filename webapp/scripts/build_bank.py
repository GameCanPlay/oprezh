"""Az igaz-hamis kérdésbank (src/data/questions.json) előállítása.

Bemenetek (scripts/sources/):
  base_ih2025.json         az 'Opre I-H 2025 indoklásokkal.pdf'-ből készült 281 tétel (ih-012 javítva)
  moodle_occurrences.json  a Moodle-képernyőképekből kézzel átírt előfordulások
  pdf_occurrences.json     extract_pdfs.py kimenete (két I/H gyűjtemény + FEHER)
  feladatsor_questions.json  a ZH-feladatsorokról kézzel átírt kérdések; ebből csak az inBank: true
                           igaz-hamis tételek kerülnek a bankba (Moodle-forrásként)
  merge_overrides.json     {"same": [[a, b], ...], "different": [[a, b], ...]} kézi döntések
  item_meta.json           {"existing": {"ih-NNN": {...}}, "new": {"<állítás>": {...}}}
  variant_groups.json      {"groups": [["ih-NNN", ...], ...]}: külön tételként megtartott, de ugyanazt
                           kérdező változatok; a tesztek egy csoportból legfeljebb egyet adnak fel

Összevonási szabály (röviden):
  1. kulcs: NFC, ligatúra-javítás, kisbetű, idézőjelek el, gondolatjelek -> '-', egyéb írásjel el,
     szóközök összevonva
  2. azonos kulcs -> azonos tétel
  3. különben difflib-arány >= 0.80 -> jelölt pár, amelyről a merge_overrides.json dönt
  4. alap-tételek egymással sosem vonódnak össze
  5. válasz-prioritás: Moodle > alap > FEHER > -uj > régi gyűjtemény
  6. kanonikus szöveg: alap > első Moodle > FEHER > -uj > régi; magyarázat: alap-tételnél item_meta
     'existing' > alap (sor végi ' X' nélkül; a '^'/'^^' helyőrző üresnek számít); új tételnél
     FEHER (ha a válasza egyezik a végső válasszal) > item_meta
  A 0.80 alatti párokat a szkript nem jelzi; azokat csak a merge_overrides.json 'same' listája vonja össze.
  7. új id-k ih-282-től, első előfordulás sorrendjében; a feldolgozási sorrend: Moodle, PDF-ek,
     végül a feladatsorok (így a korábbi új tételek id-je nem tolódik el)
  8. a variant_groups.json csoportjainak tételei 'variantGroup' mezőt kapnak (a csoport legkisebb
     id-je); a feladatsor_questions.json-ból összevont tételek 'fsIds' mezője a feladatsor-id-ket
     sorolja fel (a ZH-szimuláció ezzel azonosítja a 2. rész igaz-hamis kérdéseit a bankban)

Használat: python3 scripts/build_bank.py [--strict] [--stats STATS.json]
"""
import difflib
import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'sources')
OUT = os.path.join(HERE, '..', 'src', 'data', 'questions.json')

TOPICS = {
    'utemezes': 'Ütemezés',
    'memoria': 'Memóriakezelés',
    'szinkronizacio': 'Szinkronizáció',
    'kommunikacio': 'Kommunikáció',
    'fajlrendszer': 'Fájl- és tárolórendszerek',
    'feladatkezeles': 'Feladatkezelés',
    'felepites': 'Felépítés és alapműködés',
    'ui': 'Felhasználói felületek',
    'bevezetes': 'Bevezetés',
    'egyeb': 'Egyéb',
}
THRESHOLD = 0.80

BASE_LABEL = 'Opre I-H 2025 (indoklásokkal)'
BASE_SOURCE = {'label': BASE_LABEL, 'exam': None, 'kind': 'gyujtemeny', 'year': None,
               'file': 'Opre I-H 2025 indoklásokkal.pdf'}
FEHER_FILE = 'FEHER-Tesztfeladat_nem_szamolosai(2020-2024).pdf'
UJ_FILE = 'Opre_ZH_Igaz-Hamis-uj.pdf'
OLD_FILE = 'Opre_ZH_Igaz-Hamis.pdf'
# Prioritás (kisebb = erősebb): Moodle 0, alap 1, FEHER 2, -uj 3, régi 4
PDF_RANK = {FEHER_FILE: 2, UJ_FILE: 3, OLD_FILE: 4}
BASE_RANK = 1
KIND_ORDER = {'zh': 0, 'pzh': 1}

LOWER = 'a-záéíóöőúüű'
LIG_MAP = {'?': 'tt', 'U': 'ti', 'Q': 'tí', 'Z': 'ft'}
LIG_RE = re.compile(r'(?<=[%s])(\?(?=[%s])|[UQZ])' % (LOWER, LOWER))


def norm(s):
    s = unicodedata.normalize('NFC', s)
    s = s.replace('ﬃ', 'ffi').replace('ﬁ', 'fi').replace('ﬂ', 'fl').replace('ﬀ', 'ff')
    s = LIG_RE.sub(lambda m: LIG_MAP[m.group(1)], s)
    s = s.lower()
    s = re.sub(r'[„”“"\'’]', '', s)
    s = re.sub(r'[–—‐]', '-', s)
    s = re.sub(r'[^\w\s-]', ' ', s)
    return ' '.join(s.split())


def load(name, default):
    path = os.path.join(SRC, name)
    if not os.path.exists(path):
        return default
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def has_text(s):
    return isinstance(s, str) and s.strip() not in ('', '-')


def clean_base_expl(s):
    """A PDF jelöléseinek eltávolítása: a sor végi ' X' pipa-jel, és a '^'/'^^' ('mint fent')
    helyőrző üresnek számít."""
    s = re.sub(r'\s+X\s*$', '', s)
    return '' if re.fullmatch(r'[\s^]*', s) else s


def feladatsor_occurrences(data):
    """A feladatsor_questions.json igaz-hamis kérdései előfordulásként (a moodle_occurrences.json mezőivel)."""
    occ = []
    for q in data.get('questions', []):
        if q['type'] != 'igaz-hamis' or not q.get('inBank'):
            continue
        occ.append({'statement': q['text'], 'answer': q['answer'], 'uncertain': q['uncertain'],
                    'file': q['file'], 'q': q['q'], 'exam': q['exam'], 'kind': q['kind'], 'year': q['year'],
                    'label': q['label'], 'explanation': None, 'note': q.get('note'), 'fsId': q['id']})
    return occ


def rank(occ):
    return PDF_RANK.get(occ['file'], 0) if occ['kind'] == 'gyujtemeny' else 0


class Cluster:
    def __init__(self, base=None):
        self.base = base
        self.keys = [norm(base['statement'])] if base else []
        self.occ = []
        self.id = base['id'] if base else None


def pair_set(pairs):
    return {frozenset((norm(a), norm(b))) for a, b in pairs}


def main():
    args = sys.argv[1:]
    strict = '--strict' in args
    stats_path = None
    if '--stats' in args:
        stats_path = args[args.index('--stats') + 1]

    base = load('base_ih2025.json', None)
    moodle = load('moodle_occurrences.json', [])
    pdf = load('pdf_occurrences.json', [])
    feladatsor = feladatsor_occurrences(load('feladatsor_questions.json', {}))
    overrides = load('merge_overrides.json', {'same': [], 'different': []})
    meta = load('item_meta.json', {'existing': {}, 'new': {}})
    variant_groups = load('variant_groups.json', {'groups': []}).get('groups', [])
    same = pair_set(overrides.get('same', []))
    different = pair_set(overrides.get('different', []))
    meta_new = {norm(k): v for k, v in meta.get('new', {}).items()}
    meta_existing = meta.get('existing', {})

    # Feldolgozási sorrend = első előfordulás sorrendje (7. szabály)
    occurrences = list(moodle) + sorted(pdf, key=lambda o: PDF_RANK.get(o['file'], 9)) + feladatsor

    clusters = [Cluster(b) for b in base]
    key_index = {c.keys[0]: c for c in clusters}
    undecided = []
    file_stats = {}

    for o in occurrences:
        k = norm(o['statement'])
        fs = file_stats.setdefault(o['file'], {'label': o['label'], 'occurrences': 0, 'new': 0,
                                                'merged_into_base': 0, 'merged_into_new': 0})
        fs['occurrences'] += 1
        target = key_index.get(k)
        if target is None:
            for c in clusters:
                if any(frozenset((k, ck)) in same for ck in c.keys):
                    target = c
                    break
        if target is None:
            for c in clusters:
                best = 0.0
                for ck in c.keys:
                    if frozenset((k, ck)) in different:
                        best = None
                        break
                    sm = difflib.SequenceMatcher(None, k, ck, autojunk=False)
                    if sm.real_quick_ratio() >= THRESHOLD and sm.quick_ratio() >= THRESHOLD:
                        best = max(best, sm.ratio())
                if best and best >= THRESHOLD:
                    undecided.append({'occurrence': o['statement'], 'file': o['file'], 'q': o['q'],
                                      'cluster': c.base['statement'] if c.base else c.occ[0]['statement'],
                                      'cluster_id': c.id, 'ratio': round(best, 3)})
        if target is None:
            target = Cluster()
            clusters.append(target)
            fs['new'] += 1
        elif target.base:
            fs['merged_into_base'] += 1
        else:
            fs['merged_into_new'] += 1
        target.occ.append(o)
        if k not in target.keys:
            target.keys.append(k)
        key_index.setdefault(k, target)

    next_id = 282
    for c in clusters:
        if c.id is None:
            c.id = 'ih-%03d' % next_id
            next_id += 1
    for u in undecided:
        if u['cluster_id'] is None:
            u['cluster_id'] = next(c.id for c in clusters if c.occ and not c.base and c.occ[0]['statement'] == u['cluster'])

    items, conflicts, uncertain_items, missing_meta, base_changed = [], [], [], [], []
    for c in clusters:
        occs = sorted(c.occ, key=rank)  # stabil: rangon belül az előfordulási sorrend marad
        # válaszok prioritási sorrendben
        answers = [(rank(o), o['label'], o['file'], o['answer']) for o in occs]
        if c.base:
            answers.append((BASE_RANK, BASE_LABEL, BASE_SOURCE['file'], c.base['answer']))
        answers.sort(key=lambda a: a[0])
        known = [a for a in answers if a[3] is not None]
        if c.base:
            statement = c.base['statement']
        else:
            statement = occs[0]['statement']
        if c.base:
            m = meta_existing.get(c.id, {})
        else:
            # a kanonikus szöveg kulcsa, ennek hiányában a tétel bármely más előfordulásáé (pl. ha egy
            # később érkezett Moodle-előfordulás vált kanonikussá)
            m = meta_new.get(norm(statement)) or next((meta_new[k] for k in c.keys if k in meta_new), None)
        if m is None:
            m = {}
        if known:
            answer = known[0][3]
        elif isinstance(m.get('answer'), bool):
            answer = m['answer']
        else:
            answer = False
        uncertain = not known or bool(m.get('uncertain'))
        if len({a[3] for a in known}) > 1:
            conflicts.append({'id': c.id, 'statement': statement,
                              'answers': [{'label': a[1], 'file': a[2], 'answer': a[3]} for a in known],
                              'final': answer})
        if c.base and answer != c.base['answer']:
            base_changed.append({'id': c.id, 'statement': statement, 'old': c.base['answer'], 'new': answer})

        if c.base:
            topic = c.base['topic']
        else:
            topic = m.get('topic')
            if topic not in TOPICS:
                topic = 'egyeb'
        # a FEHER-indoklás csak akkor használható, ha a FEHER-válasz egyezik a végső válasszal
        feher_expl = next((o['explanation'] for o in occs if o['file'] == FEHER_FILE and has_text(o['explanation'])
                           and o['answer'] in (None, answer)), None)
        base_expl = clean_base_expl(c.base['explanation']) if c.base else ''
        if c.base and has_text(m.get('explanation')):
            explanation = m['explanation']
        elif has_text(base_expl):
            explanation = base_expl
        elif feher_expl:
            explanation = feher_expl
        elif has_text(m.get('explanation')):
            explanation = m['explanation']
        else:
            explanation = base_expl
        if (not c.base and (m.get('topic') not in TOPICS or not has_text(explanation))) or \
                (c.base and not has_text(explanation)):
            missing_meta.append({'id': c.id, 'statement': statement,
                                 'missing': [x for x, bad in (('topic', not c.base and m.get('topic') not in TOPICS),
                                                              ('explanation', not has_text(explanation))) if bad]})

        sources, seen_files = [], set()
        if c.base:
            sources.append(dict(BASE_SOURCE))
            seen_files.add(BASE_SOURCE['file'])
        for o in c.occ:
            if o['file'] in seen_files:
                continue
            seen_files.add(o['file'])
            sources.append({'label': o['label'], 'exam': o.get('exam'), 'kind': o['kind'],
                            'year': o.get('year'), 'file': o['file']})
        labels = []
        for s in sources:
            if s['label'] not in labels:
                labels.append(s['label'])
        exam_keys = {}
        for o in c.occ:
            if o['kind'] in KIND_ORDER and o.get('exam'):
                exam_keys.setdefault(o['exam'], (o.get('year') or 0, KIND_ORDER[o['kind']], o['exam']))
        exams = [e for e, _ in sorted(exam_keys.items(), key=lambda kv: kv[1])]

        item = {
            'id': c.id,
            'type': 'truefalse',
            'topic': topic,
            'topicLabel': TOPICS[topic],
            'statement': statement,
            'answer': answer,
            'explanation': explanation,
            'source': '; '.join(labels),
            'sources': sources,
            'exams': exams,
            'zhCount': len(exams),
        }
        fs_ids = [o['fsId'] for o in c.occ if o.get('fsId')]
        if fs_ids:
            item['fsIds'] = fs_ids
        if uncertain:
            item['uncertain'] = True
            uncertain_items.append({'id': c.id, 'statement': statement,
                                    'reason': 'nincs olvasható válasz' if not known else 'item_meta: bizonytalan'})
        items.append(item)

    # 8. szabály: változatcsoportok
    by_id = {it['id']: it for it in items}
    group_errors, grouped = [], set()
    for g in variant_groups:
        if len(g) < 2:
            group_errors.append('egyelemű csoport: %s' % g)
            continue
        unknown = [i for i in g if i not in by_id]
        if unknown:
            group_errors.append('ismeretlen id a csoportban %s: %s' % (g, ', '.join(unknown)))
            continue
        twice = [i for i in g if i in grouped]
        if twice:
            group_errors.append('több csoportban is szerepel: %s' % ', '.join(twice))
            continue
        grouped.update(g)
        key = min(g)
        for i in g:
            by_id[i]['variantGroup'] = key
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
        f.write('\n')

    n_base = len(base)
    n_new = len(items) - n_base
    merged = sum(fs['merged_into_base'] + fs['merged_into_new'] for fs in file_stats.values())
    per_exam = {}
    for it, c in zip(items, clusters):
        for e in it['exams']:
            pe = per_exam.setdefault(e, {'items': 0, 'occurrences': 0})
            pe['items'] += 1
        for o in c.occ:
            if o.get('exam'):
                per_exam.setdefault(o['exam'], {'items': 0, 'occurrences': 0})['occurrences'] += 1
    stats = {
        'total_before': n_base,
        'total_after': len(items),
        'new_items': n_new,
        'occurrences': len(occurrences),
        'merged_occurrences': merged,
        'items_with_2plus_sources': sum(1 for it in items if len(it['sources']) >= 2),
        'per_file': file_stats,
        'per_exam': dict(sorted(per_exam.items())),
        'conflicts': conflicts,
        'uncertain': uncertain_items,
        'undecided_pairs': undecided,
        'missing_meta': missing_meta,
        'base_answers_changed': base_changed,
        'variant_groups': len(variant_groups),
        'variant_group_errors': group_errors,
    }
    if stats_path:
        with open(stats_path, 'w', encoding='utf-8') as f:
            json.dump(stats, f, ensure_ascii=False, indent=2)
            f.write('\n')
    print('%d tétel (%d alap + %d új), %d előfordulás, ebből %d összevonva' %
          (len(items), n_base, n_new, len(occurrences), merged))
    print('ütközés: %d, bizonytalan: %d, eldöntetlen jelölt pár: %d, hiányzó meta: %d, módosult alap-válasz: %d' %
          (len(conflicts), len(uncertain_items), len(undecided), len(missing_meta), len(base_changed)))
    print('változatcsoport: %d (%d tétel), hibás csoport: %d' % (len(variant_groups), len(grouped), len(group_errors)))
    for e in group_errors:
        print('  ' + e)
    if strict and (undecided or missing_meta or group_errors):
        sys.exit(1)


if __name__ == '__main__':
    main()
