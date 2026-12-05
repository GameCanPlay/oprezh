"""A feladatsor-gyakorló kérdésbankjának (src/data/feladatsor.json) előállítása.

Bemenetek (scripts/sources/):
  feladatsor_questions.json  a ZH-feladatsorokról kézzel átírt kérdések; ebből a nem igaz-hamis
                             típusok (kitoltos, legordulo, behuzos, feleletvalasztos, sorrend,
                             kodosszeallitas) kellenek
  feher_blocks.json          a FEHER-kidolgozás 76 blokkja (extract_feher.py kimenete)
  feladatsor_meta.json       kézi kiegészítések:
    "items": {"<csoport első fs-id-je>": {"topic", "explanation"?, "accept"?: {"<hely>": [...]},
              "choices"?: {"<hely>": [...]}, "asType"?: "kitoltos", "useFeedback"?: false,
              "figureId"?: "<figures kulcs>"}}
    "figures": {"<id>": {"pages": [{"page", "frame", "valid", "device", "block"}],
                         "frames": [{"frame", "state", "acc", "dirty"}], "vaddr"?: {"page", "offset"}}}
               (a tételbe figureData-ként kerül; a szövege meg kell egyezzen a forrás figure-ével)
    "feher": {"<blokk n>": {"merge": ["fs-…"], "useExplanation": bool}
                         | {"new": {"type": "kitoltos", "text": "… {1} …", "answers": [...], "topic",
                                    "explanation"?, "accept"?}}
                         | {"skip": "<ok>"}}

Szabályok (röviden):
  1. összevonás: azonos típus + norm(szöveg) + ábra + válaszok (párosításnál a (prompt, válasz) párok
     halmaza, egyébként a helyek válaszai sorrendben; sorrendnél a lista; feleletválasztósnál a válasz
     és az opcióhalmaz) -> egy tétel, több forrással
  2. egy hely bizonytalan, ha egyik előfordulás sem igazolja Moodle-ből (mind answerSource: "eloadas");
     a csak FEHER-ből jövő új tételek minden helye bizonytalan
  3. points: a Moodle pontszám nevezője ("2,25/3,00" -> 3, "1,00" -> 1)
  4. legördülő választék: az azonos szövegű és legalább egy közös promptú (kitöltő-szerű {n}-nél: azonos
     szövegű) előfordulások answer + given értékeinek uniója, + meta choices
  5. behúzós / kódösszeállítás paletta: options + answer + given, kisbetű-érzéketlen duplikátumszűréssel
     (a válasz írásmódja nyer)
  6. kitöltős accept: a válasz, zárójeles rész nélkül, a zárójel tartalma vesszőnél / „vagy ” után
     szétvágva, + meta accept
  7. magyarázat: meta > FEHER (csak useExplanation: true) > Moodle-visszajelzés (ha nincs useFeedback: false)
  8. id: fq-001…, a csoport első fs-előfordulása szerint, utána a FEHER-újak blokksorrendben

Használat: python3 scripts/build_feladatsor.py [--strict] [--stats STATS.json]
"""
import json
import os
import re
import sys
import unicodedata

sys.dont_write_bytecode = True  # ne maradjon __pycache__ a scripts/ alatt
from build_bank import TOPICS, FEHER_FILE, norm, load

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'data', 'feladatsor.json')

TYPES = ['kitoltos', 'legordulo', 'behuzos', 'feleletvalasztos', 'sorrend', 'kodosszeallitas']
BLANK_TYPES = {'kitoltos', 'legordulo', 'behuzos', 'kodosszeallitas'}
PALETTE_TYPES = {'behuzos', 'kodosszeallitas'}
# ugyanaz, mint az extract_pdfs.FEHER_LABEL; az a modul a pymupdf-et kéri, ezért itt nem importáljuk
FEHER_LABEL = 'FEHER tesztfeladatok (2020–2024)'
KIND_ORDER = {'zh': 0, 'pzh': 1}
SLOT_RE = re.compile(r'\{(\d+)\}')
REASON_ELOADAS = 'A helyes válasz az előadásanyagból származik, a Moodle nem mutatta.'
REASON_FEHER = 'Csak a FEHER-kidolgozás adja meg, Moodle nem igazolja.'
# az átírás képre vonatkozó megjegyzései a gyakorlóban nem értelmezhetők
NOTE_DROP_RE = re.compile(r'Nincs (megválaszolva|rá válasz)\.|A beírt választ a képen kitakarták\.|'
                          r'A képre utólag \(nem a Moodle által\) rárajzolt megoldásjavaslat is került; '
                          r'ezt nem tekintettük forrásnak\.|\(A rárajzolt javaslat: [^)]*\)')


