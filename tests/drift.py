"""Test automatic correction using the actual player, with no camera."""
from browser import launch,url,Path

src=Path('web/app.js').read_text()+"""
window.endCue=()=>{clearTimeout(session.timer);session=null;stopStage()}
window.startCue=()=>{
  session={size:20,rows:[{},{},{}],order:keys}
  projecting=p=>p
  return nextTrial()
}
window.readCue=async position=>{
  if(movie.readyState<3) await new Promise(resolve=>movie.oncanplay=resolve)
  for(let i=0;i<8;i++) frameHook({position,now:performance.now()+1400})
  return stage.classList.contains('watching')
}
window.sampleCue=position=>{
  frameHook({position})
  return [session.drift,samples.at(-1).slice(1)]
}
window.placeDot=()=>showDot(.1,.15)
"""
with launch(False) as p:
    p.route('**/app.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body=src))
    for w,h,position,axis,expected in [
        (1440,900,[.5,.64],'vertical',[.5,.5]),
        (1600,720,[.38,.5],'horizontal',[.5,.5]),
        (1280,800,[.7,.3],'both',[.54,.46])]:
        p.set_viewport_size(dict(width=w,height=h))
        p.goto(url+'?v5',wait_until='networkidle')
        p.wait_for_selector('#begin:enabled')
        p.evaluate('startCue()')
        assert p.evaluate('position=>readCue(position)',position), 'Playback failed to start after the normal cue'
        assert '04 / 20' in p.locator('#progress').text_content()
        assert not p.locator('#recheck,#proceed').count()
        p.locator('#movie').evaluate('v=>v.play()')
        drift,point=p.evaluate('position=>sampleCue(position)',position)
        assert drift==dict(checks=1,flags=[axis],automatic=True,limited=axis=='both')
        assert all(abs(a-b)<1e-9 for a,b in zip(point,expected,strict=True))
        p.evaluate('placeDot()')
        x,y=p.locator('#dot').evaluate('d=>[d.offsetLeft,d.offsetTop]')
        movieWidth,movieHeight=p.locator('#movie').evaluate('v=>[v.videoWidth,v.videoHeight]')
        scale=min(w/movieWidth,h/movieHeight)
        assert abs(x-(w/2-.4*movieWidth*scale))<1
        assert abs(y-(h/2-.35*movieHeight*scale))<1
        print('PASS automatic',axis,'correction and dot alignment',w,h)
        p.evaluate('endCue()')
