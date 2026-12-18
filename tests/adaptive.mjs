import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {target,measureLag,prepareAdaptive,scoreThree} from '../web/adaptive.js'
import {compare} from '../web/sync.js'
import {films} from '../web/new-films.js'
import {films as prior} from '../web/films.js'
import {pixels,frames} from '../web/heatmap.js'

const trace=Array.from({length:270},(_,i)=>{
  const t=i*1000/30
  const [x,y]=target(t-170)
  return [t,x+.02+.003*Math.sin(i),y-.05]
})
assert.equal(measureLag(trace).delayMs,170)
assert.equal(measureLag(trace.slice(0,30)),null)
assert.equal(measureLag(trace.map(([ms])=>[ms,.5,.5])),null)
const manifest=JSON.parse(readFileSync('tools/unisal-20-v3.json','utf8'))
assert.equal(Object.keys(films).length,20)
assert.deepEqual(Object.keys(films),Object.keys(manifest))
for(const field of ['sha256','source','media']) {
  assert.equal(new Set([...Object.values(films),...Object.values(prior)].map(f=>f[field])).size,40)
}
const maps={},motion={}
for(const key of Object.keys(films)) {
  assert(!(key in prior))
  function read(ext,id) {
    const buff=readFileSync('web/three/'+key+'.'+ext)
    assert.equal(createHash('sha256').update(buff).digest('hex'),manifest[key][id])
    return new Float32Array(buff.buffer,buff.byteOffset,Math.floor(buff.byteLength/4))
  }
  read('mp4','video')
  maps[key]=read('f32','maps')
  motion[key]=read('motion','motion')
}
console.time('Prepare all 20 for 3% calibration error')
const model=prepareAdaptive(maps,motion,.03)
console.timeEnd('Prepare all 20 for 3% calibration error')
const checkModel=grid=>{
  assert.equal(grid.length,frames*pixels)
  for(let t=0;t<frames;t++) {
    let sum=0
    for(let i=t*pixels;i<(t+1)*pixels;i++) {
      assert(grid[i]>0)
      sum+=grid[i]
    }
    assert(Math.abs(sum-1)<1e-5)
  }
}
for(const key of Object.keys(maps)) {
  checkModel(maps[key])
  checkModel(model.grids[key])
  assert(model.weights[key]>=.25 && model.weights[key]<=.75)
}
assert(new Set(Object.values(model.weights)).size>1)
const samples=Array.from({length:180},(_,i)=>[i*100,...target(i*100-170)])
const {adaptive,...old}=scoreThree(samples,maps,model,170)
assert.deepEqual(old,compare(samples,maps))
assert.equal(adaptive.ranking.length,20)
assert(adaptive.prediction && adaptive.reversed)
assert.equal(adaptive.coverage,178/180)
assert.equal(scoreThree(samples.slice(0,89),maps,model,170).adaptive.prediction,null)
assert.equal(scoreThree(samples.map(([t])=>[t,.5,.5]),maps,model,170).adaptive.prediction,null)
assert.throws(()=>scoreThree(samples,maps,model,-1))
const uniform=new Float32Array(frames*pixels).fill(1/pixels)
const still=new Float32Array(uniform.length)
const moving=still.slice()
for(let i=0;i<frames;i++) moving[i*pixels+100+(i%40)]=.7
const simple={a:uniform,b:uniform}
const clear=prepareAdaptive(simple,{a:still,b:moving},0)
const blurred=prepareAdaptive(simple,{a:still,b:moving},.04)
assert(clear.weights.a<clear.weights.b)
assert(clear.grids.b[100]>blurred.grids.b[100] && blurred.grids.b[101]>clear.grids.b[101])
assert.equal(scoreThree(samples,simple,prepareAdaptive(simple,{a:still,b:still},0),0).adaptive.prediction,null)
console.log('PASS 20 fresh clips, 170 ms lag, noise, blur, motion, weights, normalization, ties, missing gaze, unchanged V1/V2')
