import {frames,width,height,pixels,densityRank} from './heatmap.js'
import {alignment,standardize,winner} from './sync.js'
import {scoreFour,correctedPoints} from './vertical.js'

const bound=(v,max)=>Math.max(-max,Math.min(max,v))

export function prepareShift(model,limit) {
  if(!Number.isFinite(limit) || limit<0) throw Error('Invalid recentering limit')
  const targets={}
  for(const [key,grid] of Object.entries(model.grids)) {
    let mass=0
    for(let y=0;y<height;y++) {
      for(let t=0;t<frames;t++) {
        const start=t*pixels+y*width
        for(let x=0;x<width;x++) mass+=grid[start+x]/frames
      }
      if(mass>=.5) {
        targets[key]=(y+.5)/height
        break
      }
    }
    if(!(key in targets)) throw Error('Missing vertical median for '+key)
  }
  return {...model,limit,targets}
}

function rank(points,mid,{grids,weights,targets,limit}) {
  const rows=Object.keys(grids).map(key=>{
    // The offset stays constant for every timing comparison of this candidate.
    const dy=bound(mid-targets[key],limit)
    const path=points.map(p=>p && [p[0],p[1]-dy])
    const grid=grids[key]
    return {key,weight:weights[key],density:densityRank(path,{[key]:grid})[0].score,sync:alignment(path,grid)}
  })
  const location=standardize(rows.map(r=>r.density)),timing=standardize(rows.map(r=>r.sync))
  return rows.map((r,i)=>({...r,score:(1-r.weight)*location[i]+r.weight*timing[i]}))
    .sort((a,b)=>b.score-a.score)
}

export function shiftedRank(samples,model,delayMs) {
  const points=correctedPoints(samples,model,delayMs)
  const ys=points.filter(Boolean).map(p=>p[1]).sort((a,b)=>a-b)
  const m=Math.floor(ys.length/2)
  const mid=(ys[m]+ys[ys.length-1-m])/2
  const ranking=rank(points,mid,model)
  return {ranking,prediction:winner(ranking),reversed:winner(rank(points.reverse(),mid,model))}
}

// Reproduce the previously tested cap, in fractions of video height.
export function prepareFive(model,medianError) {
  return prepareShift(model,2*medianError*16/9)
}

export function scoreFive(samples,maps,model,delayMs) {
  const prior=scoreFour(samples,maps,model,delayMs)
  const recentered={...prior.vertical,limit:model.limit}
  if(recentered.ranking.length && model.limit>0) {
    Object.assign(recentered,shiftedRank(samples,model,delayMs))
  }
  return {...prior,recentered}
}

// Use only the pre-clip cue. Both halves must support the extra correction
// in the same direction, so a transient glance cannot justify a larger shift.
export function checkDrift(fixation) {
  const middle=Math.floor(fixation.length/2)
  const median=values=>{
    values.sort((a,b)=>a-b)
    const i=Math.floor(values.length/2)
    return (values[i]+values[values.length-1-i])/2
  }
  const out=[]
  let limited=false
  const offset=[0,1].map(axis=>{
    const readings=fixation.map(p=>p[axis]-.5)
    const delta=median([...readings])
    out[axis]=Math.abs(delta)>.08
    if(!out[axis]) return delta
    const sign=Math.sign(delta)
    const agreed=Math.min(sign*median(readings.slice(0,middle)),sign*median(readings.slice(middle)))
    const correction=bound(delta,Math.min(.16,Math.max(.08,agreed)))
    if(Math.abs(delta-correction)>1e-9) limited=true
    return correction
  })
  const axis=out[0] && out[1]?'both':out[0]?'horizontal':out[1]?'vertical':null
  return {axis,offset,limited}
}
