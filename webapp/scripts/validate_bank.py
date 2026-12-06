"""A kérdésbank (src/data/questions.json) sémájának ellenőrzése.

Használat: python3 scripts/validate_bank.py [--strict] src/data/questions.json
--strict: minden tételnek kell sources/exams/zhCount és nem üres (nem "-") magyarázat.
Hiba esetén kilistázza a problémákat és 1-gyel lép ki.
"""
import json
import re
import sys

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
BASE_IDS = ['ih-%03d' % i for i in range(1, 282)]
ID_RE = re.compile(r'^ih-\d{3}$')


def check_item(q, strict):
    errs = []
    if not isinstance(q, dict):
        return ['nem objektum']
    if q.get('type') != 'truefalse':
        errs.append('type != "truefalse"')
    if not isinstance(q.get('answer'), bool):
        errs.append('answer nem bool')
    st = q.get('statement')
    if not isinstance(st, str) or not st.strip():
        errs.append('üres statement')
    elif 'Nem lesz az eredeti lap' in st:
        errs.append('a hibás copy-on-write szöveg maradt benne')
    topic = q.get('topic')
    if topic not in TOPICS:
        errs.append('ismeretlen topic: %r' % topic)
    elif q.get('topicLabel') != TOPICS[topic]:
        errs.append('topicLabel nem egyezik: %r' % q.get('topicLabel'))
    for f in ('explanation', 'source'):
        if not isinstance(q.get(f), str):
            errs.append('%s nem string' % f)
    if 'sources' in q:
        s = q['sources']
        if not isinstance(s, list) or not s:
            errs.append('sources nem nem-üres lista')
        else:
            for e in s:
                if not isinstance(e, dict) or not all(isinstance(e.get(k), str) and e.get(k) for k in ('label', 'kind', 'file')):
                    errs.append('hibás sources elem: %r' % (e,))
    if 'exams' in q:
        if not isinstance(q['exams'], list) or not all(isinstance(x, str) for x in q['exams']):
            errs.append('exams nem string-lista')
    if 'zhCount' in q or 'exams' in q:
        if not isinstance(q.get('exams'), list) or q.get('zhCount') != len(q['exams']) or isinstance(q.get('zhCount'), bool):
            errs.append('zhCount != len(exams)')
    if 'variantGroup' in q and not (isinstance(q['variantGroup'], str) and ID_RE.match(q['variantGroup'])):
        errs.append('hibás variantGroup: %r' % (q['variantGroup'],))
    if 'fsIds' in q:
        f = q['fsIds']
        if not isinstance(f, list) or not f or not all(isinstance(x, str) and re.match(r'^fs-\d{3}$', x) for x in f):
            errs.append('hibás fsIds: %r' % (f,))
    if 'uncertain' in q and q['uncertain'] is not True:
        errs.append('uncertain csak true lehet')
    if strict:
        for f in ('sources', 'exams', 'zhCount'):
            if f not in q:
                errs.append('hiányzó %s' % f)
        if not isinstance(q.get('explanation'), str) or q['explanation'].strip() in ('', '-'):
            errs.append('üres magyarázat')
    return errs


def main():
    args = sys.argv[1:]
    strict = '--strict' in args
    paths = [a for a in args if a != '--strict']
    if len(paths) != 1:
        sys.exit('használat: validate_bank.py [--strict] <questions.json>')
    with open(paths[0], encoding='utf-8') as f:
        bank = json.load(f)
    problems = []
    if not isinstance(bank, list):
        problems.append('a gyökérelem nem lista')
        bank = []
    seen = set()
    for i, q in enumerate(bank):
        qid = q.get('id') if isinstance(q, dict) else None
        where = qid or '#%d' % i
        if not isinstance(qid, str) or not ID_RE.match(qid):
            problems.append('%s: hibás id' % where)
        elif qid in seen:
            problems.append('%s: duplikált id' % where)
        seen.add(qid)
        problems += ['%s: %s' % (where, e) for e in check_item(q, strict)]
    # változatcsoportok: a csoportkulcs a csoport tagja és legkisebb id-je, legalább két tag;
    # egy feladatsor-id legfeljebb egy tételhez tartozik
    groups = {}
    fs_owner = {}
    for q in bank:
        if not isinstance(q, dict):
            continue
        if isinstance(q.get('variantGroup'), str):
            groups.setdefault(q['variantGroup'], []).append(q.get('id'))
        for x in q.get('fsIds') or []:
            if isinstance(x, str) and x in fs_owner:
                problems.append('%s: az fsIds %s már a(z) %s tételé' % (q.get('id'), x, fs_owner[x]))
            fs_owner.setdefault(x, q.get('id'))
    for key, members in sorted(groups.items()):
        if len(members) < 2:
            problems.append('%s: egyelemű változatcsoport' % key)
        if key not in members or key != min(m for m in members if isinstance(m, str)):
            problems.append('%s: a változatcsoport kulcsa nem a legkisebb tag (%s)' % (key, ', '.join(members)))
    missing = [i for i in BASE_IDS if i not in seen]
    if missing:
        problems.append('hiányzó alap id-k: %s' % ', '.join(missing))
    print('%d tétel%s' % (len(bank), ' (strict)' if strict else ''))
    if problems:
        print('%d hiba:' % len(problems))
        for p in problems:
            print('  ' + p)
        sys.exit(1)
    print('OK')


if __name__ == '__main__':
    main()
