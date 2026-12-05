"""Igaz-hamis állítások kinyerése a korábbi ZH-gyűjtemény PDF-ekből.

Források (az első argumentumként megadott korabbi_zhk mappán belül):
  - Opre_ZH_Igaz-Hamis.pdf, Opre_ZH_Igaz-Hamis-uj.pdf: állítás-sorok, utánuk egy I/H sor
  - FEHER-Tesztfeladat_nem_szamolosai(2020-2024).pdf: kidolgozott blokkok; csak azok,
    amelyek helyes válasza pontosan "Igaz" vagy "Hamis"
Az 'Opre I-H 2025 indoklásokkal.pdf' az alap (sources/base_ih2025.json), azt nem dolgozza fel.

Kimenet: occurrence rekordok listája JSON-ban (lásd build_bank.py).

Futtatás (pymupdf kell):
  python3 -m venv /tmp/v && /tmp/v/bin/pip install -q pymupdf && \
    /tmp/v/bin/python scripts/extract_pdfs.py ../anyagok/korabbi_zhk scripts/sources/pdf_occurrences.json
"""
import json
import os
import re
import sys
import unicodedata

import pymupdf

LOWER = 'a-záéíóöőúüű'
LIGATURE_MAP = {'?': 'tt', 'U': 'ti', 'Q': 'tí', 'Z': 'ft'}
LIGATURE_RE = re.compile(r'(?<=[%s])([?UQZ])' % LOWER)
LEFTOVER_RE = re.compile(r'\S*[%s][?QUZ]\S*' % LOWER)
# Kézi javítások a ligatúra-javítás után megmaradt vagy félrevitt részekre
# (a régi gyűjteményben a 'tti', 'fb', 'f' glifák is sérültek).
EXCEPTIONS = {
    'Qzezer': 'tízezer',
    'közöj': 'közötti',
    'alaj': 'alatti',
    'grágan': 'gráfban',
    'platormon': 'platformon',
    'megvalóstása': 'megvalósítása',
}

IH_FILES = [
    ('Opre_ZH_Igaz-Hamis.pdf', 'Opre_ZH_Igaz-Hamis gyűjtemény'),
    ('Opre_ZH_Igaz-Hamis-uj.pdf', 'Opre_ZH_Igaz-Hamis-uj gyűjtemény'),
]
FEHER_FILE = 'FEHER-Tesztfeladat_nem_szamolosai(2020-2024).pdf'
FEHER_LABEL = 'FEHER tesztfeladatok (2020–2024)'

# Állítás végére tapadt megjegyzés: " – (…)" -> a megjegyzés a note mezőbe kerül.
TRAILING_NOTE_RE = re.compile(r'\s*[–-]\s*(\([^()]*\))\s*$')
# Mondatzáró írásjel után a sor végén álló I/H jelölés.
INLINE_MARKER_RE = re.compile(r'^(.*[.!?])\s+([IH])\s*$')


def fix_text(s):
    s = unicodedata.normalize('NFC', s)
    s = s.replace('ﬃ', 'ffi').replace('ﬁ', 'fi').replace('ﬂ', 'fl').replace('ﬀ', 'ff')
    s = LIGATURE_RE.sub(lambda m: LIGATURE_MAP[m.group(1)], s)
    for a, b in EXCEPTIONS.items():
        s = re.sub(r'\b%s\b' % re.escape(a), b, s)
    return s


def join_lines(lines):
    """Tördelt sorok összefűzése; a sor végi kötőjel (pl. 'CPU-' + 't') után nincs szóköz."""
    out = ''
    for l in lines:
        l = l.strip()
        if not l:
            continue
        if out and not re.search(r'\w-$', out):
            out += ' '
        out += l
    return re.sub(r'\s+', ' ', out).strip()


def pdf_lines(path):
    doc = pymupdf.open(path)
    text = ''.join(page.get_text() for page in doc)
    return text.split('\n')


