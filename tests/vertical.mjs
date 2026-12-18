import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {target,prepareAdaptive,scoreThree} from '../web/adaptive.js'
import {shiftedRank,shiftLimit,prepareShift} from './shift.mjs'
import {fitVertical,prepareVertical,scoreFour} from '../web/vertical.js'
import {films} from '../web/four-films.js'
import {films as first} from '../web/films.js'
import {films as second} from '../web/new-films.js'
import {bin,smooth} from '../web/match.js'
import {densityRank} from '../web/heatmap.js'
import {alignment} from '../web/sync.js'

const near=(a,b)=>assert(Math.abs(a-b)<1e-10)
const distort=([x,y])=>[x+.02,.46+.8*(y-.5)+.12*(x-.5)]
const checks=[[.27,.29],[.73,.29],[.73,.71],[.27,.71],[.5,.5]]
const moving=Array.from({length:270},(_,i)=>[i*33,...distort(target(i*33-170))])
const fit=fitVertical(moving,checks.map(p=>[...distort(p),p[1]]),170)
assert(fit.applied)
near(fit.gain,1.25)
near(fit.cross,-.15)
near(fit.after,0)
near(shiftLimit(fit.after,.04),0)
const precise=fitVertical(moving,checks.map(p=>[...p,p[1]]),170)
assert.deepEqual(precise,{gain:1,cross:0,before:0,after:0,applied:false})
const uncertain=fitVertical(moving.map(([t])=>[t,.5,.5]),checks.map(([x,y])=>[x,.5,y]),170)
near(shiftLimit(uncertain.after,.15),.16)
near(shiftLimit(uncertain.after,.01),.02*16/9)
assert.throws(()=>prepareVertical({}, {...fit,gain:Infinity}))
console.log('PASS known compression, sideways error, drift, separate dot checks, fallback and bounds')

const hashes=JSON.parse(readFileSync('tools/unisal-20-v4.json'))
assert.deepEqual(Object.keys(films),Object.keys(hashes))
assert.equal(Object.keys(films).length,20)
for(const field of ['sha256','source','media','title']) {
  assert.equal(new Set(Object.values({...first,...second,...films}).map(f=>f[field])).size,60)
}
const maps={},motion={}
for(const [key,expected] of Object.entries(hashes)) {
  for(const [id,ext] of Object.entries({video:'mp4',maps:'f32',motion:'motion'})) {
    const bytes=readFileSync('web/four/'+key+'.'+ext)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),expected[id])
    if(id==='video') continue
    assert.equal(bytes.length,180*80*45*4)
    const dest=id==='maps'?maps:motion
    dest[key]=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)
  }
}
const samples=Array.from({length:180},(_,i)=>[i*100,...distort(target(i*100-170))])
const model=prepareAdaptive(maps,motion,.04)
const prior=scoreThree(samples,maps,model,170)
assert.deepEqual(scoreFour(samples,maps,prepareVertical(model,precise),170).vertical,prior.adaptive)
const calibrated=prepareVertical(model,fit)
const {vertical,...old}=scoreFour(samples,maps,calibrated,170)
assert.deepEqual(old,prior)
assert.equal(vertical.ranking.length,20)
assert.equal(vertical.coverage,178/180)
const points=smooth(bin(samples.map(([t,x,y])=>[t-170,x,y]))).map(p=>p&&[p[0],.5+1.25*(p[1]-.5)-.15*(p[0]-.5)])
for(const r of vertical.ranking) {
  const grid=model.grids[r.key]
  near(r.density,densityRank(points,{single:grid})[0].score)
  near(r.sync,alignment(points,grid))
}
const alternative=prepareShift(calibrated,.03)
const shifted=shiftedRank(samples,alternative,170)
const ys=points.filter(Boolean).map(p=>p[1]).sort((a,b)=>a-b)
for(const r of shifted.ranking) {
  const grid=model.grids[r.key]
  const rows=new Float64Array(45)
  grid.forEach((p,i)=>rows[Math.floor(i/80)%45]+=p)
  let mass=0
  const goal=(rows.findIndex(v=>(mass+=v)>=90)+.5)/45
  near(goal,alternative.targets[r.key])
  const dy=Math.max(-.03,Math.min(.03,(ys[88]+ys[89])/2-goal))
  const path=points.map(p=>p&&[p[0],p[1]-dy])
  near(r.density,densityRank(path,{single:grid})[0].score)
  near(r.sync,alignment(path,grid))
}
for(const path of [samples.slice(0,91),samples.map(([ms])=>[ms,.5,.5])]) {
  assert.equal(scoreFour(path,maps,calibrated,170).vertical.prediction,null)
}
const [key]=Object.keys(maps)
const tied={a:maps[key],b:maps[key]}
const equal=prepareAdaptive(tied,{a:motion[key],b:motion[key]},.04)
const tie=scoreFour(samples,tied,prepareVertical(equal,fit),170).vertical
assert.equal(tie.prediction,null)
assert.equal(tie.reversed,null)
console.log('PASS 20 new candidates, asset hashes, unchanged V3, median shifts, both score components, coverage, flat traces and ties')