def norm_answer(s):
    """A kitöltős válaszok összehasonlítási alakja (a webapp engine/feladatsor.js normalizeText-je
    ugyanezt csinálja): NFC, kisbetű, ékezetek ki, idézőjelek ki, szóközök és kötőjelek ki, záró pont ki."""
    s = unicodedata.normalize('NFC', s).lower()
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
    s = re.sub(r'[„”"\'’]', '', s)
    s = re.sub(r'[\s-]', '', s)
    return re.sub(r'\.$', '', s)


def parse_points(score, n_blanks):
    if isinstance(score, str) and score.strip():
        v = float(score.split('/')[-1].replace(',', '.'))
        return int(v) if v == int(v) else v
    return n_blanks or 1


def is_matching(q):
    """Prompt-soros párosítás: minden helynek van promptja, és a szövegben nincs {n}."""
    return bool(q.get('blanks')) and all('prompt' in b for b in q['blanks']) and not SLOT_RE.search(q['text'])


def answer_key(q):
    t = q['type']
    if t == 'sorrend':
        return ('lista', tuple(q['answer']))
    if t == 'feleletvalasztos':
        return ('valasz', q['answer'], tuple(sorted(norm(o) for o in q['options'])))
    if is_matching(q):
        return ('parok', tuple(sorted((norm(b['prompt']), b['answer']) for b in q['blanks'])))
    return ('helyek', tuple(b['answer'] for b in q['blanks']))


def figure_text(fig):
    """A strukturált laptábla-ábra (meta figures) szöveges alakja, a forrás figure mezőjének formátumában."""
    pages = []
    for p in fig['pages']:
        cells = ['-' if p['frame'] is None else str(p['frame']), 'I' if p['valid'] else 'N',
                 '(üres)' if p['device'] is None else p['device']]
        if p['block'] is not None:
            cells.append(str(p['block']))
        pages.append('%d: %s' % (p['page'], ' '.join(cells)))
    frames = ['%d %s %d %d' % (f['frame'], f['state'], f['acc'], 1 if f['dirty'] else 0) for f in fig['frames']]
    return ('Laptábla és diszk blokk leíró (lap: keret, valid, eszköz, blokk): %s. '
            'Kerettábla (keret: állapot, acc, dirty): %s.' % ('; '.join(pages), '; '.join(frames)))


def group_key(q):
    return (q['type'], norm(q['text']), q.get('figure') or '', answer_key(q))


def uniq_ci(values, preferred=()):
    """Kisbetű-érzéketlen duplikátumszűrés az első előfordulás sorrendjében; a preferred írásmód nyer."""
    pref = {v.casefold(): v for v in preferred}
    out, seen = [], set()
    for v in values:
        if v is None or not str(v).strip():
            continue
        k = v.casefold()
        if k in seen:
            continue
        seen.add(k)
        out.append(pref.get(k, v))
    return out


def sort_choices(values):
    return sorted(values, key=lambda v: (norm(v), v))


def build_accept(answer, extra):
    out = [answer]
    m = re.match(r'^(.*?)\s*\(([^()]*)\)\s*$', answer)
    if m:
        out.append(m.group(1))
        for part in m.group(2).split(','):
            part = re.sub(r'^vagy\s+', '', part.strip())
            if part:
                out.append(part)
    out += extra
    res, seen = [], set()
    for a in out:
        k = norm_answer(a)
        if a.strip() and k not in seen:
            seen.add(k)
            res.append(a)
    return res


