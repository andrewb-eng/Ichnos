import {calibrate,center,median} from './tracker.js'

// Estimate each eye/pose relationship only while the same target is held.
// Differences between targets could instead be deliberate gaze changes.
function poseSlope(holds,axis) {
  let xx=0,xy=0,yy=0,n=0
  for(const {rows} of holds) {
    if(rows.some(r=>!Number.isFinite(r.pose?.[axis]))) return 0
    const mean=key=>rows.reduce((s,r)=>s+r[key][axis],0)/rows.length
    const x=mean('pose'),y=mean('position')
    for(const r of rows) {
      const a=r.pose[axis]-x,b=r.position[axis]-y
      xx+=a*a; xy+=a*b; yy+=b*b; n++
    }
  }
  // Pilot guard. Skip an axis with little rotation or weak agreement.
  return xx/n>=.01**2 && yy>0 && xy*xy>=.5*xx*yy?xy/xx:0
}

export function fitCheck(holds) {
  const slopes=[0,1].map(j=>poseSlope(holds,j))
  const poses=holds.flatMap(h=>h.rows.map(r=>r.pose))
  const axes=slopes.filter(Boolean).length
  const origin=axes && center(poses)
  const adjust=(position,pose)=>position.map((v,j)=>slopes[j]
    ?v-slopes[j]*Math.max(-.05,Math.min(.05,pose[j]-origin[j])):v)
  const pairs=holds.map(({target,rows})=>[
    ...center(rows.map(r=>adjust(r.position,r.pose))),...target])
  // Drop at most one calibration dot. Eight others must form a consistent map.
  let fit=calibrate(pairs),excluded=null
  const candidates=[]
  for(let i=0;i<pairs.length;i++) {
    const other=pairs.filter((_,j)=>j!==i)
    const trial=calibrate(other)
    if(!trial) continue
    const miss=pair=>{
      const [x,y]=trial(pair)
      return Math.hypot(x-pair[2],(y-pair[3])*9/16)
    }
    const errors=other.map(miss)
    if(median(errors)<=.06 && miss(pairs[i])>Math.max(.12,3*Math.max(...errors)))
      candidates.push({fit:trial,excluded:i+1})
  }
  if(candidates.length===1) ({fit,excluded}=candidates[0])
  if(!fit) return null
  return {axes,excluded,project:(position,pose)=>axes && !pose?null:fit(adjust(position,pose))}
}
