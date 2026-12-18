import {bin, smooth} from './match.js'
import {frames, identify, probability, densityRank} from './heatmap.js'

// Hold gaze (and its gaps) fixed. Slide the candidate's maps around the clock.
// Exclude both endpoints so the three real alignments never cross the cut.
function alignment(points,grid) {
  const sums=new Float64Array(frames)
  let n=0
  for(let i=1;i<frames-1;i++) {
    if(!points[i]) continue
    n++
    const [x,y]=points[i]
    for(let shift=0;shift<frames;shift++) {
      sums[shift]+=Math.log(probability(grid,(i+shift)%frames,x,y))
    }
  }
  // Give every offset the same ±100 ms tolerance as the true match.
  const scores=sums.map((s,i)=>Math.max(s,sums[(i+1)%frames],sums[(i+frames-1)%frames])/n)
  const mean=scores.reduce((a,b)=>a+b,0)/frames
  const sd=Math.sqrt(scores.reduce((a,b)=>a+(b-mean)**2,0)/frames)
  if(!Number.isFinite(sd)) throw Error('Invalid timing score')
  return sd<1e-9 ? 0 : (scores[0]-mean)/sd
}

// Put location and synchrony on the same scale within this trial.
function standardize(values) {
  const mean=values.reduce((a,b)=>a+b,0)/values.length
  const sd=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length)
  return values.map(v=>sd<1e-9 ? 0 : (v-mean)/sd)
}

function rank(points,maps,density) {
  const sync=density.map(({key})=>alignment(points,maps[key]))
  const location=standardize(density.map(r=>r.score))
  const timing=standardize(sync)
  return density.map(({key},i)=>({key,score:(location[i]+timing[i])/2,sync:sync[i]}))
    .sort((a,b)=>b.score-a.score)
}

function winner(ranking) {
  return ranking[0].score-ranking[1].score<1e-9 ? null : ranking[0].key
}

export {alignment,standardize,winner}

export function compare(samples,maps) {
  const original=identify(samples,maps)
  const timing={prediction:null,ranking:[],reversed:null}
  // The original quality gate rejects flat and low-coverage traces before ranking.
  if(original.ranking.length) {
    const points=smooth(bin(samples))
    timing.ranking=rank(points,maps,original.ranking)
    timing.prediction=winner(timing.ranking)
    points.reverse()
    timing.reversed=winner(rank(points,maps,densityRank(points,maps)))
  }
  return {...original,timing}
}
