import assert from 'node:assert/strict'
import {targets,refineTargets,checkTake,refineHeight} from '../web/take-check.js'
const cal={delayMs:170,vertical:{gain:1,cross:0}}
const reads=(dots,bias)=>dots.map(([x,y],i)=>Array.from({length:6},(_,j)=>[220+100*j,x,y+bias[i]]))
const down=[.113,.12,.13,.154,.18,.24]
const training=reads(refineTargets,down)
const independent=reads(targets,down)
assert.ok(refineTargets.every(([u,v])=>targets.every(([x,y])=>x!==u || y!==v)))
const failed=checkTake(independent,cal,[0,-.016])
assert.equal(failed.pass,false)
const shift=refineHeight(training,cal,[0,-.016])
assert.ok(Math.abs(shift-.158)<1e-8)
assert.ok(checkTake(independent,cal,[0,-.016+shift]).pass)
assert.equal(refineHeight(reads(refineTargets,[0,0,0,0,.2,.2]),cal,[0,0]),0)
assert.equal(refineHeight(reads(refineTargets,[-.1,.1,-.1,.1,-.1,.1]),cal,[0,0]),0)
assert.equal(refineHeight(training.map((a,i)=>i?a:[]),cal,[0,0]),0)
assert.equal(refineHeight(reads(refineTargets,Array(6).fill(.21)),cal,[0,0]),.16)
assert.equal(checkTake(reads(targets,[.14,.14,.14,.14,.14,.42]),cal,[0,.14]).pass,false)
console.log('PASS separate refinement holds, bad centering, missing and inconsistent data, unchanged worst-dot gate')
