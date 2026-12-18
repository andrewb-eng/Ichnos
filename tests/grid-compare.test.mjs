import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze,goal} from '../web/tracking-tests.js'
import {compareGrids} from '../web/grid-compare.js'

// Synthetic inputs only. Exercise the same timing and smoothing as the recording tests.
function pass({dx=0,dy=0,scale=1,jitter=0,missing=[],delayMs=0}={}){
  const samples=[]
  for(let i=0;i<180;i++){
    if(missing.includes(Math.floor(i/20)))continue
    const t=i*100+50
    const [x,y]=goal('grid',t)
    const wiggle=(i+1)%4<2?jitter:-jitter
    if(t+delayMs<18000)samples.push([t+delayMs,.5+scale*(x-.5)+dx+wiggle,.5+scale*(y-.5)+dy])
  }
  return analyze('grid',samples,{delayMs,vertical:{gain:1,cross:0}})
}
const near=(a,b)=>assert(Math.abs(a-b)<1e-9)
test('accurate or tiny repeatable errors do not trigger an alarm',()=>{
  const clean=compareGrids(pass(),pass())
  assert.equal(clean.kind,'steady')
  assert.equal(clean.paired,9)
  near(clean.gap,0)
  near(clean.scatter,0)
  assert.equal(compareGrids(pass({dy:.01}),pass({dy:.01})).kind,'steady')
})
test('same-sized misses with steady offset, within-dot jitter or opposite shifts',()=>{
  const a=pass({dx:.04}),b=pass({dx:-.04}),c=pass({jitter:.08})
  near(a.error,c.error)
  near(a.error,b.error)
  const repeated=compareGrids(a,a),noisy=compareGrids(c,c),shift=compareGrids(a,b)
  assert.equal(repeated.kind,'repeatable')
  assert.equal(noisy.kind,'scatter')
  assert.equal(shift.kind,'shift')
  near(repeated.firstError,.04)
  near(repeated.gap,0)
  near(repeated.scatter,0)
  near(noisy.scatter,.04)
  near(noisy.gap,0)
  near(shift.gap,.08)
  near(shift.scatter,0)
})
test('inward error repeats even when opposite sides cancel in overall bias',()=>{
  const a=pass({scale:.85,delayMs:300}),b=pass({scale:.86,delayMs:300})
  assert.equal(compareGrids(a,b).kind,'repeatable')
})
test('vertical distances expressed in video widths, matched positions only',()=>{
  const a=pass({dy:.08,missing:[0,1]}),b=pass({dy:.12,missing:[1,2]})
  const r=compareGrids(a,b)
  assert.equal(r.paired,6)
  near(r.firstError,.08*9/16)
  near(r.secondError,.12*9/16)
  near(r.gap,.04*9/16)
})
test('too few common targets or a lost pass gives no verdict',()=>{
  const a=pass({missing:[0,1]}),b=pass({missing:[2,3]})
  assert.equal(compareGrids(a,b).kind,'insufficient')
  assert.equal(compareGrids(a,b).paired,5)
  assert.equal(compareGrids(a,analyze('grid',[],{delayMs:0,vertical:{gain:1,cross:0}})).kind,'insufficient')
})
test('comparable repeatable and unstable signals stay mixed',()=>{
  assert.equal(compareGrids(pass({dx:.06,jitter:.08}),pass({dx:.06,jitter:.08})).kind,'mixed')
  assert.equal(compareGrids(pass({dx:.04,jitter:.08}),pass({dx:.04,jitter:.08})).kind,'mixed')
})
