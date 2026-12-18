import {target,duration,scoreThree,adaptiveRank} from './adaptive.js'
import {bin,smooth} from './match.js'
import {winner} from './sync.js'

const bound=(v,max)=>Math.max(-max,Math.min(max,v))
const adjust=([x,y],gain,cross)=>y+(gain-1)*(y-.5)+cross*(x-.5)

// Fit the moving dot after removing constant offsets. The five fixed check
// dots were excluded from both the original nine-dot fit and this regression.
export function fitVertical(readings,checks,delayMs) {
  const pairs=readings.filter(([t])=>t>=600 && t<duration)
    .map(([t,x,y])=>[x,y,target(t-delayMs)[1]])
  const means=[0,1,2].map(i=>pairs.reduce((s,p)=>s+p[i],0)/pairs.length)
  let xx=0,xy=0,yy=0,xt=0,yt=0
  for(const [a,b,c] of pairs) {
    const x=a-means[0],y=b-means[1],t=c-means[2]
    xx+=x*x
    xy+=x*y
    yy+=y*y
    xt+=x*t
    yt+=y*t
  }
  const det=xx*yy-xy*xy
  let gain=1,cross=0
  if(det>1e-8) {
    gain=1+bound((xx*yt-xy*xt)/det-1,.35)
    cross=bound((yy*xt-xy*yt)/det,.25)
  }
  // Reproduce the per-trial center cue using the last fixed dot.
  const [dx,dy]=checks.at(-1).slice(0,2).map(v=>bound(v-.5,.08))
  const error=(g,c)=>checks.reduce((s,[x,y,goal])=>
    s+Math.abs(adjust([x-dx,y-dy],g,c)-goal),0)/checks.length
  const before=error(1,0),candidate=error(gain,cross)
  const applied=before-candidate>=Math.max(.005,.10*before)
  const after=applied?candidate:before
  return {gain:applied?gain:1,cross:applied?cross:0,before,after,applied}
}

export function prepareVertical(model,{gain,cross}) {
  if(!(Number.isFinite(gain) && gain>=.65 && gain<=1.35 &&
       Number.isFinite(cross) && Math.abs(cross)<=.25)) throw Error('Invalid vertical calibration')
  return {...model,gain,cross}
}

export function correctedPoints(samples,{gain,cross},delayMs) {
  return smooth(bin(samples.map(([ms,x,y])=>[ms-delayMs,x,y])))
    .map(p=>p && [p[0],adjust(p,gain,cross)])
}

export function scoreFour(samples,maps,model,delayMs) {
  const prior=scoreThree(samples,maps,model,delayMs)
  const vertical={...prior.adaptive}
  if(vertical.ranking.length && (model.gain!==1 || model.cross!==0)) {
    const points=correctedPoints(samples,model,delayMs)
    vertical.ranking=adaptiveRank(points,model)
    vertical.prediction=winner(vertical.ranking)
    vertical.reversed=winner(adaptiveRank(points.reverse(),model))
  }
  return {...prior,vertical}
}
