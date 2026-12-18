import assert from 'node:assert/strict'
import {objectOrder,positions,scoreObjects,settleMs,scoreMs} from '../web/objects.js'

const trials=objectOrder()
assert.equal(trials.length,24)
const calibration={vertical:{gain:1.25,cross:-.15},delayMs:170}
for(const moving of [false,true]) {
  for(const diameter of [.18,.12,.07]) {
    const group=trials.filter(t=>t.moving===moving && t.diameter===diameter)
    assert.deepEqual(group.map(t=>t.actual).sort(),[1,2,3,4])
    assert.deepEqual(group.map(t=>t.slots[t.actual-1]).sort(),[0,1,2,3])
  }
}
for(const [i,trial] of trials.entries()) {
  assert.equal(trial.moving,i>=12)
  const samples=[]
  const wrong=[]
  const end=settleMs+scoreMs(trial.moving)
  for(let t=10;t<end+350;t+=20) {
    const field=positions(trial,t)
    for(const [k,[x,y]] of field.entries()) {
      assert.ok(Math.min(x,1-x,y*9/16,(1-y)*9/16)>=trial.diameter/2)
      for(const [a,b] of field.slice(k+1)) assert.ok(Math.hypot(x-a,(y-b)*9/16)>trial.diameter)
    }
    const reading=([x,y])=>[t+170,x,.5+.8*(y-.5)+.12*(x-.5)]
    samples.push(reading(field[trial.actual-1]))
    wrong.push(reading(field[trial.actual%4]))
  }
  assert.equal(JSON.stringify(positions(trial,0))===JSON.stringify(positions(trial,900)),!trial.moving)
  const scored=scoreObjects(samples,calibration,trial)
  assert.ok(scored.hit && scored.meanDistance<.001)
  assert.equal(scored.bins,scored.onTarget)
  const miss=scoreObjects(wrong,calibration,trial)
  assert.equal(miss.prediction,trial.actual%4+1)
  assert.equal(miss.wrong,miss.bins)
  assert.equal(miss.hit,false)
  // Changing only the instructed number must never change the prediction.
  assert.equal(scoreObjects(wrong,calibration,{...trial,actual:miss.prediction}).prediction,miss.prediction)
}
console.log('PASS 24 balanced trials, geometry, delay, vertical fit, correct and incorrect targets')
const trial=trials[0]
const cal={vertical:{gain:1,cross:0},delayMs:0}
const fixed=positions(trial,0)[trial.actual-1]
const readings=(n,point)=>Array.from({length:n},(_,i)=>[settleMs+i*100+50,...point])
const score=s=>scoreObjects(s,cal,trial)
assert.equal(score([]).meanDistance,null)
assert.equal(score([]).coverage,0)
assert.equal(score(readings(20,[.5,.5])).outside,20)
assert.equal(score(readings(20,[.5,.5])).prediction,null)
assert.equal(score(readings(10,fixed)).prediction,null)
assert.equal(score(readings(11,fixed)).prediction,trial.actual)
assert.equal(score(readings(20,[fixed[0],fixed[1]+trial.diameter*.8])).onTarget,20)
assert.equal(score(readings(20,[fixed[0],fixed[1]+trial.diameter])).onTarget,0)
assert.equal(score(readings(20,fixed).map(([t,...p])=>[t-2000,...p])).prediction,null)
console.log('PASS missing data, outside, majority, 16:9 bounds and acquisition window')
