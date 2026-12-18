"""Independent vectorized check of all 20 JS scores. Uses synthetic coordinates only."""
import hashlib
import json
import subprocess
from pathlib import Path
import numpy as np

folder=Path('web/twenty')
keys=sorted(p.stem for p in folder.glob('*.f32'))
assert len(keys)==20
expected=json.loads(Path('tools/unisal-20-v1.json').read_text())
for key in keys:
    for label, ext in [('video','mp4'),('maps','f32')]:
        assert hashlib.sha256((folder/(key+'.'+ext)).read_bytes()).hexdigest()==expected[key][label]
xy=np.array([[.5+.24*np.cos(t),.44+.17*np.sin(2*t)] for t in np.arange(180)*.1])
samples=[[100*i,*pos] for i,pos in enumerate(xy)]
result=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import fs from 'node:fs'
import {identify,probability} from './web/heatmap.js'
import {compare} from './web/sync.js'
import {films} from './web/films.js'
import assert from 'node:assert/strict'
const {keys,samples} = JSON.parse(fs.readFileSync(0,'utf8'))
assert.deepEqual(keys,Object.keys(films).sort())
const maps=Object.fromEntries(keys.map(k=>[k,new Float32Array(fs.readFileSync('web/twenty/'+k+'.f32').buffer)]))
assert.equal(identify([],maps).prediction,null)
assert.equal(identify(samples.slice(0,89),maps).prediction,null)
assert.equal(identify(samples.slice(0,90),maps).ranking.length,20)
assert.equal(identify(samples.map(([t])=>[t,.5,.5]),maps).prediction,null)
assert.equal(identify(samples,{a:maps.Dr0,b:maps.Dr0}).prediction,null)
assert.equal(probability(maps.Dr0,0,-1,-1),maps.Dr0[0])
assert.equal(probability(maps.Dr0,179,2,2),maps.Dr0.at(-1))
for (const invalid of [[],samples.slice(0,89),samples.map(([t])=>[t,.5,.5])]) {
  assert.deepEqual(compare(invalid,maps).timing,{prediction:null,ranking:[],reversed:null})
}
assert.equal(compare(samples,{a:maps.Dr0,b:maps.Dr0}).timing.prediction,null)
const flat=new Float32Array(maps.Dr0.length).fill(1/3600)
const mixed=compare(samples,{a:flat,b:maps.Dr0})
assert.equal(mixed.timing.ranking.find(r=>r.key==='a').sync,0)
const partial=samples.filter((_,i)=>i%2===0)
assert.equal(compare(partial,maps).timing.ranking.length,20)
const paired=compare(samples,maps)
const {timing,...original}=paired
assert.deepEqual(original,identify(samples,maps))
assert.equal(compare(samples.map(([t,x,y])=>[17900-t,x,y]),maps).timing.prediction,timing.reversed)
console.log(JSON.stringify(paired))
"""],input=json.dumps(dict(keys=keys,samples=samples)).encode()))
padded=np.pad(xy,((1,1),(0,0)),mode='edge')
query=(padded[:-2]+2*padded[1:-1]+padded[2:])/4

def score(maps,points):
    x,y=(points*[80,45]-.5).T
    i,j=x.astype(int),y.astype(int)
    a,b=x-i,y-j
    scores=[]
    for lag in range(-1,2):
        t=np.arange(180)-lag
        keep=(t>=0)&(t<180)
        t=np.clip(t,0,179)
        v=(maps[t,j,i]*(1-a)+maps[t,j,i+1]*a)*(1-b)+(maps[t,j+1,i]*(1-a)+maps[t,j+1,i+1]*a)*b
        scores.append(np.log(v[keep]*3600).mean())
    return max(scores)

def sync(maps,points):
    # Each column interpolates one distinct gaze location against all 180 frames.
    x,y=(points[1:-1]*[80,45]-.5).T
    i,j=x.astype(int),y.astype(int)
    a,b=x-i,y-j
    values=(maps[:,j,i]*(1-a)+maps[:,j,i+1]*a)*(1-b)+(maps[:,j+1,i]*(1-a)+maps[:,j+1,i+1]*a)*b
    t=(np.arange(1,179)+np.arange(180)[:,None])%180
    scores=np.log(values[t,np.arange(178)]).mean(axis=1)
    best=np.maximum.reduce([np.roll(scores,delta) for delta in (-1,0,1)])
    return (best[0]-best.mean())/best.std()

def combined(raw,timing):
    def z(d):
        arr=np.array([d[k] for k in keys])
        return (arr-arr.mean())/arr.std()
    return dict(zip(keys,(z(raw)+z(timing))/2))

forward,reverse,timing,backwards={},{},{},{}
for key in keys:
    arr=np.fromfile(folder/(key+'.f32'),dtype='<f4').reshape(180,45,80)
    assert np.isfinite(arr).all() and (arr>0).all() and np.allclose(arr.sum((1,2)),1)
    forward[key],reverse[key]=score(arr,query),score(arr,query[::-1])
    timing[key],backwards[key]=sync(arr,query),sync(arr,query[::-1])
err=max(abs(row['score']-forward[row['key']]) for row in result['ranking'])
assert err<1e-9
assert result['prediction']==max(forward,key=forward.get)
assert result['reversed']==max(reverse,key=reverse.get)
print('PASS 3600 normalized heatmaps, gaps, ties, flat trace, boundaries, all rankings and reverse. Max score difference',err)
paired=combined(forward,timing)
control=combined(reverse,backwards)
v2=result['timing']
assert len(v2['ranking'])==20
assert v2['prediction']==max(paired,key=paired.get)
assert v2['reversed']==max(control,key=control.get)
err=max(abs(row['score']-paired[row['key']]) for row in v2['ranking'])
assert err<1e-9 and all(abs(row['sync']-timing[row['key']])<1e-9 for row in v2['ranking'])
print('PASS V2 timing, 180 shifts, static map, reverse, gaps, ties and paired scores. Max difference',err)
