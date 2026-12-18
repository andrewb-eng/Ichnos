import assert from 'node:assert/strict'
import {checkDrift,prepareFive,scoreFive} from '../web/recenter.js'
import {prepareVertical,scoreFour} from '../web/vertical.js'
import {prepareAdaptive,target} from '../web/adaptive.js'
import {maps,motion} from './five-assets.mjs'
const cue=(x,y)=>Array.from({length:12},()=>[x,y])
assert.equal(checkDrift(cue(.5,.5)).axis,null)
assert.equal(checkDrift([...cue(.5,.5),[1,1]]).axis,null)
assert.equal(checkDrift(cue(.6,.5)).axis,'horizontal')
assert.equal(checkDrift(cue(.5,.4)).axis,'vertical')
assert.equal(checkDrift(cue(.4,.6)).axis,'both')
const steady=checkDrift(cue(.64,.36))
assert.equal(steady.limited,false)
assert.deepEqual(steady.offset,[.14,-.14])
const extreme=checkDrift(cue(.9,.1))
assert.equal(extreme.limited,true)
assert.deepEqual(extreme.offset,[.16,-.16])
const glance=checkDrift([...cue(.5,.5),...cue(.5,.8)])
assert.deepEqual(glance,{axis:'vertical',limited:true,offset:[0,.08]})
const model=prepareVertical(prepareAdaptive(maps,motion,.045),{gain:1.1,cross:-.1})
const adjusted=prepareFive(model,.045)
assert.equal(adjusted.limit,.16)
assert.throws(()=>prepareFive(model,-1))
const samples=Array.from({length:180},(_,i)=>[100*i,...target(100*i-200)])
const prior=scoreFour(samples,maps,model,200)
const {recentered,...same}=scoreFive(samples,maps,adjusted,200)
assert.deepEqual(same,prior)
assert.equal(recentered.ranking.length,20)
assert.equal(recentered.coverage,prior.vertical.coverage)
assert.deepEqual(scoreFive(samples,maps,prepareFive(model,0),200).recentered,{...prior.vertical,limit:0})
for(const trace of [[],samples.slice(0,91),samples.map(([t])=>[t,.5,.4])]){
  const r=scoreFive(trace,maps,adjusted,200).recentered
  assert.equal(r.prediction,null)
  assert.equal(r.reversed,null)
}
const key=Object.keys(maps)[0]
const pair={a:maps[key],b:maps[key]}
const equal=prepareVertical(prepareAdaptive(pair,{a:motion[key],b:motion[key]},.04),{gain:1,cross:0})
const tie=scoreFive(samples,pair,prepareFive(equal,.04),200).recentered
assert.equal(tie.prediction,null)
assert.equal(tie.reversed,null)
console.log('PASS drift, 20 frozen videos, unchanged V4, shift cap, coverage, flat signal, ties and reverse')
