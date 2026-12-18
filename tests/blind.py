"""Blind mode integration. Only synthetic gaze and a fake video device.

The optional --confirm check also requires the local independent replay script.
"""
import json
from pathlib import Path
import subprocess
import sys
from browser import launch,url

source=Path('web/tracker.js').read_text()
tracker="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot'),movie=document.querySelector('#movie')
  let x=.5,y=.5
  if(document.querySelector('#stage').classList.contains('watching')){
    movie.playbackRate=8
    x=.5+.24*Math.cos(movie.currentTime)
    y=.44+.17*Math.sin(2*movie.currentTime)
  } else if(!dot.hidden) {
    const w=Math.min(innerWidth,innerHeight*16/9)
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
  }
  return {position:[-.12*x+.01*y,.05*y+.004*x],irises:[]}
}
"""+source[source.index('export function median'):]

with launch() as p:
    requests=[]
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.context.on('request',lambda r:requests.append(r))
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=tracker))
    p.add_init_script("""
      window.outputs=[]
      window.inputs=[]
      window.Worker=class extends Worker {
        constructor(...args) {
          super(...args)
          this.addEventListener('message',({data})=>outputs.push(Object.keys(data)))
        }
        postMessage(data,...args) {
          inputs.push(Array.isArray(data)?data.length>0 && data.every(r=>r.length===3 && r.every(Number.isFinite)):Object.keys(data).sort().join(','))
          super.postMessage(data,...args)
        }
      }
      HTMLVideoElement.prototype.requestVideoFrameCallback=function(cb){return setTimeout(()=>cb(performance.now(),{}),6)}
      HTMLVideoElement.prototype.cancelVideoFrameCallback=clearTimeout.bind(window)
    """)
    p.set_default_timeout(65000)
    p.goto(url+'?blind',wait_until='networkidle')
    p.locator('#begin:enabled').wait_for()
    assert not p.locator('#replay').is_checked()
    assert p.evaluate('!camera.srcObject && localStorage.length===0 && JSON.stringify(outputs)===\'[["ready"]]\'')
    assert p.locator('main video,main canvas,main img,main a,.atlas,#play').count()==0
    assert p.locator('nav').is_hidden()
    assert not any(r.url.endswith(('.mp4','.jpg','.webp','.png')) for r in requests)
    for ext in ('.f32','.motion'):
        assert len({r.url for r in requests if '/blind/' in r.url and r.url.endswith(ext)})==20
    print('PASS blind start without previews or clips, gaze export off, 20 maps and motion files',flush=True)

    # Stop during a trial. Even the partial prediction must remain hidden.
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    p.locator('#start').click()
    p.locator('#stage.watching').wait_for()
    p.keyboard.press('Escape')
    p.locator('#back').wait_for()
    assert p.evaluate('!camera.srcObject && !localStorage.length')
    assert not p.locator('#download,#gaze,tbody,.paired').count()
    p.locator('#back').click()
    p.locator('#begin:enabled').wait_for()
    assert not p.locator('#replay').is_checked()
    print('PASS interrupted trial reveals no answers or history',flush=True)

    p.evaluate('inputs.length=0')
    p.locator('#replay').check()
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    p.locator('#start').click()
    for i in [5,10,15]:
        p.locator('main:not([inert]) #next').wait_for()
        assert p.locator('main h2').inner_text()==f'{i} of 20 complete'
        assert p.evaluate('!localStorage.length && !!camera.srcObject')
        assert not p.locator('#download,#gaze,tbody,.paired').count()
        print('PASS blind break',i,flush=True)
        p.locator('#next').click()
    p.locator('#download').wait_for()
    assert p.evaluate('!camera.srcObject && outputs.every(keys=>!keys.includes("preview"))')
    assert p.evaluate('inputs')==['delayMs,medianError,vertical']+[True]*20
    assert not errors,errors
    assert all(r.method=='GET' and r.url.startswith((url,'blob:','data:')) for r in requests)
    assert all('/blind/' in r.url for r in requests if r.url.endswith(('.mp4','.f32','.motion')))
    assert len({r.url for r in requests if r.url.endswith('.mp4')})==20
    with p.expect_download() as normal:p.locator('#download').click()
    run=json.loads(normal.value.path().read_text())
    assert run['clipSet']=='blind-20' and run['complete'] and run['size']==20
    assert len(run['rows'])==len(set(r['actual'] for r in run['rows']))==20
    assert not {'trials','gaze'} & run.keys()
    assert p.evaluate('!localStorage.getItem("pursuit.runs.v1").includes("gaze")')
    for row in run['rows']:
        for part in [row,row['timing'],row['adaptive'],row['vertical'],row['recentered']]:
            assert len(part['ranking'])==20
            assert part['prediction']==part['ranking'][0]['key']
            assert part['hit']==(part['prediction']==row['actual'])
    hits=sum(r['recentered']['hit'] for r in run['rows'])
    reverse=sum(r['recentered']['reversed']==r['actual'] for r in run['rows'])
    assert run['v5']['correct']==hits and run['v5']['reversedCorrect']==reverse
    with p.expect_download() as dl:p.locator('#gaze').click()
    # Use only this test's temporary download. Never search for a private file.
    temp=dl.value.path()
    gaze=json.loads(temp.read_text())
    assert gaze['id']==run['id'] and gaze['clipSet']=='blind-20' and gaze['complete']
    assert gaze['calibrations']==run['calibrations'] and len(gaze['trials'])==20
    for trial,row in zip(gaze['trials'],run['rows'],strict=True):
        assert trial['actual']==row['actual'] and len(trial['samples'])==row['samples']
    if '--confirm' in sys.argv:
        summary=json.loads(subprocess.check_output(['node','work/overnight/coordinator/confirm.mjs',str(temp)]))['summary']
        assert summary['v5']['hits']==hits and summary['v5']['reverse']==reverse
        print('PASS independent V5 replay agrees on hits and reversals',hits,reverse,flush=True)
    p.goto(url,wait_until='networkidle')
    p.locator('#history').click()
    p.get_by_text('Details').click()
    p.locator('#download').wait_for()
    assert not p.locator('#gaze').count() and p.locator('tbody tr').count()==20
    assert 'undefined' not in p.locator('tbody').inner_text()
    with p.expect_download() as again:p.locator('#download').click()
    assert json.loads(again.value.path().read_text())==run
    assert not errors,errors
    print('PASS blind-20 completed once each, V5, opt-in local export, history, no network writes')
