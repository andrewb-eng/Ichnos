import {resultSave,savePanel} from './test-results.js'
import {testMenu,bindTests,plot} from './tracking-tests.js'
export {webEye,compareTrackers,comparisonPage} from './webeye.js'
export {pointFit,biasFit,biasTargets,adjustBias} from './point-fit.js'
export {results,goal,compareResults} from './tracking-tests.js'
import {targets,checkTake,refineTargets,refineHeight} from './take-check.js'
import {films} from './five-films.js'
import {renderTake,supported} from './take-render.js'
export {captureFace} from './take-render.js'

const $=s=>document.querySelector(s)
let selected='es9',profile
const takes=[]

function chooser() {
  const keys=Object.keys(films).sort((a,b)=>Number(films[b].license==='CC0')-Number(films[a].license==='CC0'))
  return '<label for="clip">Clip to retake</label><select id="clip">'+keys.map(key=>
    '<option value="'+key+'" '+(key===selected?'selected':'')+'>'+films[key].name+' · '+films[key].license+'</option>').join('')+'</select>'
}

function downloads() {
  return takes.length?'<p>Keep any MP4s you want before leaving this tab.</p>'+takes.map(({url,file},i)=>
    '<a class="take-link" href="'+url+'" download="'+file+'">Download take '+(i+1)+' · '+file+'</a>').join(''):''
}

export function home(page) {
  $('nav').hidden=true
  page(`<div><div class="kicker">V5 · Recording mode</div>
    <h1>Record a retake</h1>
    <p>One 18-second clip. Ichnos compares your gaze with all 20 videos after playback. Retakes stay out of your accuracy scores.</p>
    <p>After calibration, try nine positions, a moving target or center drift on this clip. These tests never record your face. The silent landscape MP4 includes your face, eye circles and estimated gaze. Download it manually after recording.</p>
    <div class="actions"><button id="begin" class="primary" disabled>Loading V5…</button>
    <a href="/?v5">Back to test</a></div><div id="notice" role="alert"></div>
    <h3>Compare eye trackers</h3>
    <p>Calibrate both, then follow nine positions once on this clip. Same frames, no recording. The camera turns off after the test.</p>
    <button class="secondary" id="versus" disabled>Ichnos vs WebEyeTrack</button>
    ${downloads()}</div>
    <div>${chooser()}<div class="viewer"><video id="still" muted playsinline preload="auto"></video></div>
    <p id="credit"></p><small>Use a CC0 clip for the simplest sharing. Source terms vary.</small>
    <h3>Save test summaries on this Mac</h3>
    <small>Choose a local folder for your results. Scores and tracking quality only. No gaze paths, video or uploads.</small>
    ${savePanel}</div>`,'setup takes')
  resultSave()
  const select=$('#clip')
  select.onchange=()=>{
    selected=select.value
    const f=films[selected]
    $('#still').src='five/'+selected+'.mp4'
    $('#credit').innerHTML='<a target="_blank" rel="noreferrer" href="'+f.source+'">'+f.name+'</a> by '+f.author+' · <a target="_blank" rel="noreferrer" href="'+f.terms+'">'+f.license+'</a>'
  }
  select.onchange()
}

export async function enable(button,begin) {
  const versus=$('#versus')
  versus.disabled=false
  versus.onclick=()=>begin('webeye')
  try {
    if(!await supported()) throw Error('H.264 encoding is unavailable. Open this page in Chrome on your Mac.')
    button.textContent='Set up camera'
    button.disabled=false
    button.onclick=()=>begin()
  } catch(error) {
    button.textContent='MP4 unavailable'
    $('#notice').textContent=error.message
  }
}

export function selection(){return selected}

function geometry(camera) {
  return [innerWidth,innerHeight,devicePixelRatio,camera.videoWidth,camera.videoHeight,
    camera.srcObject.getVideoTracks()[0].getSettings().deviceId].join('/')
}
export function remember(camera,fit,cal) {
  profile={fit,cal,geometry:geometry(camera)}
}
export function prior(camera) {
  if(profile && profile.geometry===geometry(camera)) return profile
}
const percent=n=>(100*n).toFixed(1)+'%'
const signed=n=>(n>0?'+':'')+percent(n)

