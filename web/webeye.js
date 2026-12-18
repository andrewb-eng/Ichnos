import {resultSave,savePanel,scores} from './test-results.js'
import {analyze,plot} from './tracking-tests.js'
import {median,observe} from './tracker.js'
import {fitCheck} from './fit-check.js'

const percent=v=>(100*v).toFixed(1)+'%'
const valid=p=>p?.length===2 && p.every(Number.isFinite)
const names=['Center','Top left','Bottom middle','Right middle','Bottom left','Top middle','Bottom right','Left middle','Top right']

// A single request is in flight. Never queue camera frames behind inference.
export function webEye() {
  const worker=new Worker('./webeye-worker.js')
  const holds=new Map()
  let cancel,alternative
  function request(data) {
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail('WebEyeTrack stopped responding.'),data.init?45000:10000)
      function fail(message) {
        clearTimeout(timer)
        reject(Error(message))
      }
      cancel=()=>fail('Comparison ended.')
      worker.onerror=()=>fail('The local WebEyeTrack worker failed to load.')
      worker.onmessage=({data})=>{
        clearTimeout(timer)
        if(data.error) fail(data.error)
        else resolve(data)
      }
      worker.postMessage(data,data.frame?[data.frame]:[])
    })
  }
  return {
    init:()=>request({init:true}),
    async fit() {
      await request({fit:true})
      alternative=fitCheck(Array.from(holds,([target,rows])=>({target,rows})))
      holds.clear()
    },
    get check(){return alternative},
    close(){cancel?.();worker.terminate()},
    async observe(camera,now,support) {
      const frame=await createImageBitmap(camera)
      try {
        const {face,...ours}=observe(camera,frame)
        const target=ours.position && support && now>support.after?support.target:null
        const {point}=await request({now,frame,face,target})
        const matrix=face?.facialTransformationMatrixes?.[0]?.data
        const pose=matrix && [matrix[8],matrix[9]]
        if(target && point) {
          if(!holds.has(target)) holds.set(target,[])
          holds.get(target).push({position:ours.position,pose})
        }
        const extra=ours.position && alternative?.project(ours.position,pose)
        return {...ours,point,extra}
      } finally {frame.close()}
    }
  }
}

export function compareTrackers(rows,cal,check) {
  const other={delayMs:cal.delayMs,vertical:{gain:1,cross:0}}
  const score=(frames,j)=>analyze('grid',frames.filter(row=>valid(row[j])).map(row=>[row[0],...row[j]]),j===1?cal:other)
  const coverage=[score(rows,1).valid,score(rows,2).valid]
  const paired=rows.filter(([,a,b])=>valid(a) && valid(b))
  const ours=score(paired,1),web=score(paired,2)
  const result={coverage,shared:ours.valid,total:ours.total}
  const dots=names.map((name,j)=>{
    const hold=r=>r.rows.slice(j*20,j*20+20).filter(row=>row.settled && row.p)
    const n=hold(ours).length
    const error=r=>median(hold(r).map(row=>row.error))
    return {name,n,ours:n>=6?error(ours):null,web:n>=6?error(web):null}
  })
  result.dots=dots
  if(dots.some(d=>d.n<6)) return result
  // A difference too small to display should not break a tie.
  result.best=percent(ours.error)===percent(web.error)?'Tie':ours.error<web.error?'Ichnos':'WebEyeTrack'
  const summary=({rows,dots,error,bias})=>{
    const spread=dots.map(({p:[x,y]},j)=>median(rows.slice(j*20,j*20+20)
      .filter(row=>row.settled && row.p).map(({p})=>Math.hypot(p[0]-x,(p[1]-y)*9/16))))
    return {dots,error,bias,scatter:median(spread)}
  }
  if(check && paired.every(row=>valid(row[3]))) {
    const {axes,excluded}=check
    result.check={axes,excluded,error:score(paired,3).error}
  }
  return {...result,ours:summary(ours),web:summary(web)}
}