def record(statement, answer, file, q, label, explanation=None, note=None):
    return {
        'statement': statement,
        'answer': answer,
        'uncertain': answer is None,
        'file': file,
        'q': q,
        'exam': None,
        'kind': 'gyujtemeny',
        'year': None,
        'label': label,
        'explanation': explanation,
        'note': note,
    }


def is_marker(line):
    """I/H sor, vagy rövid, nem mondatszerű jelölés (pl. 'I?', 'I/H')."""
    s = line.strip()
    return s in ('I', 'H') or bool(re.fullmatch(r'[IH][?/]?[IH]?', s))


def split_inline_marker(lines):
    """A régi gyűjteményben néhol a válasz a mondatot záró sor végén áll ('... működik. I'):
    ezt külön állítás- és jelölés-sorra bontja."""
    out = []
    for line in lines:
        m = INLINE_MARKER_RE.match(line)
        if m:
            out += [m.group(1), m.group(2)]
        else:
            out.append(line)
    return out


def extract_ih(path, file, label):
    out, buf, n_ih, n_other = [], [], 0, 0
    for line in split_inline_marker(pdf_lines(path)):
        if not line.strip():
            continue
        if is_marker(line):
            m = line.strip()
            statement = fix_text(join_lines(buf))
            buf = []
            if not statement:
                continue
            note = None
            nm = TRAILING_NOTE_RE.search(statement)
            if nm:
                note = nm.group(1)
                statement = statement[:nm.start()].strip()
            if m in ('I', 'H'):
                answer = m == 'I'
                n_ih += 1
            else:
                answer = None
                n_other += 1
                note = ((note + '; ') if note else '') + 'jelölés a PDF-ben: "%s"' % m
            out.append(record(statement, answer, file, len(out) + 1, label, note=note))
        else:
            buf.append(line)
    if join_lines(buf):
        print('  figyelem: válasz nélküli maradék szöveg: %r' % join_lines(buf))
    return out, n_ih, n_other


def extract_feher(path, file):
    lines = pdf_lines(path)
    out, total, i = [], 0, 0
    while i < len(lines):
        if lines[i].strip() == 'Kérdés:':
            total += 1
            j = i + 1
            q_lines = []
            while j < len(lines) and lines[j].strip() != 'Helyes válasz(ok):':
                q_lines.append(lines[j])
                j += 1
            j += 1
            answers = []
            while j < len(lines) and lines[j].strip() != 'Magyarázat:':
                s = lines[j].strip()
                if s and s != '•':
                    answers.append(s)
                j += 1
            j += 1
            e_lines = []
            while j < len(lines) and lines[j].strip():
                e_lines.append(lines[j])
                j += 1
            if answers in (['Igaz'], ['Hamis']):
                out.append(record(fix_text(join_lines(q_lines)), answers[0] == 'Igaz', file,
                                  len(out) + 1, FEHER_LABEL,
                                  explanation=fix_text(join_lines(e_lines))))
            i = j
        else:
            i += 1
    return out, total


def main():
    if len(sys.argv) != 3:
        sys.exit('használat: extract_pdfs.py <korabbi_zhk mappa> <kimenet.json>')
    root, out_path = sys.argv[1], sys.argv[2]
    records = []
    for file, label in IH_FILES:
        recs, n_ih, n_other = extract_ih(os.path.join(root, file), file, label)
        print('%s: %d állítás (%d I/H válasszal, %d egyéb jelöléssel)' % (file, len(recs), n_ih, n_other))
        records += recs
    recs, total = extract_feher(os.path.join(root, FEHER_FILE), FEHER_FILE)
    print('%s: %d igaz-hamis blokk (%d blokkból)' % (FEHER_FILE, len(recs), total))
    records += recs

    leftovers = sorted({t for r in records for f in ('statement', 'explanation', 'note')
                        for t in LEFTOVER_RE.findall(r[f] or '')})
    print('maradék ligatúra-tokenek: %s' % (', '.join(leftovers) if leftovers else 'nincs'))

    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print('%d rekord -> %s' % (len(records), out_path))


if __name__ == '__main__':
    main()
