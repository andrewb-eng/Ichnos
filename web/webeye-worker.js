// One worker per comparison. Only the nine fit dots have a label.
importScripts('./vendor/webeyetrack/model.js')
const tracker=new WebEyeTrack(9,60,{eyePatchWarp:'direct'})
const support=[]
self.onmessage=async({data})=>{
  try {
    if(data.init) {
      await tracker.initialize('/vendor/webeyetrack')
      return postMessage({ready:true})
    }
    if(data.fit) {
      const column=i=>support.map(row=>row[i])
      await tracker.adapt(column(0),column(1),column(2),column(3))
      support.length=0
      return postMessage({fitted:true})
    }
    // Our local build replaces the second detector with this same-frame result.
    tracker.faceLandmarkerClient.result=data.face
    const result=await tracker.step(data.frame,data.now)
    const {gazeState,normPog,eyePatch,headVector,faceOrigin3D}=result
    if(gazeState!=='open') return postMessage({point:null})
    if(![...normPog,...headVector,...faceOrigin3D].every(Number.isFinite))
      throw Error('Invalid WebEyeTrack features')
    if(data.target) {
      support.push([await tracker.encodePatch(eyePatch),headVector,faceOrigin3D,data.target.map(x=>x-.5)])
    }
    postMessage({point:normPog.map(x=>x+.5)})
  } catch {
    postMessage({error:data.init?'WebEyeTrack could not load its local model.':
      data.fit?'WebEyeTrack could not fit the calibration dots.':'WebEyeTrack could not process the camera frame.'})
  }
}
