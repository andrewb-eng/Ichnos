from browser import launch, url, Path
import json, os, sys
from collections import Counter

# This interception only exists in the isolated test browser. Feed analytically generated
# iris positions to the real calibration math and a fixed trace to the worker.
inject="""
import {library} from './library.js'
export async function prepare(){}
export function observe(){
 const dot=document.querySelector('#dot')
 const movie=document.querySelector('#movie')
 let x=0.5, y=0.5
 if(document.querySelector('#stage').classList.contains('watching')){
    movie.playbackRate=window.testSpeed
    if(window.drop)return {error:'no eyes'}
    ;[x,y]=library[window.fixedTrace][Math.min(179,Math.floor(movie.currentTime*10))]
 }else if(!dot.hidden){
    const w=Math.min(innerWidth,innerHeight*16/9)
    x=(parseFloat(dot.style.left)-innerWidth/2)/w+0.5
    y=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)+0.5
 }
 return {position:[-.12*x+.01*y,.05*y+.004*x],irises:[]}
}
"""
root=Path(__file__).resolve().parents[1]
tracker=(root/'web/tracker.js').read_text()
patched=inject+tracker[tracker.index('export function median'):]
def check(mode):
    with launch() as p:
        p.route('**/tracker.js',lambda r:r.fulfill(status=200,body=patched,content_type='application/javascript'))
        p.add_init_script("""window.fixedTrace="doves";window.testSpeed=2.5;window.packets=[];
        const send=Worker.prototype.postMessage
        Worker.prototype.postMessage=function(data){
          window.packets.push([data.length,data.every(x=>x.length===3&&x.every(Number.isFinite))])
          return send.call(this,data)
        }""")
        p.goto(url,wait_until='networkidle')
        p.set_default_timeout(35000)
        print('PREVIEW',p.eval_on_selector('#sample','e=>[e.currentTime,e.duration,e.readyState,e.seekable.length]'),flush=True)
        if mode==30:p.locator('[data-size="30"]').click()
        p.locator('#begin').click()
        p.locator('#calibrate').click()
        p.wait_for_timeout(1500)
        p.screenshot(path='work/calibration.png')
        p.locator('#start').wait_for()
        print('READY',p.locator('main').inner_text(),flush=True)
        p.screenshot(path='work/ready.png')
        if mode==6:p.evaluate('window.testSpeed=1')
        p.locator('#start').click()
        p.keyboard.press("Enter")
        p.keyboard.press("Enter")
        assert p.locator("main").evaluate("(e)=>e.inert")
        if mode==6:
            p.wait_for_selector('.watching')
            p.wait_for_timeout(2000)
            p.screenshot(path='work/watching.png')
            for i in range(6):
                p.locator('main:not([inert]) #next').wait_for()
                print(p.locator('main').inner_text()[:225],flush=True)
                if i==0:
                    p.screenshot(path='work/reveal.png')
                    p.evaluate('window.testSpeed=2.5')
                if i==4:p.evaluate('window.drop=true')
                p.locator('#next').click()
        else:
            for i in range(4):
                p.locator('main:not([inert]) #next').wait_for(timeout=105000)
                print('BREAK',p.locator('main').inner_text(),flush=True)
                p.locator('#next').click()
        p.locator('#download').wait_for(timeout=105000)
        p.screenshot(path='work/summary'+str(mode)+'.png',full_page=True)
        with p.expect_download() as down:p.locator('#download').click()
        run=json.loads(down.value.path().read_text())
        rows=run['rows']
        print('EXPORTED',run['size'],len(rows),Counter(x['prediction'] for x in rows),Counter(x['actual'] for x in rows),flush=True)
        packets=p.evaluate('window.packets')
        print('PACKETS',packets,flush=True)
        assert all(x[1] for x in packets)
        assert len(rows)==mode and len(packets)==mode
        assert all(x['prediction']=='doves' for x in rows[:5 if mode==6 else 30])
        assert all(x['hit']==(x['actual']==x['prediction']) for x in rows)
        if mode==6:assert rows[5]['prediction']==None and not rows[5]['hit']
        assert len(set(x['actual'] for x in rows))==6 and max(Counter(x['actual'] for x in rows).values())==mode//6
        assert p.eval_on_selector('#camera','c=>!c.srcObject')
        assert all('path' not in x for x in rows)
        p.reload(wait_until='networkidle')
        p.locator('#history').click()
        p.get_by_text('Details').click()
        assert p.locator('tbody tr').count()==mode
        print('PASS',mode,flush=True)

check(int(sys.argv[1]))
