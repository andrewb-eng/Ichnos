import {median} from './tracker.js'

// The fixed calibration visits center, then eight points clockwise from top left.
// Each adjacent pair and center form a triangle. Map its measured vertices to
// the actual targets and blend their corrections continuously in between.
export function pointFit(rows,affine) {
  const anchors=rows.map(row=>{
    const [x,y]=affine(row)
    return {x,y,dx:row[2]-x,dy:row[3]-y}
  })
  const [mid,...ring]=anchors
  const triangles=[]
  for(let i=0;i<ring.length;i++) {
    const a=ring[i],b=ring[(i+1)%ring.length]
    const ax=a.x-mid.x,ay=a.y-mid.y,bx=b.x-mid.x,by=b.y-mid.y
    const det=ax*by-ay*bx
    // Reject a folded or nearly collapsed sector before dividing by its area.
    if(!(det>.02)) return null
    triangles.push({a,b,ax,ay,bx,by,det})
  }
  return position=>{
    const [x,y]=affine(position)
    const u=x-mid.x,v=y-mid.y
    for(const {a,b,ax,ay,bx,by,det} of triangles) {
      const s=(u*by-v*bx)/det,t=(v*ax-u*ay)/det
      if(s < -1e-10 || t < -1e-10) continue
      // Beyond the ring, keep the edge correction without amplifying it.
      const k=Math.max(1,s+t)
      return [x+mid.dx+((a.dx-mid.dx)*s+(b.dx-mid.dx)*t)/k,
              y+mid.dy+((a.dy-mid.dy)*s+(b.dy-mid.dy)*t)/k]
    }
    throw Error('Eye position fell outside the calibration sectors.')
  }
}

// Separate holds for learning the offset. The last dot is a fresh center cue.
export const biasTargets=[[.32,.21],[.79,.63],[.68,.79],[.21,.37],[.5,.5]]

// Keep the center cue fixed. Fade the adjustment in over the central 18%.
const correctedY=(x,y,shift)=>y-shift*Math.min(1,Math.hypot(x-.5,y-.5)/.18)
export function adjustBias(samples,shift) {
  return shift?samples.map(([t,x,y])=>[t,x,correctedY(x,y,shift)]):samples
}

export function biasFit(training,checks) {
  function residuals(dots,shift) {
    const [cx,cy]=dots.at(-1).p
    return dots.slice(0,-1).map(({target,p})=>correctedY(p[0]-cx+.5,p[1]-cy+.5,shift)-target[1])
  }
  const errors=residuals(training,0)
  const offset=median(errors)
  const candidate=Math.max(-.08,Math.min(.08,offset))
  const before=residuals(checks,0).map(Math.abs)
  const after=residuals(checks,candidate).map(Math.abs)
  const stable=errors.filter(v=>Math.sign(candidate)*v>=.02).length>=3
  const improves=after.filter((v,i)=>v<before[i]).length>=3 &&
    median(before)-median(after)>=.01 && Math.max(...after)<=Math.max(...before)
  const applied=stable && improves
  return {shift:applied?candidate:0,before:median(before),after:median(applied?after:before)}
}
