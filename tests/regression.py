from browser import launch,url,Path
root=Path(__file__).resolve().parents[1]
# Expose state transitions only to the isolated test page, without editing any production file.
src=(root/'web/app.js').read_text()+"""
window.seedRun=n=>{
  mode=30
  session={id:'demo'+n,size:30,started:'test',calibrations:[],rows:[]}
  for(let i=0;i<n;i++) {
    session.inFlight=keys[i%6]
    samples=[]
    record({prediction:null,ranking:[],coverage:0,path:[]})
  }
}
window.endTrial=interrupted=>{
  session.inFlight=three?keys[0]:'street'
  samples=[]
  if(interrupted) finish()
  else record({prediction:null,ranking:[],coverage:0,path:[]})
}
window.replayEnabled=()=>Object.hasOwn(session,'gaze')
"""
# The generated rows hit nextTrial between breaks. Block any network video fetching by that function
# in the harness; the real video playback is separately exercised with flow.py.
with launch() as p:
    p.route('**/app.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body=src))
    p.add_init_script("window.fetch=()=>new Promise(()=>{})")
    p.goto(url,wait_until='networkidle')
    p.evaluate("seedRun(6)")
    b=p.context.new_page()
    b.goto(url,wait_until='networkidle')
    b.locator('#history').click()
    print(b.locator('#content').inner_text())
    assert 'first trial' in b.locator('#content').inner_text()
    p.evaluate("seedRun(29);endTrial(true)")
    assert 'incomplete' in p.locator('.kicker').inner_text().lower()
    assert p.locator('tbody tr').count()==30
    b.keyboard.press('Escape')
    b.locator('#history').click()
    print(b.locator('#content').inner_text())
    assert 'Incomplete' in b.locator('#content').inner_text()
    p.evaluate("seedRun(29);endTrial(false)")
    assert 'test complete' in p.locator('.kicker').inner_text().lower()
    b.keyboard.press('Escape')
    b.locator('#history').click()
    print(b.locator('#content').inner_text())
    assert 'Complete' in b.locator('#content').inner_text()
    b.get_by_text('Details').click()
    assert b.locator('tbody tr').count()==30
    print('PASS break privacy, interrupted last clip, last clip abstention, persisted history')
    b.close()
    p.set_viewport_size({'width':390,'height':844})
    p.reload(wait_until='networkidle')
    p.screenshot(path='work/mobile.png',full_page=True)
    assert p.evaluate("document.body.scrollWidth===innerWidth")
    p.locator('[data-key="puppies"]').click()
    p.locator('#play').click()
    p.wait_for_timeout(1400)
    p.locator('#play').click()
    assert p.locator('#sample').evaluate('(v)=>v.currentTime>0 && v.paused')
    print('PASS mobile, preview')
    # Legacy results must stay V1-only. A partial new run should retain both scores.
    a,b='Dr0','Dr1'
    old=dict(id='old',size=20,started='test',calibrations=[],rows=[
        dict(actual=a,prediction=a,hit=True,coverage=1,ranking=[dict(key=a,score=1)],reversed=b)])
    partial=dict(old,id='paired',rows=[
        dict(old['rows'][0],timing=dict(prediction=b,hit=False,ranking=[dict(key=b,score=1)],reversed=b)),
        dict(actual=b,prediction=None,hit=False,interrupted=True,coverage=0,ranking=[],
             timing=dict(prediction=None,hit=False,ranking=[],reversed=None))])
    p.evaluate("runs=>localStorage.setItem('pursuit.runs.v1',JSON.stringify(runs))",[old,partial])
    p.locator('#history').click()
    p.locator('[data-run="1"]').click()
    assert p.locator('.paired').count()==0 and p.locator('th').nth(2).inner_text()=='Predicted'
    p.locator('#history').click()
    p.locator('[data-run="0"]').click()
    assert p.locator('.paired strong').all_inner_texts()==['1 / 2','0 / 2']
    assert p.locator('main h2').inner_text()=='Partial comparison'
    assert p.locator('tbody tr').last.inner_text().count('Interrupted')==2
    assert p.evaluate("document.body.scrollWidth===innerWidth")
    print('PASS legacy V1 history, paired interruptions and mobile results')
    p.route('**/tracker.js',lambda r:r.fulfill(status=200,content_type='application/javascript',
        body='export function prepare(){} export function observe(){return {}} export const center=null,median=null,calibrate=null'))
    for mode,count in [('?v3',3),('?v4',2),('?v5',2)]:
        p.goto(url+mode,wait_until='networkidle')
        assert p.evaluate("document.body.scrollWidth===innerWidth")
        p.locator('#begin').click()
        p.locator('#calibrate').wait_for()
        assert p.evaluate('replayEnabled()') is False
        p.evaluate('endTrial(true)')
        assert p.locator('#gaze').count()==0
        assert p.locator('main h2').inner_text()=='Partial comparison'
        assert p.locator('tbody tr').last.inner_text().count('Interrupted')==count
        assert p.evaluate("document.body.scrollWidth===innerWidth")
        assert p.eval_on_selector('#camera','c=>!c.srcObject')
        if mode=='?v4':
            assert p.locator('th').all_inner_texts()==['Trial','Watched','V3','V4','Coverage']
            assert p.evaluate("JSON.parse(localStorage.getItem('pursuit.runs.v1')).at(-1).rows[0].vertical.hit") is False
        if mode=='?v5':
            assert p.locator('th').all_inner_texts()==['Trial','Watched','V4','V5','Coverage']
            assert p.evaluate("JSON.parse(localStorage.getItem('pursuit.runs.v1')).at(-1).rows[0].recentered.hit") is False
        print('PASS',mode,' opt-out, interrupted clip, mobile layout and camera shutdown')
with launch(False) as p:
    p.goto(url,wait_until='networkidle')
    p.locator('#begin').click()
    p.locator('#error').wait_for(timeout=10000)
    assert 'permission' in p.locator('#error').inner_text()
    print('PASS permission denied')
