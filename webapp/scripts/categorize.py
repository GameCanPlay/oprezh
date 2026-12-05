#!/usr/bin/env python3
"""A kinyert I/H tételekhez témakör-címkét rendel kulcsszavak alapján,
majd a webapp data mappájába ír egy JSON bankot."""
import json, sys, re

src = sys.argv[1]
out = sys.argv[2]
items = json.load(open(src, encoding='utf-8'))

# témakörök + kulcsszavak (kisbetűs illesztés)
TOPICS = [
    ('utemezes', 'Ütemezés', ['ütemez', 'fcfs', 'round-robin', 'round robin', 'körforgó', 'sjf', 'srtf',
                               'löketid', 'várakozási idő', 'körülfordul', 'konvoj', 'prioritás', 'kiéhez',
                               'preemptív', 'kooperatív', 'gantt', 'időszelet', 'válaszidő']),
    ('memoria', 'Memóriakezelés', ['lap', 'keret', 'laptábla', 'kerettábla', 'cserehely', 'swap', 'lapcsere',
                                   'laphiba', 'copy-on-write', 'cow', 'mmu', 'virtuális memória', 'lapoz',
                                   'bélády', 'malloc', 'címleképez', 'fill-on-demand', 'lru', 'fifo lapcsere',
                                   'page', 'vergőd', 'thrash', 'fagyaszt', 'laplopó']),
    ('szinkronizacio', 'Szinkronizáció', ['szemafor', 'mutex', 'holtpont', 'deadlock', 'kölcsönös kizárás',
                                          'kritikus szakasz', 'spinlock', 'zárol', 'versenyhelyzet', 'race',
                                          'tsl', 'cas', 'test-and-set', 'strucc', 'p(s)', 'v(s)', 'prioritásinverzió']),
    ('kommunikacio', 'Kommunikáció', ['pram', 'üzenet', 'socket', 'pipe', 'csővezeték', 'rpc', 'jelzés', 'signal',
                                      'osztott memória', 'ipc', 'postaláda', 'message', 'kliens-szerver',
                                      'távoli eljárás', 'broadcast', 'multicast']),
    ('fajlrendszer', 'Fájl- és tárolórendszerek', ['fájl', 'fájlrendszer', 'inode', 'raid', 'lvm', 'blokk',
                                                   'könyvtár', 'ntfs', 'fat32', 'ext', 'szuperblokk', 'vfs',
                                                   'napló', 'journal', 'diszk', 'hdd', 'ssd', 'mentés',
                                                   'jogosultság', 'link', 'mount', 'csatol', 'nas', 'san', 'ceph',
                                                   'blokkgyorsítótár', 'partíció', 'kötet']),
    ('feladatkezeles', 'Feladatkezelés', ['folyamat', 'szál', 'taszk', 'fork', 'exec', 'kontextusvált', 'pid',
                                          'állapot', 'életciklus', 'futásra kész', 'verem', 'wait', 'családfa',
                                          'absztrakt virtuális gép', 'i/o-intenzív', 'cpu-intenzív', 'memória-intenzív']),
    ('felepites', 'Felépítés és alapműködés', ['kernel', 'rendszerhívás', 'megszakítás', 'monolitikus', 'mikrokernel',
                                               'védett mód', 'felhasználói mód', 'virtualizáció', 'hypervisor', 'vmm',
                                               'bare metal', 'hosted', 'beágyazott', 'valósidejű', 'runlevel',
                                               'futási szint', 'boot', 'driver', 'moduláris']),
    ('ui', 'Felhasználói felületek', ['wayland', 'felhasználói felület', 'parancssor', 'shell', 'gui',
                                      'ablakkezelő', 'kijelzőszerver', 'x11']),
    ('bevezetes', 'Bevezetés', ['unix', 'linux', 'windows', 'freebsd', 'freertos', 'operációs rendszer',
                                'saas', 'időosztásos', 'kötegelt', 'multiprogramoz', 'os']),
]

def categorize(text):
    low = text.lower()
    best = None
    best_score = 0
    for key, label, kws in TOPICS:
        score = sum(1 for kw in kws if kw in low)
        if score > best_score:
            best_score = score
            best = (key, label)
    if best is None:
        return ('egyeb', 'Egyéb')
    return best

out_items = []
for i, it in enumerate(items):
    key, label = categorize(it['statement'])
    out_items.append({
        'id': f'ih-{i+1:03d}',
        'type': 'truefalse',
        'topic': key,
        'topicLabel': label,
        'statement': it['statement'],
        'answer': it['answer'],
        'explanation': it['explanation'],
        'source': 'Opre I-H 2025 (indoklásokkal)',
    })

# statisztika
from collections import Counter
c = Counter(x['topicLabel'] for x in out_items)
print('Témakör-eloszlás:')
for k, v in c.most_common():
    print(f'  {v:>3}  {k}')

json.dump(out_items, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print(f'\n{len(out_items)} tétel -> {out}')
