"""A feladatsor-gyakorló bankjának (src/data/feladatsor.json) sémaellenőrzése.

Használat: python3 scripts/validate_feladatsor.py [--strict] src/data/feladatsor.json
--strict: minden bizonytalan (uncertain: true) tételhez legalább egy bizonytalan hely tartozik.
Hiba esetén kilistázza a problémákat és 1-gyel lép ki.
"""
import json
import re
import sys

sys.dont_write_bytecode = True  # ne maradjon __pycache__ a scripts/ alatt
from build_bank import TOPICS
from build_feladatsor import norm_answer

ID_RE = re.compile(r'^fq-\d{3}$')
SLOT_RE = re.compile(r'\{(\d+)\}')
TYPES = {'kitoltos', 'legordulo', 'behuzos', 'feleletvalasztos', 'sorrend', 'kodosszeallitas'}
BLANK_TYPES = {'kitoltos', 'legordulo', 'behuzos', 'kodosszeallitas'}
PALETTE_TYPES = {'behuzos', 'kodosszeallitas'}


def is_str(x):
    return isinstance(x, str) and bool(x.strip())


def is_str_list(x):
    return isinstance(x, list) and all(is_str(v) for v in x)


def check_blank(b, typ, palette):
    errs = []
    if not isinstance(b, dict):
        return ['nem objektum']
    if not is_str(b.get('answer')):
        errs.append('üres answer')
        return errs
    if 'prompt' in b and not is_str(b['prompt']):
        errs.append('üres prompt')
    if typ == 'kitoltos':
        acc = b.get('accept')
        if not is_str_list(acc) or not acc:
            errs.append('kitöltős hely: üres accept')
        elif norm_answer(b['answer']) not in {norm_answer(a) for a in acc}:
            errs.append('kitöltős hely: az accept nem tartalmazza az answer-t')
    elif 'accept' in b:
        errs.append('accept csak kitöltős helyen lehet')
    if typ == 'legordulo':
        ch = b.get('choices')
        if not is_str_list(ch) or len(ch) < 2:
            errs.append('legördülő hely: 2-nél kevesebb választék')
        elif b['answer'] not in ch:
            errs.append('legördülő hely: a choices nem tartalmazza az answer-t')
    elif 'choices' in b:
        errs.append('choices csak legördülő helyen lehet')
    if typ in PALETTE_TYPES and isinstance(palette, list) and b['answer'] not in palette:
        errs.append('az answer nincs a palettán: %r' % b['answer'])
    if 'uncertain' in b:
        if b['uncertain'] is not True:
            errs.append('uncertain csak true lehet')
        elif not is_str(b.get('uncertainReason')):
            errs.append('bizonytalan hely uncertainReason nélkül')
    elif 'uncertainReason' in b:
        errs.append('uncertainReason bizonytalanság nélkül')
    if 'note' in b and not is_str(b['note']):
        errs.append('üres note')
    return errs


