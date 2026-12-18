import {frames,width,height,pixels} from './heatmap.js'

export const aboutTwenty=(films,three,four,five)=>`
  <h2>Predicting attention</h2>
  <p>UNISAL analyzed the pixels of each new clip in advance. Ten times per second it predicted where someone might look. The brighter areas in each map show those locations.</p>
  <p>The model learned from human attention data on other material. No previous viewer recordings for these 20 clips are used.</p>
  <h3>What is the test?</h3>
  <p>Watch all 20 clips once in random order. A separate worker gets timestamped gaze${four?' and calibration parameters':three?' and two calibration measurements':''}. It scores all 20 maps every time, including clips already shown. Scores stay hidden through three breaks.</p>
  <h3>What changed?</h3>
  <p>All methods get the same gaze samples. V1 scores how well your gaze fits each moving heatmap. V2 also asks whether the fit is better at the right moment than at other times in that video. It gives these two signals equal weight.</p>
  ${three?'<p>V3 measures how far your gaze trails a moving dot and allows for calibration error. It looks for movement within the scene, allows for exploration during quieter moments and gives timing more weight when attention shifts.</p>':''}
  ${four?'<p>V4 checks whether the tracker compresses vertical movements or mistakes sideways glances for vertical movement. It keeps a new fit only if it helps on separate fixed dots. Otherwise V4 keeps V3’s predictions for that calibration.</p>':''}
  ${five?'<p>V5 allows one vertical shift per candidate to account for drift. The shift depends on your calibration error and the predicted height of attention. Before each video both methods share a center check. Look at the center dot as usual. Drift correction runs automatically without pausing playback. For larger offsets, both halves of the reading must agree on how far to shift.</p>':''}
  <p>Random guessing averages 1 correct out of 20. Each method also runs your gaze backwards to check how much timing matters. Missing predictions count as misses.</p>
  <h3>What stays on this Mac?</h3>
  <p>Camera frames and gaze paths are processed in memory. Only results, clip labels and quality statistics are saved in this browser. Escape ends a session. Your camera turns off when the session ends.</p>
  ${three?'<p>Optional replay keeps the gaze coordinates in memory until you leave the results. A separate download contains the coordinates, timestamps, clip IDs and calibration for local analysis. Treat that file as private. The regular results file excludes coordinates.</p>':''}
  <p><a href="https://github.com/rdroste/unisal" target="_blank" rel="noreferrer">UNISAL by Droste, Jiao and Noble</a></p>
  <details><summary>Footage credits · reveals clip names</summary>
    <p>Silent 18-second excerpts from Wikimedia Commons, cropped, resized and converted to 30 fps. Each adaptation keeps the license linked below.</p>
    ${Object.values(films).map(f=>`<p><a href="${f.source}" rel="noreferrer" target="_blank">${f.title}</a>
      <small>${f.author} · ${f.date} · <a href="${f.terms}" rel="noreferrer" target="_blank">${f.license}</a></small></p>`).join('')}
  </details>`

export function intro(lock,films,three,four,five) {
  return `<div>
    <div class="kicker">UNISAL · ${five?'V4 vs V5':four?'V3 vs V4':three?'V1 vs V2 vs V3':'V1 vs V2'}</div>
    <h1>20 videos.<br><span>One pair of eyes.</span></h1>
    <p class="intro">${five?'Watch 20 new clips once. Can correcting vertical drift help V5 recognize more clips than V4 from the same eye movements?':four?'Watch 20 new clips once. Can a correction for how the camera tracks your eyes up and down help V4 recognize more clips than V3?':three?'Watch 20 new clips once. Three methods use the same eye movements to guess what you watched. Does tracking motion help?':'Watch each clip once. Two methods use the same eye movements to guess what you watched. Does timing help?'}</p>
    <div class="controls">
      <div class="facts"><span><strong>20 clips</strong>18 seconds each</span><span><strong>3 breaks</strong>Every 5 clips</span><span><strong>5% chance</strong>1 in 20</span></div>
      ${three?`<label class="opt"><input type="checkbox" id="replay"><span>Enable local gaze export
        <small>Keep my gaze path in memory for an optional private download at the end.</small></span></label>`:''}
      <button id="begin" class="primary wide" disabled>Loading heatmaps…</button>
      <div class="note">${lock} Camera images stay on this Mac.</div>
      ${five?'<a class="switch" href="/?record">Record a demo with your camera</a>':''}
      <a class="switch" href="${five?'/?v4':four?'/?v3':three?'/?unisal':'/'}">${three?'Open the previous 20 clips':'Open the original six-clip test'}</a>
    </div>
  </div>
  <figure class="atlas">
    <div class="filmhead"><span>Predicted attention</span><span id="clock">00:06.0</span></div>
    <div class="grid" role="img" aria-label="Twenty heatmaps, one for each candidate video">
      ${Object.keys(films).map((_,i)=>`<div><canvas width="${width}" height="${height}"></canvas><small>${String(i+1).padStart(2,'0')}</small></div>`).join('')}
    </div>
    <div class="scrub"><button id="play" aria-label="Play heatmaps" disabled></button>
      <input aria-label="Heatmap time" type="range" id="seek" min="0" max="${frames-1}" value="60" disabled></div>
    <figcaption class="legend"><span>One map per clip</span><span class="colorbar">Low <i></i> High</span></figcaption>
  </figure>`
}

