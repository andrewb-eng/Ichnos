import {Input,MP4,BlobSource,VideoSampleSink,Output,Mp4OutputFormat,BufferTarget,CanvasSource,canEncodeVideo} from './vendor/mediabunny-1.27.0.min.mjs'
import {traceTake,locationPass} from './take-trace.js'
import {frames,pixels,width,height} from './heatmap.js'
import {films} from './five-films.js'

const W=1920,H=1080,rate=30,bitrate=11000000
const green='#57ff85',white='#e2e6eb',dim='#a9b3bd',cyan='#71d2ff',amber='#ffd479',black='#090a0c'
const pad=(n,len=3)=>String(n).padStart(len,'0')
const create=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
export const supported=()=>canEncodeVideo('avc',{width:W,height:H,bitrate})

// One centered, unmirrored square per camera callback, including blinks.
// Copy at the gaze timestamp. Compress asynchronously, never via a server.
export function captureFace(camera) {
  const canvas=create(384,384),ctx=canvas.getContext('2d')
  const pictures=[]
  function capture(ms,irises) {
    const w=camera.videoWidth,h=camera.videoHeight,s=Math.min(w,h)
    ctx.drawImage(camera,(w-s)/2,(h-s)/2,s,s,0,0,384,384)
    // Use this frame's iris landmarks in the same unmirrored camera crop.
    for(const {x,y} of irises || []) {
      ctx.beginPath()
      ctx.arc(192+384*(x-.5)*w/s,192+384*(y-.5)*h/s,19,0,2*Math.PI)
      for(const [color,size] of [[black,8],[green,4]]) {
        ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke()
      }
    }
    pictures.push({ms,image:new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.92))})
  }
  return {capture,pictures}
}

const heat=['#000000','#11084a','#431295','#972181','#e93949','#ff9412','#ffed57','#fffaca']
const colors=Array.from({length:256},(_,i)=>{
  const p=i/255*(heat.length-1),k=Math.min(heat.length-2,Math.floor(p))
  return [1,3,5].map(j=>{
    const a=parseInt(heat[k].slice(j,j+2),16),b=parseInt(heat[k+1].slice(j,j+2),16)
    return Math.round(a+(b-a)*(p-k))
  })
})
const code=locationPass.toString().split('\n').slice(3,-2)

