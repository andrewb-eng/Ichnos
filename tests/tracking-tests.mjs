import assert from 'node:assert/strict'
import {analyze,goal} from '../web/tracking-tests.js'
const cal={vertical:{gain:1,cross:0},delayMs:200}
function samples(test,f) {
  return Array.from({length:180},(_,i)=>{
    const t=i*100+50
    return [t+cal.delayMs,...f(...goal(test,t),t)]
  })
}
const grid=analyze('grid',samples('grid',(x,y)=>[x+.07,y-.08]),cal)
assert.equal(grid.dots.length,9)
assert.equal(grid.valid,108)
// Ending capture at 18 s loses one settled grid interval with 200 ms delay.
const clipped=samples('grid',(x,y)=>[x,y]).filter(([ms])=>ms<18000)
assert.equal(analyze('grid',clipped,cal).valid,107)
assert.ok(Math.abs(grid.error-Math.hypot(.07,.08*9/16))<1e-10)
assert.ok(Math.abs(grid.bias[1]+.08)<1e-10)
const motion=samples('motion',(x,y)=>[x,y])
const timingCal={...cal,delayMs:300}
const delayed=analyze('motion',motion.map(([t,x,y])=>[t+100,x,y]),timingCal)
const ordinary=analyze('motion',motion,cal)
assert.ok(ordinary.timing[0]>.044 && ordinary.timing[0]<.045 && ordinary.timing[1]<.001)
assert.ok(delayed.timing[0]>.05 && delayed.timing[1]<.004)
const early=analyze('motion',motion.map(([t,x,y])=>[t-200,x,y]),timingCal)
assert.ok(early.timing[1]>.05 && early.timing[0]<.004)
const drift=analyze('drift',samples('drift',(x,y,t)=>[x,y+(t>10000?.15:0)]),cal)
assert.ok(Math.abs(drift.change[1]-.15)<1e-10)
for(const test of ['drift','motion','grid']) assert.equal(analyze(test,[],cal).error,undefined)
console.log('PASS nine positions, signed bias, delay helps and hurts, late drift and missing data')
