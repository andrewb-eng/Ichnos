// Load only the unseen set. No preview images or trial labels cross this boundary.
import {films} from './blind-films.js'
import {frames,pixels} from './heatmap.js'
import {prepareAdaptive} from './adaptive.js'
import {prepareVertical} from './vertical.js'
import {prepareFive,scoreFive} from './recenter.js'

const keys=Object.keys(films)
if(keys.length!==20) throw Error('Expected 20 blind candidates')
const maps={},motion={}
async function load(key,ext) {
  const response=await fetch('./blind/'+key+ext)
  if(!response.ok) throw Error('Missing blind data')
  const grid=new Float32Array(await response.arrayBuffer())
  if(grid.length!==frames*pixels) throw Error('Truncated blind data')
  return grid
}
for(const key of keys) {
  const grid=await load(key,'.f32')
  for(let start=0;start<grid.length;start+=pixels) {
    let mass=0
    for(let i=start;i<start+pixels;i++) {
      if(!(grid[i]>0)) throw Error('Invalid blind probability')
      mass+=grid[i]
    }
    if(Math.abs(mass-1)>.0001) throw Error('Invalid blind probability mass')
  }
  maps[key]=grid
  motion[key]=await load(key,'.motion')
}
let model,delay
self.onmessage=({data})=>{
  if(Array.isArray(data)) return postMessage(scoreFive(data,maps,model,delay))
  delay=data.delayMs
  const base=prepareAdaptive(maps,motion,data.medianError)
  model=prepareFive(prepareVertical(base,data.vertical),data.medianError)
  postMessage({prepared:true})
}
postMessage({ready:true})
