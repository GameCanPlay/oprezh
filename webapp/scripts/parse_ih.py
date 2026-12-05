#!/usr/bin/env python3
"""Parse the 'Opre I-H 2025 indoklásokkal.pdf' into structured true/false items.

Szerkezet a PDF-ben (ismétlődő blokkok):
    <válasz>        -> önálló sor: I | H | I/H | ?
    <állítás>       -> 1+ sor, mondat
    <indoklás>      -> 0+ sor (lehet '-' vagy üres), a következő válaszjelzőig

Heurisztika: egy sor akkor "válaszjelző", ha a tartalma pontosan
I, H, I/H (kis/nagy variációkkal). Minden más szöveg az aktuális blokk
állítás/indoklás része. Az állítás az első szövegblokk a válasz után;
az indoklás a maradék a következő válaszjelzőig.
"""
import json
import re
import sys
import pymupdf

PDF = sys.argv[1]
OUT = sys.argv[2]

doc = pymupdf.open(PDF)
lines = []
for page in doc:
    for raw in page.get_text().splitlines():
        s = raw.strip()
        if not s:
            continue
        if s.startswith('--- oldal'):
            continue
        lines.append(s)

ANSWER_RE = re.compile(r'^(I|H|I/H)$', re.IGNORECASE)

def is_answer(line):
    return bool(ANSWER_RE.match(line.strip()))

# Skip preamble lines before the first answer marker.
start = 0
for i, l in enumerate(lines):
    if is_answer(l):
        start = i
        break
lines = lines[start:]

# Collect blocks: each starts at an answer marker.
blocks = []
cur = None
for l in lines:
    if is_answer(l):
        if cur:
            blocks.append(cur)
        cur = {'answer_raw': l.strip().upper(), 'body': []}
    else:
        if cur is not None:
            cur['body'].append(l)
if cur:
    blocks.append(cur)

def looks_like_statement_end(text):
    # Egy állítás jellemzően '.', '?' vagy ':'-re végződik.
    return text.rstrip().endswith(('.', '?', ':'))

items = []
for b in blocks:
    body = b['body']
    if not body:
        continue
    # Az állítás az első olyan szakasz, amely mondatvégződésig tart.
    stmt_lines = []
    reason_lines = []
    done_stmt = False
    for ln in body:
        if not done_stmt:
            stmt_lines.append(ln)
            if looks_like_statement_end(ln):
                done_stmt = True
        else:
            reason_lines.append(ln)
    statement = ' '.join(stmt_lines).strip()
    reason = ' '.join(reason_lines).strip()
    # tisztítás: a '-' csak placeholder indoklás
    if reason in ('-', '–', '^', ''):
        reason = reason_lines and reason or ''
    ans = b['answer_raw']
    # I/H (kétesélyes) tételeket kihagyjuk a bankból (nem egyértelmű)
    if ans not in ('I', 'H'):
        continue
    if len(statement) < 10:
        continue
    items.append({
        'statement': statement,
        'answer': True if ans == 'I' else False,
        'explanation': reason,
    })

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(items, f, ensure_ascii=False, indent=2)

print(f'Parsed {len(items)} items -> {OUT}')
# minta
for it in items[:3]:
    print('---')
    print('A:', 'IGAZ' if it['answer'] else 'HAMIS')
    print('S:', it['statement'][:80])
    print('E:', it['explanation'][:60])
