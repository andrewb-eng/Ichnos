import {prepare,observe,calibrate,center,median} from './tracker.js'
import {target,duration,measureLag} from './adaptive.js'
import {fitVertical} from './vertical.js'
import {blockSize,settleMs,scoreMs,objectOrder,scoreObjects,objectHelp,objectIntro,discs,drawObjects,objectResults} from './objects.js'

const $=selector=>document.querySelector(selector)
const stage=$('#stage'),camera=$('#camera'),field=$('#field'),number=$('#number')
const dot=$('#dot'),cue=$('#cue'),progress=$('#progress')
const percent=x=>(100*x).toFixed(1)+'%'
const store='pursuit.objects.v1'
const history=()=>JSON.parse(localStorage.getItem(store)||'[]')
const hits=run=>run.rows.filter(r=>r.hit).length
let run,frameId,previewId,read,project,animation

function page(html,style='block') {
  cancelAnimationFrame(previewId)
  $('#main').innerHTML='<section class="'+style+'">'+html+'</section>'
  window.scrollTo(0,0)
}
function dialog(html) {
  $('#content').innerHTML=html
  $('#modal').showModal()
}
$('.close').onclick=()=>$('#modal').close()
$('#about').onclick=()=>dialog(objectHelp)
$('#history').onclick=()=>{
  const runs=history().reverse()
  dialog('<h2>Object results</h2>'+(runs.length?runs.map((r,i)=>`
    <div class="panel"><div class="row"><strong>${hits(r)} / ${r.rows.length} correct</strong><button data-run="${i}">Details</button></div>
    <small>${r.started} · ${r.complete?'Complete':'Incomplete'}</small></div>`).join(''):
    '<p>Results will appear here after your first test.</p>'))
  document.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>{
    $('#modal').close()
    summary(runs[b.dataset.run])
  })
}

function home() {
  page(objectIntro,'home')
  const demo=$('#demo'),button=$('#motion')
  const trial={moving:true,slots:[2,0,3,1],diameter:.18,direction:1}
  let elapsed=0,playing=false
  drawObjects(demo,trial,0)
  button.onclick=()=>{
    playing=!playing
    button.textContent=playing?'Pause motion':'Play motion'
    if(!playing) return cancelAnimationFrame(previewId)
    const start=performance.now()-elapsed
    function animate(now) {
      elapsed=now-start
      drawObjects(demo,trial,elapsed)
      previewId=requestAnimationFrame(animate)
    }
    previewId=requestAnimationFrame(animate)
  }
  $('#begin').onclick=begin
}
function showStage(show) {
  stage.hidden=!show
  $('#main').inert=$('header').inert=show
  field.hidden=number.hidden=dot.hidden=true
}
function showDot(x,y) {
  const w=Math.min(innerWidth,innerHeight*16/9)
  dot.style.left=innerWidth/2+w*(x-.5)+'px'
  dot.style.top=innerHeight/2+w*9/16*(y-.5)+'px'
  dot.hidden=false
}
function tick(now) {
  if(!run) return
  try {
    read?.(observe(camera),now)
    if(run) frameId=camera.requestVideoFrameCallback(tick)
  } catch(error) {finish(error.message)}
}
async function begin() {
  const current=run={id:crypto.randomUUID(),order:objectOrder(),rows:[],calibrations:[],
    started:new Date().toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})+' PT'}
  $('nav').hidden=true
  $('#exit').hidden=false
  page('<h2>Allow camera access</h2><p>Choose your built-in camera. Audio stays off.</p>')
  try {
    const video={width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30},facingMode:'user'}
    const stream=await navigator.mediaDevices.getUserMedia({video,audio:false})
    if(run!==current) return stream.getTracks().forEach(t=>t.stop())
    camera.srcObject=stream
    stream.getVideoTracks()[0].onended=()=>{if(run===current) finish('Camera disconnected.')}
    $('#status').classList.add('active')
    $('#status span').textContent='Camera on'
    await Promise.all([camera.play(),prepare()])
    if(run!==current) return
    setup()
    frameId=camera.requestVideoFrameCallback(tick)
  } catch(error) {
    if(run===current) finish(error.name==='NotAllowedError'?'Allow camera access for this site in Chrome and macOS, then retry.':error.message)
  }
}
function setup(reason='') {
  project=null
  showStage(false)
  page(`<div><div class="kicker">V4 · Camera setup</div><h2>Line up your eyes</h2><p id="reason"></p>
    <ol><li>Use even light and turn off Center Stage.</li><li>Maximize this window and hold your head steady.</li>
    <li>Look at each fixed dot, then follow the moving dot for nine seconds.</li></ol>
    <button id="calibrate" class="primary" disabled>Start calibration</button></div>
    <figure><div class="viewer"><canvas id="preview" width="960" height="540"></canvas></div>
    <div class="row live"><span id="quality">Finding your eyes…</span><small id="device"></small></div></figure>`,'setup')
  $('#reason').textContent=reason
  $('#device').textContent=camera.srcObject.getVideoTracks()[0].label
  const ctx=$('#preview').getContext('2d'),recent=[]
  read=({position,irises,error},now)=>{
    ctx.drawImage(camera,0,0,960,540)
    for(const p of irises||[]) {
      ctx.strokeStyle='#66ffda';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x*960,p.y*540,13,0,Math.PI*2);ctx.stroke()
    }
    recent.push([now,!!position])
    while(recent[0][0]<now-1000) recent.shift()
    const valid=recent.filter(r=>r[1]).length
    const ready=valid>=8 && valid/recent.length>.7
    $('#quality').textContent=ready?'Both eyes visible':error||'Checking stability…'
    $('#calibrate').disabled=!ready
  }
  $('#calibrate').onclick=calibration
}

