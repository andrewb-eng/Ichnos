import {resultSave,savePanel,scores} from './test-results.js'
import {adjustBias} from './point-fit.js'
import {compareGrids} from './grid-compare.js'
import {correctedPoints} from './vertical.js'
import {median,center} from './tracker.js'

const names={grid:'Nine positions',compare:'Compare twice',motion:'Moving target',drift:'Center drift'}
const grid=[[.5,.5],[.16,.2],[.52,.8],[.84,.48],[.16,.8],[.48,.2],[.84,.8],[.16,.52],[.84,.2]]
const percent=n=>(100*n).toFixed(1)+'%'
const signed=n=>(n>0?'+':'')+percent(n)
const distance=([x,y],[a,b])=>Math.hypot(x-a,(y-b)*9/16)

export function goal(test,ms) {
  if(test==='grid') return grid[Math.min(8,Math.floor(ms/2000))]
  if(test==='motion') return [.5+.34*Math.sin(ms*Math.PI/4500),.5+.31*Math.sin(ms*Math.PI/3000)]
  return [.5,.5]
}

// Use the exact pre-candidate marker path. Ignore settling and transition bins.
export function analyze(test,samples,cal) {
  samples=adjustBias(samples,cal.bias?.shift)
  const path=correctedPoints(samples,cal.vertical,cal.delayMs)
  const clock=correctedPoints(samples,cal.vertical,0)
  const rows=path.map((p,i)=>{
    const ms=i*100+50,target=goal(test,ms)
    const settled=test==='grid'?ms%2000>=700 && ms%2000<1900:ms>=700
    return {p,target,settled,error:p && distance(p,target),clock:clock[i] && distance(clock[i],target)}
  })
  const eligible=rows.filter(r=>r.settled)
  const valid=eligible.filter(r=>r.p)
  const result={rows,valid:valid.length,total:eligible.length}
  if(valid.length<eligible.length/2) return result
  const bias=group=>center(group.map(({p,target})=>[p[0]-target[0],p[1]-target[1]]))
  result.error=median(valid.map(r=>r.error))
  result.bias=bias(valid)
  if(test==='grid') {
    result.dots=grid.map((target,j)=>{
      const group=rows.slice(j*20,j*20+20).filter(r=>r.settled && r.p)
      return {target,p:group.length>=6?center(group.map(r=>r.p)):null}
    })
  } else if(test==='motion') {
    const shared=valid.filter(r=>r.clock!==null)
    if(shared.length>=eligible.length/2) result.timing=[median(shared.map(r=>r.clock)),median(shared.map(r=>r.error))]
  } else {
    const early=rows.slice(7,37).filter(r=>r.p),late=rows.slice(-30).filter(r=>r.p)
    if(early.length>=15 && late.length>=15) {
      const start=bias(early)
      result.change=bias(late).map((v,i)=>v-start[i])
    }
  }
  return result
}

export function plot(canvas,rows,second) {
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  ctx.clearRect(0,0,w,h)
  for(const [j,{target:[x,y],p}] of rows.entries()) {
    ctx.beginPath()
    ctx.arc(x*w,y*h,14,0,2*Math.PI)
    if(p) {
      ctx.moveTo(x*w,y*h)
      ctx.lineTo(p[0]*w,p[1]*h)
    }
    for(const [ink,size] of [['#121325',8],[p?'white':'#ff9650',4]]) {
      ctx.strokeStyle=ink;ctx.lineWidth=size;ctx.stroke()
    }
    const q=second?.[j].p
    if(q) {
      ctx.beginPath()
      ctx.moveTo(x*w,y*h)
      ctx.lineTo(q[0]*w,q[1]*h)
      ctx.moveTo(q[0]*w+27,q[1]*h)
      ctx.arc(q[0]*w,q[1]*h,27,0,2*Math.PI)
      for(const [ink,size] of [['#121325',8],['#71d2ff',4]]) {
        ctx.strokeStyle=ink;ctx.lineWidth=size;ctx.stroke()
      }
    }
    if(!p) continue
    const a=p[0]*w,b=p[1]*h
    ctx.beginPath()
    ctx.moveTo(a-20,b);ctx.lineTo(a+20,b)
    ctx.moveTo(a,b-20);ctx.lineTo(a,b+20)
    for(const [ink,size] of [['#121325',10],['#57ff85',5]]) {
      ctx.strokeStyle=ink;ctx.lineWidth=size;ctx.stroke()
    }
  }
}

