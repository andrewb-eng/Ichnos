"""Full paired trial with a fake video device and two known synthetic offsets."""
from browser import launch,url,Path

tracker="""
export async function prepare(){}
export function observe(video,frame){
  const dot=document.querySelector('#dot'),movie=document.querySelector('#movie')
  const progress=document.querySelector('#progress').textContent
  const w=Math.min(innerWidth,innerHeight*16/9)
  let x=.5,y=.5
  if(!dot.hidden) {
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
  }
  const playing=!movie.paused
  const centered=progress.startsWith('Tracking test')
  const face={x,y,playing,centered,label:progress.startsWith('Calibration'),id:++window.framesSeen}
  // Each tracker has its own center offset. The errors left after centering
  // must be 7% and 3% despite different starting offsets.
  const position=[x+(centered?.04:0)+(playing?.07:0),y]
  return {position,face,irises:[]}
}
"""
source=Path('web/tracker.js').read_text()
tracker+=source[source.index('export function median'):]
model="""
const dots=new Map()
let fitted=false,previous=0
self.onmessage=({data})=>{
  if(data.init) return postMessage({ready:true})
  if(data.fit) {
    if(fitted || dots.size!==9 || Math.min(...dots.values())<6) throw Error('invalid calibration')
    fitted=true
    return postMessage({fitted:true})
  }
  if(!(data.frame instanceof ImageBitmap) || !data.frame.width) throw Error('no shared frame')
  data.frame.close()
  const {id,x,y,playing,centered,label}=data.face
  if(id<=previous) throw Error('out of order')
  previous=id
  if(data.target) {
    if(!label || fitted || Math.hypot(data.target[0]-x,data.target[1]-y)>.001) throw Error('label leaking')
    const key=data.target.join(',')
    dots.set(key,(dots.get(key)||0)+1)
  }
  if(playing && !fitted) throw Error('not fitted')
  setTimeout(()=>postMessage({point:[x-(centered?.06:0)+(playing?.03:0),y]}),6)
}
"""

with launch() as p:
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.context.on('request',lambda r:errors.append('external or write') if r.method!='GET' or not r.url.startswith((url,'blob:','data:')) else None)
    p.set_default_timeout(50000)
    p.add_init_script("""
      window.framesSeen=0
      window.workers=new Set()
      window.scored=0
      window.tracks=[]
      window.Worker=class extends Worker{
        constructor(...args){super(...args);workers.add(this)}
        terminate(){workers.delete(this);super.terminate()}
        postMessage(d,...args){if(Array.isArray(d)) scored++;super.postMessage(d,...args)}
      }
      const open=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia=async opts=>{
        if(opts.audio) throw Error('unexpected audio')
        const stream=await open(opts)
        tracks.push(...stream.getTracks())
        return stream
      }
    """)
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=tracker))
    p.route('**/webeye-worker.js',lambda r:r.fulfill(content_type='application/javascript',body=model))
    p.goto(url+'?record',wait_until='networkidle')
    p.locator('#versus').click()
    p.locator('#calibrate').click()
    p.get_by_text('Validation 1 / 5').wait_for()
    p.locator('#stage.watching #dot').wait_for()
    assert p.evaluate('movie.playbackRate===1 && !movie.paused')
    p.locator('#winner').wait_for(timeout=26000)
    print(p.locator('#winner').inner_text(),p.locator('.stats strong').all_inner_texts(),p.locator('#shared').inner_text(),flush=True)
    assert p.locator('.stats strong').all_inner_texts()==['7.0%','3.0%']
    assert p.locator('#winner').inner_text()=='WebEyeTrack was closer'
    assert p.locator('tbody tr').count()==9
    p.get_by_text('Experimental Ichnos calibration').click()
    assert 'Original 7.0% · Experimental 7.0%' in p.locator('main').inner_text()
    p.get_by_text('How it was measured').click()
    assert 'Worst dot 7.0%' in p.locator('main').inner_text()
    assert p.evaluate('document.body.scrollWidth===innerWidth')
    assert p.evaluate('workers.size===0 && !camera.srcObject && tracks.every(t=>t.readyState==="ended") && !scored && !localStorage.length')
    assert not errors,errors
    p.locator('#back').click()
    p.locator('#versus').click()
    p.locator('#calibrate').click()
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.evaluate('workers.size===1 && !camera.srcObject && tracks.every(t=>t.readyState==="ended") && !scored && !localStorage.length')
    p.route('**/webeye-worker.js',lambda r:r.fulfill(content_type='application/javascript',
        body="self.onmessage=()=>postMessage({error:'Model unavailable'})"))
    opened=p.evaluate('tracks.length')
    p.locator('#versus').click()
    p.get_by_text('Model unavailable').wait_for()
    assert p.evaluate('!workers.size && !camera.srcObject && !localStorage.length')
    assert p.evaluate('tracks.length')==opened
    p.locator('#back').click()
    p.locator('#begin:enabled').wait_for()
    assert not errors,errors
    print('PASS one grid, two offsets, all fit labels isolated, camera and worker cleanup, Escape, no upload, scoring or persistence')

with launch() as p:
    p.set_default_timeout(60000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url+'?record',wait_until='networkidle')
    p.locator('#versus').click()
    p.get_by_text('Center your face in the frame').wait_for()
    assert p.locator('#calibrate').is_disabled()
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.evaluate('!camera.srcObject && !localStorage.length')
    assert not errors,errors
    print('PASS real MediaPipe and WebEyeTrack with faceless fake camera, no false center or calibration')
