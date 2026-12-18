import {frames,pixels,probability} from './heatmap.js'
import {correctedPoints} from './vertical.js'
import {alignment,standardize,winner} from './sync.js'
import {median} from './tracker.js'

// Replay the location calculation, including the two alternative time offsets.
// The renderer prints these same statements and the unshifted pass's running totals.
export function locationPass(grid,points,delay) {
  const steps=[]
  let sum=0,n=0
  for(let i=0;i<frames;i++) {
    const t=i-delay
    if(!points[i] || t<0 || t>=frames) continue
    const p=probability(grid,t,...points[i])
    sum+=Math.log(p*pixels)
    n++
    steps[i]={sum,n}
  }
  return {steps,mean:sum/n}
}

// This runs after the blind worker returns its decision. The renderer never chooses a winner.
export function traceTake(samples,cal,model,result,actual) {
  const {grids,targets,limit,weights}=model
  const keys=Object.keys(grids)
  const points=correctedPoints(samples,cal.vertical,cal.delayMs)
  const valid=points.filter(Boolean)
  const mid=valid.length?median(valid.map(p=>p[1])):0
  const {ranking,prediction}=result
  const scored=ranking.length>0
  if(keys.length!==20 || !keys.includes(actual) ||
    (scored && (ranking.length!==20 || new Set(ranking.map(r=>r.key)).size!==20 ||
      prediction!==winner(ranking) || ranking.some((r,i)=>i && r.score>ranking[i-1].score))) ||
    (!scored && prediction!==null)) throw Error('Inconsistent V5 ranking. Take not exported.')
  const paths={},density=[],timing=[]
  let steps=[]
  for(const key of keys) {
    const offset=Math.max(-limit,Math.min(limit,mid-targets[key]))
    const path=points.map(p=>p && [p[0],p[1]-offset])
    paths[key]=path
    if(!scored) continue
    const passes=[-1,0,1].map(d=>locationPass(grids[key],path,d))
    if(key===actual) steps=passes[1].steps
    density.push(Math.max(...passes.map(pass=>pass.mean)))
    timing.push(alignment(path,grids[key]))
  }
  if(scored) {
    // With no shift allowance V5 keeps adaptiveRank, which standardizes in density
    // order. Match its summation order exactly, including floating point roundoff.
    const order=keys.map((_,i)=>i)
    if(!limit) order.sort((a,b)=>density[b]-density[a])
    const loc=standardize(order.map(i=>density[i])),sync=standardize(order.map(i=>timing[i]))
    for(const [j,i] of order.entries()) {
      const key=keys[i]
      const row=ranking.find(r=>r.key===key)
      const score=(1-weights[key])*loc[j]+weights[key]*sync[j]
      if(!row || row.density!==density[i] || row.sync!==timing[i] || row.score!==score)
        throw Error('The replay disagrees with the scorer for '+key+'. Take not exported.')
    }
  }
  return {points,paths,steps,keys,grids,actual,ranking,prediction,delay:cal.delayMs,valid:valid.length}
}
