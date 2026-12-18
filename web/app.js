import { films as fifth } from './five-films.js'
import { checkDrift } from './recenter.js'
import { films } from './films.js'
import { films as fresh } from './new-films.js'
import { films as fourth } from './four-films.js'
import { fitVertical } from './vertical.js'
import { duration, target, measureLag } from './adaptive.js'
import { aboutTwenty, intro, atlas, comparison, comparisonPanel } from './twenty.js'
import { prepare, observe, calibrate, center, median } from './tracker.js'

const demo = new URLSearchParams(location.search).has('record') ? await import('./record-mode.js') : null
const blind = !demo && new URLSearchParams(location.search).has('blind') ? await import('./blind.js') : null
const five = !!demo || !!blind || new URLSearchParams(location.search).has('v5')
const four = five || new URLSearchParams(location.search).has('v4')
const three = four || new URLSearchParams(location.search).has('v3')
const twenty = three || new URLSearchParams(location.search).has('unisal')
const pool=blind?blind.films:five?fifth:four?fourth:three?fresh:films
const library = twenty ? null : (await import('./library.js')).library
const $ = selector => document.querySelector(selector)
const main = $('#main'), stage = $('#stage'), movie = $('#movie'), camera = $('#camera')
const names = {street:'Street', bumblebee:'Bumblebee', holsten_gate:'Holsten Gate', doves:'Doves', ducks_children:'Duck pond', puppies:'Puppies'}
const keys = Object.keys(twenty ? pool : names)
let blindFilms=blind?.films
const clipName = key => names[key] || films[key]?.name || fresh[key]?.name || fourth[key]?.name || fifth[key]?.name || blindFilms?.[key]?.name
const runName = size => size===20?'UNISAL · 20 clips':size===6?'Practice':'Accuracy test'
const percent = x => (100*x).toFixed(1)+'%'
const count = rows => rows.filter(row=>row.hit).length
const paired = run => run.size===20 && run.rows.every(r=>r.timing)
const triple = run => paired(run) && run.rows.every(r=>r.adaptive)
const hasVertical = run => triple(run) && run.rows.every(r=>r.vertical)
const hasFive = run => hasVertical(run) && run.rows.every(r=>r.recentered)
const historyScore = run => hasFive(run)
  ? 'V4 '+run.rows.filter(r=>r.vertical.hit).length+'/'+run.rows.length+' · V5 '+run.rows.filter(r=>r.recentered.hit).length+'/'+run.rows.length
  : hasVertical(run)
  ? 'V3 '+run.rows.filter(r=>r.adaptive.hit).length+'/'+run.rows.length+' · V4 '+run.rows.filter(r=>r.vertical.hit).length+'/'+run.rows.length
  : paired(run)
  ? 'V1 '+count(run.rows)+'/'+run.rows.length+' · V2 '+comparison(run.rows).correct+'/'+run.rows.length+
    (triple(run)?' · V3 '+comparison(run.rows,'adaptive','timing').correct+'/'+run.rows.length:'')
  : count(run.rows)+'/'+run.rows.length+' correct'
const pad = n => String(n).padStart(2,'0')
const arrow = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 12h17M14 5l7 7-7 7"/></svg>'
const lock = '<svg width="14" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="8" width="12" height="9" rx="2"/><path d="M5 8V5a3 3 0 0 1 6 0v3"/></svg>'
const playIcon = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>'
const pauseIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4h5v16H5zM14 4h5v16h-5z"/></svg>'
let mode = twenty ? 20 : 6, session, stream, frameId, frameHook, projecting, samples, previewId
let worker
const storeKey = 'pursuit.runs.v1'
const modal = $('#modal')
const history = () => JSON.parse(localStorage.getItem(storeKey) || '[]')
const active = () => session && !session.ended
const completeRun = run => run.rows.length===run.size && !run.rows.some(r=>r.interrupted)
function showStage(show) {
  stage.hidden=!show
  main.inert=show
  $('header').inert=show
}

function page(html, style='block') {
  cancelAnimationFrame(previewId)
  if(demo && $('#testVideo')) URL.revokeObjectURL($('#testVideo').src)
  main.innerHTML = '<section class="'+style+'">'+html+'</section>'
  window.scrollTo(0,0)
}
function action(id, label, primary=true) {
  return '<button id="'+id+'" class="'+(primary?'primary':'secondary')+'">'+label+'</button>'
}
function dialog(html) {
  $('#content').innerHTML = html
  modal.showModal()
}
$('.close').onclick = () => modal.close()
$('#about').onclick = () => dialog(twenty ? aboutTwenty(pool,three,four,five) : `
  <h2>How it works</h2>
  <p>People often look at the same parts of a scene at the same time. Each of these clips has a reference path built from 43 to 50 viewers in a University of Lübeck eye-tracking study.</p>
  <h3>What does the model see?</h3>
  <p>After calibration, MediaPipe measures your iris position on this Mac. A separate matcher receives only time and estimated gaze coordinates. It ranks all six paths by how closely their movements match yours over 18 seconds.</p>
  <h3>How is it scored?</h3>
  <p>Practice shows a gaze comparison after each clip. The accuracy test shuffles five copies of each clip and hides predictions until the end. The goal is 21 correct out of 30. Random guessing averages 5 out of 30. Clips with less than 50% tracking coverage or no usable movement count as misses.</p>
  <h3>What stays on this Mac?</h3>
  <p>Video frames and gaze paths are processed in memory. Only scores, clip labels and quality statistics are saved in this browser. The camera shuts off when a session ends. Press Escape to stop during a trial.</p>
  <p><a href="https://www.inb.uni-luebeck.de/index.php?id=515" target="_blank" rel="noreferrer">Study and footage by Dorr et al. (2010)</a></p>`)
