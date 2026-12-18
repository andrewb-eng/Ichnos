import assert from 'node:assert/strict'
import {frames,width,height,pixels} from '../web/heatmap.js'
import {prepareAdaptive} from '../web/adaptive.js'
import {prepareVertical} from '../web/vertical.js'
import {prepareFive,scoreFive} from '../web/recenter.js'

// The same moving dot starts at a different point in its path in each clip.
function dot(clip,i) {
  const a=2*Math.PI*(i/frames+clip/20)
  return [.5+.32*Math.cos(a),.5+.28*Math.sin(2*a)]
}

const maps={},motion={}
for(let clip=1;clip<=20;clip++) {
  const map=new Float32Array(frames*pixels).fill(.05/pixels)
  for(let i=0;i<frames;i++) {
    const [x,y]=dot(clip,i)
    map[i*pixels+Math.floor(y*height)*width+Math.floor(x*width)]+=.95
  }
  maps[clip]=map
  motion[clip]=new Float32Array(map.length)
}

const medianError=.035,delay=150
const model=prepareFive(prepareVertical(prepareAdaptive(maps,motion,medianError),{gain:1,cross:0}),medianError)
for(const clip of [7,1,20]) {
  const samples=Array.from({length:frames},(_,i)=>[i*100+delay,...dot(clip,i)])
  const result=scoreFive(samples,maps,model,delay).recentered
  assert.equal(result.ranking.length,20)
  assert.equal(result.prediction,String(clip))
  console.log('Simulated gaze followed clip '+clip+'. Ichnos picked clip '+result.prediction+' out of '+result.ranking.length+'.')
}
assert.equal(scoreFive([],maps,model,delay).recentered.prediction,null)
console.log('No gaze. No prediction.')
