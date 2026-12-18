"""Compare both browser scorers on lab gaze or a motion-only proxy. No fitting."""
from pathlib import Path
import json
import subprocess
import sys
import numpy as np

sys.path.insert(0, 'tools')
from references import read, CLIPS


def lab():
    # Convert the six frozen, unsmoothed lab heatmaps to the browser format.
    folder = Path('work/lab-comparison')
    folder.mkdir(exist_ok=True)
    for key in CLIPS:
        raw = np.load(f'work/unisal/{key}.npy', mmap_mode='r')
        grids = raw.reshape(180, 45, 8, 80, 8).sum((2, 4))
        pad = np.pad(grids, ((1, 1), (0, 0), (0, 0)), mode='edge')
        maps = (pad[:-2] + 2 * grids + pad[2:]) / 4
        assert np.allclose(maps.sum((1, 2)), 1)
        maps.astype('<f4').tofile(folder / (key + '.f32'))
    viewers = read('work/gaze.zip')
    trials = [(key, points) for group in viewers.values() for key, points in group.items()]
    assert len(trials) == 281
    print('Six different clips, lab recordings from', len(viewers), 'viewers')
    return folder, CLIPS, trials, [len(group) for group in viewers.values()]


def motion(ffmpeg):
    # Center of frame-to-frame brightness changes. No UNISAL values or gaze used.
    folder = Path('web/twenty')
    keys = sorted(json.loads(Path('tools/unisal-20-v1.json').read_text()))
    trials = []
    for key in keys:
        video = folder / (key + '.mp4')
        buf = subprocess.check_output([ffmpeg, '-nostdin', '-v', 'error', '-i', str(video),
                                      '-vf', 'scale=160:90', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'])
        frames = np.frombuffer(buf, np.uint8).reshape(540, 90, 160).astype(float)
        changes = np.abs(np.diff(frames, axis=0, prepend=frames[:1]))
        weights = changes.reshape(180, 3, 90, 160).sum(axis=1)
        axis = [(np.arange(n) + .5) / n for n in (160, 90)]
        path = [[float(w.sum(axis=i) @ a / w.sum()) for i, a in enumerate(axis)]
                if w.sum() else None for w in weights]
        trials.append((key, path))
    print('Same 20 clips, simulated motion paths only. No human accuracy estimate.')
    return folder, keys, trials


def compare(folder, keys, trials, counts=None):
    paths = [[[100 * i, *p] for i, p in enumerate(points) if p] for _, points in trials]
    # The Node process receives the candidate library and queries without labels.
    program = """
    import fs from 'node:fs'
    import {compare} from './web/sync.js'
    import {identify} from './web/heatmap.js'
    import assert from 'node:assert/strict'
    const [folder, keys, paths]=JSON.parse(fs.readFileSync(0,'utf8'))
    const maps=Object.fromEntries(keys.map(k=>[k,new Float32Array(fs.readFileSync(folder+'/'+k+'.f32').buffer)]))
    const result=paths.map(samples=>{
      const {timing,...baseline}=compare(samples,maps)
      assert.deepEqual(baseline,identify(samples,maps))
      return [baseline,timing]
    })
    console.log(JSON.stringify(result))
    """
    payload = json.dumps([str(folder), keys, paths], allow_nan=False)
    pairs = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', program],
                                              input=payload, text=True))
    assert len(pairs) == len(trials)
    hits = []
    for version in (0, 1):
        top1, top3, backwards = [], [], []
        for (truth, _), pair in zip(trials, pairs):
            r = pair[version]
            assert {s['key'] for s in r['ranking']} == set(keys)
            top1.append(r['prediction'] == truth)
            top3.append(bool(r['prediction']) and truth in [s['key'] for s in r['ranking'][:3]])
            backwards.append(r['reversed'] == truth)
        hits.append(np.array(top1))
        print(f'V{version+1}: {sum(top1)}/{len(trials)}, top three {sum(top3)}, reversed {sum(backwards)}')
    print('Gained', int((hits[1] & ~hits[0]).sum()), 'lost', int((hits[0] & ~hits[1]).sum()))
    if counts:
        # Resample whole people, keeping their paired predictions together.
        delta = hits[1].astype(int) - hits[0]
        groups = np.repeat(np.arange(len(counts)), counts)
        by_person = np.bincount(groups, weights=delta)
        indices = np.random.default_rng(42).integers(len(counts), size=(10000, len(counts)))
        changes = 100 * by_person[indices].sum(1) / np.array(counts)[indices].sum(1)
        print('Exploratory change in points', round(100*delta.mean(), 2),
              'viewer bootstrap 95% interval', np.percentile(changes, [2.5, 97.5]).round(2))


if __name__ == '__main__':
    compare(*motion(sys.argv[1]))
    compare(*lab())
