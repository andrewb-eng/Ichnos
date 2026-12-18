"""The top two calibration holds coincide. Reject the point fit and keep the normal gate."""
from browser import launch,url,Path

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
    if(label.startsWith('Calibration') && label.includes('3 / 9')) x=.1
    if((label.startsWith('Accuracy check') || label.startsWith('Refine height')) && window.bad) y+=.16
  }
  return {position:[x,y],irises:[]}
}
"""
source=Path('web/tracker.js').read_text()
tracker+=source[source.index('export function median'):]
with launch() as p:
    p.set_default_timeout(60000)
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=tracker))
    errors=[]
    p.on('pageerror',lambda error:errors.append(str(error)))
    p.goto(url+'?record',wait_until='networkidle')
    p.evaluate('''()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle("results",{create:true})}''')
    p.get_by_text('Choose results folder').click()
    p.get_by_text('Autosave on',exact=False).wait_for()
    p.locator('#begin').click()
    p.locator('#pointFit').check()
    p.locator('#biasFit').check()
    p.locator('#calibrate').click()
    p.get_by_text('Validation 5 / 5').wait_for()
    p.locator('#start,main:not([inert]) #calibrate').first.wait_for()
    assert p.locator('#start').count(),p.locator('#reason').inner_text()
    assert 'Standard fit' in p.locator('#fallback').inner_text()
    assert '4.0% median error' in p.locator('main').inner_text()
    assert not p.locator('#pointResult').count()
    p.evaluate('window.bad=true')
    p.locator('#start').click()
    p.get_by_text('Check failed. Nothing recorded.').wait_for()
    assert not p.locator('#take').count() and p.evaluate('movie.paused')
    p.get_by_text('Summary saved locally',exact=False).wait_for()
    failed=p.evaluate('''async()=>{
      const files=[]
      for await(const handle of (await showDirectoryPicker()).values()) files.push(JSON.parse(await (await handle.getFile()).text()))
      return files
    }''')
    assert len(failed)==1 and failed[0]['passed']==False and failed[0]['pointFallback']
    assert failed[0]['biasYHeight']>.14 and failed[0]['test']=='check'
    print('PASS overlapping holds and failed check saved without recording',flush=True)
    p.locator('#refine').click()
    p.get_by_text('Refine height · 6 / 6').wait_for()
    p.get_by_text('Accuracy check · 1 / 6').wait_for()
    p.locator('#stage.watching').wait_for(timeout=18000)
    assert p.evaluate('!movie.paused && movie.playbackRate===1')
    print('PASS same vertical error on new training and check dots, independent check passed',flush=True)
    p.keyboard.press('Escape')
    p.locator('#begin').click()
    p.locator('#reuse').click()
    p.evaluate('window.bad=false')
    p.locator('#start').click()
    p.locator('#stage.watching').wait_for(timeout=18000)
    assert p.evaluate('!movie.paused && movie.playbackRate===1')
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.evaluate('!camera.srcObject')
    assert not errors,errors
    print('PASS overlapping points, standard fit, bad check blocked, good check starts recording, Escape')
