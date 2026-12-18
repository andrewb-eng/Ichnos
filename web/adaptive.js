import {bin,smooth} from './match.js'
import {frames,width,height,pixels,densityRank} from './heatmap.js'
import {alignment,standardize,winner,compare} from './sync.js'

// A continuous path with changes in speed and direction, in normalized video units.
export const duration=9000
export function target(ms) {
  const t=ms/1000
  return [.5+.25*Math.sin(2.3*t)+.075*Math.sin(4.7*t),
          .5+.22*Math.sin(3.2*t)+.07*Math.sin(5.3*t)]
}

// Estimate total viewer + webcam delay. Center both traces to remove constant offsets.
export function measureLag(readings) {
  const usable=readings.filter(([ms])=>ms>=600 && ms<duration)
  if(usable.length<80 || usable.at(-1)[0]-usable[0][0]<7000) return null
  let best=null
  for(let delayMs=0;delayMs<=350;delayMs+=10) {
    let xy=0,xx=0,yy=0
    const pairs=usable.map(([ms,x,y])=>[x,y,...target(ms-delayMs)])
    const means=[0,1,2,3].map(i=>pairs.reduce((s,p)=>s+p[i],0)/pairs.length)
    for(const p of pairs) {
      for(let i=0;i<2;i++) {
        const scale=i===0?1:9/16
        const a=(p[i]-means[i])*scale,b=(p[i+2]-means[i+2])*scale
        xy+=a*b
        xx+=a*a
        yy+=b*b
      }
    }
    const correlation=xy/Math.sqrt(xx*yy)
    if(correlation>=.7 && (!best || correlation>best.correlation)) best={delayMs,correlation}
  }
  return best
}

// Separable Gaussian with reflected borders, in the square cells of the 80 x 45 grid.
function blur(grid,sigma) {
  if(sigma<.1) return grid
  const radius=Math.ceil(3*sigma)
  const weights=Array.from({length:2*radius+1},(_,i)=>Math.exp(-.5*((i-radius)/sigma)**2))
  const sum=weights.reduce((a,b)=>a+b)
  const kernel=Float64Array.from(weights,v=>v/sum)
  const temp=new Float32Array(grid.length)
  for(const horizontal of [true,false]) {
    const n=horizontal?width:height,step=horizontal?1:width
    const src=horizontal?grid:temp,dst=horizontal?temp:grid
    const offsets=Array.from({length:n},(_,i)=>Int32Array.from(kernel,(_,j)=>{
      const v=i+j-radius
      return step*((v<0?-1-v:v>=n?2*n-1-v:v)-i)
    }))
    for(let i=0;i<src.length;i++) {
      const offset=offsets[Math.floor(i/step)%n]
      let total=0
      for(let j=0;j<kernel.length;j++) total+=src[i+offset[j]]*kernel[j]
      dst[i]=total
    }
  }
  return grid
}

export function prepareAdaptive(maps,motion,medianError) {
  if(!Number.isFinite(medianError) || medianError<0) throw Error('Invalid calibration error')
  // For isotropic Gaussian error the median radial distance is sigma * sqrt(2 log 2).
  const sigma=width*Math.min(.08,medianError/Math.sqrt(2*Math.log(2)))
  const grids={},weights={}
  for(const [key,raw] of Object.entries(maps)) {
    const field=motion[key]
    if(field.length!==frames*pixels) throw Error('Missing motion data for '+key)
    const grid=new Float32Array(raw.length)
    for(let t=0;t<frames;t++) {
      const start=t*pixels,end=start+pixels
      let activity=0
      for(let i=start;i<end;i++) {
        if(!(field[i]>=0)) throw Error('Invalid motion data for '+key)
        activity+=field[i]
      }
      if(activity>1.00001) throw Error('Invalid motion mass for '+key)
      // Preserve the main subject. Local changes can add other plausible targets.
      // More uniform mass in quiet periods makes exploratory glances less costly.
      const explore=.05+.20*(1-activity)
      for(let i=start;i<end;i++) grid[i]=(1-explore-.4*activity)*raw[i]+.4*field[i]+explore/pixels
    }
    grids[key]=blur(grid,sigma)
    // Average total variation from the clip's own mean attention map.
    const mean=new Float64Array(pixels)
    for(let i=0;i<grid.length;i++) mean[i%pixels]+=grid[i]/frames
    let distance=0
    for(let i=0;i<grid.length;i++) distance+=Math.abs(grid[i]-mean[i%pixels])
    weights[key]=Math.min(.75,.25+distance/(2*frames))
  }
  return {grids,weights,sigma}
}

export function adaptiveRank(points,{grids,weights}) {
  const density=densityRank(points,grids)
  const timing=density.map(({key})=>alignment(points,grids[key]))
  const locationZ=standardize(density.map(r=>r.score)),timeZ=standardize(timing)
  return density.map(({key,score},i)=>{
    const weight=weights[key]
    return {key,score:(1-weight)*locationZ[i]+weight*timeZ[i],weight,density:score,sync:timing[i]}
  }).sort((a,b)=>b.score-a.score)
}

export function scoreThree(samples,maps,model,delayMs) {
  if(!Number.isFinite(delayMs) || delayMs<0 || delayMs>350) throw Error('Invalid delay')
  const both=compare(samples,maps)
  const adaptive={prediction:null,ranking:[],reversed:null,delayMs,sigma:model.sigma}
  // Apply the measured shift before binning. The ±100 ms search still permits
  // anticipation and timing variation. Never wrap late or early gaze across a cut.
  const points=smooth(bin(samples.map(([ms,x,y])=>[ms-delayMs,x,y])))
  const valid=points.filter(Boolean)
  adaptive.coverage=valid.length/frames
  if(both.ranking.length && valid.length>=90 &&
     valid.some(([x,y])=>Math.hypot(x-valid[0][0],y-valid[0][1])>=1e-6)) {
    adaptive.ranking=adaptiveRank(points,model)
    adaptive.prediction=winner(adaptive.ranking)
    adaptive.reversed=winner(adaptiveRank(points.reverse(),model))
  }
  return {...both,adaptive}
}
