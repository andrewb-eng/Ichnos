import {bin, smooth} from './match.js'

export const width=80, height=45, frames=180, pixels=width*height

// Coordinates point at pixel centers. Replicate edge pixels outside the frame.
export function probability(grid,t,x,y) {
  const u=Math.min(width-1,Math.max(0,x*width-0.5))
  const v=Math.min(height-1,Math.max(0,y*height-0.5))
  const left=Math.floor(u), top=Math.floor(v)
  const a=t*pixels+top*width+left
  const dx=left<width-1 ? 1 : 0, dy=top<height-1 ? width : 0
  const h=u-left, k=v-top
  return (1-k)*((1-h)*grid[a]+h*grid[a+dx]) + k*((1-h)*grid[a+dy]+h*grid[a+dx+dy])
}

function rank(points, maps) {
  return Object.entries(maps).map(([key,grid])=>{
    let score=-Infinity
    for (const delay of [-1,0,1]) {
      let sum=0, n=0
      for (let i=0;i<frames;i++) {
        const t=i-delay
        if (!points[i] || t<0 || t>=frames) continue
        // Log density relative to a uniform map. A higher score is a better fit.
        sum+=Math.log(probability(grid,t,...points[i])*pixels)
        n++
      }
      score=Math.max(score,sum/n)
    }
    if (!Number.isFinite(score)) throw Error('Invalid heatmap score')
    return {key,score}
  }).sort((a,b)=>b.score-a.score)
}

export {rank as densityRank}

function winner(ranking) {
  return ranking[0].score===ranking[1].score ? null : ranking[0].key
}

export function identify(samples,maps) {
  const points=smooth(bin(samples))
  const valid=points.filter(Boolean)
  const coverage=valid.length/frames
  if (coverage<0.5 || valid.every(([x,y])=>Math.hypot(x-valid[0][0],y-valid[0][1])<1e-6)) {
    return {prediction:null, reversed:null, ranking:[], coverage}
  }
  const ranking=rank(points,maps)
  const reversed=winner(rank(points.reverse(),maps))
  return {prediction:winner(ranking),reversed,ranking,coverage}
}
