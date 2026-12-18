import assert from 'node:assert/strict'
import {targets,checkTake} from '../web/take-check.js'
const cal={delayMs:180,vertical:{gain:1,cross:0}}
function read(point,calibration=cal,offset=[0,0]) {
  const dots=targets.map(([x,y],i)=>Array.from({length:6},(_,j)=>
    [calibration.delayMs+j*100+50,...point(x,y,i,j)]))
  return checkTake(dots,calibration,offset)
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10)
const exact=read((x,y)=>[x+.04,y-.12],cal,[.04,-.12])
assert.equal(exact.pass,true)
assert.equal(exact.valid,36)
close(exact.error,0)
close(exact.before,Math.hypot(.04,.12*9/16))
const bad=read((x,y)=>[x-.02,y+.14])
assert.equal(bad.pass,false)
close(bad.x,-.02)
close(bad.y,.14)
close(bad.error,Math.hypot(.02,.14*9/16))
const corner=read((x,y,i)=>[x+(i===2?.13:0),y])
close(corner.error,0)
assert.equal(corner.pass,false)
assert.equal(read((x,y,i,j)=>i===0 && j<2?[NaN,y]:[x,y]).pass,false)
assert.equal(read((x,y,i,j)=>j===0?[x,NaN]:[x,y]).pass,true)
assert.equal(read(()=>[.5,.5]).pass,false)
const vertical={gain:1.25,cross:.1}
close(read((x,y)=>[x,.5+(y-.5-.1*(x-.5))/1.25],{vertical,delayMs:350}).error,0)
console.log('PASS independent dots, center correction, bias, worst dot, coverage, stuck gaze and vertical fit')
