"""Development check on the old six clips. No calibration records from the new viewer."""
import json
import math
from pathlib import Path
import random
import subprocess
import sys
import numpy as np

from paired import lab
from motion import extract, motion, residual

image=np.random.default_rng(41).uniform(0,255,(90,160)).astype(np.float32)
assert residual(image,np.roll(image,(2,4),(0,1))).max()==0
black=np.zeros_like(image)
square=black.copy()
square[40:50,50:60]=200
assert motion([black]*5).max()==0
peak=motion([black,black,square,square,square])[2]
assert peak[22,27]>peak[2,2] and 0<peak.sum()<1
print('PASS translation, quiet field and local appearance')

folder,keys,trials,_=lab()
for k in keys:
    field=extract(Path('web/clips')/(k+'.mp4'),sys.argv[1])
    field.tofile(folder/(k+'.motion'))
paths=[[[100*i,*p] for i,p in enumerate(t) if p] for _,t in trials]
rng=random.Random(42)

def disturb(trace):
    a=rng.uniform(0,2*math.pi)
    return [[ms+100,x+.03*math.cos(a)+rng.gauss(0,.02),y+(.03*math.sin(a)+rng.gauss(0,.02))*16/9]
            for ms,x,y in trace if ms+100<18000]

program="""
import fs from 'node:fs'
import {prepareAdaptive,scoreThree} from './web/adaptive.js'
import {compare} from './web/sync.js'
const [keys,clean,noisy]=JSON.parse(fs.readFileSync(0,'utf8'))
const load=ext=>Object.fromEntries(keys.map(k=>[k,new Float32Array(fs.readFileSync('work/lab-comparison/'+k+ext).buffer)]))
const maps=load('.f32'),motion=load('.motion')
const softened=Object.fromEntries(keys.map(k=>[k,maps[k].map(p=>.95*p+.05/3600)]))
const still=Object.fromEntries(keys.map(k=>[k,new Float32Array(maps[k].length)]))
for(const [paths,err,delay] of [[clean,0,0],[noisy,.03,100]]) {
  const model=prepareAdaptive(maps,motion,err)
  const noMotion=prepareAdaptive(maps,still,err)
  console.log(JSON.stringify(paths.map(x=>{
    const r=scoreThree(x,maps,model,delay)
    return [r.prediction,r.timing.prediction,compare(x,softened).timing.prediction,
      scoreThree(x,maps,noMotion,delay).adaptive.prediction,r.adaptive.prediction,r.adaptive.reversed]
  })))
}
"""
payload=json.dumps([keys,paths,[disturb(p) for p in paths]],allow_nan=False)
lines=subprocess.check_output(['node','--input-type=module','-e',program],input=payload,text=True).splitlines()
print('Columns: V1, V2, V2 + 5% uniform, V3 without motion, V3, V3 reversed')
for name,line in zip(['lab','artificial offset, jitter and delay'],lines,strict=True):
    predictions=json.loads(line)
    assert len(predictions)==len(trials)==281
    hits=np.array([[guess==key for guess in row] for row,(key,_) in zip(predictions,trials)])
    print(name,hits.sum(0))
    for key in keys:
        print(key,hits[[k==key for k,_ in trials]].sum(0))
