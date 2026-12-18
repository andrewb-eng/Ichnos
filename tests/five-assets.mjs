import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {films} from '../web/five-films.js'
import {frames,pixels} from '../web/heatmap.js'

const hashes=JSON.parse(readFileSync('tools/unisal-20-v5.json'))
assert.equal(Object.keys(hashes).length,20)
assert.deepEqual(Object.keys(hashes),Object.keys(films))
export const maps={},motion={}
for(const [k,expected] of Object.entries(hashes)){
  for(const [id,ext] of Object.entries({video:'mp4',maps:'f32',motion:'motion'})){
    const b=readFileSync('web/five/'+k+'.'+ext)
    assert.equal(createHash('sha256').update(b).digest('hex'),expected[id])
    if(id!=='video'){
      assert.equal(b.length,frames*pixels*4)
      const dest=id==='maps'?maps:motion
      dest[k]=new Float32Array(b.buffer,b.byteOffset,b.length/4)
    }
  }
}