def is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def check_figure_data(fig):
    """A laptábla-ábra sémája: pages[{page,frame,valid,device,block}], frames[{frame,state,acc,dirty}], vaddr?."""
    errs = []
    if not isinstance(fig, dict):
        return ['figureData: nem objektum']
    extra = set(fig) - {'pages', 'frames', 'vaddr'}
    if extra:
        errs.append('figureData: ismeretlen kulcs: %s' % ', '.join(sorted(extra)))
    pages, frames = fig.get('pages'), fig.get('frames')
    if not isinstance(pages, list) or not pages:
        errs.append('figureData: üres pages')
        pages = []
    if not isinstance(frames, list) or not frames:
        errs.append('figureData: üres frames')
        frames = []
    for i, p in enumerate(pages):
        where = 'figureData pages[%d]' % i
        if not isinstance(p, dict) or set(p) != {'page', 'frame', 'valid', 'device', 'block'}:
            errs.append('%s: a kulcsok page, frame, valid, device, block' % where)
            continue
        if not is_int(p['page']):
            errs.append('%s: page nem egész' % where)
        if p['frame'] is not None and not is_int(p['frame']):
            errs.append('%s: frame nem egész vagy null' % where)
        if not isinstance(p['valid'], bool):
            errs.append('%s: valid nem bool' % where)
        if p['device'] is not None and not is_str(p['device']):
            errs.append('%s: device nem szöveg vagy null' % where)
        if p['block'] is not None and not is_int(p['block']):
            errs.append('%s: block nem egész vagy null' % where)
    for i, f in enumerate(frames):
        where = 'figureData frames[%d]' % i
        if not isinstance(f, dict) or set(f) != {'frame', 'state', 'acc', 'dirty'}:
            errs.append('%s: a kulcsok frame, state, acc, dirty' % where)
            continue
        if not is_int(f['frame']):
            errs.append('%s: frame nem egész' % where)
        if f['state'] not in ('szabad', 'foglalt'):
            errs.append('%s: ismeretlen state: %r' % (where, f['state']))
        if not is_int(f['acc']) or f['acc'] < 0:
            errs.append('%s: acc nem nemnegatív egész' % where)
        if not isinstance(f['dirty'], bool):
            errs.append('%s: dirty nem bool' % where)
    nums = [p.get('page') for p in pages if isinstance(p, dict)]
    if len(set(map(repr, nums))) != len(nums):
        errs.append('figureData: ismétlődő lapszám')
    nums = [f.get('frame') for f in frames if isinstance(f, dict)]
    if len(set(map(repr, nums))) != len(nums):
        errs.append('figureData: ismétlődő keretszám')
    if 'vaddr' in fig:
        v = fig['vaddr']
        if not isinstance(v, dict) or set(v) != {'page', 'offset'} or not is_int(v['page']) \
                or not is_int(v['offset']) or v['offset'] < 0:
            errs.append('figureData: vaddr alakja {page, offset} (egészek)')
    return errs