export const testMenu=`<h3>Test tracking on this clip</h3>
  <p>Follow the dot for 18 seconds. Compare twice repeats Nine positions automatically with the same calibration. Camera stays on between tests. No face recording or clip prediction.</p>
  <div class="actions">${Object.entries(names).map(([id,name])=>'<button class="secondary" data-test="'+id+'">'+name+'</button>').join('')}</div>`

export function bindTests(start) {
  for(const button of document.querySelectorAll('[data-test]')) button.onclick=()=>start(button.dataset.test)
}

export function results(page,test,samples,cal,clip,start,back,retry,before) {
  const r=analyze(test,samples,cal)
  const baseline=before && analyze(test,before,{vertical:cal.original.vertical,delayMs:cal.delayMs})
  const paired=baseline && baseline.dots?.every(d=>d.p) && r.dots?.every(d=>d.p)
  const worst=pass=>pass.dots?.every(d=>d.p)?Math.max(...pass.dots.map((_,j)=>median(pass.rows.slice(j*20,j*20+20)
    .filter(row=>row.settled && row.p).map(row=>row.error)))):undefined
  const unshifted=test==='grid' && cal.bias?.shift?analyze(test,samples,{...cal,bias:null}):null
  const axes=([x,y])=>'X '+signed(x)+' of width, Y '+signed(y)+' of height'
  let detail='Too few readings for a reliable comparison.'
  if(r.dots) detail='Map of median positions. Orange circles have too few readings. Lines pointing out of the image indicate offscreen estimates.'
  if(r.timing) detail='Same intervals, median error without delay correction '+percent(r.timing[0])+', with '+cal.delayMs+' ms correction '+percent(r.timing[1])+'. Lower is better.'
  if(r.change) detail='Change from the first settled three seconds to the last three · '+axes(r.change)+'.'
  page(`<div><div class="kicker">Tracking test · No model shift</div><h2>${names[test]}</h2>
    <p id="measurement">${r.bias?'<strong>'+percent(r.error)+' median error</strong> of video width. ':''}${r.valid} of ${r.total} settled intervals tracked.</p>
    ${baseline?`<p id="pointResult">${paired?'Same frames · Lower is better.<br>Original <strong>'+percent(baseline.error)+'</strong> median · '+percent(worst(baseline))+' worst dot<br>Point-by-point <strong>'+percent(r.error)+'</strong> median · '+percent(worst(r))+' worst dot':'Too few shared readings at one or more dots to compare.'}</p>`:''}
    ${r.bias?'<p>Median bias · '+axes(r.bias)+'. Positive means right or down.</p>':''}
    ${unshifted?.bias?'<p>Same point fit · Before vertical correction '+percent(unshifted.error)+' median, Y '+signed(unshifted.bias[1])+'.</p>':''}
    ${savePanel}
    <p>${detail}</p>
    <div class="actions"><button class="primary" id="checks">Back to recording</button><button class="secondary" id="retry">Recalibrate</button></div>
    ${testMenu}</div>
    <figure><div class="viewer"><video muted playsinline id="testVideo" src="${URL.createObjectURL(clip)}"></video>
    <canvas width="1280" height="720" id="plot"></canvas></div>
    <div class="row live"><strong>Circle · target</strong><strong>Green cross · measured</strong></div>
    <div class="actions"><button id="replayTest" class="secondary">Play replay</button>
    <input type="range" id="at" aria-label="Review tracking" min="0" max="179" value="0">
    ${r.dots?'<button id="map">Show map</button>':''}</div><p id="frameInfo"></p></figure>`,'setup takes')
  resultSave(test,cal,{valid:r.valid,total:r.total,...scores(r),worstDotWidth:worst(r),
    paired:baseline?!!paired:undefined,original:paired?{...scores(baseline),worstDotWidth:worst(baseline)}:undefined,
    beforeVertical:unshifted?{...scores(unshifted),worstDotWidth:worst(unshifted)}:undefined,
    withoutDelayWidth:r.timing?.[0],withDelayWidth:r.timing?.[1],
    changeXWidth:r.change?.[0],changeYHeight:r.change?.[1]})
  const $=s=>document.querySelector(s)
  const video=$('#testVideo'),slider=$('#at'),canvas=$('#plot')
  let animation
  function draw(i) {
    const row=r.rows[i]
    plot(canvas,[row])
    slider.value=i
    $('#frameInfo').textContent=(i/10).toFixed(1)+' s · '+(!row.p?'No gaze signal':percent(row.error)+' of width from target')+(row.settled?'':' · Transition excluded')
  }
  function pause() {
    cancelAnimationFrame(animation)
    video.pause()
    $('#replayTest').textContent='Play replay'
  }
  function update() {
    if(!video.isConnected || video.paused) return
    draw(Math.min(179,Math.floor(video.currentTime*10)))
    animation=requestAnimationFrame(update)
  }
  video.onended=pause
  $('#replayTest').onclick=async()=>{
    if(!video.paused) return pause()
    await video.play()
    $('#replayTest').textContent='Pause replay'
    update()
  }
  slider.oninput=()=>{
    pause()
    video.currentTime=slider.value/10
    draw(Number(slider.value))
  }
  if(r.dots) {
    $('#map').onclick=()=>{
      pause()
      video.currentTime=0
      slider.value=0
      plot(canvas,r.dots)
      $('#frameInfo').textContent='Nine positions · All settled readings'
    }
    $('#map').click()
  } else draw(0)
  $('#checks').onclick=back
  $('#retry').onclick=retry
  bindTests(test=>{pause();start(test)})
}

