"""Real file writes to an isolated Chrome directory. Only the picker and camera input are simulated."""
from browser import launch,url,Path

fixture="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot'),progress=document.querySelector('#progress').textContent
  let x=.5,y=.5
  if(!dot.hidden){
    const w=Math.min(innerWidth,innerHeight*16/9)
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
    if(progress.startsWith('Vertical calibration') || progress.startsWith('Validation') ||
       progress.startsWith('Accuracy check') || document.querySelector('#stage').classList.contains('watching')){
      if(Math.hypot(x-.5,y-.5)>.001) y+=.107
    }
  } else if(document.querySelector('#stage').classList.contains('watching')){
    x=.5+.28*Math.cos(movie.currentTime)
    y=.607+.15*Math.sin(movie.currentTime*2)
  }
  return {position:[x,y],irises:[{x:.42,y:.42},{x:.58,y:.42}]}
}
"""
source=Path('web/tracker.js').read_text()
fixture+=source[source.index('export function median'):]
with launch() as p:
    p.set_default_timeout(60000)
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.context.on('request',lambda r:errors.append('unexpected request') if
       r.method!='GET' or not r.url.startswith((url,'blob:','data:')) else None)
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=fixture))
    p.add_init_script(r"""
      window.folder=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('results',{create:true})
      window.showDirectoryPicker=async options=>{
        if(options.mode!=='readwrite') throw Error('wrong access')
        if(window.cancelPicker) throw new DOMException('canceled','AbortError')
        return folder()
      }
      window.summaries=async()=>{
        const results=[]
        for await (const file of (await folder()).values()){
          if(!/^ichnos-[a-z]+-[0-9]+\.json$/.test(file.name)) throw Error('Unexpected file')
          const r=JSON.parse(await (await file.getFile()).text())
          const verify=o=>{
            for(const [key,value] of Object.entries(o)){
              if(Array.isArray(value) || /^(rows|samples|face|id|target|fixed|frames|dots|position|pose|device|camera|gaze|irises|path|clip)$/i.test(key)) throw Error('Unexpected fields')
              if(value && typeof value==='object') verify(value)
            }
          }
          verify(r)
          results.push(r)
        }
        return results
      }
    """)
    p.goto(url+'?record',wait_until='networkidle')
    panel=p.locator('#resultSave')
    p.evaluate('window.cancelPicker=true')
    panel.get_by_text('Choose results folder').click()
    panel.get_by_text('Folder selection canceled.',exact=False).wait_for()
    p.evaluate('window.cancelPicker=false')
    panel.get_by_text('Choose results folder').click()
    panel.get_by_text('Autosave on',exact=False).wait_for()
    p.reload(wait_until='networkidle')
    panel.get_by_text('Autosave on',exact=False).wait_for()
    assert not p.evaluate('summaries()')
    print('PASS folder selection cancellation, setup, remembered directory after reload',flush=True)
    p.locator('#begin').click()
    assert not p.locator('#biasFit').is_visible()
    p.locator('#pointFit').check()
    p.locator('#biasFit').check()
    p.locator('#calibrate').click()
    p.get_by_text('Vertical calibration · 1 / 5').wait_for()
    p.get_by_text('Validation 1 / 5').wait_for()
    p.locator('#biasStatus').wait_for()
    print(p.locator('#biasStatus').inner_text(),flush=True)
    assert '8.0% of height up' in p.locator('#biasStatus').inner_text()
    assert not p.evaluate('summaries()')
    p.locator('[data-test=grid]').click()
    panel.get_by_text('Summary saved locally',exact=False).wait_for()
    assert 'Y +2.7%' in p.locator('main').inner_text()
    assert 'Y +10.7%' in p.locator('main').inner_text()
    r,=p.evaluate('summaries()')
    assert r['test']=='grid' and r['pointFit'] and r['paired'] and r['total']==108
    assert abs(r['biasYHeight']-.027)<1e-5 and abs(r['beforeVertical']['biasYHeight']-.107)<1e-5
    assert abs(r['worstDotWidth']-.027*9/16)<1e-5 and 'original' in r
    p.locator('#map').click()
    assert len(p.evaluate('summaries()'))==1
    print('PASS saved paired scores, bias before and after, coverage, worst dot, no duplicates on replay',flush=True)
    p.locator('#checks').click()
    p.locator('#start').click()
    p.get_by_text('Accuracy check · 6 / 6').wait_for()
    p.locator('#stage.watching').wait_for(timeout=6000)
    p.locator('#take').wait_for(timeout=120000)
    panel.get_by_text('Summary saved locally',exact=False).wait_for()
    saved=p.evaluate('summaries()')
    assert len(saved)==2
    take=next(row for row in saved if row['test']=='take')
    assert take['valid']>=170 and take['pointFit'] and abs(take['checkBiasYHeight']-.027)<1e-5
    assert p.evaluate('take.videoWidth===1920 && take.videoHeight===1080 && !camera.srcObject')
    print('PASS bias-corrected recording gate, completed take summary, landscape MP4 and camera off',flush=True)
    p.locator('#another').click()
    p.locator('#begin').click()
    p.locator('#reuse').click()
    p.locator('[data-test=grid]').click()
    p.locator('#stage.watching').wait_for()
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert len(p.evaluate('summaries()'))==2
    assert not errors,errors
    print('PASS Escape no extra summary, no raw arrays, no uploads or page errors')