// Same fixed targets, validation points and moving-dot fit as V4.
function calibration() {
  showStage(true)
  cue.textContent='Follow the dot · Esc to end'
  const targets=[[.5,.5],[.1,.15],[.5,.15],[.9,.15],[.9,.5],[.9,.85],[.5,.85],[.1,.85],[.1,.5],
    [.27,.29],[.73,.29],[.73,.71],[.27,.71],[.5,.5]]
  const rows=[]
  function fixed() {
    const i=rows.length,[x,y]=targets[i],start=performance.now(),samples=[]
    progress.textContent=i<9?'Calibration · '+(i+1)+' / 9':'Validation · '+(i-8)+' / 5'
    showDot(x,y)
    read=({position},now)=>{
      if(position && now-start>520) samples.push(position)
      if(now-start>3000) return setup('Tracking dropped. Check your lighting and try again.')
      if(now-start<1180 || samples.length<6) return
      rows.push([...center(samples),x,y])
      if(rows.length<targets.length) return fixed()
      project=calibrate(rows.slice(0,9))
      if(!project) return setup('Follow the dots with your eyes and retry.')
      const checks=[],errors=rows.slice(9).map(([a,b,x,y])=>{
        const [u,v]=project([a,b])
        checks.push([u,v,y])
        return Math.hypot(u-x,(v-y)*9/16)
      })
      const medianError=median(errors)
      if(medianError>.18) return setup('Median error was '+percent(medianError)+'. Move closer and retry.')
      movingDot(checks,{errors,medianError,beforeTrial:run.rows.length+1})
    }
  }
  fixed()
}
function movingDot(checks,cal) {
  const start=performance.now(),samples=[]
  read=({position},now)=>{if(position) samples.push([now-start,...project(position)])}
  function animate(now) {
    const t=Math.max(0,now-start)
    showDot(...target(t))
    progress.textContent='Movement calibration · '+Math.ceil(Math.max(0,duration-t)/1000)+' s'
    if(t<duration) return animation=requestAnimationFrame(animate)
    read=null
    const fit=measureLag(samples)
    if(!fit) return setup('The moving dot was hard to track. Keep your head still and retry.')
    const vertical=fitVertical(samples,checks,fit.delayMs)
    run.calibrations.push({...cal,...fit,vertical})
    showStage(false)
    const moving=run.rows.length===blockSize
    page(`<div class="kicker">V4 · Camera calibrated</div><h2>${cal.medianError>.06?'Try a closer fit':'Ready to track'}</h2>
      <p>Median error · ${percent(cal.medianError)} of field width. ${cal.medianError>.06?'Recalibrate for a better signal.':''}</p>
      <p>Measured delay · ${fit.delayMs} ms · ${vertical.applied?'Vertical correction applied':'Original vertical scale kept'}</p>
      <div class="panel"><strong>${moving?'Moving':'Static'} · 12 trials</strong>
      <p>Remember the number, then look at the center dot. When four circles appear, ${moving?'follow':'look at'} the center of your numbered circle until it disappears.</p>
      <p>Keep your head still. Results stay hidden until the end. Escape stops the test.</p></div>
      <div class="actions"><button id="start" class="primary">Start test</button><button id="retry" class="secondary">Recalibrate</button></div>`)
    $('#retry').onclick=()=>setup()
    $('#start').onclick=nextTrial
  }
  animate(start)
}

