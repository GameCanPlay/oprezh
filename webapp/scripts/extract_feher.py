"""A FEHER-féle kidolgozás (FEHER-Tesztfeladat_nem_szamolosai(2020-2024).pdf) összes blokkjának kinyerése.

Az extract_pdfs.py csak az igaz-hamis blokkokat veszi át (pdf_occurrences.json); ez a szkript mind
a 76 blokkot kiírja a feladatsor-gyakorló bankjához (build_feladatsor.py), ugyanazzal a bejárással:
'Kérdés:' sor -> kérdéssorok 'Helyes válasz(ok):'-ig -> válaszsorok (üres és '•' kihagyva)
'Magyarázat:'-ig -> magyarázat az első üres sorig.

Kimenet: [{n (1-től, PDF-sorrend), question, answers, explanation, trueFalse}, ...]

Futtatás (pymupdf kell):
  python3 -m venv /tmp/v && /tmp/v/bin/pip install -q pymupdf && \
    /tmp/v/bin/python scripts/extract_feher.py ../anyagok/korabbi_zhk scripts/sources/feher_blocks.json
"""
import json
import os
import sys

sys.dont_write_bytecode = True  # ne maradjon __pycache__ a scripts/ alatt
from extract_pdfs import fix_text, join_lines, pdf_lines, FEHER_FILE, FEHER_LABEL


QMARK = '\uE000'


def clean(lines):
    """fix_text a sérült ligatúrákra; a FEHER-PDF '?'-jelei valódi kérdőjelek, ezeket a fix_text
    'tt'-re cserélné ('memóriában?' -> 'memóriábantt'), ezért a javítás idejére kivesszük őket."""
    return fix_text(join_lines(lines).replace('?', QMARK)).replace(QMARK, '?')


def extract_blocks(path):
    lines = pdf_lines(path)
    out, i = [], 0
    while i < len(lines):
        if lines[i].strip() != 'Kérdés:':
            i += 1
            continue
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
        out.append({
            'n': len(out) + 1,
            'question': clean(q_lines),
            'answers': [clean([a]) for a in answers],
            'explanation': clean(e_lines),
            'trueFalse': answers in (['Igaz'], ['Hamis']),
        })
        i = j
    return out


def main():
    if len(sys.argv) != 3:
        sys.exit('használat: extract_feher.py <korabbi_zhk mappa> <kimenet.json>')
    root, out_path = sys.argv[1], sys.argv[2]
    blocks = extract_blocks(os.path.join(root, FEHER_FILE))
    n_tf = sum(1 for b in blocks if b['trueFalse'])
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(blocks, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print('%s: %d blokk, %d igaz-hamis, %d egyéb -> %s' %
          (FEHER_LABEL, len(blocks), n_tf, len(blocks) - n_tf, out_path))


if __name__ == '__main__':
    main()
