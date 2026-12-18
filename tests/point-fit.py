"""Real-time local correction and comparison, known upper-right distortion."""
from browser import launch,url,Path
source=Path('web/tracker.js').read_text()
fixture="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot')
  let x=.5,y=.5
  if(!dot.hidden) {
    const w=Math.min(innerWidth,innerHeight*16/9)
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
  }
  y+=(window.distortion || .16)*Math.min(Math.max(0,(x-.5)/.4),Math.max(0,(.5-y)/.35))
  return {position:[.22*(.5-x),.1*(y-.5)],irises:[]}
}
"""+source[source.index('export function median'):]
with launch() as p:
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.context.on('request',lambda r:errors.append('unexpected request') if
      r.method!='GET' or not r.url.startswith((url,'blob:','data:')) or 'webeyetrack/' in r.url else None)
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=fixture))
    p.set_default_timeout(50000)
    p.goto(url+'?record',wait_until='networkidle')
    p.locator('#begin').click()
    assert not p.locator('#pointFit').is_checked()
    p.locator('#pointFit').check()
    p.locator('#calibrate').click()
    p.locator('[data-test=grid]').click()
    p.locator('#pointResult').wait_for()
    scores=p.locator('#pointResult strong').all_inner_texts()
    print(p.locator('#pointResult').inner_text(),flush=True)
    assert scores==['0.9%','0.0%']
    assert '5.8% worst dot' in p.locator('#pointResult').inner_text()
    assert '0.0% worst dot' in p.locator('#pointResult').inner_text()
    p.evaluate('window.distortion=.24')
    p.locator('#retry').click()
    assert p.locator('#pointFit').is_checked()
    p.locator('#calibrate').click()
    p.locator('[data-test=grid]').click()
    p.locator('#pointResult').wait_for()
    scores=p.locator('#pointResult strong').all_inner_texts()
    print(p.locator('#pointResult').inner_text(),flush=True)
    assert float(scores[0].strip('%'))>1 and scores[1]=='0.0%'
    assert '0.0% worst dot' in p.locator('#pointResult').inner_text()
    p.locator('#checks').click()
    p.locator('#start').click()
    p.get_by_text('Accuracy check · 1 / 6').wait_for()
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.evaluate('!camera.srcObject && !localStorage.length')
    assert not errors,errors
    print('PASS original and point-by-point on one recording-mode grid, independent recording gate and Escape')
