import {median} from './tracker.js'

const distance=([x,y],[a,b])=>Math.hypot(x-a,(y-b)*9/16)

// Each target contributes once. Use the same settled intervals as Nine positions.
function measure(pass,j) {
  const {target,p}=pass.dots[j]
  const rows=pass.rows.slice(j*20,j*20+20).filter(r=>r.settled && r.p)
  return {p,miss:distance(p,target),error:median(rows.map(r=>r.error)),
    scatter:median(rows.map(r=>distance(r.p,p)))}
}

// Descriptive pilot rules only. Two passes cannot establish the underlying cause.
function pattern(a,b,gap,scatter) {
  if(Math.max(a,b,gap,scatter)<.02) return 'steady'
  if(Math.min(a,b)>=2*Math.max(gap,scatter)) return 'repeatable'
  // A fully reversed miss has no common offset. Identical misses share the full offset.
  const shared=Math.max(0,(a+b-gap)/2)
  if(gap>=.02 && gap>=2*Math.max(shared,scatter)) return 'shift'
  if(scatter>=.02 && scatter>=2*Math.max(shared,gap)) return 'scatter'
  return 'mixed'
}

export function compareGrids(first,second) {
  const pairs=[]
  for(let j=0;j<9;j++) {
    if(!first.dots?.[j].p || !second.dots?.[j].p) continue
    const a=measure(first,j),b=measure(second,j)
    const gap=distance(a.p,b.p),scatter=Math.max(a.scatter,b.scatter)
    pairs.push({firstError:a.error,secondError:b.error,gap,scatter,kind:pattern(a.miss,b.miss,gap,scatter)})
  }
  const paired=pairs.length
  if(paired<6) return {paired,kind:'insufficient'}
  const summarize=key=>median(pairs.map(p=>p[key]))
  const kind=['steady','repeatable','shift','scatter'].find(k=>pairs.filter(p=>p.kind===k).length>=6) || 'mixed'
  return {paired,kind,firstError:summarize('firstError'),secondError:summarize('secondError'),
    gap:summarize('gap'),scatter:summarize('scatter')}
}
