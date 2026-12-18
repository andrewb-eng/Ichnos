import assert from 'node:assert/strict'
import {biasFit,biasTargets,adjustBias} from '../web/point-fit.js'
import {analyze,goal} from '../web/tracking-tests.js'
import {checkTake,targets} from '../web/take-check.js'

const checks=[[.27,.29],[.73,.29],[.73,.71],[.27,.71],[.5,.5]]
function simulate(dots,offsets,cue=0) {
  return dots.map(([x,y],i)=>({target:[x,y],p:[x,y+cue+(offsets[i]??0)]}))
}
const fit=(a,b=a,cue=0)=>biasFit(simulate(biasTargets,a,cue),simulate(checks,b,cue))
const down=Array(4).fill(.107),up=Array(4).fill(-.04)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9)
const bias=fit(down)
close(bias.shift,.08)
close(fit(up).shift,-.04)
close(fit([],[],.107).shift,0)
close(fit([.1,.1,-.1,-.1]).shift,0)
close(fit(down,up).shift,0)
close(fit(down,[.08,.08,.08,-.08]).shift,0)
close(fit(down,down,.04).shift,.08)
const cal={vertical:{gain:1,cross:0},delayMs:0}
const samples=Array.from({length:180},(_,i)=>{
  const t=i*100+50,[x,y]=goal('grid',t)
  return [t,x,y+(i<20?0:.107)]
})
const before=analyze('grid',samples,cal)
const after=analyze('grid',samples,{...cal,bias})
close(before.bias[1],.107)
close(after.bias[1],.027)
close(after.dots[0].p[1],.5)
close(after.error,.027*9/16)
assert.equal(after.valid,108)
const readings=targets.map(([x,y])=>Array.from({length:6},(_,i)=>[i*100+50,x,y+.107+.04]))
assert.equal(checkTake(readings,cal,[0,.04]).pass,false)
const corrected=checkTake(readings,{...cal,bias},[0,.04])
assert.ok(corrected.pass)
close(corrected.error,after.error)
assert.equal(checkTake(readings,{...cal,bias},[0,-.08]).pass,false)
assert.deepEqual(adjustBias(samples,0),samples)
console.log('PASS 108/108 Y +10.7% to +2.7%, cap, center, sign reversal, inconsistent checks, unchanged recording thresholds')
