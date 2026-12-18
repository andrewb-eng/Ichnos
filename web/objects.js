import { correctedPoints } from './vertical.js'

export const blockSize=12
export const settleMs=800
export const scoreMs=moving=>moving?5000:2000
const numbers=[1,2,3,4]
const diameters=[.18,.12,.07]

function shuffle(items) {
  for(let i=items.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1))
    ;[items[i],items[j]]=[items[j],items[i]]
  }
  return items
}

// Balance both target number and starting corner within each size.
export function objectOrder() {
  return [false,true].flatMap(moving=>shuffle(diameters.flatMap(diameter=>{
    const corners=shuffle([0,1,2,3])
    return numbers.map((actual,i)=>{
      const slots=shuffle(corners.filter(c=>c!==corners[i]))
      slots.splice(actual-1,0,corners[i])
      return {actual,moving,diameter,slots,direction:Math.random()<.5?-1:1}
    })
  })))
}

// Normalized 16:9 coordinates. Vary each speed without letting neighbors overlap.
export function positions({moving,slots,direction},ms) {
  const t=moving?ms/1000:0
  return slots.map((slot,i)=>{
    const angle=(slot+.5)*Math.PI/2+direction*(.83*t+.14*Math.sin((1+i*.35)*t))
    return [.5+.35*Math.cos(angle),.5+.32*Math.sin(angle)]
  })
}

export function scoreObjects(samples,calibration,trial) {
  const bins=scoreMs(trial.moving)/100
  const points=correctedPoints(samples,calibration.vertical,calibration.delayMs)
  const votes=[0,0,0,0]
  let tracked=0,error=0
  for(let i=0;i<bins;i++) {
    const point=points[settleMs/100+i]
    if(!point) continue
    tracked++
    const centers=positions(trial,settleMs+100*i+50)
    const distances=centers.map(([x,y])=>Math.hypot(point[0]-x,(point[1]-y)*9/16))
    const index=distances.findIndex(d=>d<=trial.diameter/2)
    if(index>=0) votes[index]++
    error+=distances[trial.actual-1]
  }
  const prediction=numbers.find(n=>votes[n-1]>bins/2)??null
  const onTarget=votes[trial.actual-1]
  const wrong=votes.reduce((sum,n)=>sum+n,0)-onTarget
  return {...trial,prediction,hit:prediction===trial.actual,bins,tracked,onTarget,wrong,
    outside:tracked-onTarget-wrong,coverage:tracked/bins,meanDistance:tracked?error/tracked:null}
}

export const objectHelp=`
  <h2>Which circle did you follow?</h2>
  <p>Memorize the number, look at the center dot, then keep your eyes on the middle of that circle. After 12 static trials, the circles start moving. You can recalibrate at the break.</p>
  <p>Each size appears four times per block. The diameters are 18%, 12% and 7% of the calibrated area’s width. Each number is the target once per size.</p>
  <p>After 0.8 seconds to find the target, we check gaze every 100 ms for 2 seconds when still or 5 seconds in motion. V4 corrects for tracking delay and vertical error. A circle must contain your gaze for more than half of all intervals to win.</p>
  <p>Missing readings and looks outside every circle give no votes. Unknown predictions count as misses. The score assumes you followed the instruction.</p>
  <p>Only trial summaries and calibration statistics stay in this browser. Camera frames and gaze paths are never saved. Escape ends the session.</p>`

const disc=n=>`<span class="disc disc-${n}">${n}</span>`
export const discs=numbers.map(disc).join('')
export const objectIntro=`<div>
    <div class="kicker">Object accuracy · V4</div>
    <h1>Follow the<br><span>number.</span></h1>
    <p class="intro">Can the camera tell which circle you’re looking at? Find your number among four circles, first at rest and then in motion.</p>
    <div class="controls">
      <div class="facts"><span><strong>12 static</strong>Hold your gaze</span><span><strong>12 moving</strong>Follow the circle</span><span><strong>3 sizes</strong>Per test</span></div>
      <button id="begin" class="primary wide">Set up camera</button>
      <div class="note">Camera images and gaze paths are never saved.</div>
    </div></div>
    <figure>
      <div class="filmhead"><span>Try following 3</span><span>Preview</span></div>
      <div class="viewer" id="demo">${discs}</div>
      <figcaption class="legend"><span>Look at the center of the circle.</span><button id="motion">Play motion</button></figcaption>
    </figure>`

export function drawObjects(field,trial,ms) {
  positions(trial,ms).forEach(([x,y],i)=>{
    const style=field.children[i].style
    style.left=x*100+'%'
    style.top=y*100+'%'
    style.width=trial.diameter*100+'%'
  })
}

export function objectResults(rows,percent) {
  return [false,true].map(moving=>{
    const block=rows.filter(r=>r.moving===moving)
    if(!block.length) return ''
    const measured=block.filter(r=>!r.interrupted)
    const sum=key=>measured.reduce((n,r)=>n+r[key],0)
    const bins=sum('bins')
    const hits=block.filter(r=>r.hit).length
    const distance=measured.reduce((n,r)=>n+r.meanDistance*r.tracked,0)
    const bySize=diameters.map(size=>{
      const group=block.filter(r=>r.diameter===size)
      return group.length?Math.round(size*100)+'% width · '+group.filter(r=>r.hit).length+'/'+group.length:null
    }).filter(Boolean)
    return `<div class="panel">
      <div class="row"><strong>${moving?'Moving':'Static'} · ${hits} / ${block.length} correct</strong><strong>${percent(hits/block.length)}</strong></div>
      <p class="row">${bySize.map(label=>'<small>'+label+'</small>').join('')}</p>
      ${bins?`<table><thead><tr><th>On target</th><th>Wrong circle</th><th>Outside</th><th>Coverage</th></tr></thead>
      <tbody><tr>${['onTarget','wrong','outside','tracked'].map(key=>'<td>'+percent(sum(key)/bins)+'</td>').join('')}</tr></tbody></table>
      <small>Mean distance from target center · ${sum('tracked')?percent(distance/sum('tracked'))+' of field width':'No signal'}</small>`:''}
      <details ${block.some(r=>r.interrupted)?'open':''}><summary>Trial details</summary>
      <div class="table-scroll"><table><thead><tr><th>Trial</th><th>Size</th><th>Target</th><th>Guess</th><th>On target</th><th>Coverage</th></tr></thead>
      <tbody>${block.map((r,i)=>`<tr><td>${i+1}</td><td>${Math.round(r.diameter*100)}%</td><td>${r.actual}</td>
      <td class="${r.hit?'good':'bad'}">${r.interrupted?'Interrupted':r.prediction??'Unknown'}</td>
      <td>${r.interrupted?'N/A':percent(r.onTarget/r.bins)}</td><td>${r.interrupted?'N/A':percent(r.coverage)}</td></tr>`).join('')}</tbody></table></div></details></div>`
  }).join('')
}