function display(canvas,trace) {
  const {points,paths,grids,keys,steps,actual,ranking,prediction,delay,valid}=trace
  const ctx=canvas.getContext('2d',{alpha:false})
  const atlas=create(width*5,height*4),a=atlas.getContext('2d')
  const img=a.createImageData(atlas.width,atlas.height)
  let shown=-1
  function text(x,y,s,size=34,color=white,outline=false) {
    ctx.font='500 '+size+'px Menlo,monospace'
    if(outline) {
      ctx.strokeStyle='black'
      ctx.lineWidth=4
      ctx.strokeText(s,x,y)
    }
    ctx.fillStyle=color
    ctx.fillText(s,x,y)
    return x+ctx.measureText(s).width
  }
  function title(x,y,label,size,color=white) {
    ctx.font='750 '+size+'px Manrope,sans-serif'
    ctx.fillStyle=color
    ctx.fillText(label,x,y)
  }
  function cross(x,y,r,color) {
    ctx.beginPath()
    ctx.moveTo(x-r,y);ctx.lineTo(x+r,y)
    ctx.moveTo(x,y-r);ctx.lineTo(x,y+r)
    for(const [ink,w] of [['#040508',7],[color,3]]) {
      ctx.strokeStyle=ink;ctx.lineWidth=w;ctx.stroke()
    }
  }
  function matrix(i) {
    if(shown!==i) {
      for(const [j,key] of keys.entries()) {
        const start=i*pixels,grid=grids[key]
        let peak=0
        for(let b=0;b<pixels;b++) peak=Math.max(peak,grid[start+b])
        for(let b=0;b<pixels;b++) {
          const x=j%5*width+b%width,y=Math.floor(j/5)*height+Math.floor(b/width)
          const offset=(y*atlas.width+x)*4
          const rgb=colors[Math.round(grid[start+b]/peak*255)]
          img.data[offset]=rgb[0];img.data[offset+1]=rgb[1];img.data[offset+2]=rgb[2];img.data[offset+3]=255
        }
      }
      a.putImageData(img,0,0)
      shown=i
    }
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(atlas,1232,600,640,288)
    ctx.imageSmoothingEnabled=true
    for(const [j,key] of keys.entries()) {
      const x=1232+j%5*128,y=600+Math.floor(j/5)*72
      ctx.save()
      ctx.beginPath();ctx.rect(x,y,128,72);ctx.clip()
      text(x+4,y+18,key,18,white,true)
      const p=paths[key][i]
      if(p && ranking.length) {
        // probability() repeats the boundary cell for points outside the grid.
        const u=Math.max(.5,Math.min(width-.5,p[0]*width))
        const v=Math.max(.5,Math.min(height-.5,p[1]*height))
        cross(x+128*u/width,y+72*v/height,8,amber)
      }
      ctx.restore()
    }
  }
  function diagnostics(i) {
    if(!ranking.length) {
      title(40,844,'No prediction',44,amber)
      title(40,906,'Too little gaze coverage or movement to score the clips.',32)
      text(40,968,valid+' / 180 valid gaze intervals',28,dim)
      return
    }
    text(40,809,'locationPass()  /  '+actual+'  /  delay=0',24,cyan)
    for(const [j,line] of code.entries()) {
      const active=line.includes(steps[i]?'sum+=':'continue')
      const y=843+j*29
      if(active) {
        ctx.fillStyle='#183323'
        ctx.fillRect(40,y-23,672,30)
      }
      let x=40
      for(const token of line.split(/(\w+)/)) {
        const color=['for','const','let','continue','if'].includes(token)?'#d1a0ff':
          ['probability','log'].includes(token)?amber:['points','pixels','grid','frames'].includes(token)?cyan:white
        x=text(x,y,token,23,color)
      }
    }
    text(752,809,'V5  /  adjusted gaze',24,amber)
    text(752,849,'  i      x      y     sum/n',26,dim)
    for(let k=Math.max(0,i-4);k<=i;k++) {
      const row=steps[k],p=paths[actual][k]
      const line=row?p.map(n=>n.toFixed(3).padStart(6)).join(' ')+' '+(row.sum/row.n).toFixed(4).padStart(8):'  skipped (no gaze)'
      text(752,1044-39*(i-k),String(k).padStart(3)+' '+line,26,k===i?amber:white)
    }
  }
  function result() {
    const rank=ranking.findIndex(r=>r.key===actual)+1
    const correct=prediction===actual
    const color=correct?green:amber
    text(1232,155,'V5  /  FINAL PREDICTION',28,cyan)
    title(1232,240,prediction?films[prediction].name:'No prediction',70)
    title(1232,310,prediction?(correct?'Match':'Miss'):ranking.length?'Tied scores':'Insufficient tracking',44,color)
    text(1232,405,'WATCHED CLIP',26,dim)
    title(1232,470,films[actual].name,52)
    if(rank) text(1232,527,'Ranked '+rank+' of 20',32,color)
    text(1232,620,'  #   clip  density   sync   score',26,dim)
    ranking.slice(0,5).forEach((r,j)=>{
      const row=[String(j+1).padStart(3),r.key.padEnd(5),r.density.toFixed(3).padStart(6),
        r.sync.toFixed(3).padStart(6),r.score.toFixed(4).padStart(7)]
      text(1232,679+j*58,row.join('  '),27,r.key===prediction?green:r.key===actual?amber:white)
    })
    text(1232,1018,valid+' / 180 gaze intervals',28,dim)
    title(40,848,'One demo take',46)
    title(40,910,'Excluded from accuracy scores',32,dim)
    text(40,1018,'Footage  /  '+films[actual].author+'  /  '+films[actual].license,26,dim)
  }
  return (sample,n,face,done)=>{
    const i=Math.floor(n/3)
    ctx.fillStyle=black;ctx.fillRect(0,0,W,H)
    title(40,66,'Ichnos',48,cyan)
    title(246,65,'Which of 20 clips am I watching?',42)
    text(1232,63,done?'V5   /   RESULT':'V5   /   REPLAY 1x   /   '+sample.timestamp.toFixed(1)+' s',28,dim)
    sample.draw(ctx,40,106,1152,648)
    if(done) return result()
    ctx.save()
    ctx.translate(40,106)
    ctx.beginPath();ctx.rect(0,0,1152,648);ctx.clip()
    for(let j=i;j>=Math.max(1,i-7);j--) {
      if(!points[j] || !points[j-1]) break
      ctx.beginPath()
      ctx.moveTo(1152*points[j-1][0],648*points[j-1][1])
      ctx.lineTo(1152*points[j][0],648*points[j][1])
      ctx.strokeStyle=green;ctx.lineWidth=4;ctx.stroke()
    }
    const p=points[i]
    const q=ranking.length?paths[actual][i]:null
    const visible=a=>a && a.every(v=>v>=0 && v<=1)
    if(visible(p)) cross(1152*p[0],648*p[1],32,green)
    if(visible(q)) {
      ctx.beginPath()
      ctx.arc(1152*q[0],648*q[1],19,0,2*Math.PI)
      ctx.strokeStyle=black;ctx.lineWidth=10;ctx.stroke()
      ctx.strokeStyle=amber;ctx.lineWidth=6;ctx.stroke()
    }
    ctx.restore()
    if(face) ctx.drawImage(face,1232,106,384,384)
    else text(1250,302,'No camera frame',30,amber)
    title(1648,145,'Eye tracking',33)
    text(1648,195,delay+' ms delay',25,dim)
    title(1648,278,'+  Measured',32,green)
    text(1648,320,!p?'No signal':visible(p)?'Gaze estimate':'Offscreen',25,dim)
    title(1648,406,'○  Adjusted',32,amber)
    const shift=q && (q[1]-p[1])*100
    text(1648,448,!q?'No sample':visible(q)?'Y '+(shift>0?'+':'')+shift.toFixed(1)+'%':'Offscreen',25,dim)
    title(1232,562,'20 attention maps',40)
    text(1648,558,'i='+pad(i)+' / 179',26,dim)
    matrix(i)
    title(1232,950,'Brighter areas predict more attention.',30)
    title(1232,1004,'Each cross shows the gaze estimate',28,dim)
    title(1232,1042,'adjusted for that clip.',28,dim)
    diagnostics(i)
  }
}

