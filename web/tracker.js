import { FaceLandmarker, FilesetResolver } from './models/vision_bundle.mjs'

let detector,withPose=false
export async function prepare(pose=false) {
  if (detector && withPose===pose) return
  detector?.close()
  detector=null
  const vision = await FilesetResolver.forVisionTasks('/models/wasm')
  detector = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate:'CPU' },
    outputFacialTransformationMatrixes:pose,
    runningMode:'VIDEO', numFaces:1, minFaceDetectionConfidence:0.6, minTrackingConfidence:0.6
  })
  withPose=pose
}

// Iris position relative to each eye's corners, in a head-aligned coordinate system.
// This cancels translation, roll and scale. Large changes of head angle still matter.
export function eyePosition(points, aspect) {
  const eyes = []
  for (const [l,r,iris,top,bottom] of [[33,133,468,159,145],[362,263,473,386,374]]) {
    const dx = (points[r].x-points[l].x)*aspect
    const dy = points[r].y-points[l].y
    const width2 = dx*dx + dy*dy
    if (width2 < (0.027*aspect)**2) return null
    const u = (points[iris].x - (points[l].x+points[r].x)/2)*aspect
    const v = points[iris].y - (points[l].y+points[r].y)/2
    const open = ((points[bottom].y-points[top].y)*dx - (points[bottom].x-points[top].x)*aspect*dy)/width2
    if (open < 0.105) return null
    eyes.push([(u*dx+v*dy)/width2, (v*dx-u*dy)/width2])
  }
  return [(eyes[0][0]+eyes[1][0])/2,(eyes[0][1]+eyes[1][1])/2]
}

export function observe(video,frame) {
  const result=detector.detectForVideo(frame || video,performance.now())
  const face=frame?result:undefined
  const points = result.faceLandmarks[0]
  if (!points) return {face,error:'Center your face in the frame'}
  const position = eyePosition(points,frame?frame.width/frame.height:video.videoWidth/video.videoHeight)
  if (!position) return {face,error:'Move closer and keep both eyes visible'}
  if(frame) return {face,position,irises:[points[468],points[473]]}
  return {position, irises:[points[468],points[473]]}
}

export function median(values) {
  const sorted = [...values].sort((a,b)=>a-b)
  const m = Math.floor(sorted.length/2)
  return (sorted[m] + sorted[sorted.length-1-m])/2
}
export function center(rows) {
  return [0,1].map(j=>median(rows.map(r=>r[j])))
}

// Fit a two-dimensional affine transformation to the median iris position at each dot.
export function calibrate(pairs) {
  const avg = j => pairs.reduce((s,row)=>s+row[j],0)/pairs.length
  const [cx,cy,tx,ty] = [0,1,2,3].map(avg)
  let xx=0,xy=0,yy=0,xu=0,xv=0,yu=0,yv=0
  for (const [a,b,s,t] of pairs) {
    const x = a-cx, y = b-cy
    xx+=x*x; xy+=x*y; yy+=y*y
    xu+=x*(s-tx); xv+=x*(t-ty); yu+=y*(s-tx); yv+=y*(t-ty)
  }
  const det = xx*yy-xy*xy
  if (det < 1e-8) return null
  return ([a,b]) => [
    tx + ((yy*xu-xy*yu)*(a-cx)+(xx*yu-xy*xu)*(b-cy))/det,
    ty + ((yy*xv-xy*yv)*(a-cx)+(xx*yv-xy*xv)*(b-cy))/det
  ]
}
