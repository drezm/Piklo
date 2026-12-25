const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const vm=require('node:vm')
const {createRequire}=require('node:module')
const main=path.resolve(process.env.CAPSO_TEST_APP||path.join(__dirname,'..'),'main.cjs')
const shortcuts=createRequire(main)('./ui/shortcuts.js')

test('typed and pasted shortcuts, function keys, Print Screen, Russian layout',()=>{
 for(const [text,combo] of [
  ['Ctrl + Shift + s','Ctrl+Shift+S'],['ctrl + ы','Ctrl+S'],['Alt Shift 3','Alt+Shift+3'],
  ['Win + Alt + 7','Alt+Super+7'],['Ctrl+NumPad4','Ctrl+num4'],['F8','F8'],['PrtSc','PrintScreen'],
  ['Print Screen','PrintScreen'],['Ctrl + Print Screen','Ctrl+PrintScreen'],['Ctrl+','invalid'],['A','invalid'],['Ctrl+Alt+Ctrl+T','invalid'],
  ['F25','invalid'],['Ctrl+Escape','Ctrl+Escape'],['Insert','Insert'],['','']
 ])assert.equal(shortcuts.parse(text),combo==='invalid'?null:combo,text)
 assert.equal(shortcuts.fromEvent({key:'ы',code:'KeyS',ctrlKey:true,shiftKey:true}),'Ctrl+Shift+S')
 assert.equal(shortcuts.fromEvent({code:'NumpadAdd',altKey:true}),'Alt+numadd')
 const {errors}=shortcuts.validate({a:'Ctrl+Ы',b:'Ctrl+S',c:'Ctrl+Alt+F10'},{a:'Снимок',b:'Окно',c:'Запись'})
 assert.deepEqual(Object.keys(errors).sort(),['a','b','c'])
})
function setup(t,{platform=process.platform,reserved=new Set(),rejectFallback=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'capso-hotkeys-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const config=path.join(root,'settings.json')
 function launch(){
  const registered=new Map(),actions=[],fallbacks=[]
  let ipc,suspended=false,menu
  const electron={
   app:{getPath:()=>root,getLoginItemSettings:()=>({openAtLogin:false}),requestSingleInstanceLock:()=>false,quit(){}},
   Menu:{buildFromTemplate:rows=>rows},ipcMain:{handle:(_,fn)=>ipc=fn,on(){}},
   globalShortcut:{
    setSuspended(value){suspended=value},
    register(combo,fn){
     if(suspended||registered.has(combo)||combo==='Super+S'||reserved.has(combo))return false
     registered.set(combo,fn);return true
    },
    unregister(combo){registered.delete(combo)},
    unregisterAll(){registered.clear()}
   }
  }
  const api={
   async listenForPrintScreen(onPress,onClose){
    if(rejectFallback)throw Error('Helper unavailable')
    let enabled=false,closed=false
    const binding={
     enable(value){enabled=value},
     close(){closed=true;onClose()},
     fire(){if(enabled&&!closed)onPress()},
     get closed(){return closed}
    }
    fallbacks.push(binding)
    return binding
   }
  }
  const fileRequire=createRequire(main)
  const script=fs.readFileSync(main,'utf8')+`
   tray={setContextMenu:rows=>onMenu(rows)}
   start=async key=>actions.push(key)
   if(fs.existsSync(config))cfg={...defaults,...JSON.parse(fs.readFileSync(config,'utf8')).cfg}
   const ready=bind()
   views.set(1,{type:'settings',win:{isFocused:()=>true},display:{bounds:{}}})
   return {settings,ready,closeShortcuts}
  `
  const app=vm.compileFunction(script,['require','__dirname','onMenu','actions','process'])(
   name=>name==='electron'?electron:name==='./services.cjs'?api:fileRequire(name),
   path.dirname(main),rows=>menu=rows,actions,{platform}
  )
  const call=(cmd,p)=>ipc({sender:{id:1}},cmd,p)
  return {...app,registered,actions,fallbacks,call,menu:()=>menu,suspended:()=>suspended,save:shortcuts=>call('config',{shortcuts})}
 }
 return {launch,config}
}
test('focus pauses shortcuts, save rebinds immediately, updates tray and survives restart',async t=>{
 const {launch}=setup(t),app=launch()
 await app.call('shortcutCapture',true)
 assert.ok(app.suspended())
 app.registered.get('Ctrl+Alt+1')()
 assert.deepEqual(app.actions,[])
 const settings=await app.save({area:'Ctrl + Shift + Ы',full:'F7',window:'PrintScreen',history:''})
 assert.equal(app.suspended(),false)
 assert.equal(settings.shortcuts.area,'Ctrl+Shift+S')
 assert.match(app.menu()[0].label,/Ctrl\+Shift\+S/)
 for(const instance of [app,launch()]){
  assert.equal(instance.registered.has('Ctrl+Alt+1'),false)
  assert.equal(instance.registered.has('Ctrl+Alt+9'),false)
  for(const combo of ['Ctrl+Shift+S','F7','PrintScreen'])instance.registered.get(combo)()
  assert.deepEqual(instance.actions,['area','full','window'])
 }
})
test('unavailable or duplicate shortcut keeps all previous bindings and settings',async t=>{
 const {launch,config}=setup(t),app=launch()
 await app.save({area:'F8'})
 const saved=fs.readFileSync(config,'utf8')
 for(const proposal of [{area:'F9',full:'Win+S'},{area:'Ctrl+Alt+2'},{area:'Ctrl+'}]){
  const res=await app.save(proposal)
  assert.ok(res.shortcutErrors)
  assert.ok(app.registered.has('F8'))
  assert.ok(!app.registered.has('F9'))
  assert.equal(fs.readFileSync(config,'utf8'),saved)
 }
})
test('swap two assigned keys and recover from a failed settings write',async t=>{
 const {launch,config}=setup(t),app=launch()
 await app.save({area:'Ctrl+Alt+2',full:'Ctrl+Alt+1'})
 app.registered.get('Ctrl+Alt+1')();app.registered.get('Ctrl+Alt+2')()
 assert.deepEqual(app.actions,['full','area'])
 fs.mkdirSync(config+'.tmp')
 await assert.rejects(app.save({area:'F5'}))
 assert.ok(!app.registered.has('F5'))
 assert.ok(app.registered.has('Ctrl+Alt+2'))
})
test('Windows Ctrl+PrintScreen fallback survives restart, pauses for editing and closes after reassignment',async t=>{
 const printScreen='Ctrl+PrintScreen'
 const {launch}=setup(t,{platform:'win32',reserved:new Set([printScreen])}),app=launch()
 const saved=await app.save({area:printScreen})
 assert.equal(saved.shortcuts.area,printScreen)
 assert.deepEqual(saved.failed,[])
 assert.equal(app.registered.has(printScreen),false)
 const [fallback]=app.fallbacks
 fallback.fire()
 await app.call('shortcutCapture',true)
 fallback.fire()
 await app.call('shortcutCapture',false)
 fallback.fire()
 assert.deepEqual(app.actions,['area','area'])
 const restarted=launch()
 await restarted.ready
 restarted.fallbacks[0].fire()
 assert.deepEqual(restarted.actions,['area'])
 restarted.closeShortcuts()
 assert.ok(restarted.fallbacks[0].closed)
 await app.save({area:'F8'})
 assert.ok(fallback.closed)
 fallback.fire()
 assert.deepEqual(app.actions,['area','area'])
})
test('Windows shortcut reclaimed during editing switches to the fallback and reports a later helper exit',async t=>{
 const printScreen='Ctrl+PrintScreen',reserved=new Set()
 const {launch}=setup(t,{platform:'win32',reserved}),app=launch()
 await app.save({area:printScreen})
 assert.ok(app.registered.has(printScreen))
 await app.call('shortcutCapture',true)
 assert.equal(app.registered.has(printScreen),false)
 reserved.add(printScreen)
 await app.call('shortcutCapture',false)
 const [fallback]=app.fallbacks
 fallback.fire()
 assert.deepEqual(app.actions,['area'])
 fallback.close()
 assert.deepEqual(app.settings().failed,[printScreen])
 assert.match(app.menu()[0].label,/недоступно/)
})
test('a failed or unwritable Ctrl+PrintScreen setup leaves the previous shortcut working',async t=>{
 const printScreen='Ctrl+PrintScreen',options={platform:'win32',reserved:new Set([printScreen])}
 const unavailable=setup(t,{...options,rejectFallback:true}).launch()
 const rejected=await unavailable.save({area:printScreen})
 assert.match(rejected.shortcutErrors.area,/недоступно/)
 assert.equal(unavailable.settings().shortcuts.area,'Ctrl+Alt+1')
 const {launch,config}=setup(t,options),app=launch()
 fs.mkdirSync(config+'.tmp')
 await assert.rejects(app.save({area:printScreen}))
 assert.ok(app.fallbacks[0].closed)
 app.registered.get('Ctrl+Alt+1')()
 assert.deepEqual(app.actions,['area'])
})