def clean_note(s):
    s = NOTE_DROP_RE.sub('', s or '')
    return ' '.join(s.split())


def source_of(q):
    return {'label': q['label'], 'exam': q['exam'], 'kind': q['kind'], 'year': q['year'],
            'file': q['file'], 'q': q['q']}


def feher_source(n):
    return {'label': FEHER_LABEL, 'exam': None, 'kind': 'gyujtemeny', 'year': None, 'file': FEHER_FILE, 'q': n}


def exams_of(sources):
    keys = {}
    for s in sources:
        if s['kind'] in KIND_ORDER and s.get('exam'):
            keys.setdefault(s['exam'], (s.get('year') or 0, KIND_ORDER[s['kind']], s['exam']))
    return [e for e, _ in sorted(keys.items(), key=lambda kv: kv[1])]


class Group:
    def __init__(self, q):
        self.occ = [q]
        self.first = q['id']
        self.type = q['type']
        self.feher = []  # (n, useExplanation)


def aligned_blanks(g):
    """A csoport helyei az első előfordulás sorrendjében; minden helyhez az összes előfordulás megfelelő helye."""
    first = g.occ[0]
    if is_matching(first):
        out = []
        for b in first['blanks']:
            p = norm(b['prompt'])
            out.append([next(x for x in o['blanks'] if norm(x['prompt']) == p) for o in g.occ])
        return out
    return [[o['blanks'][i] for o in g.occ] for i in range(len(first['blanks']))]


def choice_pools(occs):
    """Legördülő választék-készletek: azonos szövegű előfordulások komponensei (párosításnál közös prompt
    köti össze őket). Kulcs: fs-id -> {'kozos': [...]} vagy {'helyek': {i: [...]}}."""
    by_text = {}
    for q in occs:
        if q['type'] == 'legordulo':
            by_text.setdefault(norm(q['text']), []).append(q)
    pools = {}
    for qs in by_text.values():
        parent = {q['id']: q['id'] for q in qs}

        def find(x):
            while parent[x] != x:
                x = parent[x]
            return x
        for i, a in enumerate(qs):
            for b in qs[i + 1:]:
                linked = True
                if is_matching(a) or is_matching(b):
                    linked = is_matching(a) and is_matching(b) and bool(
                        {norm(x['prompt']) for x in a['blanks']} & {norm(x['prompt']) for x in b['blanks']})
                if linked:
                    ra, rb = find(a['id']), find(b['id'])
                    if ra != rb:
                        parent[max(ra, rb)] = min(ra, rb)
        comps = {}
        for q in qs:
            comps.setdefault(find(q['id']), []).append(q)
        for comp in comps.values():
            if is_matching(comp[0]):
                vals = [v for q in comp for b in q['blanks'] for v in (b['answer'], b['given'])]
                pool = {'kozos': vals}
            else:
                helyek = {}
                for q in comp:
                    for i, b in enumerate(q['blanks']):
                        helyek.setdefault(i, []).extend([b['answer'], b['given']])
                pool = {'helyek': helyek}
            for q in comp:
                pools[q['id']] = pool
    return pools


