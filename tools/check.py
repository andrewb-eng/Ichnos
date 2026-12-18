"""Exercise the actual JS matcher on previously unseen lab viewers using Node.js."""
from references import read, build, CLIPS
from pathlib import Path
import json
import sys
import subprocess

viewers = read(sys.argv[1])
folds = []
# Keep each viewer out of the entire reference group for their fold.
people = sorted(viewers)
for i in range(5):
    test = people[i::5]
    refs = build([v for p,v in viewers.items() if p not in test])
    queries = [(clip, trace) for p in test for clip,trace in viewers[p].items()]
    folds.append([refs,queries])
subprocess.run(['node','--input-type=module','-e','''
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {match} from './match.js'
import {library} from './library.js'
const folds = JSON.parse(fs.readFileSync(0, 'utf8'))
const samples = path => path.flatMap((p,i)=>p ? [[i*100,...p]] : [])
assert.equal(match([],library).prediction, null)
assert.equal(match(samples(Array(180).fill([0.5,0.5])),library).prediction,null)
for(const [clip,trace] of Object.entries(library)){
  assert.equal(match(samples(trace),library).prediction,clip)
  assert.equal(match(samples(trace.slice(0,89)),library).prediction,null)
}
let total=0, correct=0, reversed=0
const counts = {}
for(const [refs,queries] of folds) {
  for(const [truth,trace] of queries) {
    const hit = match(samples(trace),refs).prediction===truth
    total++
    correct+=hit
    counts[truth]??=[0,0]
    counts[truth][0]+=hit
    counts[truth][1]++
    reversed+=match(samples(trace.toReversed()),refs).prediction===truth
  }
}
console.log(counts)
console.log({total,correct,reversed})
assert(correct/total>0.6 && reversed/total<0.3)
'''], cwd=Path(__file__).resolve().parents[1]/'web',input=json.dumps(folds),text=True,check=True)
