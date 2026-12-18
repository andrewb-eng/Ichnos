import assert from 'node:assert/strict'
import {calibrate,center,eyePosition} from '../web/tracker.js'
import {goal,analyze} from '../web/tracking-tests.js'
import {checkDrift} from '../web/recenter.js'
import {fitCheck} from '../web/fit-check.js'

const dots=[[.5,.5],[.1,.15],[.5,.15],[.9,.15],[.9,.5],[.9,.85],[.5,.85],[.1,.85],[.1,.5]]
const cal={vertical:{gain:1,cross:0},delayMs:200}
// Synthetic eye geometry for two camera aspect ratios under roll, translation and scale.
function landmarks(aspect,roll,width,gap=.23) {
  const points=[]
  for(const [l,r,iris,top,bottom,cx] of [[33,133,468,159,145,.35],[362,263,473,386,374,.65]]) {
    const point=(x,y)=>({x:cx+width*(Math.cos(roll)*x-Math.sin(roll)*y),
      y:.48+aspect*width*(Math.sin(roll)*x+Math.cos(roll)*y)})
    points[l]=point(-.5,0);points[r]=point(.5,0)
    points[iris]=point(-.11,.035);points[top]=point(0,-gap/2);points[bottom]=point(0,gap/2)
  }
  return eyePosition(points,aspect)
}
for(const aspect of [4/3,16/9]) {
  for(const roll of [-.2,0,.35]) for(const scale of [.06,.15]) {
    const [x,y]=landmarks(aspect,roll,scale)
    assert.ok(Math.abs(x+.11)<1e-10 && Math.abs(y-.035)<1e-10)
  }
  assert.equal(landmarks(aspect,0,.01),null)
  assert.equal(landmarks(aspect,0,.10,.02),null)
}
function fixture({wrong=false,head=false,range=1,shift=false},test){
  const pose=i=>head?[.04*Math.sin(i),.04*Math.cos(.91*i)]:[0,0]
  const eye=([x,y],[a,b])=>[(.5-x)*.22+.55*a,(y-.5)*.10-.4*b]
  const holds=dots.map((target,i)=>{
    const rows=Array.from({length:24},(_,j)=>{
      const h=pose(i*24+j)
      return {position:eye(wrong && i===3?dots[7]:target,h),pose:h}
    })
    return {target,rows}
  })
  const baseline=calibrate(holds.map(({target,rows})=>[...center(rows.map(r=>r.position)),...target]))
  const alt=fitCheck(holds)
  const evalFit=project=>{
    const cue=Array.from({length:12},(_,i)=>{
      const h=shift?[.025,.012]:pose(i)
      return project(eye([.5,.5],h),h)
    })
    const {offset}=checkDrift(cue)
    const rows=Array.from({length:540},(_,i)=>{
      const t=(i+.5)*100/3
      const [x,y]=goal(test,t)
      const h=shift?[.025,.012]:pose(i/30)
      const p=project(eye([x,.5+(y-.5)*range],h),h)
      return [t+cal.delayMs,p[0]-offset[0],p[1]-offset[1]]
    })
    return analyze(test,rows,cal).error
  }
  return [evalFit(baseline),evalFit(alt.project),alt]
}
for(const test of ['grid','motion']) {
  for(const scenario of [{},{wrong:true},{head:true},{head:true,shift:true},{head:true,wrong:true},{range:.45}]) {
    const [a,b,fit]=fixture(scenario,test)
    console.log(test,JSON.stringify(scenario),'median % width', (100*a).toFixed(2),(100*b).toFixed(2))
    assert.equal(fit.excluded,scenario.wrong?4:null)
    assert.equal(fit.axes,scenario.head?2:0)
    if(scenario.head || scenario.wrong) assert.ok(b<.002 && b<a)
    else assert.ok(Math.abs(a-b)<1e-9)
    if(scenario.range) assert.ok(b>.06)
  }
}
console.log('PASS coordinate geometry, blink and distance gates, matched calibration and posture scenarios')
