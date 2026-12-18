import assert from 'node:assert/strict'
import {maps,motion} from './five-assets.mjs'
import {prepareAdaptive} from '../web/adaptive.js'
import {correctedPoints,prepareVertical} from '../web/vertical.js'
import {prepareFive,scoreFive} from '../web/recenter.js'
import {probability,pixels} from '../web/heatmap.js'
import {traceTake} from '../web/take-trace.js'

const samples=Array.from({length:180},(_,i)=>[100*i+50,.5+.25*Math.sin(i/13),.5+.31*Math.cos(i/29)])
samples.splice(33,6)
for(const medianError of [0,.046]) {
  const cal={delayMs:150,medianError,vertical:{gain:1.11,cross:-.08}}
  const model=prepareFive(prepareVertical(prepareAdaptive(maps,motion,medianError),cal.vertical),medianError)
  const {recentered:decision}=scoreFive(samples,maps,model,cal.delayMs)
  assert.equal(decision.ranking.length,20)
  const points=correctedPoints(samples,model,cal.delayMs)
  const ys=points.filter(Boolean).map(p=>p[1]).sort((a,b)=>a-b)
  const i=Math.floor(ys.length/2)
  const mid=(ys[i]+ys[ys.length-1-i])/2
  const offsets={}
  for(const [key,target] of Object.entries(model.targets))
    offsets[key]=Math.max(-model.limit,Math.min(model.limit,mid-target))
  for(const {key} of [decision.ranking[0],decision.ranking[19]]) {
    const view=traceTake(samples,cal,model,decision,key)
    assert.equal(view.prediction,decision.prediction)
    assert.deepEqual(view.points,points)
    let n=0,sum=0
    for(const [i,p] of points.entries()) {
      for(const k of view.keys) assert.deepEqual(view.paths[k][i],p && [p[0],p[1]-offsets[k]])
      if(!p) {assert.equal(view.steps[i],undefined);continue}
      n++
      sum+=Math.log(probability(model.grids[key],i,p[0],p[1]-offsets[key])*pixels)
      assert.deepEqual(view.steps[i],{n,sum})
    }
    assert.equal(view.valid,n)
  }
  for(const field of ['score','sync','density']) {
    const changed=structuredClone(decision)
    changed.ranking.at(-1)[field]-=.001
    assert.throws(()=>traceTake(samples,cal,model,changed,'es9'),/disagrees/)
  }
  const none=scoreFive([],maps,model,cal.delayMs).recentered
  const view=traceTake([],cal,model,none,'es9')
  assert.equal(view.steps.length,0)
  assert.equal(view.prediction,null)
}
console.log('PASS V5 normal and zero shift, all 20 adjusted paths, gaps, hit, miss, abstention and altered score rejection')
