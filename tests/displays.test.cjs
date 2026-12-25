const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {EventEmitter}=require('node:events')
const {createRequire}=require('node:module')
const main=path.resolve(process.env.CAPSO_TEST_APP||path.join(__dirname,'..'),'main.cjs')
const fileRequire=createRequire(main)

function display(id,x,y,width,height,scaleFactor){
 const bounds={x,y,width,height}
 return {id,bounds,workArea:{...bounds,height:height-40},scaleFactor,rotation:0}
}
const primary=display(1,0,0,2560,1440,1.5)
const left=display(2,-1920,-200,1920,1080,1)
const right=display(3,2560,130,2048,1152,1.25)
function setup(other=left,allowPrewarm=false){
 const state={displays:[primary,other],cursor:primary,shown:[],errors:[],requests:[],windows:[],allowPrewarm}
 const keys=new Map()
 const loginWrites=[]
 let loginItem
 let ipc
 class Window extends EventEmitter{
  constructor(options){
   super()
   const {x,y,width,height}=options
   this.bounds={x,y,width,height}
   this.options=options
   this.webContents=Object.assign(new EventEmitter(),{id:state.windows.push(this),setWindowOpenHandler(){}})
  }
  show(){assert.ok(!this.dead);this.visible=true;state.shown.push(this)}
  hide(){this.visible=false}
  close(){this.hide();this.destroy()}
  isVisible(){return !!this.visible}
  isMinimized(){return false}
  getBounds(){return this.bounds}
  focus(){}
  isDestroyed(){return !!this.dead}
  destroy(){this.dead=true;this.emit('closed')}
  getContentBounds(){return this.bounds}
  setBounds(bounds){this.bounds={...bounds}}
  async loadFile(){}
 }
 const at=({x,y})=>state.displays.find(({bounds:b})=>x>=b.x&&x<b.x+b.width&&y>=b.y&&y<b.y+b.height)
 const electron={
  app:{
   getPath:()=>'.',requestSingleInstanceLock:()=>false,quit(){},
   getLoginItemSettings:({path,args})=>({openAtLogin:!!(loginItem?.openAtLogin&&loginItem.path===path&&loginItem.args.join()===args.join())}),
   setLoginItemSettings:item=>{loginItem=item;loginWrites.push(item)}
  },
  ipcMain:{handle:(_,fn)=>ipc=fn,on(){}},
  Menu:{buildFromTemplate:rows=>rows},globalShortcut:{register(key,fn){keys.set(key,fn);return true}},
  dialog:{showErrorBox:(_,msg)=>state.errors.push(msg)},
  BrowserWindow:Window,
  screen:{
   getAllDisplays:()=>state.displays,
   getCursorScreenPoint:()=>({x:state.cursor.bounds.x+50,y:state.cursor.bounds.y+50}),
   getDisplayNearestPoint:at,
   getDisplayMatching:b=>at({x:b.x+b.width/2,y:b.y+b.height/2})||primary
  },
  desktopCapturer:{async getSources({thumbnailSize}){
   state.requests.push(thumbnailSize)
   return (state.sources||state.displays).slice().reverse().map(d=>({
    display_id:String(d.id),thumbnail:{isEmpty:()=>false,getSize:()=>thumbnailSize,toDataURL:()=>'frame-'+d.id}
   }))
  }}
 }
 const script=fs.readFileSync(main,'utf8')+`
  quitting=!state.allowPrewarm
  tray={setContextMenu(){}}
  cfg.shortcuts={...cfg.shortcuts,area:'Ctrl+PrintScreen'}
  bind()
  const run=start
  start=(...args)=>state.pending=run(...args)
  return {prepare,start,openPanel,views,invalidateOverlay,syncLoginItem,windowFor}
 `
 const api=vm.compileFunction(script,['require','__dirname','state','process'])(name=>name==='electron'?electron:fileRequire(name),path.dirname(main),state,{platform:'win32',execPath:'C:\\Program Files\\Piklo\\Piklo.exe'})
 const hotkey=()=>{keys.get('Ctrl+PrintScreen')();return state.pending}
 const invoke=(win,cmd,p)=>ipc({sender:win.webContents},cmd,p)
 return Object.assign(state,api,{hotkey,invoke,loginWrites})
}

for(const other of [left,right])test('Ctrl+PrintScreen keeps the primary overlay separate from monitor '+other.id,async()=>{
 const app=setup(other)
 const old=app.prepare(other)
 await app.hotkey()
 assert.ok(old.win.isDestroyed())
 assert.deepEqual(old.win.bounds,other.bounds)
 const win=app.windows.at(-1)
 assert.deepEqual(win.bounds,primary.bounds)
 assert.equal(win.options.fullscreenable,false)
 assert.deepEqual(app.requests,[{width:3840,height:2160}])
 const payload=await app.invoke(win,'init')
 assert.equal(payload.data.src,'frame-1')
 assert.deepEqual(payload.bounds,primary.bounds)
 await app.invoke(win,'painted')
 assert.deepEqual(app.shown,[win])
 assert.deepEqual(app.errors,[])
})