function nextTrial() {
  if(!stage.hidden) return
  const trial=run.order[run.rows.length]
  showStage(true)
  progress.textContent=(trial.moving?'Moving':'Static')+' · '+(run.rows.length%blockSize+1)+' / '+blockSize
  cue.textContent='Remember this number'
  number.textContent=trial.actual
  number.hidden=false
  run.timer=setTimeout(()=>{
    number.hidden=true
    cue.textContent='Look at the center dot'
    showDot(.5,.5)
    const fixation=[],since=performance.now()
    run.timer=setTimeout(()=>finish('No stable gaze signal. Check the camera and try again.'),10000)
    read=({position},now)=>{
      if(position && now-since>500) fixation.push(project(position))
      if(!position || fixation.length<8 || now-since<1300) return
      clearTimeout(run.timer)
      const [dx,dy]=center(fixation).map(v=>Math.min(.08,Math.max(-.08,v-.5)))
      track(trial,dx,dy)
    }
  },1100)
}
function track(trial,dx,dy) {
  const cal=run.calibrations.at(-1)
  dot.hidden=true
  cue.textContent=progress.textContent=''
  run.inFlight=trial
  field.innerHTML=discs
  field.hidden=false
  const start=performance.now(),samples=[]
  read=({position},now)=>{
    if(!position) return
    const [x,y]=project(position)
    samples.push([now-start,x-dx,y-dy])
  }
  function render(now) {
    const ms=Math.max(0,now-start)
    if(ms<settleMs+scoreMs(trial.moving)+cal.delayMs) {
      drawObjects(field,trial,ms)
      return animation=requestAnimationFrame(render)
    }
    read=null
    const row=scoreObjects(samples,cal,trial)
    run.rows.push({...row,calibrationIndex:run.calibrations.length-1})
    run.inFlight=null
    showStage(false)
    if(run.rows.length===run.order.length) return finish()
    if(run.rows.length!==blockSize) return nextTrial()
    page(`<div class="kicker">Static test complete</div><h2>Next, follow the moving circle</h2>
      <p>Keep your eyes on the center of your number as it moves. There are 12 trials. Your camera is still on. Recalibrate if you moved.</p>
      <div class="actions"><button id="next" class="primary">Start moving test</button><button id="retry" class="secondary">Recalibrate</button></div>`)
    $('#next').onclick=nextTrial
    $('#retry').onclick=()=>setup()
  }
  render(start)
}
function finish(message='') {
  if(!run) return
  clearTimeout(run.timer)
  cancelAnimationFrame(animation)
  if(frameId) camera.cancelVideoFrameCallback(frameId)
  camera.srcObject?.getTracks().forEach(t=>t.stop())
  camera.srcObject=null
  read=project=null
  $('#status').classList.remove('active')
  $('#status span').textContent='Camera off'
  $('#exit').hidden=true
  $('nav').hidden=false
  showStage(false)
  const {id,started,rows,calibrations,order,inFlight}=run
  run=null
  if(inFlight) rows.push({...inFlight,prediction:null,hit:false,interrupted:true})
  if(!rows.length) {
    home()
    if(message) {
      dialog('<h2>Session stopped</h2><p id="error"></p>')
      $('#error').textContent=message
    }
    return
  }
  const result={method:'objects-v1',id,started,rows,calibrations,complete:!inFlight && rows.length===order.length}
  try {
    localStorage.setItem(store,JSON.stringify([...history(),result]))
  } catch(error) {
    console.error(error)
    message+=' Browser storage failed. Export results before leaving.'
  }
  summary(result,message)
}
function summary(result,message='') {
  const n=result.rows.length
  page(`<div class="kicker">Object accuracy · ${result.complete?'Complete':'Incomplete'}</div>
    <h2>${hits(result)} of ${n} correct</h2>
    <small>${result.started} · Camera off</small><p id="reason"></p>
    <p>Each guess needs more than half the intervals inside one circle. Unknown and interrupted trials count as misses. Time percentages include missing readings and exclude interrupted trials.</p>
    <div class="actions"><button id="again" class="primary">Back to start</button><button id="download" class="secondary">Export results</button></div>
    ${objectResults(result.rows,percent)}`)
  $('#reason').textContent=message
  $('#again').onclick=home
  $('#download').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}))
    a.download='ichnos-objects-'+result.id+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
}
$('#exit').onclick=()=>finish()
document.addEventListener('keydown',e=>{if(e.key==='Escape') finish()})
window.addEventListener('pagehide',()=>finish())
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && !stage.hidden) finish('The tab was hidden during the experiment.')
})
window.addEventListener('resize',()=>{
  if(!stage.hidden || project) finish('Window dimensions changed. Restart to recalibrate.')
})
home()
