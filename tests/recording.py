"""End-to-end 1x recording on an isolated synthetic camera. No access to a real device."""
from pathlib import Path
from browser import launch,url

folder=Path('work/record/validation')
folder.mkdir(parents=True,exist_ok=True)
source=Path('web/tracker.js').read_text()
fixture="""
export async function prepare(){}
export function observe(){
  const dot=document.querySelector('#dot'),movie=document.querySelector('#movie')
  let x=.5,y=.5
  if(document.querySelector('#stage').classList.contains('watching')){
    const t=movie.currentTime
    if(window.noGaze || (t>4 && t<4.6)) return {error:'blink'}
    x=.5+.22*Math.cos(t)
    y=.65+.14*Math.sin(2*t)
  } else if(!dot.hidden) {
    const w=Math.min(innerWidth,innerHeight*16/9)
    x+=(parseFloat(dot.style.left)-innerWidth/2)/w
    y+=(parseFloat(dot.style.top)-innerHeight/2)/(w*9/16)
    const label=document.querySelector('#progress').textContent
    if(label.startsWith('Validation')) x+=.04
    if(label.startsWith('Accuracy check')) {
      if(window.fault==='bias') y+=.16
      if(window.fault==='blink' && label.endsWith('3 / 6')) return {error:'blink'}
    }
  }
  return {position:[x,y],irises:[{x:.42,y:.42},{x:.58,y:.42}]}
}
"""+source[source.index('export function median'):]
with launch() as p:
    p.set_default_timeout(120000)
    req=[]
    errors=[]
    p.on('request',lambda r:req.append((r.url,r.method)))
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/tracker.js',lambda r:r.fulfill(content_type='application/javascript',body=fixture))
    p.add_init_script("""
      window.packets=[]
      const send=Worker.prototype.postMessage
      Worker.prototype.postMessage=function(d) {
        packets.push(Array.isArray(d)?d.every(s=>s.length===3&&s.every(Number.isFinite)):Object.keys(d).sort().join())
        return send.call(this,d)
      }
      const camera=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia=o=>{
        if(o.audio!==false) throw Error('Unexpected audio')
        return camera(o)
      }
    """)
    p.goto(url+'?record',wait_until='networkidle')
    p.locator('#begin:enabled').wait_for()
    assert p.locator('#clip').input_value()=='es9'
    assert p.evaluate('camera.srcObject===null && localStorage.length===0')
    p.locator('#begin').click()
    p.locator('#calibrate').click()
    for i in range(2):
        if i:
            p.locator('#another').click()
            p.locator('#clip').select_option('es58')
            p.locator('#begin').click()
            p.locator('#reuse').click()
            p.evaluate('window.noGaze=true')
        p.locator('#start, #back, main:not([inert]) #calibrate:enabled').wait_for()
        assert p.locator('#start').count(),p.locator('body').inner_text()[:200]
        fault='blink' if i else 'bias'
        p.evaluate('value=>window.fault=value',fault)
        p.locator('#start').click()
        p.get_by_text('Accuracy check · 1 / 6').wait_for()
        p.get_by_text('Check failed. Nothing recorded.').wait_for(timeout=15000)
        assert ('Too few readings' if i else '+16.0% of height') in p.locator('main').inner_text()
        assert p.evaluate('movie.paused && packets.length')==2*i+1
        assert p.locator('.take-link').count()==0 and p.locator('#retry:enabled').count()
        print('PASS blocked',fault,'before recording or scoring',flush=True)
        p.evaluate('window.fault=null')
        p.locator('#start').click()
        p.get_by_text('Accuracy check · 6 / 6').wait_for()
        p.locator('#stage.watching').wait_for(timeout=6000)
        assert p.evaluate('movie.playbackRate===1 && camera.srcObject.getAudioTracks().length===0')
        p.evaluate('window.cameraRatio=camera.videoWidth/camera.videoHeight')
        print('Recording synthetic trial',i+1,flush=True)
        p.locator('#render, #back, #take').first.wait_for()
        assert p.evaluate('camera.srcObject===null')
        p.locator('#take, #back').first.wait_for()
        assert p.locator('#take').count(),p.locator('main').inner_text()[:250]
        p.locator('#take').evaluate('v=>v.readyState>=2 || new Promise(resolve=>v.onloadeddata=()=>resolve(true))')
        print('Result',p.locator('main h2').inner_text(),p.locator('main p').first.inner_text(),flush=True)
        assert p.evaluate('take.playbackRate===1 && take.videoWidth===1920 && take.videoHeight===1080 && Math.abs(take.duration-20)<.01')
        assert p.locator('.take-link').count()==i+1 and p.evaluate('localStorage.length===0')
        assert p.evaluate('packets.slice(-2).join("|")==="delayMs,medianError,vertical|true"')
        if i: assert p.locator('main h2').inner_text()=='No prediction'
        else: assert p.locator('main h2').inner_text() in ('Correct match','Miss')
        assert p.locator('#comparison').count()==(0 if i else 1)
        assert 'Pre-take check passed · 0.0%' in p.locator('main').inner_text()
        with p.expect_download() as dl:p.locator('.take-link').last.click()
        dl.value.save_as(folder/('fake-'+str(i)+'.mp4'))
        if not i:
            # Decode the exported MP4 itself. No old trail should remain during a blink.
            markers=p.locator('#take').evaluate("""async video=>{
              video.pause()
              const c=document.createElement('canvas')
              c.width=270
              c.height=152
              const ctx=c.getContext('2d',{willReadFrequently:true})
              const found=[]
              for(const t of [3.6,4.3,5.1]){
                await new Promise(resolve=>{video.onseeked=resolve; video.currentTime=t})
                ctx.drawImage(video,40,106,1152,648,0,0,270,152)
                const a=ctx.getImageData(0,22,270,130).data
                found.push(a.some((v,i)=>i%4===1 && v>170 && v-a[i-1]>90))
              }
              return found
            }""")
            assert markers==[True,False,True],markers
            # The eye rings have to land on the square crop, and leave with the blink.
            rings=p.locator('#take').evaluate("""async video=>{
              const canvas=document.createElement('canvas')
              canvas.width=canvas.height=384
              const ctx=canvas.getContext('2d',{willReadFrequently:true})
              const frames=[]
              for(const t of [3.6,4.3,5.1]) {
                await new Promise(resolve=>{video.onseeked=resolve;video.currentTime=t})
                ctx.drawImage(video,1232,106,384,384,0,0,384,384)
                frames.push([.42,.58].map(x=>{
                  const cx=192+384*(x-.5)*cameraRatio,cy=384*.42
                  const a=ctx.getImageData(Math.round(cx)-26,Math.round(cy)-26,53,53).data
                  let count=0
                  for(let i=0;i<a.length;i+=4) {
                    const r=Math.hypot(i/4%53-26,Math.floor(i/212)-26)
                    if(r>15 && r<23 && a[i+1]>180 && a[i+1]-a[i]>80 && a[i+1]-a[i+2]>50) count++
                  }
                  return count>120
                }))
              }
              return frames
            }""")
            assert rings==[[True,True],[False,False],[True,True]],rings
            print('PASS 1920x1080 landscape, both eye rings aligned, hidden through blink',flush=True)
            # The synthetic path is low. Its adjusted marker must be above the measured one.
            separation=p.locator('#take').evaluate("""async video=>{
              await new Promise(resolve=>{video.onseeked=resolve; video.currentTime=3.6})
              const c=document.createElement('canvas')
              c.width=1152;c.height=648
              const ctx=c.getContext('2d')
              ctx.drawImage(video,-40,-106)
              const ys=[[],[]]
              const a=ctx.getImageData(0,0,1152,648).data
              for(let i=1152*90*4;i<a.length;i+=4){
                const y=Math.floor(i/4608)
                if(a[i+1]>190 && a[i+1]-a[i]>100) ys[0].push(y)
                if(a[i]>215 && a[i+1]>165 && a[i+1]-a[i+2]>60 && a[i]-a[i+1]>15) ys[1].push(y)
              }
              return ys.map(list=>list[Math.floor(list.length/2)])
            }""")
            assert separation[0]-separation[1]>40,separation
            print('PASS decoded measured and adjusted markers at heights',separation,flush=True)
        p.screenshot(path=folder/('review-'+str(i)+'.png'))
    p.locator('#another').click()
    p.locator('#begin').click()
    p.locator('#reuse').click()
    p.evaluate('window.noGaze=false')
    p.locator('#start').click()
    p.locator('#stage.watching').wait_for()
    p.keyboard.press('Escape')
    p.locator('#begin:enabled').wait_for()
    assert p.locator('.take-link').count()==2
    assert p.evaluate('camera.srcObject===null && localStorage.length===0 && packets.length===5')
    assert not errors,errors
    assert all(method=='GET' and link.startswith((url,'blob:','data:')) for link,method in req)
    print('PASS full-speed retakes, camera off, private worker input, no-gaze abstention, both MP4s, Escape, no uploads or history')
