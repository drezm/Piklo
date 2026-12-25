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
   this.setBounds({x,y,width,height})
   this.options=options
   this.webContents=Object.assign(new EventEmitter(),{id:state.windows.push(this),setWindowOpenHandler(){}})
  }
  show(){assert.ok(!this.dead);this.visible=true;state.shown.push(this)}
  hide(){this.visible=false}
  close(){this.hide();this.destroy()}
  isVisible(){return !!this.visible}
  isMinimized(){return false}
  getBounds(){return this.bounds}
  showInactive(){this.show()}
  focus(){
   const previous=state.focused
   state.focused=this
   if(previous!==this)previous?.emit('blur')
  }
  isFocused(){return state.focused===this}
  isDestroyed(){return !!this.dead}
  destroy(){this.dead=true;this.emit('closed')}
  getContentBounds(){return this.bounds}
  setBounds(bounds){this.bounds={...(state.adjustBounds?.(bounds)||bounds)}}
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

const overlay=(app,d)=>[...app.views.values()].find(v=>v.type==='capture'&&!v.idle&&v.display.id===d.id).win
async function paint(app){
 for(const v of [...app.views.values()])if(v.type==='capture'&&!v.idle)await app.invoke(v.win,'painted')
}

test('Ctrl+PrintScreen opens three correctly scaled overlays and keeps capture open across focus changes',async()=>{
 const app=setup()
 app.displays.push(right)
 const old=app.prepare(left)
 await app.hotkey()
 assert.equal(overlay(app,left),old.win)
 assert.deepEqual(app.requests,[{width:3840,height:2160},{width:1920,height:1080},{width:2560,height:1440}])
 for(const display of app.displays){
  const win=overlay(app,display)
  const {data,bounds}=await app.invoke(win,'init')
  assert.equal(data.src,'frame-'+display.id)
  assert.deepEqual(bounds,display.bounds)
  assert.deepEqual(win.bounds,display.bounds)
  assert.equal(win.options.fullscreenable,false)
  await app.invoke(win,'painted')
  if(display!==right)assert.deepEqual(app.shown,[])
 }
 assert.equal(app.shown.length,3)
 assert.equal(app.focused,overlay(app,primary))
 const secondary=overlay(app,right)
 secondary.focus()
 await new Promise(resolve=>setTimeout(resolve,100))
 assert.ok(app.shown.every(win=>win.isVisible()&&!win.isDestroyed()))
 await app.invoke(secondary,'close')
 assert.ok(app.shown.every(win=>win.isDestroyed()))
 assert.deepEqual(app.errors,[])
})

test('cursor is sampled at keydown, before closing quick access, with negative screen coordinates',async()=>{
 const app=setup()
 app.cursor=left
 const {win}=app.prepare(left)
 app.views.set(77,{type:'quick',win:{isDestroyed:()=>false,destroy(){app.cursor=primary}}})
 await app.hotkey()
 assert.equal((await app.invoke(win,'init')).data.src,'frame-2')
 await paint(app)
 assert.equal(app.focused,win)
 assert.deepEqual(win.bounds,left.bounds)
})

test('full-screen mode with several displays lets the user choose a monitor',async()=>{
 const app=setup()
 await app.start('full')
 for(const display of app.displays){
  const {data}=await app.invoke(overlay(app,display),'init')
  assert.equal(data.mode,'full')
  assert.equal(data.src,'frame-'+display.id)
 }
 await paint(app)
 assert.equal(app.shown.length,2)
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
 assert.deepEqual(app.requests,[{width:3840,height:2160},{width:3072,height:1728}])
 const win=overlay(app,right)
 assert.equal((await app.invoke(win,'init')).data.src,'frame-3')
 await paint(app)
 assert.deepEqual(win.bounds,right.bounds)
 assert.equal(app.focused,win)
})

test('a clamped overlay can display its own full frame within the monitor work area',async()=>{
 const app=setup(right)
 app.displays.unshift(left)
 app.adjustBounds=bounds=>bounds.x===right.bounds.x?right.workArea:bounds
 await app.hotkey()
 const secondary=overlay(app,right)
 assert.equal((await app.invoke(secondary,'init')).data.src,'frame-3')
 await paint(app)
 assert.equal(app.shown.length,3)
 assert.deepEqual(secondary.getContentBounds(),right.workArea)
 assert.deepEqual(app.errors,[])
})

test('repair a resized or moved overlay before revealing it',async()=>{
 for(const change of ['resize','move']){
  const app=setup()
  await app.hotkey()
  const win=overlay(app,primary)
  await app.invoke(win,'init')
  if(change==='resize')win.bounds.width*=1.5
  else win.bounds={...left.bounds}
  await paint(app)
  assert.deepEqual(win.getContentBounds(),primary.bounds)
  assert.ok(app.shown.includes(win))
  assert.deepEqual(app.errors,[])
 }
})

test('never show a disconnected or incorrectly placed overlay',async()=>{
 for(const change of ['unplug','move']){
  const app=setup()
  await app.hotkey()
  const win=overlay(app,primary)
  await app.invoke(win,'init')
  if(change==='unplug')app.displays=[left]
  else{
   win.bounds={...left.bounds}
   win.setBounds=()=>{}
  }
  await paint(app)
  assert.ok(app.windows.every(window=>window.isDestroyed()))
  assert.deepEqual(app.shown,[])
  assert.match(app.errors[0],change==='unplug'?/Изменились параметры экрана/:/Не удалось разместить окно/)
 }
})

test('if Windows relocated a hidden overlay, replace it without moving it between DPIs',async()=>{
 const app=setup()
 const {win}=app.prepare(primary)
 win.bounds={...left.bounds}
 await app.hotkey()
 assert.ok(win.isDestroyed())
 assert.deepEqual(win.bounds,left.bounds)
 const replacement=overlay(app,primary)
 await paint(app)
 assert.ok(app.shown.includes(replacement))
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
 await paint(app)
 const active=app.focused
 app.focused=null
 active.emit('blur')
 await new Promise(resolve=>setTimeout(resolve,100))
 assert.ok(capture.isDestroyed())
 assert.equal(panel.isVisible(),false)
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
 const capture=overlay(app,left)
 await paint(app)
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
