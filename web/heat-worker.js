import {prepareFive,scoreFive} from './recenter.js'
import {frames,pixels} from './heatmap.js'
import {compare} from './sync.js'
import {prepareAdaptive,scoreThree} from './adaptive.js'

import {prepareVertical,scoreFour} from './vertical.js'

// Read all candidates once, before camera setup. The scorer never learns the trial order.
const five=new URLSearchParams(location.search).has('v5')
const four=five || new URLSearchParams(location.search).has('v4')
const three=four || new URLSearchParams(location.search).has('v3')
const {films}=await import(five?'./five-films.js':four?'./four-films.js':three?'./new-films.js':'./films.js')
const folder=five?'./five/':four?'./four/':three?'./three/':'./twenty/'
const keys=Object.keys(films)
if (keys.length!==20) throw Error('Expected 20 candidates')
const maps={},motion={}
async function load(key,ext) {
  const response=await fetch(folder+key+ext)
  if (!response.ok) throw Error('Missing data for '+key)
  const grid=new Float32Array(await response.arrayBuffer())
  if (grid.length!==frames*pixels) throw Error('Truncated data for '+key)
  return grid
}
const preview=new Uint8Array(keys.length*frames*pixels)
for (const [index,key] of keys.entries()) {
  const grid=await load(key,'.f32')
  if(three) motion[key]=await load(key,'.motion')
  for (let t=0;t<frames;t++) {
    const start=t*pixels
    let peak=0, mass=0
    for (let i=start;i<start+pixels;i++) {
      if (!(grid[i]>0)) throw Error('Invalid probability in '+key)
      mass+=grid[i]
      peak=Math.max(peak,grid[i])
    }
    if (Math.abs(mass-1)>0.0001) throw Error('Invalid probability mass in '+key)
    // Only the display copy uses relative brightness.
    for (let i=start;i<start+pixels;i++) preview[index*grid.length+i]=255*Math.sqrt(grid[i]/peak)
  }
  maps[key]=grid
}
let model,delay
self.onmessage=({data})=>{
  if(three && !Array.isArray(data)) {
    delay=data.delayMs
    model=prepareAdaptive(maps,motion,data.medianError)
    if(four) model=prepareVertical(model,data.vertical)
    if(five) model=prepareFive(model,data.medianError)
    self.postMessage({prepared:true})
    return
  }
  const result=five?scoreFive(data,maps,model,delay):four?scoreFour(data,maps,model,delay):three?scoreThree(data,maps,model,delay):compare(data,maps)
  if(five && new URLSearchParams(location.search).has('record')) {
    // One take per worker. Transfer the exact grids only after making the blind decision.
    self.postMessage({vertical:result.vertical,recentered:result.recentered,model},Object.values(model.grids).map(g=>g.buffer))
  } else self.postMessage(result)
}
self.postMessage({preview},[preview.buffer])