def check_item(q, strict):
    errs = []
    if not isinstance(q, dict):
        return ['nem objektum']
    typ = q.get('type')
    if typ not in TYPES:
        errs.append('ismeretlen type: %r' % typ)
        return errs
    text = q.get('text')
    if not is_str(text):
        errs.append('üres text')
        text = ''
    topic = q.get('topic')
    if topic not in TOPICS:
        errs.append('ismeretlen topic: %r' % topic)
    elif q.get('topicLabel') != TOPICS[topic]:
        errs.append('topicLabel nem egyezik: %r' % q.get('topicLabel'))
    if 'figure' in q and not is_str(q['figure']):
        errs.append('üres figure')
    if 'figureData' in q:
        if 'figure' not in q:
            errs.append('figureData szöveges figure nélkül')
        errs += check_figure_data(q['figureData'])
    options = q.get('options')
    blanks = q.get('blanks')
    if typ in BLANK_TYPES:
        if not isinstance(blanks, list) or not blanks:
            errs.append('hiányzó blanks')
            blanks = []
        slots = [int(x) for x in SLOT_RE.findall(text)]
        if slots and slots != list(range(1, len(blanks) + 1)):
            errs.append('a szöveg helyei (%s) nem {1}…{%d}' % (slots, len(blanks)))
        if not slots and not all(isinstance(b, dict) and 'prompt' in b for b in blanks):
            errs.append('{n} nélküli szöveg, de nem minden helynek van promptja')
        if typ in PALETTE_TYPES:
            if not is_str_list(options) or not options:
                errs.append('hiányzó paletta (options)')
            elif len({o.casefold() for o in options}) != len(options):
                errs.append('duplikált palettaelem')
        elif 'options' in q:
            errs.append('options csak behúzós/kódösszeállítós helyes típusnál lehet')
        for i, b in enumerate(blanks):
            errs += ['%d. hely: %s' % (i + 1, e) for e in check_blank(b, typ, options)]
        if 'answer' in q:
            errs.append('answer a helyes típusoknál a blanks-ben van')
    else:
        if 'blanks' in q:
            errs.append('blanks csak helyes típusnál lehet')
        if not is_str_list(options):
            errs.append('options nem string-lista')
            options = []
        ans = q.get('answer')
        if typ == 'feleletvalasztos':
            if len(options) < 2:
                errs.append('feleletválasztós: 2-nél kevesebb opció')
            if not is_str(ans) or ans not in options:
                errs.append('feleletválasztós: az answer nincs az opciók között')
        else:
            if not is_str_list(ans) or sorted(ans) != sorted(options) or len(ans) < 2:
                errs.append('sorrend: az answer nem az options permutációja')
    pts = q.get('points')
    if isinstance(pts, bool) or not isinstance(pts, (int, float)) or pts <= 0:
        errs.append('points nem pozitív szám')
    if not isinstance(q.get('explanation'), str):
        errs.append('explanation nem string')
    s = q.get('sources')
    if not isinstance(s, list) or not s:
        errs.append('sources nem nem-üres lista')
    else:
        for e in s:
            if not isinstance(e, dict) or not all(is_str(e.get(k)) for k in ('label', 'kind', 'file')):
                errs.append('hibás sources elem: %r' % (e,))
    if not isinstance(q.get('exams'), list) or not all(isinstance(x, str) for x in q['exams']):
        errs.append('exams nem string-lista')
    elif q.get('zhCount') != len(q['exams']) or isinstance(q.get('zhCount'), bool):
        errs.append('zhCount != len(exams)')
    if not is_str_list(q.get('origIds')) or not q['origIds']:
        errs.append('origIds nem nem-üres string-lista')
    if 'uncertain' in q:
        if q['uncertain'] is not True:
            errs.append('uncertain csak true lehet')
        elif strict and not any(isinstance(b, dict) and b.get('uncertain') for b in (blanks or [])):
            errs.append('bizonytalan tétel bizonytalan hely nélkül')
    elif any(isinstance(b, dict) and b.get('uncertain') for b in (blanks or [])):
        errs.append('bizonytalan hely, de a tétel nincs bizonytalannak jelölve')
    return errs


def main():
    args = sys.argv[1:]
    strict = '--strict' in args
    paths = [a for a in args if a != '--strict']
    if len(paths) != 1:
        sys.exit('használat: validate_feladatsor.py [--strict] <feladatsor.json>')
    with open(paths[0], encoding='utf-8') as f:
        bank = json.load(f)
    problems = []
    if not isinstance(bank, list):
        problems.append('a gyökérelem nem lista')
        bank = []
    seen, orig_seen = set(), {}
    for i, q in enumerate(bank):
        qid = q.get('id') if isinstance(q, dict) else None
        where = qid or '#%d' % i
        if not isinstance(qid, str) or not ID_RE.match(qid):
            problems.append('%s: hibás id' % where)
        elif qid in seen:
            problems.append('%s: duplikált id' % where)
        seen.add(qid)
        problems += ['%s: %s' % (where, e) for e in check_item(q, strict)]
        if isinstance(q, dict) and isinstance(q.get('origIds'), list):
            for o in q['origIds']:
                # egy FEHER-blokk több tételbe is kerülhet forrásként, egy fs-előfordulás csak egybe
                if isinstance(o, str) and o.startswith('fs-'):
                    if o in orig_seen:
                        problems.append('%s: %s már a(z) %s tételben van' % (where, o, orig_seen[o]))
                    orig_seen[o] = where
    print('%d tétel%s' % (len(bank), ' (strict)' if strict else ''))
    if problems:
        print('%d hiba:' % len(problems))
        for p in problems:
            print('  ' + p)
        sys.exit(1)
    print('OK')


if __name__ == '__main__':
    main()