test('cursor is sampled at keydown, before closing quick access, with negative screen coordinates',async()=>{
 const app=setup()
 app.cursor=left
 const {win}=app.prepare(left)
 app.views.set(77,{type:'quick',win:{isDestroyed:()=>false,destroy(){app.cursor=primary}}})
 await app.hotkey()
 assert.equal((await app.invoke(win,'init')).data.src,'frame-2')
 assert.deepEqual(app.requests,[{width:1920,height:1080}])
 await app.invoke(win,'painted')
 assert.deepEqual(app.shown,[win])
 assert.deepEqual(win.bounds,left.bounds)
})

test('a stale display ID, empty desktop source or missing screen never falls back to another monitor',async()=>{
 for(const sources of [[left],[{id:''}],[]]){
  const app=setup()
  app.sources=sources
  await assert.rejects(app.start(),/Монитор недоступен/)
  assert.deepEqual(app.shown,[])
 }
})

test('invalidate a cached window when only DPI changes, then use the new scale',async()=>{
 const app=setup(right)
 const old=app.prepare(right)
 app.cursor=app.displays[1]={...right,scaleFactor:1.5}
 app.invalidateOverlay()
 assert.ok(old.win.isDestroyed())
 await app.hotkey()
 assert.deepEqual(app.requests,[{width:3072,height:1728}])
 const win=app.windows.at(-1)
 assert.equal((await app.invoke(win,'init')).data.src,'frame-3')
 await app.invoke(win,'painted')
 assert.deepEqual(win.bounds,right.bounds)
 assert.deepEqual(app.shown,[win])
})

test('never reveal a resized, moved or disconnected overlay between IPC initialization and first paint',async()=>{
 for(const change of ['resize','move','unplug']){
  const app=setup()
  const {win}=app.prepare(primary)
  await app.hotkey()
  await app.invoke(win,'init')
  if(change==='unplug')app.displays=[left]
  if(change==='resize')win.bounds.width*=1.5
  if(change==='move')win.bounds={...left.bounds}
  await app.invoke(win,'painted')
  assert.ok(win.isDestroyed())
  assert.deepEqual(app.shown,[])
  assert.equal(app.errors.length,1)
 }
})

test('if Windows relocated a hidden overlay, replace it without moving it between DPIs',async()=>{
 const app=setup()
 const {win}=app.prepare(primary)
 win.bounds={...left.bounds}
 await app.hotkey()
 assert.ok(win.isDestroyed())
 assert.deepEqual(win.bounds,left.bounds)
 const replacement=app.windows.at(-1)
 await app.invoke(replacement,'painted')
 assert.deepEqual(app.shown,[replacement])
 assert.deepEqual(replacement.bounds,primary.bounds)
})

test('idle panel fits the work area and starts capture only after an action',async()=>{
 const app=setup()
 app.openPanel()
 const panel=app.windows.at(-1)
 panel.emit('ready-to-show')
 assert.equal((await app.invoke(panel,'init')).type,'panel')
 assert.deepEqual(app.requests,[])
 assert.equal(panel.bounds.height,44)
 assert.ok(panel.bounds.y+panel.bounds.height<primary.workArea.height)
 await app.hotkey()
 assert.equal(panel.isVisible(),false)
 const capture=app.windows.at(-1)
 assert.equal((await app.invoke(capture,'init')).data.mode,'area')
 await app.invoke(capture,'painted')
 capture.emit('blur')
 assert.ok(capture.isDestroyed())
})

test('dragged panel reopens at its position and returns on-screen after display removal',()=>{
 const app=setup()
 app.cursor=left
 app.openPanel()
 const panel=app.windows.at(-1)
 panel.emit('ready-to-show')
 const moved={...panel.bounds,x:panel.bounds.x+50,y:panel.bounds.y-70}
 panel.setBounds(moved)
 app.openPanel()
 assert.deepEqual(panel.bounds,moved)
 app.displays=[primary]
 app.invalidateOverlay()
 assert.ok(panel.bounds.x>=primary.workArea.x)
 assert.ok(panel.bounds.y>=primary.workArea.y)
})

test('cancel capture restores the panel without closing the editor',async()=>{
 const app=setup(left,true)
 app.openPanel()
 const panel=app.windows.at(-1)
 panel.emit('ready-to-show')
 const editor=app.windowFor('editor')
 await app.invoke(panel,'open','area')
 const capture=app.windows.at(-1)
 await app.invoke(capture,'painted')
 assert.equal(panel.isVisible(),false)
 await app.invoke(capture,'close')
 assert.ok(capture.isDestroyed())
 assert.ok(panel.isVisible())
 assert.equal(editor.isDestroyed(),false)
 await app.invoke(panel,'close')
 assert.ok(panel.isDestroyed())
 assert.equal(editor.isDestroyed(),false)
})

test('saved Windows autostart registers the current executable in tray mode',()=>{
 const app=setup()
 app.syncLoginItem(true)
 app.syncLoginItem(true)
 app.syncLoginItem(false,true)
 const item={path:'C:\\Program Files\\Piklo\\Piklo.exe',args:['--tray']}
 assert.deepEqual(app.loginWrites,[{...item,openAtLogin:true},{...item,openAtLogin:false}])
})
