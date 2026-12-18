"""Real-time simulated eye tests in recording mode. Only a fake camera is used."""
from pathlib import Path
from browser import launch,url

folder=Path('work/record/validation')
folder.mkdir(parents=True,exist_ok=True)
source=Path('web/tracker.js').read_text()
fixture="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot'),movie=document.querySelector('#movie')
  if(dot.hidden) return {position:[.5,.5],irises:[]}
  const w=Math.min(innerWidth,innerHeight*16/9)
  let x=.5+(parseFloat(dot.style.left)-innerWidth/2)/w
  let y=.5+(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
  if(document.querySelector('#progress').textContent.startsWith('Validation')) x+=.08
  if(window.mode==='compare') {
    // A second center fit would incorrectly move pass two by another 12%.
    if(document.querySelector('#stage').classList.contains('watching')) x+=.11
    else x+=document.querySelector('#progress').textContent.includes('Pass 2')?-.08:.04
  }
  if(document.querySelector('#stage').classList.contains('watching')){
    if(window.mode==='drift' && movie.currentTime>10) y+=.14
    if(window.mode==='grid') x+=.07
  }
  return {position:[x,y],irises:[]}
}
"""+source[source.index('export function median'):]
with launch() as p:
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=fixture))
    p.add_init_script("""
      window.scores=0
      const send=Worker.prototype.postMessage
      Worker.prototype.postMessage=function(d){
        if(Array.isArray(d)) scores++
        return send.call(this,d)
      }
    """)
    p.set_default_timeout(45000)
    p.goto(url+'?record',wait_until='networkidle')
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    p.locator('#warning').wait_for()
    assert '8.0% median error' in p.locator('main').inner_text()
    p.screenshot(path=folder/'check-ready.png')
    for mode in ['grid','motion','drift']:
        p.evaluate('m=>window.mode=m',mode)
        p.locator('[data-test='+mode+']').click()
        p.locator('#stage.watching #dot').wait_for(timeout=8000)
        assert p.evaluate('movie.playbackRate===1 && !movie.paused')
        p.locator('main:not([inert]) #measurement').wait_for(timeout=26000)
        assert p.locator('main h2').inner_text()==dict(grid='Nine positions',motion='Moving target',drift='Center drift')[mode]
        result=p.locator('main').inner_text()
        print(mode,p.locator('#measurement').inner_text(),flush=True)
        if mode=='grid':
            assert 'X +7.0%' in result and p.locator('#map').count()
        elif mode=='motion':
            assert 'without delay correction' in result
        else:
            assert 'Y +14.0%' in result
        assert p.evaluate('scores===0 && localStorage.length===0 && !document.querySelector(".take-link")')
        p.screenshot(path=folder/(mode+'.png'))
        p.locator('#replayTest').click()
        p.locator('#testVideo').evaluate('''v=>new Promise(resolve=>{
          v.ontimeupdate=()=>{if(v.currentTime>.3) resolve()}
        })''')
        p.locator('#replayTest').click()
        p.locator('#at').fill('141')
        assert p.evaluate('testVideo.paused && Math.abs(testVideo.currentTime-14.1)<.01')
    p.evaluate('''()=>{
      window.mode="compare"
      window.starts=[]
      movie.addEventListener('playing',()=>starts.push([movie.src,movie.currentTime]))
    }''')
    p.locator('[data-test=compare]').click()
    p.get_by_text('Nine positions · Pass 1 of 2 · Follow the dot').wait_for()
    p.get_by_text('Nine positions · Pass 2 of 2 · Follow the dot').wait_for(timeout=26000)
    p.locator('main:not([inert]) #pattern').wait_for(timeout=26000)
    assert p.locator('#pattern').inner_text()=='Repeated misses'
    assert '9 of 9' in p.locator('#paired').inner_text()
    assert p.locator('#errors').inner_text().count('7.0%')==2
    assert p.locator('#variation').inner_text().count('0.0%')==2
    assert p.evaluate('starts.length===2 && starts[0][0]===starts[1][0] && starts.every(s=>s[1]<.3)')
    assert p.evaluate('scores===0 && localStorage.length===0 && !document.querySelector(".take-link")')
    p.screenshot(path=folder/'compare.png')
    print('PASS one click, two complete passes, same video and center correction, repeated 7% error, no scoring',flush=True)
    p.locator('#checks').click()
    p.locator('#start').click()
    p.get_by_text('Accuracy check · 1 / 6').wait_for()
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.evaluate('scores===0 && !camera.srcObject && localStorage.length===0')
    assert not errors,errors
    p.locator('#begin').click()
    p.locator('#reuse').click()
    p.locator('[data-test=compare]').click()
    p.get_by_text('Nine positions · Pass 2 of 2 · Follow the dot').wait_for(timeout=26000)
    p.locator('#stage.watching #dot').wait_for(timeout=5000)
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.evaluate('scores===0 && !camera.srcObject && movie.paused && localStorage.length===0')
    assert not errors,errors
    print('PASS Escape during pass two, calibration reuse, no partial result')
    print('PASS calibration warning, three on-video tests, replay, scrub, fresh recording gate, no scoring or history, camera off')