$('#history').onclick = () => {
  const runs = history().reverse()
  dialog('<h2>Results</h2>'+(runs.length ? runs.map((run,i)=>`
    <div class="panel"><div class="row"><strong>${run.clipSet==='blind-20'?'Blind · 20 clips':runName(run.size)} · ${historyScore(run)}</strong><button data-run="${i}">Details</button></div>
    <small>${run.started} · ${completeRun(run)?'Complete':'Incomplete'}</small></div>`).join('') :
    '<p>Your practice and test results will appear here after your first trial.</p>'))
  document.querySelectorAll('[data-run]').forEach(b=>b.onclick=async()=>{
    const run=runs[b.dataset.run]
    if(run.clipSet==='blind-20' && !blindFilms) blindFilms=(await import('./blind-films.js')).films
    modal.close()
    summary(run)
  })
}
function home() {
  session = null
  $('#exit').hidden = true
  $('nav').hidden = !!blind
  if(twenty) {
    if(demo) demo.home(page)
    else if(blind) page(blind.intro,'setup')
    else page(intro(lock,pool,three,four,five),'home twenty')
    const button=$('#begin')
    worker=new Worker(blind?'./blind-worker.js':'./heat-worker.js'+(demo?'?v5&record':five?'?v5':four?'?v4':three?'?v3':''),{type:'module'})
    worker.onerror=()=>{
      if(active()) finish('The UNISAL matcher stopped. Reopen the local app.')
      else button.textContent='Could not load all 20 heatmaps. Reload to retry.'
    }
    worker.onmessage=({data})=>{
      if(!button.isConnected) return
      if(!demo && !blind) atlas(data.preview,playIcon,pauseIcon)
      worker.onmessage=({data})=>{
        if(!active()) return
        if(data.prepared) {
          clearTimeout(session.timer)
          return ready(session.calibrations.at(-1).medianError)
        }
        if(demo) return reviewTake(data)
        record(data)
      }
      if(demo) return demo.enable(button,begin)
      button.innerHTML='Set up camera '+arrow
      button.disabled=false
      button.onclick=begin
    }
    return
  }
  page(`<div>
    <div class="kicker">Webcam experiment</div>
    <h1>Which clip are<br><span>you watching?</span></h1>
    <p class="intro">Watch an 18-second clip. Ichnos uses your eye movements to guess which of six videos you saw.</p>
    <div class="controls">
      <div class="modes" role="group" aria-label="Session type">
        <button data-size="6">Practice<small>6 trials · Instant results</small></button>
        <button data-size="30">Accuracy test<small>30 trials · Blind scoring</small></button>
      </div>
      <button id="begin" class="primary wide">Set up camera ${arrow}</button>
      <div class="note">${lock} Camera images stay on this Mac.</div>
      <a class="switch" href="/?v3">Compare all three methods on 20 new clips</a>
    </div></div>
    <figure>
      <div class="filmhead"><span>Clip library</span><span id="idx"></span></div>
      <div class="viewer"><video id="sample" muted playsinline preload="auto"></video>
        <canvas id="trace" width="1280" height="720"></canvas>
        <div class="overlay"><strong id="sampleName"></strong><button id="play" aria-label="Play preview">${playIcon}</button></div>
      </div>
      <div class="strip">${keys.map(k=>`<button data-key="${k}" aria-label="Preview ${names[k]}"><img src="clips/${k}.jpg" alt=""></button>`).join('')}</div>
      <figcaption class="legend"><span class="key">Reference gaze</span><span id="clock">00:00 / 00:18</span></figcaption>
    </figure>`, 'home')
  const choose = n=>{
    mode=n
    document.querySelectorAll('[data-size]').forEach(b=>b.setAttribute('aria-pressed',n===Number(b.dataset.size)))
  }
  document.querySelectorAll('[data-size]').forEach(b=>b.onclick=()=>choose(+b.dataset.size))
  choose(mode)
  $('#begin').onclick = begin
  const v = $('#sample')
  let key
  function update() {
    if (!v.isConnected) return
    $('#clock').textContent = '00:'+pad(Math.floor(v.currentTime))+' / 00:18'
    drawTrace($('#trace'),library[key],v.currentTime)
    cancelAnimationFrame(previewId)
    if (!v.paused) previewId=requestAnimationFrame(update)
  }
  function select(k) {
    key=k
    v.pause()
    v.poster='clips/'+k+'.jpg'
    v.src='clips/'+k+'.mp4'
    v.onloadedmetadata=update
    v.onseeked=()=>{if(v.paused) update()}
    $('#idx').textContent = pad(keys.indexOf(k)+1)+' / 06'
    $('#sampleName').textContent=names[k]
    document.querySelectorAll('[data-key]').forEach(b=>b.setAttribute('aria-pressed',k===b.dataset.key))
    update()
  }
  document.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>select(b.dataset.key))
  $('#play').onclick=()=>v.paused?v.play():v.pause()
  v.onplay=()=>{ if(!v.isConnected) return; $('#play').innerHTML=pauseIcon; $('#play').setAttribute('aria-label','Pause preview'); update() }
  v.onpause=()=>{ if(v.isConnected){$('#play').innerHTML=playIcon; $('#play').setAttribute('aria-label','Play preview')} }
  select('street')
}
function drawTrace(canvas,trace,time) {
  const ctx=canvas.getContext('2d')
  const i=Math.min(179,Math.floor(time*10))
  ctx.clearRect(0,0,1280,720)
  ctx.shadowColor='#071530aa'; ctx.shadowBlur=5
  ctx.lineWidth=4; ctx.strokeStyle='#66ffda'; ctx.fillStyle='#66ffda'
  for(let j=Math.max(1,i-22); j<=i; j++) {
    ctx.globalAlpha=(23-i+j)/23
    ctx.beginPath();ctx.moveTo(trace[j-1][0]*1280,trace[j-1][1]*720)
    ctx.lineTo(trace[j][0]*1280,trace[j][1]*720);ctx.stroke()
  }
  ctx.globalAlpha=1
  const x=trace[i][0]*1280,y=trace[i][1]*720
  ctx.beginPath();ctx.arc(x,y,31,0,2*Math.PI);ctx.stroke()
  ctx.beginPath();ctx.arc(x,y,7,0,2*Math.PI);ctx.fill()
}
function stopCamera() {
  frameHook=null
  if(frameId) camera.cancelVideoFrameCallback(frameId)
  if(stream) stream.getTracks().forEach(t=>t.stop())
  stream=null
  camera.srcObject=null
  $('#status').classList.remove('active')
  $('#status span').textContent='Camera off'
}
function stopStage() {
  frameHook=null
  cancelAnimationFrame(session?.probeFrame)
  showStage(false)
  stage.classList.remove('watching')
  movie.onended=movie.onerror=null
  movie.pause()
  if(movie.src.startsWith('blob:')) URL.revokeObjectURL(movie.src)
  movie.removeAttribute('src')
  movie.load()
  samples=null
  $('#dot').hidden=true
}
function finish(message='',report) {
  if (!active()) return
  const run=session
  run.ended=true
  clearTimeout(run.timer)
  if(demo) {
    run.pair?.close()
    run.cancel?.abort()
    run.inFlight=null
    run.take=null
  }
  if(run.inFlight) {
    const row={actual:run.inFlight,prediction:null,hit:false,coverage:0,ranking:[],interrupted:true}
    if(twenty) row.timing={prediction:null,hit:false,ranking:[],reversed:null}
    if(three) row.adaptive={prediction:null,hit:false,ranking:[],reversed:null}
    if(four) row.vertical={prediction:null,hit:false,ranking:[],reversed:null}
    if(five) {
      row.recentered={prediction:null,hit:false,ranking:[],reversed:null}
      row.drift=run.drift ?? {checks:0,flags:[],accepted:false}
    }
    run.rows.push(row)
    run.inFlight=null
  }
  if(blind && !completeRun(run)) {
    if(run.rows.length) message=(message+' Test incomplete. No guesses shown or saved.').trim()
    run.rows=[]
    run.gaze=null
  }
  if(run.rows.length) save()
  stopCamera()
  stopStage()
  worker?.terminate()
  projecting=null
  $('#exit').hidden=true
  $('nav').hidden=!!demo || !!blind
  if(report) {
    session=null
    report()
  } else if(run.rows.length) summary(run,message)
  else if(message) {
    page(`<h2>Session stopped</h2><p id="error"></p><div class="actions">${action('back','Back to setup')}</div>`)
    $('#error').textContent=message
    $('#back').onclick=home
  } else home()
}
function failure(error) {
  console.error(error)
  const messages = {NotAllowedError:'Camera permission was blocked. Allow camera access for this site in Chrome and for Chrome in macOS System Settings, then try again.',NotFoundError:'No camera found. Check that the MacBook camera is available.',NotReadableError:'The camera could not start. Close other apps that are using it and retry.'}
  finish(messages[error.name] || error.message || 'The browser reported an unexpected error.')
}
$('#exit').onclick=()=>finish()
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && active()) finish()
})
window.addEventListener('pagehide',()=>{if(active()) finish()})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && active() && !stage.hidden) finish('The tab was hidden during the experiment.')
})
window.addEventListener('resize',()=>{
  if(active() && (projecting || (session.pair && !stage.hidden))) finish('Window dimensions changed during or after calibration. Restart to recalibrate.')
})
async function tick(now,meta) {
  if (!active()) return
  const run=session
  try {
    const ms=demo && (session.inFlight || session.probing) ? movie.currentTime*1000 : null
    if(run.pair) {
      frameId=camera.requestVideoFrameCallback(tick)
      const hook=frameHook
      if(!hook || run.busy) return
      run.busy=true
      const reading=await run.pair.observe(camera,now,hook.support)
      if(active() && session===run && hook===frameHook) hook({...reading,now,ms})
      run.busy=false
      return
    }
    const observation=observe(camera)
    frameHook?.({...observation,now,ms},meta)
    if(active()) frameId=camera.requestVideoFrameCallback(tick)
  } catch(error) {if(run===session && active()) failure(error)}
}
async function begin(choice) {
  if(active()) return
  const start = new Date()
  const run=session={started:start.toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})+' PT',
    id:crypto.randomUUID(),size:mode,rows:[],calibrations:[]}
  if(three && !demo && $('#replay').checked) run.gaze=[]
  if(blind) run.clipSet='blind-20'
  $('nav').hidden=true; $('#exit').hidden=false
  try {
    if(demo && choice==='webeye') {
      page('<h2>Loading WebEyeTrack</h2><p>Preparing the local model before camera access. Escape cancels.</p>')
      run.pair=demo.webEye()
      await run.pair.init()
      if(!active() || session!==run) return
    }
    page(`<div class="kicker">Camera setup</div><h2>Allow camera access</h2><p>Choose your MacBook camera if Chrome asks. Ichnos never requests the microphone.</p>`)
    const constraints={width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30},facingMode:'user'}
    const opened=await navigator.mediaDevices.getUserMedia({video:constraints,audio:false})
    if (!active() || run!==session) {opened.getTracks().forEach(t=>t.stop());return}
    stream=opened
    const cameras=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput')
    if (!active() || run!==session) return
    const builtIn=cameras.find(d=>/MacBook|FaceTime HD/i.test(d.label))
    if (builtIn && stream.getVideoTracks()[0].getSettings().deviceId!==builtIn.deviceId) {
      stream.getTracks().forEach(t=>t.stop())
      const replacement=await navigator.mediaDevices.getUserMedia({video:{...constraints,deviceId:{exact:builtIn.deviceId}},audio:false})
      if (!active() || run!==session) {replacement.getTracks().forEach(t=>t.stop());return}
      stream=replacement
    }
    const device=stream.getVideoTracks()[0]
    device.onended=()=>{if(run===session) finish('Your camera disconnected.')}
    $('#status').classList.add('active')
    $('#status span').textContent='Camera on'
    camera.srcObject=stream
    await Promise.all([camera.play(),prepare(!!run.pair)])
    if (!active() || run!==session) return
    if(!twenty) {
      worker=new Worker('./worker.js',{type:'module'})
      worker.onmessage=({data})=>record(data)
      worker.onerror=()=>finish('The scoring worker failed to load. Reopen the local app.')
    }
    setup()
    frameId=camera.requestVideoFrameCallback(tick)
  } catch(error){if(run===session && active()) failure(error)}
}
function setup(reason='') {
  if(session.pair && reason) return finish(reason)
  projecting=null
  page(`<div><div class="kicker">${demo?'Retake':runName(mode)} · Camera setup</div>
    <h2>Line up your eyes</h2><p id="reason"></p>
    <ol><li>Use even light from the front. Keep your whole face in the frame.</li>
    <li>Turn off Center Stage, maximize this window and rest your head comfortably.</li>
    <li>Look directly at each dot. Move only your eyes and blink normally.</li>${three?'<li>After the fixed dots, follow the moving dot for nine seconds.</li>':''}</ol>
    ${demo && !session.pair?`<label class="opt"><input id="pointFit" type="checkbox" ${session.localFit?'checked':''}><span>Calibrate each point
      <small>Experimental · Match each calibration dot and blend between dots. Test against the original with Nine positions.</small></span></label>
      <label id="biasOption" class="opt" ${session.localFit?'':'hidden'}><input id="biasFit" type="checkbox" ${session.biasFit?'checked':''}><span>Correct vertical bias
      <small>Five extra dots. Apply a shift only if separate checks improve.</small></span></label>`:''}
    <button id="calibrate" class="primary" disabled>Start calibration ${arrow}</button>
    </div><figure><div class="viewer"><canvas id="preview" width="960" height="540"></canvas></div>
    <div class="row live"><span id="quality">Finding your eyes…</span><span id="fps"></span></div>
    <small id="device"></small></figure>`,'setup')
  $('#reason').textContent=reason
  $('#device').textContent=stream.getVideoTracks()[0].label
  const ctx=$('#preview').getContext('2d')
  const prior=demo && !session.pair && !reason && demo.prior(camera)
  if(demo) $('#reason').textContent=reason || 'The square marks the recorded crop. Center your face in it.'+(prior?' Reuse calibration only if your posture and screen are unchanged.':'')
  if(session.pair) $('#reason').textContent='Ichnos vs WebEyeTrack · Calibrate both trackers. The nine-position test starts automatically after the moving dot.'
  if(prior) {
    $('#calibrate').insertAdjacentHTML('beforebegin','<button id="reuse" class="primary" disabled>Reuse calibration</button> ')
    $('#calibrate').className='secondary'
    $('#reuse').onclick=()=>{
      frameHook=null
      projecting=prior.fit
      session.calibrations.push(prior.cal)
      prepareMaps(prior.cal)
    }
  }
  if(demo && !session.pair) $('#pointFit').onchange=()=>{$('#biasOption').hidden=!$('#pointFit').checked}
  const history=[]
  frameHook=({position,point,irises,error,now})=>{
    ctx.drawImage(camera,0,0,960,540)
    if(demo) {
      ctx.strokeStyle='white';ctx.lineWidth=2
      ctx.strokeRect(210,1,540,538)
    }
    history.push([now,!!position && (!session.pair || !!point)])
    while(history[0][0]<now-1000) history.shift()
    for(const p of irises||[]) {
      ctx.strokeStyle='#66ffda';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x*960,p.y*540,13,0,Math.PI*2);ctx.stroke()
    }
    const valid=history.filter(r=>r[1]).length
    const ready=valid>=8 && valid/history.length>0.7
    $('#quality').textContent=ready?'Both eyes visible':(error||(session.pair && !point?'WebEyeTrack needs both eyes open':'Checking stability…'))
    $('#fps').textContent=history.length+' fps'
    $('#calibrate').disabled=!ready
    if(prior) $('#reuse').disabled=!ready
  }
  $('#calibrate').onclick=calibration
}

