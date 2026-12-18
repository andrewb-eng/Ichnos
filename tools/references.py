"""Build gaze references from the natural scenes in Dorr et al. (2010), University of Lübeck.
Use the original gaze.zip as the first argument. No additional Python packages are required.
"""
from collections import defaultdict
from pathlib import Path
from statistics import mean, median
import json
import sys
import zipfile

CLIPS = ['street', 'bumblebee', 'holsten_gate', 'doves', 'ducks_children', 'puppies']

def read(source):
    viewers = defaultdict(dict)
    with zipfile.ZipFile(source) as z:
        for path in sorted(z.namelist()):
            if not path.startswith('natural_movies_gaze/') or not path.endswith('.coord'):
                continue
            person, movie = Path(path).stem.split('_',1)
            if movie not in CLIPS:
                continue
            buckets = [[] for _ in range(180)]
            for line in z.read(path).splitlines():
                if not line[:1].isdigit():
                    continue
                t, x, y, tracked = map(float,line.split())
                if 0 <= t < 18e6 and tracked and 0 <= x < 1280 and 0 <= y < 720:
                    buckets[int(t//100000)].append((x/1280,y/720))
            viewers[person][movie] = [[mean(axis) for axis in zip(*b)] if b else None for b in buckets]
    return viewers

def build(group):
    refs = {}
    for clip in CLIPS:
        traces = [v[clip] for v in group if clip in v]
        refs[clip] = [[round((median(axis) + mean(axis)) / 2, 5)
                       for axis in zip(*(p for p in points if p))] for points in zip(*traces)]
        assert len(refs[clip]) == 180 and all(len(p) == 2 for p in refs[clip])
    return refs

if __name__=='__main__':
    viewers = read(sys.argv[1])
    refs = build(viewers.values())
    output = Path(__file__).resolve().parents[1]/'web/library.js'
    output.write_text('export const library = ' + json.dumps(refs,separators=(',',':')) + '\n')
    print({c:sum(c in v for v in viewers.values()) for c in CLIPS})
