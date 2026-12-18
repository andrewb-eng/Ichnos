import {prepareFive,scoreFive} from '../web/recenter.js'
// Replay a complete opt-in export locally. Only scores and trial labels go to stdout.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {prepareVertical,scoreFour} from '../web/vertical.js'
import {prepareAdaptive,scoreThree} from '../web/adaptive.js'

const run=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const five=run.clipSet==='recenter-20'
const four=five || run.clipSet==='vertical-20'
const {films}=await import(five?'../web/five-films.js':four?'../web/four-films.js':'../web/new-films.js')
const folder=five?'../web/five/':four?'../web/four/':'../web/three/'
const keys=Object.keys(films)
assert(run.format==='pursuit-gaze-v1' && (four || run.clipSet==='fresh-20') && run.complete===true)
assert.deepEqual(run.trials.map(t=>t.actual).sort(),keys.slice().sort())
function load(ext) {
  return Object.fromEntries(keys.map(key=>{
    const bytes=fs.readFileSync(new URL(folder+key+ext,import.meta.url))
    assert.equal(bytes.length,180*80*45*4)
    return [key,new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)]
  }))
}
const maps=load('.f32'),motion=load('.motion')
let model,index
const rows=run.trials.map(({actual,samples,calibrationIndex},i)=>{
  assert(samples.every(p=>p.length===3 && p.every(Number.isFinite)))
  assert.equal(calibrationIndex,run.calibrations.findLastIndex(c=>c.beforeTrial<=i+1))
  const cal=run.calibrations[calibrationIndex]
  if(index!==calibrationIndex) {
    model=prepareAdaptive(maps,motion,cal.medianError)
    if(four) model=prepareVertical(model,cal.vertical)
    if(five) model=prepareFive(model,cal.medianError)
    index=calibrationIndex
  }
  const result=(five?scoreFive:four?scoreFour:scoreThree)(samples,maps,model,cal.delayMs)
  for(const part of [result,result.timing,result.adaptive,result.vertical,result.recentered].filter(Boolean)) part.hit=part.prediction===actual
  if(five) result.drift=run.trials[i].drift
  return {actual,calibrationIndex,samples:samples.length,...result}
})
console.log(JSON.stringify(rows))