export function comparison(rows,key='timing',baseline=null) {
  const prior=r=>baseline?r[baseline].hit:r.hit
  const hits=rows.filter(prior).length
  const gained=rows.filter(r=>r[key].hit && !prior(r)).length
  const lost=rows.filter(r=>!r[key].hit && prior(r)).length
  return {
    method:key==='recentered'?'unisal-20-v5':key==='vertical'?'unisal-20-v4':key==='adaptive'?'unisal-20-v3':'unisal-20-v2',
    correct:hits+gained-lost,
    top3:rows.filter(r=>r[key].prediction && r[key].ranking.slice(0,3).some(v=>v.key===r.actual)).length,
    reversedCorrect:rows.filter(r=>r[key].reversed===r.actual).length,
    gained,lost,deltaPoints:100*(gained-lost)/rows.length
  }
}

export function comparisonPanel(result) {
  const {rows,top3,reversedCorrect,comparison:v2,v3,v4,v5,complete}=result
  const n=rows.length
  const v1=rows.filter(r=>r.hit).length
  const column=(name,hits,three,back)=>`<div>
    <span class="label">${name}</span>
    <strong>${hits} / ${n}</strong>
    <b>${(100*hits/n).toFixed(1)}% correct</b>
    <small>Top three · ${three} / ${n}<br>Reversed · ${back} / ${n}</small>
  </div>`
  const change=v5||v4||v3||v2
  const current=v5?'V5':v4?'V4':v3?'V3':'V2'
  const baseline=v5?'V4':v4?'V3':v3?'V2':'V1'
  const title=!complete?'Partial comparison':change.deltaPoints===0?(v3?current+' tied '+baseline:'Same accuracy'):
    current+' '+(change.deltaPoints>0?'gained ':'lost ')+Math.abs(change.deltaPoints)+' percentage points'
  return `<h2>${title}</h2>
    <div class="paired">
      ${v4?'':column('V1 · Original',v1,top3,reversedCorrect)}
      ${v4?'':column('V2 · Timing added',v2.correct,v2.top3,v2.reversedCorrect)}
      ${v3 && !v5?column('V3 · Adaptive',v3.correct,v3.top3,v3.reversedCorrect):''}
      ${v4?column('V4 · Vertical',v4.correct,v4.top3,v4.reversedCorrect):''}
      ${v5?column('V5 · Recentered',v5.correct,v5.top3,v5.reversedCorrect):''}
    </div>
    ${v5?`<small>Center check flagged ${rows.filter(r=>r.drift.flags.length).length} of ${n} clips. ${rows.some(r=>r.drift.automatic)
      ? 'Automatic correction was limited on '+rows.filter(r=>r.drift.limited).length+'.'
      : 'Continued outside the correction range on '+rows.filter(r=>r.drift.accepted).length+'.'}</small>`:''}
    <p>${current} gained <strong>${change.gained}</strong> and lost <strong>${change.lost}</strong> compared with ${baseline}. All methods saw the same gaze samples and chose from all 20 clips.</p>
    <small>Chance 5.0% · Gaze coverage ${(100*rows.reduce((s,r)=>s+r.coverage,0)/n).toFixed(1)}% · Missing predictions count as misses.</small>`
}

// Normalize colors per frame for display only. The matcher uses original probabilities.
export function atlas(preview, playIcon, pauseIcon) {
  const seek=document.querySelector('#seek'), play=document.querySelector('#play')
  const clock=document.querySelector('#clock')
  const contexts=Array.from(document.querySelectorAll('.grid canvas'),c=>c.getContext('2d'))
  const rgba=contexts[0].createImageData(width,height)
  const colors=[[13,21,58],[39,55,140],[66,85,231],[44,178,210],[89,245,195],[255,248,157]]
  const lut=Array.from({length:256},(_,i)=>{
    const x=i*5/255, k=Math.min(4,Math.floor(x))
    return colors[k].map((v,j)=>Math.round(v+(colors[k+1][j]-v)*(x-k)))
  })
  function paint() {
    const t=Number(seek.value)
    clock.textContent='00:'+String(Math.floor(t/10)).padStart(2,'0')+'.'+t%10
    contexts.forEach((ctx,i)=>{
      const start=(i*frames+t)*pixels
      for(let j=0; j<pixels; j++) {
        const rgb=lut[preview[start+j]]
        rgba.data[4*j]=rgb[0]
        rgba.data[4*j+1]=rgb[1]
        rgba.data[4*j+2]=rgb[2]
        rgba.data[4*j+3]=255
      }
      ctx.putImageData(rgba,0,0)
    })
  }
  let timer
  function stop() {
    clearInterval(timer)
    timer=null
    play.setAttribute('aria-label','Play heatmaps')
    play.innerHTML=playIcon
  }
  seek.disabled=play.disabled=false
  stop()
  paint()
  seek.oninput=paint
  play.onclick=()=>{
    if(timer) return stop()
    play.innerHTML=pauseIcon
    play.setAttribute('aria-label','Pause heatmaps')
    timer=setInterval(()=>{
      if(!seek.isConnected) return stop()
      seek.value=(Number(seek.value)+1)%frames
      paint()
    },100)
  }
}