export function compareResults(page,first,second,cal,key,start,back,retry) {
  const a=analyze('grid',first,cal),b=analyze('grid',second,cal)
  const result=compareGrids(a,b)
  const [title,detail]={
    steady:['Small, stable errors','The estimates stayed close to the dots across both passes. Try Moving target to check timing.'],
    repeatable:['Repeated misses','The same dots missed in similar ways. Recalibrate and repeat to see if the mapping improves.'],
    shift:['Positions changed','Estimates moved between passes. Try Center drift and check whether your head or camera moved.'],
    scatter:['Unsteady readings','Estimates varied while the dot was still. Check lighting and eye visibility, then repeat.'],
    mixed:['Mixed results','No single pattern dominated. Compare the two markers at each dot.'],
    insufficient:['Too few shared dots','Both passes need usable readings at the same six or more positions. Check lighting and keep your eyes visible.']
  }[result.kind]
  const paired=result.kind!=='insufficient'
  page(`<div><div class="kicker">Nine positions · Two passes</div><h2 id="pattern">${title}</h2>
    <p>${detail}</p>
    ${savePanel}
    <p id="paired"><strong>${result.paired} of 9 positions compared</strong> · Same calibration and center correction.</p>
    ${paired?`<p id="errors">Median error · Pass 1 <strong>${percent(result.firstError)}</strong> · Pass 2 <strong>${percent(result.secondError)}</strong></p>
    <p id="variation">Between passes <strong>${percent(result.gap)}</strong> · Within a hold <strong>${percent(result.scatter)}</strong></p>
    <small>All distances are percentages of video width. These patterns suggest what to try next. They cannot establish the cause.</small>`:''}
    <div class="actions"><button class="primary" id="checks">Back to recording</button><button class="secondary" id="retry">Recalibrate</button></div>
    ${testMenu}</div>
    <figure><div class="viewer"><video muted playsinline src="five/${key}.mp4"></video>
    <canvas width="1280" height="720" id="plot"></canvas></div>
    <p>White dot · target &nbsp; Green cross · pass 1 &nbsp; Blue ring · pass 2</p>
    <p>Only positions tracked in both passes appear. Each marker shows the middle position during a hold. Lines can extend offscreen.</p>
    <details><summary>How the comparison works</summary>
    <p>Each paired dot counts once. We compare the median error per dot, distance between passes, and the larger spread around either marker during a hold. We report the median for each measure.</p>
    <p>Six dots must agree for a specific pattern. The pilot rules use 2% of width for small differences and a twofold gap to distinguish patterns. No model shift or automatic refit.</p></details></figure>`,'setup takes')
  resultSave('compare',cal,{firstValid:a.valid,secondValid:b.valid,totalPerPass:a.total,
    sharedDots:result.paired,pattern:result.kind,firstErrorWidth:result.firstError,
    secondErrorWidth:result.secondError,betweenWidth:result.gap,scatterWidth:result.scatter})
  if(result.paired) {
    const keep=(_,j)=>a.dots[j].p && b.dots[j].p
    plot(document.querySelector('#plot'),a.dots.filter(keep),b.dots.filter(keep))
  }
  document.querySelector('#checks').onclick=back
  document.querySelector('#retry').onclick=retry
  bindTests(start)
}