function showDot(x,y) {
  const w=Math.min(innerWidth,innerHeight*16/9), h=w*9/16
  const dot=$('#dot')
  dot.style.left=innerWidth/2+w*(x-0.5)+'px'
  dot.style.top=innerHeight/2+h*(y-0.5)+'px'
  dot.hidden=false
}
function calibration() {
  if(!stage.hidden) return
  if(demo && !session.pair) {
    session.localFit=$('#pointFit').checked
    session.biasFit=session.localFit && $('#biasFit').checked
  }
  projecting=null
  showStage(true)
  $('#cue').textContent='Follow the dot with your eyes · Esc to end'
  const targets=[[.5,.5],[.1,.15],[.5,.15],[.9,.15],[.9,.5],[.9,.85],[.5,.85],[.1,.85],[.1,.5]]
  const validation=[[.27,.29],[.73,.29],[.73,.71],[.27,.71],[.5,.5]]
  const extra=session.biasFit?demo.biasTargets:[]
  const sequence=[...targets,...extra,...validation]
  const rows=[]
  function dot() {
    const i=rows.length
    const [x,y]=sequence[i]
    showDot(x,y)
    $('#progress').textContent=i<9?'Calibration   '+(i+1)+' / 9':
      i<9+extra.length?'Vertical calibration · '+(i-8)+' / 5':'Validation   '+(i-8-extra.length)+' / 5'
    const start=performance.now(), readings=[]
    frameHook=({position,point,now})=>{
      if(position && (!session.pair || point) && now-start>520) readings.push(position)
      if(now-start>3000) {
        showStage(false)
        return setup('Tracking dropped during calibration. Check your lighting and try again.')
      }
      if(now-start<1180 || readings.length<6) return
      rows.push([...center(readings),x,y])
      if(session.pair && rows.length===9) {
        const run=session
        frameHook=null
        $('#progress').textContent='Fitting WebEyeTrack · Keep looking at the dot'
        run.pair.fit().then(()=>{
          if(active() && run===session) dot()
        }).catch(error=>{if(active() && run===session) failure(error)})
        return
      }
      if(rows.length<sequence.length) return dot()
      frameHook=null
      showStage(false)
      const base=calibrate(rows.slice(0,9))
      if(!base) return setup('Eye movements were too small to map. Follow each dot and try again.')
      // An unusable sector rules out the local warp, not the independently checked standard fit.
      const local=session.localFit && demo.pointFit(rows.slice(0,9),base)
      const fit=local || base
      const checks=[]
      const errors=rows.slice(-5).map(([a,b,x,y])=>{
        const [u,v]=fit([a,b])
        if(four) checks.push(local?[...base([a,b]),y]:[u,v,y])
        return Math.hypot(u-x,(v-y)*9/16)
      })
      const error=median(errors)
      if(error>0.18) return setup('Median error was '+percent(error)+' of the video width. Move closer, keep your head still and retry.')
      projecting=fit
      const calibration={beforeTrial:session.rows.length+1,medianError:error,errors}
      if(local) calibration.original={project:base}
      else if(session.localFit) calibration.pointFallback=true
      if(demo) {
        const mapped=([a,b,x,y])=>({target:[x,y],p:fit([a,b])})
        calibration.fixed=rows.slice(-5).map(mapped)
        if(extra.length) calibration.bias=demo.biasFit(rows.slice(9,-5).map(mapped),calibration.fixed)
      }
      if(three) return movingDot(calibration,checks)
      session.calibrations.push(calibration)
      ready(error)
    }
    if(session.pair && i<9) frameHook.support={after:start+520,target:[x,y]}
  }
  dot()
}
function movingDot(calibration,checks) {
  const timingProject=calibration.original?.project || projecting
  showStage(true)
  $('#cue').textContent='Follow the moving dot with your eyes · Esc to end'
  const start=performance.now(),readings=[]
  const animate=now=>{
    if(frameHook!==track) return
    const elapsed=Math.max(0,now-start)
    showDot(...target(elapsed))
    $('#progress').textContent='Movement calibration · '+Math.max(0,Math.ceil((duration-elapsed)/1000))+' s'
    if(elapsed<duration) return requestAnimationFrame(animate)
    frameHook=null
    showStage(false)
    const fit=measureLag(readings)
    if(!fit) return setup('The moving dot was hard to track. Keep your head still and follow the dot, then retry.')
    const params={medianError:calibration.medianError,delayMs:fit.delayMs}
    if(four) {
      calibration.vertical=fitVertical(readings,checks,fit.delayMs)
      if(calibration.original) {
        calibration.original.vertical=calibration.vertical
        calibration.vertical={gain:1,cross:0}
      }
      // The offset was checked without a vertical scale change. Do not stack the two.
      if(calibration.pointFallback && calibration.vertical.applied) delete calibration.bias
      const {gain,cross}=calibration.vertical
      params.vertical={gain,cross}
    }
    session.calibrations.push({...calibration,...fit})
    if(session.pair) return nextTrial('grid')
    prepareMaps(params)
  }
  const track=({now,position})=>{if(position) readings.push([now-start,...timingProject(position)])}
  frameHook=track
  animate(start)
}
function prepareMaps({medianError,delayMs,vertical}) {
  page('<h2>Adjusting the heatmaps</h2><p>Applying your measured tracking error to all 20 clips.</p>')
  session.timer=setTimeout(()=>finish('Could not prepare the adjusted maps.'),20000)
  const params={medianError,delayMs}
  if(vertical) params.vertical={gain:vertical.gain,cross:vertical.cross}
  worker.postMessage(params)
}
function ready(error) {
  if(demo) {
    const cal=session.calibrations.at(-1)
    demo.remember(camera,projecting,cal)
    return demo.ready(page,cal,nextTrial,()=>setup())
  }
  const vertical=session.calibrations.at(-1).vertical
  const retry=error>(twenty?0.06:0.10)
  page(`<div class="kicker">Camera calibrated</div><h2>${retry?'Try a closer fit':'Ready to watch'}</h2>
    <p>Across five new dots, your median gaze error was <strong>${percent(error)} of the video width</strong>. ${retry?'For a better signal, recalibrate in even lighting.':'Keep the same posture while watching.'}</p>
    ${three?'<p>Measured delay including the camera · <strong>'+session.calibrations.at(-1).delayMs+' ms</strong></p>':''}
    ${four?`<p>Vertical check · ${vertical.applied?'Adjusted':'Kept original scale'} · ${percent(vertical.after)} average error in video height after centering.</p>`:''}
    <div class="panel"><h3 style="margin-top:0">${runName(mode)} · ${mode-session.rows.length} clips remaining</h3>
    <p>Look at the center dot, then watch naturally. ${mode===6?'After each clip, compare your gaze with the prediction.':'Predictions stay hidden until the end. You get a break after every '+(twenty?'five':'six')+' clips.'}</p>
    <p>Keep this tab open. Escape ends the session. ${blind?'Incomplete blind tests are discarded.':'An interrupted clip counts as a miss.'}</p></div>
    <div class="actions">${action('start','Start watching '+arrow)}${action('retry','Recalibrate',false)}</div>`)
  $('#retry').onclick=()=>setup()
  $('#start').onclick=nextTrial
}
function drawOrder(size) {
  const order=Array.from({length:size},(_,i)=>keys[i%keys.length])
  for(let i=size-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1))
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  return order
}
async function nextTrial(test,refine=false,failedCheck) {
  if(!stage.hidden || !active()) return
  const run=session
  const probe=demo && typeof test==='string'
  const twice=probe && test==='compare'
  const original=probe && test==='grid' && run.calibrations.at(-1).original
  const originalCue=[],before=[]
  let firstPass
  if(!run.order) run.order=demo?[demo.selection()]:drawOrder(run.size)
  const actual=run.order[run.rows.length]
  showStage(true)
  $('#progress').textContent=twice?'Nine positions · Pass 1 of 2 · Follow the dot':probe?'Tracking test · Follow the dot · No recording':demo?'Recording starts with playback':'Trial '+pad(run.rows.length+1)+' / '+run.size
  $('#cue').textContent='Look at the center dot · Esc to end'
  showDot(.5,.5)
  try {
    const response=await fetch((blind?'blind/':five?'five/':four?'four/':three?'three/':twenty?'twenty/':'clips/')+actual+'.mp4')
    if(!response.ok) throw Error('The clip could not load.')
    const data=await response.blob()
    if(!active() || session!==run) return
    movie.src=URL.createObjectURL(data)
    movie.onerror=()=>finish('The browser could not play this clip.')
    movie.load()
    const since=performance.now()
    const fixation=[],other=[],extraCue=[]
    run.timer=setTimeout(()=>finish('No stable gaze signal. Check the camera and try again.'),10000)
    frameHook=({position,point,extra,now})=>{
      if(run.pair && !point) return
      if(position && (!twenty || now-since>500)) {
        fixation.push(projecting(position))
        if(original) originalCue.push(original.project(position))
        if(run.pair) other.push(point)
        if(extra) extraCue.push(extra)
      }
      if(!position || fixation.length<8 || now-since<1300 || movie.readyState<3) return
      clearTimeout(run.timer)
      frameHook=null
      // Correct both scorers from the same center cue before the first movie frame.
      let dx=0,dy=0
      if(five) {
        const {axis,offset,limited}=checkDrift(fixation)
        run.drift={checks:1,flags:axis?[axis]:[],automatic:true,limited}
        ;[dx,dy]=offset
      } else if(twenty) {
        ;[dx,dy]=center(fixation).map(v=>Math.min(.08,Math.max(-.08,v-.5)))
      }
      if(!demo || probe) return playClip(dx,dy)
      if(failedCheck) return playClip(dx,dy+(failedCheck.refinement ?? 0),failedCheck)
      const cal=run.calibrations.at(-1)
      run.timer=setTimeout(()=>finish('Camera stalled during the accuracy check.'),refine?30000:15000)
      frameHook=demo.validate(showDot,projecting,cal,[dx,dy],check=>{
        clearTimeout(run.timer)
        frameHook=null
        if(!check.pass) {
          stopStage()
          return demo.ready(page,cal,nextTrial,()=>setup(),check)
        }
        showDot(.5,.5)
        $('#progress').textContent='Passed · '+percent(check.error)+' median error · '+check.valid+'/'+check.total+' intervals'
        $('#cue').textContent='Look at the center · Recording starts with playback · Esc to end'
        run.timer=setTimeout(()=>playClip(dx,dy+(check.refinement ?? 0),check),2000)
      },refine)
    }
    function playClip(dx,dy,check) {
      const offset=run.pair && checkDrift(other).offset
      const originalOffset=original && checkDrift(originalCue).offset
      const extraOffset=extraCue.length && extraCue.length===fixation.length && checkDrift(extraCue).offset
      if(probe) run.probing=true
      else run.inFlight=actual
      samples=[]
      if(demo && !probe) run.take={actual,check,clip:data,cal:run.calibrations.at(-1),samples,face:demo.captureFace(camera)}
      movie.onended=()=>{
        frameHook=null
        clearTimeout(run.timer)
        if(probe) {
          run.probing=false
          const readings=samples,cal=run.calibrations.at(-1)
          if(run.pair) {
            const report=demo.compareTrackers(readings,cal,run.pair.check)
            return finish('',()=>demo.comparisonPage(page,report,cal,actual,home))
          }
          if(twice && !firstPass) {
            firstPass=readings
            cancelAnimationFrame(run.probeFrame)
            stage.classList.remove('watching')
            showDot(.5,.5)
            $('#progress').textContent='Nine positions · Pass 2 of 2 · Follow the dot'
            // Keep the first cue's correction. No readings from the pause enter either pass.
            movie.currentTime=0
            run.timer=setTimeout(()=>playClip(dx,dy),1400)
            return
          }
          stopStage()
          const back=()=>ready(cal.medianError),retry=()=>setup()
          if(twice) return demo.compareResults(page,firstPass,readings,cal,actual,nextTrial,back,retry)
          return demo.results(page,test,readings,cal,data,nextTrial,back,retry,original && before)
        }
        if(demo) {
          stopCamera()
          samples=run.take.samples=demo.adjustBias(samples,run.take.cal.bias?.shift)
        }
        stage.classList.remove('watching')
        $('#progress').textContent='Matching gaze'
        $('#cue').textContent=''
        worker.postMessage(samples)
        run.timer=setTimeout(()=>finish('No response from the matcher.'),5000)
      }
      $('#dot').hidden=true
      stage.classList.add('watching')
      run.timer=setTimeout(()=>finish('Video playback stalled.'),24000)
      movie.play().then(()=>{
        if(!active() || run!==session) return
        if(probe) {
          const move=()=>{
            showDot(...demo.goal(twice?'grid':test,movie.currentTime*1000))
            run.probeFrame=requestAnimationFrame(move)
          }
          move()
        }
        frameHook=({position,point,extra,ms,irises})=>{
          if(run.pair) {
            if(!movie.paused && !movie.seeking) samples.push([ms,
              position && projecting(position).map((v,j)=>v-[dx,dy][j]),
              point && point.map((v,j)=>v-offset[j]),
              extra && extraOffset && extra.map((v,j)=>v-extraOffset[j])])
            return
          }
          if(demo && !probe && !movie.paused && !movie.seeking) run.take.face.capture(ms,irises)
          if(position && !movie.paused && !movie.seeking) {
            const [x,y]=projecting(position)
            if(original) before.push([ms,...original.project(position).map((v,j)=>v-originalOffset[j])])
            samples.push([ms??movie.currentTime*1000,x-dx,y-dy])
          }
        }
      }).catch(error=>{if(run===session) failure(error)})
    }
  } catch(error){if(run===session) failure(error)}
}
async function reviewTake(data) {
  const run=session
  clearTimeout(run.timer)
  worker.terminate()
  run.inFlight=null
  projecting=null
  stopStage()
  run.cancel=new AbortController()
  try {
    await demo.review(page,run.take,data,run.cancel.signal,home)
    run.ended=true
    $('#exit').hidden=true
  } catch(error) {
    if(!run.cancel.signal.aborted) failure(error)
  } finally {run.take=null}
}
function save() {
  const {id,started,size,rows,calibrations}=session
  try {
    const past=history().filter(r=>r.id!==id)
    past.push({id,started,size,rows,calibrations,...(blind?{clipSet:'blind-20'}:{})})
    localStorage.setItem(storeKey,JSON.stringify(past))
  } catch(error) {
    console.error(error)
    session.saveError=true
  }
}
function record({prediction,ranking,coverage,path,reversed,timing,adaptive,vertical,recentered}) {
  if(!active() || !session.inFlight) return
  clearTimeout(session.timer)
  const actual=session.inFlight
  session.inFlight=null
  const row={actual,prediction,hit:actual===prediction,ranking,coverage,samples:samples.length}
  if(twenty) {
    row.reversed=reversed
    row.timing={...timing,hit:actual===timing.prediction}
  }
  if(three) {
    row.adaptive={...adaptive,hit:actual===adaptive.prediction}
    if(four) row.vertical={...vertical,hit:actual===vertical.prediction}
    if(five) {
      row.recentered={...recentered,hit:actual===recentered.prediction}
      row.drift=session.drift
      session.drift=null
    }
    row.calibrationIndex=session.calibrations.length-1
    session.gaze?.push({actual,calibrationIndex:row.calibrationIndex,samples,...(five?{drift:row.drift}:{})})
  }
  session.rows.push(row)
  stopStage()
  const n=session.rows.length
  if(mode===6) {
    save()
    if(n===6) stopCamera()
    return reveal(row,path)
  }
  if(n===mode) return finish()
  if(n%(twenty?5:6)===0) {
    page(`<div class="kicker">${runName(mode)}</div><h2>${n} of ${mode} complete</h2>
    <p>Results stay hidden until you finish. Your camera is still on. Recalibrate if you moved.</p>
    <div class="actions">${action('next','Continue '+arrow)}${action('retry','Recalibrate',false)}</div>`)
    $('#next').onclick=nextTrial
    $('#retry').onclick=()=>setup()
  } else nextTrial()
}
function reveal(row,path) {
  const last=session.rows.length===6
  const {actual,prediction,ranking,coverage}=row
  const note=!prediction?'Too little usable gaze data. This counts as a miss.':
    row.hit?'The highest match was the clip you watched.':'You watched '+names[actual]+'. The strongest match was '+names[prediction]+'.'
  page(`<div>
    <div class="kicker">Practice · Trial ${session.rows.length} / 6</div>
    <h2>${prediction?'Guessed '+names[prediction]:'No prediction'}</h2>
    <p><strong class="${row.hit?'good':'bad'}">${row.hit?'Correct.':'Miss. '}</strong> ${note}</p>
    <div class="stats"><div><span class="label">Correct</span><strong>${count(session.rows)} / ${session.rows.length}</strong></div>
    <div><span class="label">Gaze coverage</span><strong>${percent(coverage)}</strong></div></div>
    <div class="actions">${action('next',(last?'See results':'Next clip')+' '+arrow)}${last?'':action('retry','Recalibrate',false)}</div>
    </div><figure><div class="filmhead"><span>Watched · ${names[actual]}</span><span>18 seconds</span></div>
    <div class="viewer"><img src="clips/${actual}.jpg" alt="${names[actual]}"></div>
    <div class="legend"><span class="key you">Your horizontal gaze</span><span class="key">Reference gaze</span></div>
    <canvas class="chart" width="1000" height="164"></canvas>
    <details><summary>Match scores</summary><div id="ranks"></div>
    <small>Scores run from −1 to +1. A higher score means closer movement, not a probability.</small></details></figure>`,'reveal')
  $('#ranks').innerHTML=ranking.map(({key,score})=>`<div class="rank"><span>${names[key]}</span><div class="track"><div style="width:${Math.abs(score)*50}%;left:${50+Math.min(0,score)*50}%"></div></div><b>${score.toFixed(3)}</b></div>`).join('')
  const ctx=$('.chart').getContext('2d')
  ctx.fillStyle='#101b39'
  ctx.fillRect(0,0,1000,164)
  for(const [points,color] of [[library[actual],'#66ffda'],[path,'#99a9ff']]) {
    ctx.strokeStyle=color;ctx.lineWidth=4;ctx.beginPath()
    let connected=false
    points.forEach((p,i)=>{
      if(!p){connected=false;return}
      const x=i*1000/179,y=16+p[0]*132
      if(connected) ctx.lineTo(x,y)
      else ctx.moveTo(x,y)
      connected=true
    })
    ctx.stroke()
  }
  $('#next').onclick=last?()=>finish():nextTrial
  if(!last) $('#retry').onclick=()=>setup()
}
function summary(run,message='') {
  worker?.terminate()
  // Only the current results view should retain the opt-in replay.
  if(run===session && run.ended) session=null
  const n=run.rows.length, hits=count(run.rows)
  const complete=completeRun(run), test=run.size===30
  const eligible=test && complete
  const maps=run.size===20
  const title=runName(run.size)+(complete?' complete':' incomplete')
  const result={id:run.id,started:run.started,size:run.size,rows:run.rows,calibrations:run.calibrations}
  let details=eligible?(hits>=21?'Reached':'Below')+' the 21/30 goal.':test?'An uninterrupted 30-trial test is needed to assess the goal.':'Practice results are separate from your accuracy test.'
  if(maps) {
    const top3=run.rows.filter(r=>r.prediction && r.ranking.slice(0,3).some(v=>v.key===r.actual)).length
    const reversed=run.rows.filter(r=>r.reversed===r.actual).length
    Object.assign(result,{method:'unisal-20-v1',top3,reversedCorrect:reversed,complete})
    if(paired(run)) result.comparison=comparison(run.rows)
    if(triple(run)) {
      result.clipSet='fresh-20'
      result.v3={...comparison(run.rows,'adaptive','timing'),baseline:'unisal-20-v2',
        vsOriginal:comparison(run.rows,'adaptive')}
    }
    if(hasVertical(run)) {
      result.clipSet='vertical-20'
      result.v4={...comparison(run.rows,'vertical','adaptive'),baseline:'unisal-20-v3'}
    }
    if(hasFive(run)) {
      result.clipSet=run.clipSet || 'recenter-20'
      result.v5={...comparison(run.rows,'recentered','vertical'),baseline:'unisal-20-v4'}
    }
    details='The correct clip ranked in the top three on '+top3+' of '+n+' trials. Reversing the timing of your gaze gave '+reversed+' correct. Each prediction used all 20 clips.'
  }
  const panel=result.comparison ? comparisonPanel(result) : `<h2>${hits} of ${n} correct</h2>
    <div class="stats"><div><span class="label">Accuracy</span><strong>${percent(hits/n)}</strong></div>
    <div><span class="label">Chance</span><strong>${maps?'5.0%':'16.7%'}</strong></div>
    <div><span class="label">Gaze coverage</span><strong>${percent(run.rows.reduce((sum,r)=>sum+r.coverage,0)/n)}</strong></div></div>
    <p>${details} Missing predictions count as misses.</p>`
  const guess=(r,interrupted)=>`<td class="${r.hit?'good':'bad'}">${clipName(r.prediction)||(interrupted?'Interrupted':'No signal')}</td>`
  page(`<div class="kicker">${title}</div>${panel}
    <p id="reason"></p>
    <div class="actions">${action('again','Back to start '+arrow)}${action('download','Export results',false)}${run.gaze?.length?action('gaze','Export private gaze',false):''}</div>
    ${run.gaze?.length?'<small class="private">The private download includes timestamped gaze coordinates for scored clips. Download before leaving this page. Results history contains no gaze paths.</small>':''}
    <h3>Trial results</h3><small>${run.started} · Camera off</small>
    <div class="table-scroll"><table><thead><tr><th>Trial</th><th>Watched</th>${result.v4?'':result.comparison?'<th>V1</th><th>V2</th>':'<th>Predicted</th>'}${result.v3 && !result.v5?'<th>V3</th>':''}${result.v4?'<th>V4</th>':''}${result.v5?'<th>V5</th>':''}<th>Coverage</th></tr></thead>
    <tbody>${run.rows.map((r,i)=>`<tr><td>${i+1}</td><td>${clipName(r.actual)}</td>${result.v4?'':guess(r,r.interrupted)}${!result.v4 && result.comparison?guess(r.timing,r.interrupted):''}${result.v3 && !result.v5?guess(r.adaptive,r.interrupted):''}${result.v4?guess(r.vertical,r.interrupted):''}${result.v5?guess(r.recentered,r.interrupted):''}<td>${percent(r.coverage)}</td></tr>`).join('')}</tbody></table></div>`)
  $('#reason').textContent=message+(run.saveError?' Browser storage failed. Export your results before leaving.':'')
  $('#again').onclick=home
  $('#download').onclick=()=>download(result,'ichnos-')
  if(run.gaze?.length) $('#gaze').onclick=()=>download({
    format:'pursuit-gaze-v1',clipSet:result.clipSet,id:run.id,complete,
    columns:['elapsedMs','xFraction','yFraction'],calibrations:run.calibrations,trials:run.gaze
  },'ichnos-gaze-')
  function download(data,prefix) {
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    a.download=prefix+run.id+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
}
home()
