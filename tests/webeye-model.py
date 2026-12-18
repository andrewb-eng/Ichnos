"""Exercise the shipped model under the local server policy. No camera input."""
from browser import launch,url

with launch(allow=False) as p:
    requests=[]
    p.context.on('request',lambda r:requests.append(r.url))
    p.goto(url+'?record',wait_until='networkidle')
    result=p.evaluate("""async()=>{
      const worker=new Worker('webeye-worker.js')
      function send(data) {
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('WebEyeTrack timed out')),30000)
          worker.onerror=e=>reject(Error(e.message))
          worker.onmessage=({data})=>{
            clearTimeout(timer)
            if(data.error) reject(Error(data.error))
            else resolve(data)
          }
          worker.postMessage(data,data.frame?[data.frame]:[])
        })
      }
      const canvas=new OffscreenCanvas(640,360),ctx=canvas.getContext('2d')
      const landmarks=Array.from({length:478},(_,i)=>({x:.5+.1*Math.sin(i),y:.5+.25*Math.cos(i),z:0}))
      const at=(i,x,y)=>landmarks[i]={x,y,z:0}
      at(4,.5,.5); at(103,.35,.2); at(150,.35,.8); at(332,.65,.2); at(379,.65,.8)
      at(151,.5,.29); at(195,.5,.51); at(127,.34,.5); at(356,.66,.5)
      for(const [x,a,b,c,d,e,f,i] of [[.43,133,158,160,33,144,153,468],[.57,362,385,387,263,373,380,473]]){
        at(a,x-.045,.4); at(d,x+.045,.4); at(b,x-.02,.38); at(c,x+.02,.38)
        at(e,x+.02,.42); at(f,x-.02,.42)
        at(i,x,.4); at(i+1,x+.013,.4); at(i+3,x-.013,.4)
      }
      const matrix={rows:4,columns:4,data:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
      const face={faceLandmarks:[landmarks],facialTransformationMatrixes:[matrix]}
      async function predict(i,train) {
        ctx.fillStyle='white'; ctx.fillRect(0,0,640,360)
        ctx.fillStyle='black'
        for(const x of [275,365]) ctx.fillRect(x+8*(i%3)-14,129+9*Math.floor(i/3),14,12)
        const frame=canvas.transferToImageBitmap()
        const target=train?[.1+.4*(i%3),.15+.35*Math.floor(i/3)]:null
        const {point}=await send({frame,face,now:performance.now(),target})
        if(point?.length!==2 || !point.every(x=>x>=0 && x<=1)) throw Error('invalid model output')
        return point
      }
      try {
        if(!(await send({init:true})).ready) throw Error('init')
        const missing=await send({frame:canvas.transferToImageBitmap(),face:{faceLandmarks:[]},now:performance.now()})
        if(missing.point!==null) throw Error('missing face treated as center')
        const before=[]
        for(let i=0;i<9;i++) before.push(await predict(i,true))
        if(!(await send({fit:true})).fitted) throw Error('fit')
        const start=performance.now(),after=[]
        for(let i=0;i<27;i++) after.push(await predict(i%9,false))
        return {count:after.length,elapsed:Math.round(performance.now()-start),
          varying:new Set(before.map(p=>p.join(','))).size>1 && new Set(after.map(p=>p.join(','))).size>1}
      } finally {worker.terminate()}
    }""")
    assert result['count']==27 and result['varying'],result
    assert all(r.startswith((url,'blob:','data:')) for r in requests)
    for f in ['model.js','web/model.json','web/group1-shard1of1.bin']:
        assert url+'vendor/webeyetrack/'+f in requests
    print('PASS local WebEyeTrack weights, missing face, nine fit targets, changing predictions, 27 inferences in',result['elapsed'],'ms')
