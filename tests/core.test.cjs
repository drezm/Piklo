const test=require('node:test'),assert=require('node:assert/strict')
const {box,pixels,shift}=require('../ui/core')
const {encodeArgs}=require('../services.cjs')
const {execFileSync:run}=require('node:child_process')
const os=require('node:os'),fs=require('node:fs'),path=require('node:path')
test('reverse selection, bounds and scale',()=>{
 assert.deepEqual(box({x:100,y:80},{x:-20,y:10},120,120),{x:0,y:10,w:100,h:70})
 assert.deepEqual(pixels({x:80,y:40,w:100,h:100},100,100,150,150),{x:120,y:60,w:30,h:90})
 assert.deepEqual(box({x:20,y:20},{x:50,y:45},40,40,2),{x:20,y:20,w:20,h:10})
})
test('scrolling crop detects duplicated, shifted and unrelated frames',()=>{
 const w=148,h=250,a=Buffer.alloc(4*w*h*2)
 for(let i=0;i<a.length;i++)a[i]=(i*i>>3 ^ i*29 ^ i>>9)%256
 const part=y=>a.subarray(4*w*y,4*w*(y+h))
 assert.equal(shift(part(0),part(0),w,h),0)
 assert.equal(shift(part(0),part(73),w,h),73)
 assert.equal(shift(part(0),Buffer.alloc(4*w*h),w,h),-1)
})
test('export edited recording as MP4 with sound and GIF',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capso-export-')),input=path.join(dir,'source.webm')
 run('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=400x300:d=2','-f','lavfi','-i','sine=duration=2','-c:v','libvpx','-c:a','libopus',input])
 for(const ext of ['mp4','gif']){
  const out=path.join(dir,'out.'+ext)
  run('ffmpeg',encodeArgs(input,out,{start:.2,end:1.6,padding:12,zoom:2,x:.4,y:.3,color:'#ff0077'}))
  const {streams,format}=JSON.parse(run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',out]))
  assert.equal(streams[0].width,224);assert.equal(streams[0].height,174)
  assert.equal(streams[0].codec_name,ext==='gif'?'gif':'h264')
  assert.ok(Math.abs(+format.duration-1.4)<.18)
  if(ext==='mp4')assert.equal(streams[1].codec_name,'aac')
 }
})
