"""Full UNISAL browser run with a fixed synthetic gaze path. Uses a fake device only."""
import json
import re
import sys
import subprocess
from playwright.sync_api import expect
from pathlib import Path
from browser import launch,url
five='--v5' in sys.argv
four=five or '--v4' in sys.argv
three=four or '--v3' in sys.argv
prefix='work/five/' if five else 'work/four/' if four else 'work/three/' if three else 'work/'

# Keep real calibration, video playback, trial order, timer transitions, scoring and export.
# Feed every clip the same gaze pattern, independent of which file is playing.
tracker=Path('web/tracker.js').read_text()
fixture="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot')
  let x=.5,y=.5
  if(document.querySelector('#stage').classList.contains('watching')){
    const v=document.querySelector('#movie')
    v.playbackRate=8
    const t=v.currentTime
    x=.5+.24*Math.cos(t)
    y=.44+.17*Math.sin(2*t)
  } else if(!dot.hidden) {
    const w=Math.min(innerWidth,innerHeight*16/9)
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
  }
  if(window.forceDrift && document.querySelector('#progress').textContent.startsWith('Trial 01'))y+=.14
  if(['?v4','?v5'].includes(location.search) && !dot.hidden && /Validation|Movement/.test(document.querySelector('#progress').textContent)){
    y=.5+(window.second ? .9 : .8)*(y-.5)+.12*(x-.5)
    if(document.querySelector('#progress').textContent.includes('Validation')) y+=.015*Math.sign(y-.5)
  }
  return {position:[-.12*x+.01*y,.05*y+.004*x],irises:[]}
}
"""+tracker[tracker.index('export function median'):]
with launch() as p:
    resources=[]
    p.on('request',lambda r:resources.append(r.url))
    p.route('**/tracker.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body=fixture))
    p.add_init_script("""
      window.packets=[]
      const send=Worker.prototype.postMessage
      Worker.prototype.postMessage=function(data){
        if(Array.isArray(data)) window.packets.push(data.length>0 && data.every(x=>x.length===3&&x.every(Number.isFinite)))
        else window.packets.push(Object.keys(data).sort().join(',')+
          (data.vertical?'/'+Object.keys(data.vertical).sort().join(','):''))
        return send.call(this,data)
      }
      HTMLVideoElement.prototype.requestVideoFrameCallback=function(cb){return setTimeout(()=>cb(performance.now(),{}),6)}
      HTMLVideoElement.prototype.cancelVideoFrameCallback=clearTimeout.bind(window)
    """)
    p.set_default_timeout(65000)
    p.goto(url+('?v5' if five else '?v4' if four else '?v3' if three else '?unisal'),wait_until='networkidle')
    p.wait_for_selector('#begin:enabled',timeout=12000)
    p.screenshot(path=prefix+'twenty-home.png')
    assert not any('library.js' in x or '.mp4' in x or '/clips/' in x for x in resources)
    assert len({x for x in resources if x.endswith('.f32')})==20
    if three:
        assert len({x for x in resources if x.endswith('.motion')})==20
        assert not p.locator('#replay').is_checked()
        p.locator('#replay').check()
    print('PASS only model heatmaps loaded, no prior human references, camera off')
    p.locator('#play').click()
    expect(p.locator('#seek')).to_have_value(re.compile(r'^(6[2-9]|[7-9][0-9]|1[0-7][0-9])$'))
    p.locator('#play').click()
    p.locator('#about').click()
    assert p.locator('details a').count()==40
    p.keyboard.press('Escape')
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    if five:p.evaluate('window.forceDrift=true')
    p.locator('#start').click()
    if five:
        p.locator('#stage.watching').wait_for()
        assert p.evaluate('window.packets.length===1 && localStorage.length===0')
        assert p.locator('#recheck,#proceed').count()==0
    p.keyboard.press('Enter')
    for i in (5,10,15):
        p.locator('main:not([inert]) #next').wait_for()
        assert f'{i} of 20 complete' in p.locator('main h2').inner_text()
        assert p.evaluate('localStorage.length===0')
        print('PASS break',i)
        if four and i==10:
            p.evaluate('window.second=true')
            p.locator('#retry').click()
            p.locator('#calibrate').click()
            p.locator('#start').click()
        else:
            p.locator('#next').click()
    p.locator('#download').wait_for()
    p.screenshot(path=prefix+'twenty-results.png',full_page=True)
    with p.expect_download() as dl:p.locator('#download').click()
    run=json.loads(dl.value.path().read_text())
    rows=run['rows']
    print('Predictions and coverage',[(r['prediction'],round(r['coverage'],3)) for r in rows])
    assert run['complete'] and run['method']=='unisal-20-v1'
    assert len(rows)==run['size']==len(set(r['actual'] for r in rows))==20
    assert all(len(r['ranking'])==20 and r['prediction']==r['ranking'][0]['key'] for r in rows)
    assert all(r['hit']==(r['prediction']==r['actual']) for r in rows)
    assert all('path' not in r for r in rows)
    assert len(set(r['prediction'] for r in rows))==1
    assert sum(r['hit'] for r in rows)==1
    assert run['top3']==sum(r['actual'] in [s['key'] for s in r['ranking'][:3]] for r in rows)
    assert run['reversedCorrect']==sum(r['actual']==r['reversed'] for r in rows)
    assert all(len(r['timing']['ranking'])==20 and r['timing']['prediction']==r['timing']['ranking'][0]['key'] for r in rows)
    assert all(r['timing']['hit']==(r['timing']['prediction']==r['actual']) for r in rows)
    assert all(set(r['timing'])=={'prediction','ranking','reversed','hit'} and type(r['samples']) is int for r in rows)
    v2=run['comparison']
    assert v2['method']=='unisal-20-v2'
    assert v2['correct']==sum(r['timing']['hit'] for r in rows)
    assert v2['top3']==sum(r['actual'] in [s['key'] for s in r['timing']['ranking'][:3]] for r in rows)
    assert v2['reversedCorrect']==sum(r['actual']==r['timing']['reversed'] for r in rows)
    assert v2['gained']==sum(r['timing']['hit'] and not r['hit'] for r in rows)
    assert v2['lost']==sum(r['hit'] and not r['timing']['hit'] for r in rows)
    assert v2['deltaPoints']==5*(v2['correct']-1)
    expected=['1 / 20',f"{v2['correct']} / 20"]
    if three:
        assert run['clipSet']==('recenter-20' if five else 'vertical-20' if four else 'fresh-20') and run['calibrations'][0]['correlation']>.9
        assert run['calibrations'][0]['delayMs']<=100
        assert not any('/twenty/' in x for x in resources)
        assert len({x for x in resources if x.endswith('.mp4')})==20
        assert all(len(r['adaptive']['ranking'])==20 and r['adaptive']['prediction']==r['adaptive']['ranking'][0]['key'] for r in rows)
        assert all(r['adaptive']['hit']==(r['actual']==r['adaptive']['prediction']) for r in rows)
        c=run['v3']
        assert c['correct']==sum(r['adaptive']['hit'] for r in rows)
        assert c['top3']==sum(r['actual'] in [x['key'] for x in r['adaptive']['ranking'][:3]] for r in rows)
        assert c['reversedCorrect']==sum(r['actual']==r['adaptive']['reversed'] for r in rows)
        assert c['deltaPoints']==5*(c['correct']-v2['correct'])
        assert c['vsOriginal']['deltaPoints']==5*(c['correct']-1)
        expected.append(f"{c['correct']} / 20")
        if four:
            assert all(('/five/' if five else '/four/') in x for x in resources if x.endswith(('.f32','.motion','.mp4')))
            assert [r['calibrationIndex'] for r in rows]==[0]*10+[1]*10
            first,second=[cal['vertical'] for cal in run['calibrations']]
            assert first['applied'] and second['applied'] and first['gain']>second['gain']
            assert all(0<=fit['after']<fit['before'] and -.25<=fit['cross']<0 for fit in [first,second])
            assert all(len(r['vertical']['ranking'])==20 and r['vertical']['prediction']==r['vertical']['ranking'][0]['key'] for r in rows)
            assert all(r['vertical']['hit']==(r['actual']==r['vertical']['prediction']) for r in rows)
            d=run['v4']
            assert d['method']=='unisal-20-v4' and d['baseline']==c['method']
            assert d['correct']==sum(r['vertical']['hit'] for r in rows)
            assert d['top3']==sum(r['actual'] in [x['key'] for x in r['vertical']['ranking'][:3]] for r in rows)
            assert d['reversedCorrect']==sum(r['actual']==r['vertical']['reversed'] for r in rows)
            assert d['gained']==sum(r['vertical']['hit'] and not r['adaptive']['hit'] for r in rows)
            assert d['lost']==sum(r['adaptive']['hit'] and not r['vertical']['hit'] for r in rows)
            assert d['deltaPoints']==5*(d['correct']-c['correct'])
            expected=[expected[-1],f"{d['correct']} / 20"]
            print('PASS V4 independent totals, two personalized fits and trial assignments')
        if five:
            assert rows[0]['drift']==dict(checks=1,flags=['vertical'],automatic=True,limited=False)
            assert all(r['drift']==dict(checks=1,flags=[],automatic=True,limited=False) for r in rows[1:])
            assert all(len(r['recentered']['ranking'])==20 and r['recentered']['prediction']==r['recentered']['ranking'][0]['key'] for r in rows)
            assert all(r['recentered']['hit']==(r['actual']==r['recentered']['prediction']) for r in rows)
            v=run['v5']
            assert v['method']=='unisal-20-v5' and v['baseline']==d['method']
            assert v['correct']==sum(r['recentered']['hit'] for r in rows)
            assert v['top3']==sum(r['actual'] in [x['key'] for x in r['recentered']['ranking'][:3]] for r in rows)
            assert v['reversedCorrect']==sum(r['actual']==r['recentered']['reversed'] for r in rows)
            assert v['gained']==sum(r['recentered']['hit'] and not r['vertical']['hit'] for r in rows)
            assert v['lost']==sum(r['vertical']['hit'] and not r['recentered']['hit'] for r in rows)
            assert v['deltaPoints']==5*(v['correct']-d['correct'])
            expected=[expected[-1],f"{v['correct']} / 20"]
            print('PASS V5 comparison, automatic drift correction without interruption')
        assert 'gaze' not in run and 'trials' not in run and 'gaze' not in p.evaluate("localStorage.getItem('pursuit.runs.v1')")
        with p.expect_download() as download:p.locator('#gaze').click()
        private=download.value.path()
        gaze=json.loads(private.read_text())
        assert gaze['calibrations']==run['calibrations']
        assert gaze['complete'] and gaze['id']==run['id'] and len(gaze['trials'])==20
        assert all(t['actual']==r['actual'] and len(t['samples'])==r['samples'] for t,r in zip(gaze['trials'],rows))
        # Same-engine replay must reproduce every float exactly. Use a new worker
        # so replay has no access to any original trial or state from the run.
        replay=json.loads(p.evaluate("""async text=>{
          const run=JSON.parse(text)
          const w=new Worker('./heat-worker.js'+(run.clipSet==='recenter-20'?'?v5':run.clipSet==='vertical-20'?'?v4':'?v3'),{type:'module'})
          const receive=()=>new Promise((resolve,reject)=>{
            w.onmessage=e=>resolve(e.data)
            w.onerror=e=>reject(Error(e.message))
          })
          await receive()
          const output=[]
          let last
          for(const {actual,calibrationIndex,samples,drift} of run.trials){
            if(calibrationIndex!==last){
              const {medianError,delayMs,vertical}=run.calibrations[calibrationIndex]
              const params={medianError,delayMs}
              if(vertical) {
                const {gain,cross}=vertical
                params.vertical={gain,cross}
              }
              w.postMessage(params)
              if(!(await receive()).prepared) throw Error('Missing calibration')
              last=calibrationIndex
            }
            w.postMessage(samples)
            const r=await receive()
            for(const part of [r,r.timing,r.adaptive,r.vertical,r.recentered].filter(Boolean)) part.hit=actual===part.prediction
            output.push({actual,calibrationIndex,samples:samples.length,drift,...r})
          }
          w.terminate()
          return JSON.stringify(output)
        }""",private.read_text()))
        assert replay==rows
        # Across engines Math.log can differ at the last few bits. Compare every
        # candidate in order, all labels, controls and counts, plus numerical error.
        node=json.loads(subprocess.check_output(['node','tools/replay.mjs',str(private)]))
        def check(a,b):
            if isinstance(a,dict):
                assert a.keys()==b.keys()
                return max(check(a[k],b[k]) for k in a)
            if isinstance(a,list):
                return max((check(x,y) for x,y in zip(a,b,strict=True)),default=0)
            if isinstance(a,float):
                return abs(a-b)
            assert a==b
            return 0
        difference=check(node,rows)
        print('Node versus Chrome maximum difference',difference)
        assert difference<1e-10
        print('PASS triple comparison, private export, replay of every score',c)
    assert p.locator('.paired strong').all_inner_texts()==expected
    print('PASS paired export, controls and totals',v2)
    packets=(['delayMs,medianError'] if three else [])+[True]*20
    if four: packets=(['delayMs,medianError,vertical/cross,gain']+[True]*10)*2
    assert p.evaluate('window.packets')==packets*(2 if three else 1)
    assert p.eval_on_selector('#camera','c=>!c.srcObject')
    assert all(x.startswith((url,'blob:','data:')) for x in resources)
    assert not any('library.js' in x or '/clips/' in x for x in resources)
    p.goto(url,wait_until='networkidle')
    p.locator('#history').click()
    p.get_by_text('Details').click()
    assert p.locator('tbody tr').count()==20 and '5.0%' in p.locator('main').inner_text()
    columns=['V4','V5'] if five else ['V3','V4'] if four else ['V1','V2']+(['V3'] if three else [])
    assert p.locator('th').all_inner_texts()==['Trial','Watched']+columns+['Coverage']
    assert p.locator('#gaze').count()==0
    with p.expect_download() as dl:p.locator('#download').click()
    assert json.loads(dl.value.path().read_text())==run
    print('PASS blind 20/20 flow, fixed trajectory, all candidates, export, shutdown, history')
