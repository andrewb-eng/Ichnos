import {adjustBias} from './point-fit.js'
import {median} from './tracker.js'
import {correctedPoints} from './vertical.js'

// Separate from the nine fit dots, five calibration checks and moving target.
export const targets=[[.19,.22],[.81,.78],[.54,.27],[.19,.78],[.81,.22],[.46,.73]]

// A retry can collect separate training holds before the independent six-dot check.
export const refineTargets=[[.24,.32],[.76,.68],[.58,.18],[.24,.68],[.76,.32],[.42,.82]]

export function refineHeight(readings,{vertical,delayMs,bias},[dx,dy]) {
  const residuals=[]
  for(const [i,[,y]] of refineTargets.entries()) {
    const shifted=readings[i].map(([t,a,b])=>[t,a-dx,b-dy])
    const points=correctedPoints(adjustBias(shifted,bias?.shift),vertical,delayMs).filter(Boolean)
    if(points.length<5) return 0
    residuals.push(median(points.map(p=>p[1]-y)))
  }
  const delta=median(residuals)
  if(residuals.filter(v=>Math.sign(delta)*v>=.02).length<5) return 0
  return Math.max(-.16,Math.min(.16,delta/vertical.gain))
}

export function checkTake(readings,{vertical,delayMs,bias},[dx,dy]) {
  const dots=targets.map(([x,y],i)=>{
    const samples=readings[i]
    function measure(u,v,shift) {
      const shifted=samples.map(([t,a,b])=>[t,a-u,b-v])
      const points=correctedPoints(adjustBias(shifted,shift),vertical,delayMs).filter(Boolean)
      if(!points.length) return {count:0}
      return {
        count:points.length,
        error:median(points.map(([a,b])=>Math.hypot(a-x,(b-y)*9/16))),
        x:median(points.map(p=>p[0]-x)),
        y:median(points.map(p=>p[1]-y))
      }
    }
    return {...measure(dx,dy,bias?.shift),before:measure(0,0).error}
  })
  const valid=dots.reduce((n,d)=>n+d.count,0)
  const coverage={valid,total:targets.length*6,least:Math.min(...dots.map(d=>d.count))}
  if(coverage.least<5) return {...coverage,pass:false}
  const error=median(dots.map(d=>d.error)),worst=Math.max(...dots.map(d=>d.error))
  return {...coverage,error,worst,pass:error<=.06 && worst<=.12,
    before:median(dots.map(d=>d.before)),x:median(dots.map(d=>d.x)),y:median(dots.map(d=>d.y))}
}