def main():
    args = sys.argv[1:]
    strict = '--strict' in args
    stats_path = None
    if '--stats' in args:
        stats_path = args[args.index('--stats') + 1]

    data = load('feladatsor_questions.json', {})
    blocks = load('feher_blocks.json', [])
    meta = load('feladatsor_meta.json', {'items': {}, 'feher': {}})
    meta_items = meta.get('items', {})
    meta_feher = meta.get('feher', {})
    meta_figures = meta.get('figures', {})
    errors = []

    occs = [q for q in data.get('questions', []) if q['type'] in TYPES]
    n_tf_source = sum(1 for q in data.get('questions', []) if q['type'] == 'igaz-hamis')
    groups, by_key, by_id = [], {}, {}
    for q in occs:
        k = group_key(q)
        g = by_key.get(k)
        if g is None:
            g = Group(q)
            by_key[k] = g
            groups.append(g)
        else:
            g.occ.append(q)
        by_id[q['id']] = g
    pools = choice_pools(occs)

    for mid in meta_items:
        if mid not in by_id or by_id[mid].first != mid:
            errors.append('meta items: ismeretlen vagy nem csoportkezdő id: %s' % mid)

    # FEHER-döntések
    block_by_n = {b['n']: b for b in blocks}
    feher_stats = {'blocks': len(blocks), 'trueFalse': sum(1 for b in blocks if b['trueFalse']),
                   'merge': {}, 'new': [], 'skip': {}, 'undecided': []}
    feher_new = []
    for key, dec in meta_feher.items():
        n = int(key)
        b = block_by_n.get(n)
        if b is None:
            errors.append('meta feher: nincs %s. blokk' % key)
            continue
        if b['trueFalse']:
            errors.append('meta feher: a %d. blokk igaz-hamis, nem kerül a feladatsor-bankba' % n)
            continue
        kinds = [k for k in ('merge', 'new', 'skip') if k in dec]
        if len(kinds) != 1:
            errors.append('meta feher %d: pontosan egy kell a merge/new/skip közül' % n)
            continue
    for b in blocks:
        if b['trueFalse']:
            continue
        dec = meta_feher.get(str(b['n']))
        if dec is None:
            feher_stats['undecided'].append(b['n'])
            errors.append('FEHER %d. blokk: nincs döntés (merge/new/skip)' % b['n'])
            continue
        if 'merge' in dec:
            targets = []
            for fid in dec['merge']:
                g = by_id.get(fid)
                if g is None:
                    errors.append('meta feher %d: ismeretlen merge-cél: %s' % (b['n'], fid))
                    continue
                if all(x[0] != b['n'] for x in g.feher):
                    g.feher.append((b['n'], bool(dec.get('useExplanation'))))
                targets.append(fid)
            feher_stats['merge'][str(b['n'])] = {'targets': targets, 'useExplanation': bool(dec.get('useExplanation'))}
        elif 'new' in dec:
            feher_new.append((b, dec['new']))
        elif 'skip' in dec:
            feher_stats['skip'][str(b['n'])] = dec['skip']

    items, uncertain_blanks, choices_added, as_type, points_mismatch, merged = [], [], [], [], [], []
    for g in groups:
        first = g.occ[0]
        m = meta_items.get(g.first, {})
        topic = m.get('topic')
        if topic not in TOPICS:
            errors.append('%s: hiányzó vagy ismeretlen témakör: %r' % (g.first, topic))
            topic = 'egyeb'
        typ = m.get('asType') or g.type
        if typ != g.type:
            if not (g.type == 'legordulo' and typ == 'kitoltos'):
                errors.append('%s: nem támogatott átsorolás: %s -> %s' % (g.first, g.type, typ))
            as_type.append({'id': g.first, 'from': g.type, 'to': typ})
        n_blanks = len(first.get('blanks') or [])
        pts = [parse_points(o['score'], n_blanks) for o in g.occ]
        if len(set(pts)) > 1:
            points_mismatch.append({'id': g.first, 'points': dict(zip([o['id'] for o in g.occ], pts))})
        points = max(pts)

        item = {'id': None, 'type': typ, 'topic': topic, 'topicLabel': TOPICS[topic], 'text': first['text']}
        if first.get('figure'):
            item['figure'] = first['figure']
        fid = m.get('figureId')
        if fid:
            data_fig = meta_figures.get(fid)
            if data_fig is None:
                errors.append('%s: ismeretlen figureId: %s' % (g.first, fid))
            elif not first.get('figure'):
                errors.append('%s: figureId (%s), de nincs szöveges figure' % (g.first, fid))
            else:
                if figure_text(data_fig) != first['figure']:
                    errors.append('%s: a(z) %s ábra szövege eltér a forrás figure-étől' % (g.first, fid))
                item['figureData'] = data_fig
        uncertain = False
        if g.type in BLANK_TYPES:
            blanks = []
            for i, al in enumerate(aligned_blanks(g)):
                b0 = al[0]
                blank = {}
                if 'prompt' in b0:
                    blank['prompt'] = b0['prompt']
                blank['answer'] = b0['answer']
                if typ == 'kitoltos':
                    blank['accept'] = build_accept(b0['answer'], (m.get('accept') or {}).get(str(i + 1), []))
                    if not blank['accept']:
                        errors.append('%s %d. hely: üres accept-lista' % (g.first, i + 1))
                elif typ == 'legordulo':
                    pool = pools[first['id']]
                    vals = pool['kozos'] if 'kozos' in pool else pool['helyek'][i]
                    extra = (m.get('choices') or {}).get(str(i + 1), [])
                    choices = sort_choices(uniq_ci(vals + extra, preferred=[x['answer'] for x in al]))
                    if extra:
                        choices_added.append({'id': g.first, 'blank': i + 1, 'added': extra, 'choices': choices})
                    blank['choices'] = choices
                    if len(choices) < 2:
                        errors.append('%s %d. hely: 2-nél kevesebb választék: %r' % (g.first, i + 1, choices))
                if all(x.get('uncertain') for x in al):
                    uncertain = True
                    blank['uncertain'] = True
                    blank['uncertainReason'] = REASON_ELOADAS
                    notes = []
                    for x in al:
                        nt = clean_note(x.get('note'))
                        if nt and nt not in notes:
                            notes.append(nt)
                    if notes:
                        blank['note'] = ' '.join(notes)
                    uncertain_blanks.append({'id': g.first, 'blank': i + 1, 'answer': b0['answer'],
                                             'reason': 'eloadas'})
                blanks.append(blank)
            if typ in PALETTE_TYPES:
                vals = [v for o in g.occ for v in (o.get('options') or [])]
                vals += [v for o in g.occ for b in o['blanks'] for v in (b['answer'], b['given'])]
                item['options'] = uniq_ci(vals, preferred=[b['answer'] for o in g.occ for b in o['blanks']])
            item['blanks'] = blanks
        else:
            item['options'] = first['options']
            item['answer'] = first['answer']
            if all(o.get('uncertain') for o in g.occ):
                uncertain = True
        item['points'] = points

        expl = m.get('explanation') or ''
        if not expl:
            expl = ' '.join(block_by_n[n]['explanation'] for n, use in sorted(g.feher) if use
                            and block_by_n[n]['explanation'])
        if not expl and m.get('useFeedback', True):
            expl = next((o['feedback'] for o in g.occ if o.get('feedback')), '')
        item['explanation'] = expl

        sources = [source_of(o) for o in g.occ] + [feher_source(n) for n, _ in sorted(g.feher)]
        item['sources'] = sources
        item['exams'] = exams_of(sources)
        item['zhCount'] = len(item['exams'])
        item['origIds'] = [o['id'] for o in g.occ] + ['feher-%02d' % n for n, _ in sorted(g.feher)]
        if uncertain:
            item['uncertain'] = True
        items.append(item)
        if len(item['origIds']) > 1:
            merged.append(item)

    for b, new in feher_new:
        topic = new.get('topic')
        if topic not in TOPICS:
            errors.append('FEHER %d (new): hiányzó vagy ismeretlen témakör: %r' % (b['n'], topic))
            topic = 'egyeb'
        if new.get('type', 'kitoltos') != 'kitoltos':
            errors.append('FEHER %d (new): csak kitöltős tétel lehet' % b['n'])
        answers = new.get('answers') or []
        slots = [int(x) for x in SLOT_RE.findall(new.get('text', ''))]
        if not answers or slots != list(range(1, len(answers) + 1)):
            errors.append('FEHER %d (new): a szöveg helyei ({1}…) és az answers nem egyeznek' % b['n'])
        blanks = []
        for i, a in enumerate(answers):
            blanks.append({'answer': a,
                           'accept': build_accept(a, (new.get('accept') or {}).get(str(i + 1), [])),
                           'uncertain': True, 'uncertainReason': REASON_FEHER})
            uncertain_blanks.append({'id': 'feher-%02d' % b['n'], 'blank': i + 1, 'answer': a, 'reason': 'feher'})
        sources = [feher_source(b['n'])]
        items.append({
            'id': None, 'type': 'kitoltos', 'topic': topic, 'topicLabel': TOPICS[topic], 'text': new.get('text', ''),
            'blanks': blanks, 'points': len(blanks) or 1,
            'explanation': new.get('explanation') or b['explanation'],
            'sources': sources, 'exams': [], 'zhCount': 0, 'origIds': ['feher-%02d' % b['n']], 'uncertain': True,
        })
        feher_stats['new'].append(b['n'])

    for i, it in enumerate(items):
        it['id'] = 'fq-%03d' % (i + 1)
    orig_to_fq = {o: it['id'] for it in items for o in it['origIds']}
    for ub in uncertain_blanks:
        ub['id'] = orig_to_fq.get(ub['id'], ub['id'])
    for lst in (choices_added, as_type, points_mismatch):
        for e in lst:
            e['id'] = orig_to_fq[e['id']]
    for dec in feher_stats['merge'].values():
        dec['targets'] = sorted({orig_to_fq[t] for t in dec['targets'] if t in orig_to_fq})

    # azonos szöveg, eltérő válasz: külön tételek maradnak
    by_text = {}
    for it, g in zip(items, groups):
        by_text.setdefault((g.type, norm(it['text'])), []).append(it)
    same_text = []
    for (typ, _), its in by_text.items():
        if len(its) > 1:
            same_text.append({'type': typ, 'text': its[0]['text'], 'items': [
                {'id': it['id'], 'origIds': it['origIds'],
                 'answers': [((b['prompt'] + ': ') if 'prompt' in b else '') + b['answer'] for b in it['blanks']]
                 if 'blanks' in it else it.get('answer')} for it in its]})

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
        f.write('\n')

    per_type = {t: sum(1 for it in items if it['type'] == t) for t in TYPES}
    n_new = len(feher_new)
    stats = {
        'total': len(items),
        'per_type': per_type,
        'per_source': {
            'feladatsor': len(groups),
            'feher_uj': n_new,
            'feladatsor_es_feher': sum(1 for g in groups if g.feher),
        },
        'occurrences': len(occs),
        'merged_groups': [{'id': it['id'], 'origIds': it['origIds']} for it in merged],
        'feher': feher_stats,
        'uncertain_items': sum(1 for it in items if it.get('uncertain')),
        'uncertain_blanks': uncertain_blanks,
        'choices_added': choices_added,
        'as_type': as_type,
        'points_mismatch': points_mismatch,
        'skipped': {
            'igaz_hamis_feladatsor': n_tf_source,
            'igaz_hamis_feher': feher_stats['trueFalse'],
            'feher_skip': feher_stats['skip'],
        },
        'sameTextDifferentAnswer': same_text,
        'errors': errors,
    }
    if stats_path:
        with open(stats_path, 'w', encoding='utf-8') as f:
            json.dump(stats, f, ensure_ascii=False, indent=2)
            f.write('\n')
    print('%d tétel (%d feladatsor-csoport %d előfordulásból + %d FEHER-új), ebből %d összevont' %
          (len(items), len(groups), len(occs), n_new, len(merged)))
    print('típusonként: %s' % ', '.join('%s %d' % kv for kv in per_type.items()))
    print('FEHER: %d blokk (%d igaz-hamis), merge %d, új %d, kihagyva %d, döntés nélkül %d' %
          (len(blocks), feher_stats['trueFalse'], len(feher_stats['merge']), n_new, len(feher_stats['skip']),
           len(feher_stats['undecided'])))
    print('bizonytalan: %d tétel, %d hely; választék-kiegészítés: %d, átsorolás: %d, azonos szöveg/eltérő válasz: %d' %
          (stats['uncertain_items'], len(uncertain_blanks), len(choices_added), len(as_type), len(same_text)))
    if errors:
        print('%d hiba:' % len(errors))
        for e in errors:
            print('  ' + e)
        if strict:
            sys.exit(1)


if __name__ == '__main__':
    main()