function report(check) {
  const coverage=check.valid+'/'+check.total+' usable intervals, at least '+check.least+'/6 per dot.'
  if(check.least<5) return '<p>'+coverage+' Too few readings. Check your lighting and keep both eyes visible.</p>'
  return `<p>Six dots · Median error <strong>${percent(check.error)}</strong> of video width after centering, ${percent(check.before)} before. Worst dot ${percent(check.worst)}. ${coverage}</p>
    <p>Median bias after centering · X ${signed(check.x)} of width, Y ${signed(check.y)} of height. Positive means right or down.</p>`
}

export function ready(page,cal,start,retry,failed) {
  page(`<div><div class="kicker">Retake · ${films[selected].name}</div><h2>${failed?'Check failed. Nothing recorded.':'Check your tracking'}</h2>
    ${failed?'<button id="recordAnyway" class="primary">Record anyway</button><p>Look at the center dot, then watch the clip. Gaze may be inaccurate. This demo stays out of your scores.</p>'+report(failed)+savePanel:''}
    ${failed?.refinement!==undefined?'<p>'+(failed.refinement?'Applied an extra vertical correction of '+percent(Math.abs(failed.refinement))+' '+(failed.refinement>0?'up':'down')+' for this check.':'No consistent vertical offset on the extra dots.')+'</p>':''}
    ${cal.pointFallback?'<p id="fallback"><strong>Standard fit in use.</strong> Some dot readings overlapped. The usual accuracy checks still apply.'+(cal.vertical.applied?' Used the moving-dot correction alone.':'')+'</p>':''}
    <p>${cal.original?'Point-by-point fit · ':''}Five calibration dots · <strong>${percent(cal.medianError)} median error</strong> of video width. Measured delay ${cal.delayMs} ms.</p>
    ${cal.bias?'<p id="biasStatus">'+(cal.bias.shift?'Vertical correction · Up to '+percent(Math.abs(cal.bias.shift))+' of height '+(cal.bias.shift>0?'up':'down')+'. Median vertical miss on four checks went from '+percent(cal.bias.before)+' to '+percent(cal.bias.after)+'.':'Vertical correction off. The extra dots did not show a consistent improvement.')+'</p>':''}
    ${cal.original?'<p>Choose Nine positions to compare the original and corrected estimates on the same frames.</p>':''}
    ${cal.medianError>.06?'<p id="warning"><strong>High calibration error.</strong> Try Nine positions to see where it misses. Recalibrate before recording.</p>':''}
    ${testMenu}
    <div class="actions"><button id="retry" class="secondary">Recalibrate</button></div></div>
    <div><div class="viewer"><canvas id="fitPlot" width="1280" height="720"></canvas></div>
    <p>Calibration check · White circles are targets. Green crosses show the initial estimate before centering or vertical calibration.</p>
    <h3>Record an 18-second take</h3>
    <p>Follow six separate dots, then return to center. Recording starts automatically on a pass. Escape cancels and turns off the camera.</p>
    <p>Before any video-specific adjustment, median error must be at most 6% of video width, each dot at most 12%, with 5 of 6 intervals usable per dot.</p>
    ${failed?'<p>Refine uses six new dots to correct consistent vertical drift, then repeats the accuracy check on separate dots.</p>':''}
    <div class="actions">${failed?'<button id="refine" class="secondary">Refine and record</button>':''}
    <button id="start" class="${failed?'secondary':'primary'}">${failed?'Retry check and record':'Check and record'}</button></div></div>`,'setup takes')
  plot($('#fitPlot'),cal.fixed)
  bindTests(start)
  if(failed) {
    resultSave('check',cal,{passed:false,valid:failed.valid,total:failed.total,leastPerDot:failed.least,
      medianErrorWidth:failed.error,beforeWidth:failed.before,worstDotWidth:failed.worst,
      biasXWidth:failed.x,biasYHeight:failed.y,extraOffsetHeight:failed.refinement})
    $('#recordAnyway').onclick=()=>start(undefined,false,failed)
    $('#refine').onclick=()=>start(undefined,true)
  }
  $('#start').onclick=()=>start()
  $('#retry').onclick=retry
}

