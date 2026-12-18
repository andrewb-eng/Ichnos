"""Stress test the frozen V4 rules on other recordings with simulated calibration."""
import json
import math
import random
import subprocess
import sys
from statistics import median

sys.path.insert(0, 'tools')
from references import CLIPS, read

trials=[(k,p) for group in read('work/gaze.zip').values() for k,p in group.items()]
assert len(trials)==281
dots=[(.27,.29),(.73,.29),(.73,.71),(.27,.71),(.5,.5)]
program="""
import fs from 'node:fs'
import {target,prepareAdaptive,measureLag} from './web/adaptive.js'
import {shiftedRank,shiftLimit,prepareShift} from './tests/shift.mjs'
import {fitVertical,prepareVertical,scoreFour} from './web/vertical.js'
const [keys,paths,checks,error,noise,scale,cross]=JSON.parse(fs.readFileSync(0))
const load=ext=>Object.fromEntries(keys.map(k=>[k,new Float32Array(fs.readFileSync('work/lab-comparison/'+k+ext).buffer)]))
const moving=noise.map(([a,b],i)=>{
  const ms=i*1000/30,[x,y]=target(ms-100)
  return [ms,x+a,.5+scale*(y-.5)+cross*(x-.5)+b]
})
const {delayMs}=measureLag(moving)
const fit=fitVertical(moving,checks,delayMs)
const maps=load('.f32')
const model=prepareVertical(prepareAdaptive(maps,load('.motion'),error),fit)
const limit=shiftLimit(fit.after,error)
const shifted=prepareShift(model,limit)
const predictions=paths.map(samples=>{
  const {adaptive,vertical}=scoreFour(samples,maps,model,delayMs)
  const alternative=shiftedRank(samples,shifted,delayMs)
  return [adaptive.prediction,vertical.prediction,alternative.prediction,vertical.reversed]
})
console.log(JSON.stringify({fit,delayMs,limit,predictions}))
"""
for scale,cross in [(1,0),(.8,.12),(1.2,-.12)]:
    rng=random.Random(42)
    def measure(x,y,jitter):
        return x+rng.gauss(0,jitter),.5+scale*(y-.5)+cross*(x-.5)+rng.gauss(0,jitter)*16/9
    paths=[]
    for _,trace in trials:
        a=rng.uniform(0,2*math.pi)
        samples=[]
        for i,p in enumerate(trace[:-1]):
            if p:
                x,y=measure(*p,.02)
                samples.append([i*100+100,x+.03*math.cos(a),y+.03*math.sin(a)*16/9])
        paths.append(samples)
    # One shared simulated calibration for each scenario. Fixed dots use less
    # noise than single frames because each reading is a fixation median.
    checks=[[*measure(x,y,.01),y] for x,y in dots]
    error=median(math.hypot(u-x,(v-y)*9/16) for (u,v,_),(x,y) in zip(checks,dots))
    noise=[[rng.gauss(0,.02),rng.gauss(0,.02)*16/9] for _ in range(270)]
    payload=json.dumps([CLIPS,paths,checks,error,noise,scale,cross],allow_nan=False)
    result=json.loads(subprocess.check_output(['node','--input-type=module','-e',program],input=payload,text=True))
    counts=[sum(k==guess for (k,_),guess in zip(trials,column,strict=True)) for column in zip(*result['predictions'])]
    print('Simulated Y scale',scale,'cross',cross,'adjusted',result['fit']['applied'],'limit',round(result['limit'],4),'V3, V4, V4 with shift, reversed V4',counts)
