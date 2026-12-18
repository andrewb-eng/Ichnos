"""Explicit one-take demo override. Synthetic camera and in-browser summary folder only."""
from browser import launch,url,Path

source=Path('web/tracker.js').read_text()
tracker="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot')
  const label=document.querySelector('#progress').textContent
  const w=Math.min(innerWidth,innerHeight*16/9)
  let x=.5,y=.5
  if(!dot.hidden) {
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
    if(label.startsWith('Refine height')) y+=.10
    if(label.startsWith('Accuracy check')) {
      if(window.dropout) return {error:'blink'}
      x+=.08
      y+=.10
    }
  } else if(!movie.paused) {
    x+=.2*Math.sin(movie.currentTime)
    y+=.10
  }
  return {position:[x,y],irises:[{x:.42,y:.42},{x:.58,y:.42}]}
}
"""+source[source.index('export function median'):]
with launch() as p:
    p.set_default_timeout(120000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append('unexpected request') if r.method!='GET' or not r.url.startswith((url,'blob:','data:')) else None)
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=tracker))
    p.goto(url+'?record',wait_until='networkidle')
    p.evaluate("""()=>{
      window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('results',{create:true})
      const send=Worker.prototype.postMessage
      Worker.prototype.postMessage=function(data){
        if(Array.isArray(data)) window.corrected=data.length>0 && data.every(s=>Math.abs(s[2]-.5)<.001)
        return send.call(this,data)
      }
    }""")
    p.get_by_text('Choose results folder').click()
    p.get_by_text('Autosave on',exact=False).wait_for()
    choice=p.get_by_role('button',name='Record anyway',exact=True)
    for i in range(3):
        p.locator('#begin').click()
        p.locator('#reuse' if i else '#calibrate').click()
        p.locator('#start').wait_for()
        assert not choice.count()
        p.evaluate('v=>window.dropout=v',i==1)
        p.locator('#start').click()
        p.get_by_text('Accuracy check · 6 / 6').wait_for()
        p.get_by_text('Check failed. Nothing recorded.').wait_for()
        assert p.evaluate('movie.paused') and choice.count()==1
        if i==2:
            p.keyboard.press('Escape')
            p.locator('#begin:enabled').wait_for()
            assert p.locator('.take-link').count()==2
            break
        if not i:
            p.locator('#refine').click()
            p.get_by_text('Refine height · 6 / 6').wait_for()
            p.get_by_text('Accuracy check · 6 / 6').wait_for()
            p.get_by_text('Applied an extra vertical correction of 10.0%',exact=False).wait_for()
        p.get_by_text('Summary saved locally',exact=False).wait_for()
        assert p.evaluate('movie.paused')
        choice.click()
        p.get_by_text('Look at the center dot · Esc to end').wait_for()
        p.locator('#stage.watching').wait_for(timeout=6000)
        assert p.evaluate('!movie.paused && movie.playbackRate===1')
        print('PASS explicit choice starts playback without a repeat check',i+1,flush=True)
        p.locator('#take, #back').first.wait_for()
        assert p.locator('#take').count(),p.locator('main').inner_text()[:180]
        p.get_by_text('Summary saved locally',exact=False).wait_for()
        review=p.locator('main').inner_text()
        assert 'Pre-take check failed · Recorded anyway' in review and 'NaN' not in review
        assert ('Too few readings' if i else '8.0% median error') in review
        if not i: assert p.evaluate('window.corrected')
        assert p.evaluate('!camera.srcObject && localStorage.length===0')
        p.wait_for_function('take.readyState>=2')
        assert p.evaluate('take.videoWidth===1920 && take.videoHeight===1080 && Math.abs(take.duration-20)<.01')
        with p.expect_download() as dl:p.locator('.take-link').last.click()
        assert dl.value.suggested_filename.endswith('.mp4') and dl.value.path().stat().st_size>0
        reports=p.evaluate("""async()=>{
          const out=[]
          for await(const h of (await showDirectoryPicker()).values()) out.push(JSON.parse(await (await h.getFile()).text()))
          return out.filter(r=>r.test==='take')
        }""")
        assert len(reports)==i+1 and all(r['recordedAnyway'] and not r['checkPassed'] for r in reports)
        assert all(r['checkTotal']==36 for r in reports)
        if i: assert any(r['checkValid']==0 and 'checkMedianWidth' not in r for r in reports)
        else: assert abs(reports[0]['extraOffsetHeight']-.1)<.001
        print('PASS landscape download, failed review and summary, no history',i+1,flush=True)
        p.locator('#another').click()
    assert p.evaluate('!camera.srcObject && localStorage.length===0')
    assert not errors,errors
    print('PASS next take requires a new check, Escape, no uploads')