export function comparisonPage(page,r,cal,clip,home) {
  const title=!r.best?'Too few shared readings':r.best==='Tie'?'Tied on this run':r.best+' was closer'
  const bias=({bias:[x,y]})=>'X '+percent(x)+' · Y '+percent(y)
  const value=n=>n===null?'No score':percent(n)
  const detail=(key,label)=>`<p><strong>${label}</strong><br>Worst dot ${percent(Math.max(...r.dots.map(d=>d[key])))} · Within-dot spread ${percent(r[key].scatter)}<br>Median bias ${bias(r[key])}</p>`
  page(`<div><div class="kicker">Nine positions · Same frames · Camera off</div>
    <h2 id="winner">${title}</h2>
    ${r.best?`<p id="trackerScores">Median error as a share of video width. Lower is better.</p>
      <div class="stats"><div><span class="label">Ichnos</span><strong>${percent(r.ours.error)}</strong></div>
      <div><span class="label">WebEyeTrack</span><strong>${percent(r.web.error)}</strong></div></div>`:
      '<p>Each position needs 6 of 12 shared intervals. Check lighting, keep both eyes visible and try again.</p>'}
    <p id="shared"><strong>${r.shared} of ${r.total} settled intervals shared</strong><br>
    Ichnos tracked ${r.coverage[0]} · WebEyeTrack tracked ${r.coverage[1]}.</p>
    <p>One pass measures how closely each estimate followed these dots. The video never adjusts either estimate.</p>
    ${savePanel}
    <button class="primary" id="back">Back to setup</button>
    <details><summary>How it was measured</summary>
    <p>Both used the same nine calibration targets and a separate center cue. Ichnos used its own vertical check. WebEyeTrack used its built-in filter. Both use Ichnos’s ${cal.delayMs} ms delay, the same smoothing and only frames where both returned a reading.</p>
    ${r.best?`<p>Positive bias is right or down. X uses width and Y uses height. Spread is the median distance from each dot’s own measured center, summarized across dots.</p>
    ${detail('ours','Ichnos')}${detail('web','WebEyeTrack')}`:''}
    </details>
    ${r.check?`<details><summary>Experimental Ichnos calibration</summary>
      <p>Same frames · Original ${percent(r.ours.error)} · Experimental ${percent(r.check.error)} median error. The experiment uses the same delay without the original vertical correction.</p>
      <p>${r.check.excluded?'Excluded calibration dot '+r.check.excluded+' because it disagreed with the other eight.':'Kept all nine calibration dots.'}
      ${r.check.axes?'Adjusted for head movement on '+r.check.axes+' of 2 axes.':'Too little consistent motion for a head adjustment.'} This check never changes the tracker or the comparison above.</p></details>`:''}</div>
    <figure>${r.best?`<div class="viewer"><video muted playsinline src="five/${clip}.mp4"></video>
      <canvas width="1280" height="720" id="plot"></canvas></div>
      <p>White target · Green cross for Ichnos · Blue ring for WebEyeTrack</p>`:''}
    <details ${r.best?'':'open'}><summary>Error by position</summary>
    <table><thead><tr><th>Target</th><th>Shared</th><th>Ichnos</th><th>WebEyeTrack</th></tr></thead>
    <tbody>${r.dots.map(d=>`<tr><td>${d.name}</td><td>${d.n}/12</td><td>${value(d.ours)}</td><td>${value(d.web)}</td></tr>`).join('')}</tbody></table>
    <small>Markers show median locations. The table shows median distance from each target.</small></details></figure>`,'setup takes')
  const tracker=key=>r.best?{...scores(r[key]),scatterWidth:r[key].scatter,
    worstDotWidth:Math.max(...r.dots.map(d=>d[key]))}:undefined
  resultSave('webeye',cal,{shared:r.shared,total:r.total,pursuitValid:r.coverage[0],webEyeValid:r.coverage[1],
    best:r.best || null,pursuit:tracker('ours'),webEyeTrack:tracker('web'),experimentalErrorWidth:r.check?.error})
  if(r.best) plot(document.querySelector('#plot'),r.ours.dots,r.web.dots)
  document.querySelector('#back').onclick=home
}
