"""Object mode in isolated Chrome. Synthetic eyes follow the rendered target."""
import json
from pathlib import Path
from browser import launch,url

tracker=Path('web/tracker.js').read_text()
fixture="""
export async function prepare(){}
export function observe(){
  const field=document.querySelector('#field'),dot=document.querySelector('#dot')
  const number=Number(document.querySelector('#number').textContent)
  const item=!field.hidden ? field.children[number-1] : dot
  const rect=item.getBoundingClientRect()
  const w=Math.min(innerWidth,innerHeight*16/9)
  const x=.5+(rect.left+rect.width/2-innerWidth/2)/w
  let y=.5+(rect.top+rect.height/2-innerHeight/2)/(w*9/16)
  if(!document.querySelector('#progress').textContent.startsWith('Calibration'))
    y=.5+.8*(y-.5)+.12*(x-.5)
  return {position:[-.12*x+.01*y,.05*y+.004*x],irises:[]}
}
"""+tracker[tracker.index('export function median'):]
with launch() as p:
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/tracker.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body=fixture))
    # Accelerate the browser clock, keeping both calibration and scoring in sync.
    p.add_init_script("""
      const now=performance.now.bind(performance)
      const timer=window.setTimeout.bind(window)
      const raf=window.requestAnimationFrame.bind(window)
      performance.now=()=>now()*4
      window.requestAnimationFrame=cb=>raf(()=>cb(performance.now()))
      window.setTimeout=(cb,ms)=>timer(cb,ms/4)
      HTMLVideoElement.prototype.requestVideoFrameCallback=cb=>timer(()=>cb(performance.now()),6)
      HTMLVideoElement.prototype.cancelVideoFrameCallback=clearTimeout.bind(window)
    """)
    p.set_default_timeout(45000)
    p.goto(url+'?v4',wait_until='networkidle')
    assert p.locator('#experiment').inner_text()=='Object accuracy'
    p.locator('#experiment').click()
    p.wait_for_load_state('networkidle')
    assert p.url==url+'objects.html'
    assert p.locator('#camera').evaluate('v=>v.srcObject===null')
    p.screenshot(path='work/objects-home.png')
    p.locator('#motion').click()
    p.locator('#motion').click()
    p.locator('#about').click()
    assert '100 ms' in p.locator('#content').inner_text()
    p.keyboard.press('Escape')
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    p.locator('#start').click()
    p.locator('#field').wait_for(state='visible')
    p.screenshot(path='work/objects-trial.png')
    p.locator('#next').wait_for()
    assert p.evaluate('localStorage.length===0')
    print('PASS static block, no early results',flush=True)
    p.locator('#retry').click()
    p.locator('#calibrate').click()
    p.locator('#start').click()
    p.locator('#download').wait_for()
    assert p.locator('#camera').evaluate('v=>v.srcObject===null')
    assert p.locator('p.row small').all_inner_texts()==['18% width · 4/4','12% width · 4/4','7% width · 4/4']*2
    p.screenshot(path='work/objects-results.png',full_page=True)
    with p.expect_download() as dl:p.locator('#download').click()
    result=json.loads(dl.value.path().read_text())
    rows=result['rows']
    assert result['complete'] and len(rows)==24
    assert len(result['calibrations'])==2
    assert all(cal['vertical']['applied'] for cal in result['calibrations'])
    assert all(r['moving']==(i>=12) and r['calibrationIndex']==int(i>=12) for i,r in enumerate(rows))
    assert all(r['hit'] and r['prediction']==r['actual'] for r in rows),[r for r in rows if not r['hit']]
    assert all(r['tracked']==r['onTarget']+r['wrong']+r['outside'] for r in rows)
    assert all(k not in json.dumps(result) for k in ['samples','readings','position','path'])
    assert p.evaluate("JSON.parse(localStorage.getItem('pursuit.objects.v1'))")==[result]
    p.reload(wait_until='networkidle')
    p.locator('#history').click()
    p.locator('[data-run]').click()
    assert '24 of 24 correct' in p.locator('h2').first.inner_text()
    print('PASS moving block, V4 recalibration, 24/24 synthetic targets, export, history and camera shutdown',flush=True)
    p.locator('#again').click()
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    p.locator('#start').click()
    p.locator('#field').wait_for(state='visible')
    p.keyboard.press('Escape')
    assert p.locator('.kicker').inner_text()=='OBJECT ACCURACY · INCOMPLETE'
    stopped=p.evaluate("JSON.parse(localStorage.getItem('pursuit.objects.v1')).at(-1)")
    assert not stopped['complete'] and stopped['rows'][0]['interrupted'] and not stopped['rows'][0]['hit']
    assert 'Interrupted' in p.locator('main').inner_text()
    assert p.locator('#camera').evaluate('v=>v.srcObject===null')
    assert not errors,errors
    print('PASS Escape, interrupted trial and incomplete session')

with launch() as p:
    p.goto(url+'?v5',wait_until='networkidle')
    p.locator('#experiment').click()
    p.wait_for_load_state('networkidle')
    p.set_viewport_size({'width':390,'height':844})
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    p.set_viewport_size({'width':1440,'height':900})
    p.locator('#begin').click()
    p.get_by_text('Center your face in the frame',exact=True).wait_for()
    assert p.locator('#calibrate').is_disabled()
    p.locator('#exit').click()
    assert p.locator('#camera').evaluate('v=>v.srcObject===null')
    print('PASS V5 entry, mobile width, real local MediaPipe model rejects faceless fake camera')
