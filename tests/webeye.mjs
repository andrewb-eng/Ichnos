import assert from 'node:assert/strict'
import {goal,analyze} from '../web/tracking-tests.js'
import {compareTrackers} from '../web/webeye.js'

const cal={delayMs:200,vertical:{gain:1,cross:0}}
const rows=Array.from({length:180},(_,i)=>{
  const t=100*i+50
  const [x,y]=goal('grid',t)
  return [t+cal.delayMs,[x+.10,y],[x,y-.08]]
})
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8)
const result=compareTrackers(rows,cal)
assert.equal(result.shared,108)
assert.equal(result.best,'WebEyeTrack')
close(result.ours.error,.10)
close(result.web.error,.045)
close(result.web.bias[1],-.08)
assert.equal(result.ours.error,analyze('grid',rows.map(([ms,p])=>[ms,...p]),cal).error)
assert.equal(result.dots.length,9)
const check={excluded:3,axes:1}
const experiment=compareTrackers(rows.map(([t,a,b])=>[t,a,b,goal('grid',t-200)]),cal,check)
assert.equal(experiment.best,result.best)
close(experiment.check.error,0)
close(experiment.web.scatter,0)
assert.equal(compareTrackers(rows,cal,check).check,undefined)
assert.equal(compareTrackers(rows.map(([t,a,b])=>[t,b,a]),cal).best,'Ichnos')
assert.equal(compareTrackers(rows.map(([t,a])=>[t,a,a]),cal).best,'Tie')
assert.equal(compareTrackers(rows.map(([t,a])=>[t,a,[a[0]+.00001,a[1]]]),cal).best,'Tie')
const asymmetric=rows.flatMap(([t,a,b])=>[[t,a,b],[t+1,[.01,.01],null],[t+2,null,[.98,.98]]])
const matched=compareTrackers(asymmetric,cal)
close(matched.web.error,result.web.error)
close(matched.ours.error,result.ours.error)
// Both have full coverage, but never at the same instant. Do not pair by bin alone.
const split=compareTrackers(rows.flatMap(([t,a,b])=>[[t,a,null],[t+1,null,b]]),cal)
assert.deepEqual(split.coverage,[108,108])
assert.equal(split.shared,0)
assert.equal(split.best,undefined)
const thin=compareTrackers(rows.map(([t,a,b],i)=>[t,a,i>=12?b:null]),cal)
assert.equal(thin.shared,103)
assert.ok(thin.best)
const missing=compareTrackers(rows.map(([t,a,b],i)=>[t,a,i>=14?b:null]),cal)
assert.equal(missing.shared,101)
assert.equal(missing.best,undefined)
assert.equal(compareTrackers([],cal).best,undefined)
assert.equal(compareTrackers([[830,[.5,.5],[NaN,.5]]],cal).shared,0)
const shifted=compareTrackers(rows,{...cal,vertical:{gain:1.2,cross:.1}})
close(shifted.web.error,result.web.error)
assert.ok(shifted.ours.error>result.ours.error)
// A vertical correction learned on the damaged fit must not distort a repaired one.
const repaired=compareTrackers(rows.map(([t,a,b])=>[t,a,b,goal('grid',t-200)]),
  {...cal,vertical:{gain:1.2,cross:.1}},check)
close(repaired.ours.error,shifted.ours.error)
close(repaired.web.error,shifted.web.error)
close(repaired.check.error,0)
console.log('PASS matched frames before smoothing, 108 intervals, delay, bias, vertical correction, ties, low coverage and missing signals')