export async function renderTake(take,data,progress,signal) {
  const {samples,cal,actual,clip,face}=take
  const trace=traceTake(samples,cal,data.model,data.recentered,actual)
  const canvas=create(W,H),draw=display(canvas,trace)
  const input=new Input({formats:[MP4],source:new BlobSource(clip)})
  const output=new Output({format:new Mp4OutputFormat(),target:new BufferTarget()})
  const source=new CanvasSource(canvas,{codec:'avc',bitrate,keyFrameInterval:1})
  output.addVideoTrack(source,{frameRate:rate})
  const pictures=face.pictures
  if(!pictures.length) throw Error('No camera frames captured.')
  let index=0,n=0,missing=0,current,bitmap
  try {
    const track=await input.getPrimaryVideoTrack()
    const sink=new VideoSampleSink(track)
    await output.start()
    for await(const frame of sink.samples()) {
      try {
        signal.throwIfAborted()
        if(Math.abs(frame.timestamp-n/rate)>.002) throw Error('Source timing changed. Export stopped.')
        const ms=frame.timestamp*1000
        while(index+1<pictures.length && Math.abs(pictures[index+1].ms-ms)<=Math.abs(pictures[index].ms-ms)) index++
        const next=Math.abs(pictures[index].ms-ms)<=100?pictures[index]:null
        if(!next) missing++
        if(current!==next) {
          bitmap?.close()
          bitmap=next?await createImageBitmap(await next.image):null
          current=next
        }
        draw(frame,n,bitmap,false)
        await source.add(n/rate,1/rate)
        if(n%15===0) progress(n)
        n++
        if(n===frames*3) {
          draw(frame,n-1,null,true)
          for(let j=0;j<2*rate;j++) {
            signal.throwIfAborted()
            await source.add((n+j)/rate,1/rate)
          }
        }
      } finally {frame.close()}
    }
    if(n!==540) throw Error('Incomplete source video. Take not exported.')
    await output.finalize()
    return {blob:new Blob([output.target.buffer],{type:'video/mp4'}),missing,valid:trace.valid}
  } finally {
    bitmap?.close()
    input.dispose()
    if(output.state==='started') await output.cancel()
  }
}