export function validate(showDot,project,cal,offset,done,refine) {
  const readings=[]
  let dots=refine?refineTargets:targets,refinement
  let start
  function next() {
    showDot(...dots[readings.length])
    readings.push([])
    $('#progress').textContent=(dots===targets?'Accuracy check':'Refine height')+' · '+readings.length+' / '+dots.length
    $('#cue').textContent='Look at the dot · Not recording · Esc to end'
    start=performance.now()
  }
  next()
  return ({now,position})=>{
    // Let gaze settle, then keep six complete 100 ms bins on the matcher clock.
    const t=now-start-500
    if(t<cal.delayMs) return
    if(t<cal.delayMs+600) {
      if(position) readings.at(-1).push([t,...project(position)])
      return
    }
    if(readings.length<dots.length) return next()
    if(dots===refineTargets) {
      refinement=refineHeight(readings,cal,offset)
      offset[1]+=refinement
      readings.length=0
      dots=targets
      return next()
    }
    done({...checkTake(readings,cal,offset),refinement})
  }
}

export async function review(page,take,data,signal,home) {
  page('<h2>Building the replay</h2><p id="render">Checking all 20 results against V5…</p><p>Camera off. Keep this tab open while the MP4 is encoded locally.</p>')
  const update=n=>{$('#render').textContent='Rendering frame '+(n+1)+' of 540.'}
  const {blob,valid,missing}=await renderTake(take,data,update,signal)
  signal.throwIfAborted()
  const url=URL.createObjectURL(blob)
  takes.push({url,file:'Ichnos-'+take.actual+'-'+(takes.length+1)+'.mp4'})
  const {ranking,prediction}=data.recentered
  const rank=ranking.findIndex(r=>r.key===take.actual)+1
  const result=prediction===take.actual?'Correct match':prediction?'Miss':'No prediction'
  const detail=prediction?'V5 picked '+films[prediction].name+'. '+films[take.actual].name+' ranked '+rank+' of 20.':ranking.length?'V5 found a tie.':'Too little usable gaze or movement to rank clips.'
  page(`<div><div class="kicker">Retake ${takes.length} · ${films[take.actual].name}</div>
    <h2>${result}</h2><p>${detail} ${valid} of 180 gaze intervals were usable.</p>
    ${prediction || ranking.length?'<p id="comparison">Before the video shift (V4) · '+(data.vertical.prediction?films[data.vertical.prediction].name:'Tie')+' · watched clip ranked '+(data.vertical.ranking.findIndex(r=>r.key===take.actual)+1)+'/20.</p>':''}
    ${savePanel}
    <details><summary>Pre-take check ${take.check.pass?'passed':'failed · Recorded anyway'} · ${take.check.error===undefined?'Too few readings':percent(take.check.error)+' median error'}</summary>${report(take.check)}</details>
    ${missing?'<p>'+missing+' video frames had no camera image within 100 ms and are marked in the replay.</p>':''}
    <div class="actions"><button id="another" class="primary">Choose another clip</button></div>
    ${downloads()}
    <details><summary>What am I seeing?</summary>
    <p>The green cross shows the measured estimate after calibration, centering, delay correction and smoothing. The amber ring shows where V5 moved that estimate for the watched clip. The shift can help or hurt its rank. Neither marker proves where you looked. Green circles mark the detected irises on each camera frame. The 20 maps show the actual V5 grids, each brightened relative to its own peak. Their markers include each candidate’s vertical adjustment.</p>
    <p>The table shows the watched clip’s adjusted gaze and running mean log density for the zero-offset pass. The code is the calculation used to reconstruct it. V5 also checks 100 ms either way and combines location with timing. The full ranking is computed after playback.</p></details>
    <p><a href="/?v5">Back to test</a></p></div>
    <video id="take" controls muted playsinline autoplay src="${url}"></video>`,'setup takes')
  resultSave('take',take.cal,{valid,total:180,rank:rank || null,correct:prediction?prediction===take.actual:null,
    checkPassed:take.check.pass,recordedAnyway:!take.check.pass,checkValid:take.check.valid,checkTotal:take.check.total,
    extraOffsetHeight:take.check.refinement,checkMedianWidth:take.check.error,checkWorstWidth:take.check.worst,
    checkBiasXWidth:take.check.x,checkBiasYHeight:take.check.y})
  $('#another').onclick=home
}
