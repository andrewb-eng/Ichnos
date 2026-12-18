"""Test on Dorr et al. (2010) gaze.zip, downloaded from https://www.inb.uni-luebeck.de/index.php?id=515
Source: Dorr, Martinetz, Gegenfurtner & Barth, Journal of Vision 10(10), 2010.
Input: gaze.zip, SHA256 4b381955c213fc17353467b76ea546d2945b5f64d34d17be217ac93097b15958
Use Python 3.8+ with the path to gaze.zip as the first argument, or run from this workspace.
This is a test with lab gaze data. No webcam or video input is accessed.
The 6-clip subset is exploratory. We inspected the full 18-clip results first.
Only the reference viewers determine which clips qualify in each split.
Repeated splits overlap and do not count as additional independent observations.
"""
from collections import defaultdict, Counter
from itertools import combinations
from pathlib import Path
import math
import random
import sys
import zipfile

def read_trace(data):
    buckets = [[] for i in range(180)]
    for row in data.splitlines():
        if not row[:1].isdigit():
            continue
        t, x, y, tracked = map(float, row.split())
        if t < 18000000 and tracked and 0 <= x < 1280 and 0 <= y < 720:
            buckets[int(t // 100000)].append((x, y))
    return [mean_xy(b) for b in buckets]

def mean_xy(points):
    if points:
        return tuple(sum(axis)/len(points) for axis in zip(*points))

def template(rows):
    return [mean_xy([p for p in ps if p]) for ps in zip(*rows)]

def correlation(query, ref):
    # Joint correlation after removing constant x and y offsets, over observed time bins.
    n = sx = sy = tx = ty = ss = tt = st = 0
    for a, b in zip(query, ref):
        if a and b:
            x, y = a
            u, v = b
            n += 1
            sx += x
            sy += y
            tx += u
            ty += v
            ss += x*x + y*y
            tt += u*u + v*v
            st += x*u + y*v
    if n < 10:
        return -2
    product = (ss - (sx*sx+sy*sy)/n) * (tt - (tx*tx+ty*ty)/n)
    return (st - (sx*tx+sy*ty)/n) / math.sqrt(product) if product > 0 else -2

def score(refs, queries, seconds=18, reverse=False):
    hits = Counter()
    trials = Counter()
    for clip, trace in queries:
        assert clip in refs
        q = trace[:seconds*10]
        if reverse:
            q = q[::-1]
        values = {name: correlation(q, ref) for name, ref in refs.items()}
        trials[clip] += 1
        if values[clip] > -2 and values[clip] > max(v for c, v in values.items() if c != clip):
            hits[clip] += 1
    correct, total = sum(hits.values()), sum(trials.values())
    print(f'{seconds}s {correct}/{total} ({correct/total:.1%}), {len(refs)} candidates, chance {1/len(refs):.1%}')
    return {c: (hits[c], trials[c]) for c in sorted(trials)}

viewers = defaultdict(dict)
source = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1] / 'work/gaze.zip'
with zipfile.ZipFile(source) as z:
    for path in sorted(z.namelist()):
        if not path.endswith('.coord'):
            continue
        folder, name = path[:-6].split('/',1)
        if folder == 'natural_movies_gaze':
            person, movie = name.split('_',1)
            viewers[person][movie] = read_trace(z.read(path))
clips = sorted(set().union(*viewers.values()))
complete = sorted(p for p,v in viewers.items() if len(v)==len(clips))

def agreement(clip, train):
    return sum(correlation(viewers[a][clip], viewers[b][clip])
               for a, b in combinations(train, 2)) / math.comb(len(train), 2)

def horizontal(t):
    return [(p[0], 0) if p else None for p in t]

def evaluate(seed):
    people = complete.copy()
    random.Random(seed).shuffle(people)
    train = people[:10]
    test = sorted(set(viewers) - set(train))
    assert not set(train).intersection(test)
    refs = {c: template([viewers[p][c] for p in train]) for c in clips}
    selected = sorted(clips, key=lambda c: agreement(c, train), reverse=True)[:6]
    shortlist = {c: refs[c] for c in selected}
    queries = [(c,t) for p in test for c,t in viewers[p].items()]
    subset = [(c,t) for c,t in queries if c in selected]
    if seed == 42:
        print('Viewers', len(viewers), 'reference pool', len(train), 'test', len(test))
        print('All clips')
        for seconds in (5,10,18):
            score(refs,queries,seconds)
        print('Time-reversed queries')
        score(refs,queries,reverse=True)
        print('Selected by reference viewer agreement',selected)
        print('Test viewers with selected clips',len({p for p in test if set(viewers[p]) & set(selected)}))
        print('Time-reversed queries')
        score(shortlist,subset,reverse=True)
        print('Horizontal only')
        score({c:horizontal(t) for c,t in shortlist.items()},[(c,horizontal(t)) for c,t in subset])
        print('Selected clips, both axes')
    else:
        print('Alternative reference group, seed',seed)
    details = score(shortlist,subset)
    if seed == 42:
        print(details)

evaluate(42)
for seed in range(10):
    evaluate(seed)
