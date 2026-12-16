const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const vm=require('node:vm')
const {createRequire}=require('node:module')
const base=path.resolve(__dirname,'..')
const main=path.join(process.env.CAPSO_TEST_APP||base,'main.cjs')
const png=require('node:fs').readFileSync(path.join(base,'assets/icon_32.png'))
const src='data:image/png;base64,'+png.toString('base64')

// Run the actual main-process IPC handlers with the Electron 45 clipboard surface.
// No desktop or real clipboard is touched. PNG encoding and disk reads use real bytes.
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capso-clip-'))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 await fs.mkdir(path.join(root,'History'))
 const calls=[],written=[]
 let ipc
 class ClipboardItem{
  constructor(values){this.values=values}
 }
 const clipboard={async write(items){
  assert.equal(items.length,1)
  assert.ok(items[0] instanceof ClipboardItem)
  const blob=items[0].values['image/png']
  assert.equal(blob.type,'image/png')
  written.push(Buffer.from(await blob.arrayBuffer()))
  calls.push('write')
 }}
 const electron={screen:{},desktopCapturer:{},dialog:{},
  app:{getPath:()=>root,requestSingleInstanceLock:()=>false,quit(){}},
  ipcMain:{handle:(_,fn)=>ipc=fn,on(){}},
  ClipboardItem,clipboard,
  BrowserWindow:class{
   webContents={id:2,on(){},setWindowOpenHandler(){}}
   on(){} once(){} isDestroyed(){return false}
   constructor({x,y,width,height}){this.bounds={x,y,width,height}}
   getContentBounds(){return this.bounds}
   show(){calls.push('show')} focus(){calls.push('focus')} setBounds(bounds){this.bounds=bounds}
   async loadFile(){calls.push('preview')}
  }
 }
 const fileRequire=createRequire(main)
 const mockRequire=name=>name==='electron'?electron:fileRequire(name)
 const script=await fs.readFile(main,'utf8')
 const {views,cfg,prepare,start,prune}=vm.compileFunction(script+'\nreturn {views,cfg,prepare,start,prune}', ['require','__dirname'])(mockRequire,path.dirname(main))
 const win={hide:()=>calls.push('hide'),show:()=>calls.push('show'),close:()=>calls.push('close'),isDestroyed:()=>false}
 const display={id:50,scaleFactor:1,bounds:{x:0,y:0,width:1280,height:800},workArea:{x:0,y:0,width:1280,height:800}}
 views.set(1,{type:'capture',win,display,data:{}})
 const invoke=(cmd,p,sender=1)=>ipc({sender:{id:sender}},cmd,p)
 return {invoke,calls,clipboard,written,cfg,views,root,electron,prepare,start,display,prune}
}
test('Done commits PNG, then shows preview. Quick access and history re-copy identical bytes',async t=>{
 const {invoke,calls,written,views}=await setup(t)
 await invoke('finish',{src,op:'done'})
 assert.deepEqual(calls,['hide','write','preview','close'])
 const [entry]=await invoke('history')
 const args={id:entry.id,op:'copy'}
 await invoke('action',args,2)
 views.get(1).type='history'
 await invoke('action',args)
 assert.deepEqual(written,[png,png,png])
})
test('Ctrl+C waits for clipboard completion even when automatic copying is off',async t=>{
 const {invoke,cfg,clipboard,calls,written}=await setup(t)
 cfg.copy=false
 const write=clipboard.write
 let resolve
 const started=new Promise(start=>{
  clipboard.write=async items=>{await write(items);return new Promise(ok=>{resolve=ok;start()})}
 })
 const done=invoke('finish',{src,op:'copy'})
 await started
 assert.deepEqual(calls,['hide','write'])
 resolve()
 await done
 assert.deepEqual(calls,['hide','write','close'])
 await invoke('finish',{src,op:'done'})
 assert.deepEqual(written,[png])
})
test('transient clipboard contention retries without duplicating history',async t=>{
 const {invoke,clipboard,written}=await setup(t)
 const write=clipboard.write
 let attempts=0
 clipboard.write=async items=>{if(++attempts<2)throw Error('busy');await write(items)}
 await invoke('finish',{op:'copy',src})
 assert.equal(attempts,2)
 assert.equal((await invoke('history')).length,1)
 assert.deepEqual(written,[png])
})
test('failure leaves a saved PNG and restores the capture window',async t=>{
 const {invoke,clipboard,calls,written}=await setup(t)
 const write=clipboard.write
 clipboard.write=async()=>{throw Error('busy')}
 await assert.rejects(invoke('finish',{op:'done',src}),/сохранён в истории/)
 assert.deepEqual(calls,['hide','show'])
 clipboard.write=write
 const [entry]=await invoke('history')
 await invoke('action',{id:entry.id,op:'copy'})
 assert.deepEqual(written,[png])
})
test('text copying propagates an asynchronous error to the caller',async t=>{
 const {invoke,clipboard}=await setup(t)
 clipboard.writeText=async()=>{throw Error('busy')}
 await assert.rejects(invoke('text','текст'),/busy/)
})
test('a preloaded window waits for a new frame and only appears when drawn',async t=>{
 const {invoke,calls,views,prepare,start,electron,display}=await setup(t)
 views.clear()
 Object.assign(electron.screen,{getCursorScreenPoint:()=>({x:0,y:0}),getDisplayNearestPoint:()=>display,getAllDisplays:()=>[display],getDisplayMatching:()=>display})
 const bytes=Buffer.from([1,2,3,255])
 const thumb={isEmpty:()=>false,getSize:()=>({width:1,height:1}),toBitmap:()=>bytes}
 let shots=0
 electron.desktopCapturer.getSources=async()=>{shots++;return [{display_id:'50',thumbnail:thumb}]}
 const view=prepare(display)
 const info=invoke('init',null,2)
 assert.equal(shots,0)
 await start('area')
 const payload=await info
 assert.equal(shots,1)
 assert.equal(payload.data.mode,'area')
 assert.deepEqual(payload.data.bitmap.bytes,bytes)
 assert.equal(view.win.bounds.width,1280)
 assert.ok(!calls.includes('show'))
 await invoke('painted',null,2)
 assert.equal(view.data.bitmap,undefined)
 assert.deepEqual(calls.slice(-2),['show','focus'])
})
test('raw PNG, layers and flattened exports are independent, and old edits expire',async t=>{
 const {invoke,cfg,root,views,written,prune}=await setup(t)
 const base=await fs.readFile(path.resolve(__dirname,'../assets/icon_16.png'))
 const project={base,marks:[{t:'text',text:'Пример'}],style:{radius:7}}
 await invoke('finish',{op:'copy',src:new Uint8Array(png),project})
 const [entry]=await invoke('history')
 assert.deepEqual(await fs.readFile(path.join(root,'History',entry.id)),png)
 assert.deepEqual(written,[png])
 await invoke('action',{id:entry.id,op:'edit'})
 const data=views.get(2).data
 assert.deepEqual(data.project.base,base)
 assert.equal(data.project.marks[0].text,'Пример')
 assert.equal(data.project.style.radius,7)
 cfg.days=1e-12
 await new Promise(resolve=>setTimeout(resolve,5))
 await prune()
 assert.deepEqual(await fs.readdir(path.join(root,'Edits')),[])
 assert.deepEqual(await fs.readdir(path.join(root,'History')),[])
})
test('flat mode does not store unmasked source data',async t=>{
 const {invoke,root,cfg}=await setup(t)
 cfg.layers=false
 await invoke('finish',{op:'copy',src:png,project:{base:png,marks:[]}})
 assert.deepEqual(await fs.readdir(root),['History'])
})
test('quick GIF saves a real animation outside history and skips editor and save dialog',async t=>{
 const {invoke,cfg,root,views,calls}=await setup(t)
 const {execFileSync:run}=require('node:child_process')
 const api=createRequire(main)('./services.cjs')
 const file=path.join(root,'source.webm')
 run('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x180:d=1','-c:v','libvpx',file])
 t.mock.method(api,'encode',async(input,output,opt)=>{
  assert.equal(opt.quick,true)
  run('ffmpeg',api.encodeArgs(input,output,opt))
 })
 cfg.quick=false
 cfg.gifFolder=path.join(root,'Pictures','Piklo')
 views.get(1).type='record'
 await invoke('chunk',await fs.readFile(file))
 await invoke('recording',{format:'gif',quickGif:true})
 assert.deepEqual(calls,['close'])
 const entries=await fs.readdir(path.join(root,'History'))
 const gif=entries.find(n=>n.endsWith('.gif'))
 assert.equal(entries.length,2)
 assert.ok(entries.some(n=>n.endsWith('.webm')))
 const output=path.join(cfg.gifFolder,'Piklo-'+gif)
 assert.deepEqual(await fs.readFile(output),await fs.readFile(path.join(root,'History',gif)))
 const info=JSON.parse(run('ffprobe',['-v','error','-show_streams','-of','json',output]))
 assert.equal(info.streams[0].codec_name,'gif')
 assert.ok(+info.streams[0].nb_frames>1)
})
test('failed GIF conversion keeps WebM available for recovery',async t=>{
 const {invoke,electron,root,views}=await setup(t)
 const api=createRequire(main)('./services.cjs')
 t.mock.method(api,'encode',async()=>{throw Error('codec')})
 let message
 electron.dialog.showErrorBox=(_,text)=>message=text
 views.get(1).type='record'
 await invoke('chunk',Buffer.from('sample'))
 await invoke('recording',{format:'gif',quickGif:true})
 assert.match(message,/WebM/)
 const history=await fs.readdir(path.join(root,'History'))
 assert.equal(history.length,1)
 assert.match(history[0],/\.webm$/)
})
