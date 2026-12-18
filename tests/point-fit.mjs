import assert from 'node:assert/strict'
import {calibrate} from '../web/tracker.js'
import {pointFit} from '../web/point-fit.js'
import {goal} from '../web/tracking-tests.js'

const dots=[[.5,.5],[.1,.15],[.5,.15],[.9,.15],[.9,.5],[.9,.85],[.5,.85],[.1,.85],[.1,.5]]
// A local vertical compression confined to the upper right.
const read=([x,y])=>[.22*(.5-x),.1*(y-.5+.16*Math.min(Math.max(0,(x-.5)/.4),Math.max(0,(.5-y)/.35)))]
const rows=dots.map(p=>[...read(p),...p])
const affine=calibrate(rows)
const distance=(a,b)=>Math.hypot(a[0]-b[0],(a[1]-b[1])*9/16)
const test=goal('grid',16900)
assert.ok(distance(affine(read(test)),test)>.03)
const project=pointFit(rows,affine)
for(const p of dots) assert.ok(distance(project(read(p)),p)<1e-9)
for(let i=0;i<9;i++){
  const p=goal('grid',i*2000)
  assert.ok(distance(project(read(p)),p)<1e-9)
}
const reversed=rows.slice()
reversed[3]=[...rows[7].slice(0,2),...dots[3]]
assert.equal(pointFit(reversed,calibrate(reversed)),null)
assert.ok(project(read([1.1,.5]))[0]>1)
console.log('PASS all nine fit medians, separate grid targets, folded fit rejection, no offscreen snapping')
