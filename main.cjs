const {app,BrowserWindow,Tray,Menu,screen,globalShortcut,desktopCapturer,dialog,clipboard,ClipboardItem,shell,nativeImage,ipcMain,session,safeStorage}=require('electron')
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto')
const {pathToFileURL}=require('node:url')
const api=require('./services.cjs')
const updates=require('./updates.cjs')
const channel=require('./channel.json')
const Shortcuts=require('./ui/shortcuts.js')
// Keep the existing Windows profile so old layers, history and shortcuts survive the rename.
if(process.platform==='win32'&&app.setPath){
 const legacy=['Capso Win','capso-win'].map(n=>path.join(app.getPath('appData'),n)).find(dir=>fs.existsSync(path.join(dir,'settings.json'))||fs.existsSync(path.join(dir,'History')))
 if(legacy)app.setPath('userData',legacy)
}
const root=app.getPath('userData'),lib=path.join(root,'History'),config=path.join(root,'settings.json')
const edits=path.join(root,'Edits')
const icon=path.join(__dirname,'assets/icon_256.png')
const views=new Map(),commands={area:'Выделить область',full:'Весь экран',window:'Окно',ocr:'Распознать текст',record:'Записать экран',scroll:'С прокруткой',timer:'Таймер',translate:'Перевести',history:'История',settings:'Настройки'}
const panelActions=Object.keys(commands).filter(k=>k!=='translate')
const hiddenActions=value=>Array.isArray(value)?panelActions.filter(k=>value.includes(k)):[]
const defaults={hiddenPanelActions:[],updateRepo:'',checkUpdates:true,layers:true,copy:true,quick:true,seconds:10,days:30,delay:3,lang:'',target:'RU',quality:1,gifFolder:'',copyVideo:false,launch:false,autoSave:false,folder:'',account:'',bucket:'',access:'',publicUrl:'',shortcuts:Object.fromEntries(Object.keys(commands).map((k,i)=>[k,i<9?'Ctrl+Alt+'+(i+1):'']))}
let cfg={...defaults},tray,busy=false,failed=[],secrets={}
const trayArg='--tray'
const updatedArg='--updated-to='
const version=require('./package.json').version
function syncLoginItem(openAtLogin,force=false){
 if(process.platform!=='win32')return
 const item={path:process.execPath,args:[trayArg]}
 if(force||app.getLoginItemSettings(item).openAtLogin!==openAtLogin){
  app.setLoginItemSettings({...item,openAtLogin})
 }
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const monitor=()=>screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
const sameRect=(a,b,tolerance=0)=>['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<=tolerance)
const sameDisplay=(a,b)=>a.id===b.id&&a.scaleFactor===b.scaleFactor&&a.rotation===b.rotation&&sameRect(a.bounds,b.bounds)
const currentDisplay=d=>screen.getAllDisplays().some(other=>sameDisplay(d,other))
const changedDisplay=()=>Error('Изменились параметры экрана. Повторите снимок.')
const overlayPlacementError=()=>Error('Не удалось разместить окно захвата на одном из экранов.')
function filename(id){
 if(!/^\d{13}-[a-f0-9]{10}\.(png|gif|mp4|webm)$/.test(id))throw Error('Некорректный файл')
 return path.join(lib,id)
}
const newid=ext=>Date.now()+'-'+crypto.randomBytes(5).toString('hex')+'.'+ext
const url=id=>pathToFileURL(filename(id)).href
const find=type=>[...views.values()].find(v=>v.type===type&&!v.win.isDestroyed())?.win
function error(e){dialog.showErrorBox('Piklo',e.message||String(e))}
// Originals are stored separately. Only the flattened PNG goes to the clipboard,
// the export folder, external apps, OCR or the cloud.
function editPath(id){
 filename(id)
 return path.join(edits,id+'.layers')
}
async function saveLayers(id,project){
 const {base,marks,style}=project
 const meta=Buffer.from(JSON.stringify({version:1,marks,style}))
 const header=Buffer.alloc(4)
 header.writeUInt32LE(meta.length)
 await fsp.mkdir(edits,{recursive:true})
 await fsp.writeFile(editPath(id),Buffer.concat([header,meta,base]))
}
async function editorData(id,transient){
 const flat={id,src:url(id)}
 if(transient)return {...flat,project:transient}
 try{
  const bytes=await fsp.readFile(editPath(id))
  const end=4+bytes.readUInt32LE()
  if(end>=bytes.length)return flat
  const meta=JSON.parse(bytes.toString('utf8',4,end))
  if(meta.version===1&&Array.isArray(meta.marks))return {...flat,project:{...meta,base:bytes.subarray(end)}}
 }catch(e){if(e.code!=='ENOENT')console.warn('Cannot open layers',e.message)}
 return flat
}
async function removeLayers(id){
 if(id.endsWith('.png'))await fsp.unlink(editPath(id)).catch(e=>{if(e.code!=='ENOENT')throw e})
}
async function prune(){
 if(!cfg.days)return
 for(const id of await fsp.readdir(lib)){
  if(Number(id.split('-')[0])<Date.now()-cfg.days*86400000){
   try{await removeLayers(id);await fsp.unlink(filename(id))}catch{}
  }
 }
}
const panelSize=area=>[Math.min(452,area.width),area.width<452?84:44]
function windowFor(type,data={},display=monitor()){
 const {workArea:a,bounds}=display
 if(['panel','history','settings','record','scroll','quick'].includes(type)){
  const prev=find(type)
  if(prev){
   if(type==='quick')prev.destroy()
   else{
    if(type==='panel')keepPanelOnScreen(prev)
    if(prev.isMinimized())prev.restore()
    prev.show();prev.focus();return prev
   }
  }
 }
 const [w,h]=({panel:panelSize(a),settings:[790,600],history:[1060,730],quick:[410,226],record:[420,330],scroll:[360,114],pin:[data.w,data.h],ocr:[690,570],window:[860,560],timer:[170,100]})[type]||[1120,760]
 const width=Math.min(w,a.width),height=Math.min(h,a.height)
 const floating=['panel','capture','quick','pin','record','timer','scroll'].includes(type)
 const transparent=floating||type==='editor'
 // Create the hidden overlay on its own monitor in DIP. Never move a live HWND
 // between different DPIs, or use the physical bitmap size to position it.
 const pos=type==='capture'?{...bounds,thickFrame:false,fullscreenable:false,maximizable:false,movable:false}:{width,height,x:a.x+Math.round((a.width-width)/2),y:a.y+Math.round((a.height-height)/2)}
 if(type==='panel')Object.assign(pos,{y:a.y+a.height-height-8,maximizable:false,fullscreenable:false})
 if(['quick','record','scroll'].includes(type))Object.assign(pos,{x:a.x+a.width-width-12,y:a.y+a.height-height-12})
 const win=new BrowserWindow({...pos,show:false,icon,title:'Piklo',frame:false,transparent,alwaysOnTop:floating,skipTaskbar:floating,resizable:!floating||type==='pin',minWidth:floating?80:540,minHeight:type==='panel'?Math.min(height,44):floating?50:360,backgroundColor:transparent?'#00000000':'#202124',hasShadow:!floating,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}})
 const id=win.webContents.id
 const view={win,type,data,display}
 views.set(id,view)
 if(type==='panel')win.on('moved',()=>keepPanelOnScreen(win))
 if(type==='capture'){
  view.waiting=new Promise(resolve=>{view.activate=resolve})
  view.idle=true
  win.webContents.on('render-process-gone',()=>{if(!win.isDestroyed())win.destroy()})
  win.on('blur',()=>{
   const group=view.group
   if(!group||group.paused||!win.isVisible())return
   setTimeout(()=>{
    if(group===captureGroup&&!group.paused&&!group.views.some(v=>!v.win.isDestroyed()&&v.win.isFocused()))endCapture(group)
   },80)
  })
 }
 if(type==='settings'){
  const resume=()=>shortcutCapture(false)
  win.on('blur',resume)
  win.on('closed',resume)
  win.webContents.on('render-process-gone',resume)
  win.webContents.on('context-menu',(_,params)=>{
   if(params.isEditable)Menu.buildFromTemplate([
    {role:'cut',label:'Вырезать'},{role:'copy',label:'Копировать'},
    {role:'paste',label:'Вставить'},{role:'selectAll',label:'Выделить всё'}
   ]).popup({window:win})
  })
 }
 win.on('closed',()=>{
  const v=views.get(id)
  views.delete(id)
  if(type==='capture'){
   v.activate()
   if(v.group===captureGroup)endCapture(v.group,true)
  }
  if(type==='record'){
   globalShortcut.unregister('Ctrl+Alt+F10')
   if(v.part)fsp.unlink(v.part).catch(()=>{})
  }
 })
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 if(['scroll','record','timer'].includes(type))win.setContentProtection(true)
 if(type!=='capture')win.once('ready-to-show',()=>{if(win.isDestroyed())return;type==='quick'?win.showInactive():win.show()})
 win.loadFile(path.join(__dirname,'ui/index.html')).catch(e=>{
  if(win.isDestroyed())return
  if(type==='capture')win.destroy()
  error(e)
 })
 return win
}
async function source(display,thumbnail=true){
 const {width,height}=display.bounds,k=display.scaleFactor
 const screens=await desktopCapturer.getSources({types:['screen'],thumbnailSize:thumbnail?{width:Math.round(width*k),height:Math.round(height*k)}:{width:0,height:0}})
 const src=screens.find(s=>s.display_id===String(display.id))||
  (screens.length===1&&!screens[0].display_id&&screen.getAllDisplays().length===1&&currentDisplay(display)?screens[0]:null)
 if(!src)throw Error('Монитор недоступен.')
 return src
}
async function shot(display){
 const img=(await source(display)).thumbnail
 if(img.isEmpty())throw Error('Нет изображения с экрана.')
 return img.toDataURL()
}
let quitting=false,captureGroup=null
function prepare(display){
 const cached=[...views.values()].find(v=>v.type==='capture'&&v.idle&&v.display.id===display.id)
 if(cached){
  if(sameDisplay(cached.display,display)&&fitsDisplay(cached.win,display))return cached
  cached.win.destroy()
 }
 const win=windowFor('capture',{},display)
 return views.get(win.webContents.id)
}
function endCapture(group,restore=false){
 if(group!==captureGroup)return
 captureGroup=null
 for(const v of group.views)if(!v.win.isDestroyed())v.win.destroy()
 if(restore&&!quitting&&group.panel&&!group.panel.isDestroyed())group.panel.show()
 if(!quitting)setTimeout(()=>{if(!quitting&&!busy&&!captureGroup)prepare(monitor())},120)
}
function pauseCapture(v){
 const windows=v.group?v.group.views.map(item=>item.win):[v.win]
 if(v.group)v.group.paused=true
 for(const win of windows)if(!win.isDestroyed())win.hide()
 return ()=>{
  if(v.win.isDestroyed())return
  for(const win of windows)if(win!==v.win&&!win.isDestroyed())win.showInactive()
  v.win.show()
  if(v.group)v.group.paused=false
 }
}
function keepPanelOnScreen(panel){
 const b=panel.getBounds(),{workArea:a}=screen.getDisplayMatching(b)
 const [width,wantedHeight]=panelSize(a),height=Math.min(wantedHeight,a.height)
 const x=Math.min(Math.max(b.x,a.x),a.x+a.width-width)
 const y=Math.min(Math.max(b.y,a.y),a.y+a.height-height)
 if(!sameRect(b,{x,y,width,height},1))panel.setBounds({x,y,width,height})
}
function invalidateOverlay(){
 const panel=find('panel')
 if(panel)keepPanelOnScreen(panel)
 if(captureGroup&&captureGroup.views.some(v=>!currentDisplay(v.display)))endCapture(captureGroup,true)
 for(const v of views.values())if(v.type==='capture'&&v.idle&&!currentDisplay(v.display))v.win.destroy()
}
function fitsDisplay(win,display){
 const rect=win.getContentBounds()
 // Windows can round fractional DPI coordinates by one logical pixel.
 return sameRect(rect,display.bounds,1)&&screen.getDisplayMatching(rect).id===display.id
}
function placeOverlay(win,display){
 if(fitsDisplay(win,display))return true
 win.setBounds(display.bounds)
 if(fitsDisplay(win,display))return true

 // Some Windows configurations constrain a frameless window to the work area.
 // The renderer maps its actual viewport to the original frame independently of DPI.
 const {workArea,bounds}=display
 if(!sameRect(win.getContentBounds(),workArea,1))win.setBounds(workArea)
 const rect=win.getContentBounds()
 return fitsDisplay(win,display)||(
  screen.getDisplayMatching(rect).id===display.id&&
  rect.width>=workArea.width-1&&rect.height>=workArea.height-1&&
  rect.x>=bounds.x-1&&rect.y>=bounds.y-1&&
  rect.x+rect.width<=bounds.x+bounds.width+1&&rect.y+rect.height<=bounds.y+bounds.height+1
 )
}
async function takeFrame(d){
 const image=(await source(d)).thumbnail
 if(image.isEmpty())throw Error('Нет изображения с экрана.')
 const {width,height}=image.getSize()
 if(typeof image.toBitmap!=='function')return {src:image.toDataURL()}
 const bytes=image.toBitmap()
 if(bytes.length!==width*height*4)return {src:image.toDataURL()}
 return {bitmap:{width,height,bytes}}
}
function openPanel(){
 if(captureGroup){
  captureGroup.views.find(v=>v.display.id===monitor().id)?.win.focus()
  return
 }
 if(!busy)windowFor('panel')
}
async function start(mode='area',d=monitor()){
 if(['history','settings'].includes(mode))return windowFor(mode)
 if(busy||captureGroup)return
 busy=true
 const panel=find('panel'),fromPanel=panel?.isVisible()
 const displays=screen.getAllDisplays()
 try{
  if(fromPanel)panel.hide()
  const quick=find('quick')
  if(quick)quick.destroy()
  if(fromPanel||quick)await sleep(fromPanel?120:32)
  if(!currentDisplay(d))throw changedDisplay()
  if(mode==='window')windowFor('window',{},d)
  else if(mode==='full'&&displays.length===1)await finish((await source(d)).thumbnail.toPNG(),'done',d)
  else{
   const frames=await Promise.all(displays.map(takeFrame))
   if(displays.length!==screen.getAllDisplays().length||displays.some(display=>!currentDisplay(display)))throw changedDisplay()
   const group={views:[],panel:fromPanel?panel:null,display:d}
   captureGroup=group
   try{
    for(const [index,display] of displays.entries()){
     const v=prepare(display)
     group.views.push(v)
     Object.assign(v,{data:{...frames[index],mode},group,idle:false})
    }
    for(const v of group.views)v.activate()
   }catch(e){endCapture(group,true);throw e}
  }
 }catch(e){
  if(fromPanel&&!panel.isDestroyed()&&!panel.isVisible())panel.show()
  throw e
 }finally{busy=false}
}
async function exportVideo(input,opt){
 const id=newid(opt.format==='gif'?'gif':'mp4')
 const staging=path.join(lib,'export-'+id)
 try{
  await api.encode(filename(input),staging,opt)
  await fsp.rename(staging,filename(id))
  return id
 }finally{await fsp.unlink(staging).catch(()=>{})}
}
async function quickGif(input,display){
 let id
 try{
  id=await exportVideo(input,{format:'gif',quick:true})
  const folder=cfg.gifFolder||path.join(app.getPath('pictures'),'Piklo')
  await fsp.mkdir(folder,{recursive:true})
  await fsp.copyFile(filename(id),path.join(folder,'Piklo-'+id),fs.constants.COPYFILE_EXCL)
 }catch(e){
  refresh()
  error(new Error((id?'GIF остался в истории. Не удалось скопировать его в папку. ':'Не удалось создать GIF. Исходник WebM остался в истории. ')+e.message))
  return
 }
 preview(id,display)
 if(cfg.copyVideo)await copy(id).catch(()=>error(new Error('GIF сохранён. Не удалось скопировать файл в буфер обмена.')))
}
function refresh(){find('history')?.webContents.send('action','refresh')}
function preview(id,d){if(cfg.quick)windowFor('quick',{id,src:url(id)},d);refresh()}
async function save(id){
 const ext=id.split('.').pop()
 const result=await dialog.showSaveDialog({defaultPath:path.join(cfg.folder||app.getPath('pictures'),'Piklo-'+id),filters:[{name:ext.toUpperCase(),extensions:[ext]}]})
 if(!result.canceled)await fsp.copyFile(filename(id),result.filePath)
 return !result.canceled
}
async function copy(id,png){
 const file=filename(id)
 if(!id.endsWith('.png'))return api.copyFile(file)
 const bytes=png??await fsp.readFile(file)
 const image=new Blob([bytes],{type:'image/png'})
 // Another program can briefly hold the Windows clipboard open.
 let lastError
 for(const delay of [0,70,200]){
  if(delay)await sleep(delay)
  try{
   await clipboard.write([new ClipboardItem({'image/png':image})])
   return
  }catch(e){lastError=e}
 }
 throw new Error('Снимок сохранён в истории. Не удалось скопировать его в буфер обмена. Повторите копирование из истории.',{cause:lastError})
}
async function action(id,op,d){
 const file=filename(id),data={id,src:url(id)}
 switch(op){
 case 'edit':if(id.endsWith('.png'))windowFor('editor',await editorData(id),d);else windowFor('video',data,d);break
 case 'copy':await copy(id);break
 case 'save':return save(id)
 case 'pin':{
  const {width,height}=nativeImage.createFromPath(file).getSize()
  const k=Math.min(1,d.workArea.width*.8/width,d.workArea.height*.8/height)
  windowFor('pin',{...data,w:Math.max(100,Math.round(width*k)),h:Math.max(70,Math.round(height*k))},d);break
 }
 case 'ocr':case 'translate':windowFor('ocr',{...data,translate:op==='translate'},d);break
 case 'show':shell.showItemInFolder(file);break
 case 'delete':await shell.trashItem(file);await removeLayers(id);refresh();break
 case 'share':{
  if(dialog.showMessageBoxSync({type:'question',message:'Загрузить файл в Cloudflare R2 и скопировать публичную ссылку?',buttons:['Отмена','Загрузить']})!==1)return
  const link=await api.upload({...cfg,secret:secrets.secret},file)
  await clipboard.writeText(link);return link
 }
 }
}
async function finish(src,op,d,project=null){
 const png=typeof src==='string'&&src.startsWith('data:image/png;base64,')?Buffer.from(src.slice(22),'base64'):src
 if(!ArrayBuffer.isView(png)||png.length<8||!Buffer.from(png.buffer,png.byteOffset,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('Ожидался PNG')
 const id=newid('png'),file=filename(id)
 const persist=cfg.layers&&project
 const store=async()=>{
  await fsp.writeFile(file,png)
  await Promise.all([
   persist?saveLayers(id,project):null,
   cfg.autoSave&&cfg.folder?fsp.copyFile(file,path.join(cfg.folder,'Piklo-'+id)):null
  ])
 }
 const write=store()
 const transfer=op==='copy'||(op==='done'&&cfg.copy)
 const [saved,copied]=await Promise.allSettled([write,transfer?copy(id,png):null])
 if(saved.status==='rejected')throw saved.reason
 refresh()
 if(copied.status==='rejected')throw copied.reason
 if(op==='done'){if(cfg.quick)windowFor('quick',{id,src:url(id)},d)}
 else if(op==='edit')windowFor('editor',{id,src:url(id),project},d)
 else if(op!=='copy'&&op!=='import')return action(id,op,d)
 return id
}
const printScreenShortcut='Ctrl+PrintScreen'
let activeKeys=new Map(),capturingKeys=false,printScreenBinding,printScreenReleased=false,resumingShortcuts
let savingSettings=false
function dispatchShortcut(combo){
 const action=activeKeys.get(combo)
 if(action&&!capturingKeys)start(action).catch(error)
}
function registerShortcut(combo){
 try{return globalShortcut.register(combo,()=>dispatchShortcut(combo))}
 catch{return false}
}
function shortcutCapture(on){
 if(on===capturingKeys)return resumingShortcuts
 // Chromium silently loses a shortcut if Windows claims it during suspension.
 // Re-register this chord through our usual conflict handling instead.
 if(on&&process.platform==='win32'&&activeKeys.has(printScreenShortcut)&&!printScreenBinding){
  globalShortcut.unregister(printScreenShortcut)
  activeKeys.delete(printScreenShortcut)
  printScreenReleased=true
 }
 globalShortcut.setSuspended(on)
 capturingKeys=on
 printScreenBinding?.enable(!on)
 if(!on&&printScreenReleased){
  printScreenReleased=false
  bind()
 }
 return resumingShortcuts
}
// Keep existing registrations until Windows has accepted every new shortcut.
// Dispatch through the current map so swapping two shortcuts never drops either.
function prepareKeys(shortcuts,startup=false){
 const next=new Map(),added=[],unavailable=[],errors={}
 let ready,fallback
 const rollback=()=>{
  for(const combo of added)globalShortcut.unregister(combo)
  fallback?.close()
 }
 function unavailableKey(key,combo){
  unavailable.push(combo)
  if(!startup&&combo!==cfg.shortcuts[key])errors[key]=combo+' недоступно. Клавиши могут быть заняты Windows или другой программой.'
 }
 for(const key of Object.keys(commands)){
  const combo=shortcuts[key]
  if(!combo)continue
  if(activeKeys.has(combo))next.set(combo,key)
  else if(!next.has(combo)&&combo!=='Ctrl+Alt+F10'&&registerShortcut(combo)){
   added.push(combo)
   next.set(combo,key)
  }else if(process.platform==='win32'&&combo===printScreenShortcut&&!ready){
   ready=api.listenForPrintScreen(()=>dispatchShortcut(combo),()=>{
    if(printScreenBinding!==fallback)return
    printScreenBinding=null
    activeKeys.delete(combo)
    if(!quitting){failed=[...new Set([...failed,combo])];updateTray()}
   }).then(binding=>{fallback=binding;next.set(combo,key)},()=>unavailableKey(key,combo))
  }else{
   unavailableKey(key,combo)
  }
 }
 function commit(){
  for(const combo of activeKeys.keys())if(!next.has(combo)){
   if(combo===printScreenShortcut&&printScreenBinding){
    const binding=printScreenBinding
    printScreenBinding=null
    binding.close()
   }else globalShortcut.unregister(combo)
  }
  activeKeys=next;failed=unavailable
  if(fallback){printScreenBinding=fallback;fallback.enable(!capturingKeys)}
  updateTray()
 }
 return {commit,rollback,errors,ready}
}
function bind(){
 if(resumingShortcuts)return resumingShortcuts
 cfg.shortcuts={...defaults.shortcuts,...cfg.shortcuts}
 const pending=prepareKeys(cfg.shortcuts,true)
 if(pending.ready){
  resumingShortcuts=pending.ready.then(()=>quitting?pending.rollback():pending.commit()).finally(()=>{resumingShortcuts=null})
  return resumingShortcuts
 }
 pending.commit()
}
function closeShortcuts(){
 const binding=printScreenBinding
 printScreenBinding=null
 binding?.close()
 globalShortcut.unregisterAll()
}
let available=null,checking=false,prompting=false
const updateRepo=()=>cfg.updateRepo||channel.repository
async function showUpdateSuccess(){
 let installed=false
 try{installed=updates.consumeNotice()}catch(e){console.warn('Cannot read update confirmation',e.message)}
 if(installed||process.argv.includes(updatedArg+version)){
  await dialog.showMessageBox({type:'info',title:'Piklo',message:'Piklo успешно обновлён до версии '+version+'.'})
 }
}
async function checkRelease(manual=false){
 if(checking||prompting||(!manual&&(!cfg.checkUpdates||!updateRepo())))return
 checking=true
 const repo=updateRepo()
 try{
  const found=await updates.latest(repo)
  if(quitting||repo!==updateRepo()||!manual&&!cfg.checkUpdates)return
  const notify=found&&found.next!==available?.next
  available=found
  updateTray()
  if(manual){
   if(found)await offerUpdate()
   else await dialog.showMessageBox({type:'info',title:'Piklo',message:'Установлена последняя версия Piklo.'})
  }else if(notify){
   tray.displayBalloon({title:'Доступна Piklo '+found.next,content:'Нажмите, чтобы посмотреть обновление.',noSound:true})
  }
 }catch(e){if(manual)error(e)}
 finally{checking=false}
}
async function offerUpdate(){
 const release=available
 if(!release||prompting)return
 prompting=true
 try{
  const {response}=await dialog.showMessageBox({type:'info',title:'Piklo',message:'Доступна Piklo '+release.next,
   detail:release.files?'Обновление проверено. После установки Piklo перезапустится.':'Откройте страницу релиза на GitHub, чтобы скачать полную версию.',
   buttons:[release.files?'Обновить и перезапустить':'Открыть GitHub','Позже'],cancelId:1,defaultId:1})
  if(response!==0||release!==available)return
  if(!release.files)return await shell.openExternal(release.link)
  if(busy||[...views.values()].some(v=>!v.idle&&!['panel','history','settings','quick'].includes(v.type))){
   throw Error('Сначала завершите запись, закройте редактор и закреплённые окна. Повторите обновление через меню в трее.')
  }
  updates.install(release.files)
  app.relaunch({args:[trayArg,updatedArg+release.next]});app.quit()
 }catch(e){error(e)}
 finally{prompting=false}
}
function updateTray(){
 tray.setContextMenu(Menu.buildFromTemplate([...Object.entries(commands).map(([k,label])=>({label:label+(cfg.shortcuts[k]?'      '+cfg.shortcuts[k]+(failed.includes(cfg.shortcuts[k])?' (недоступно)':''):''),click:()=>start(k).catch(error)})),{type:'separator'},{label:available?'Доступна Piklo '+available.next:'Проверить обновления',click:()=>available?offerUpdate():checkRelease(true)},{label:'Вернуть управление закреплёнными снимками',click:()=>{for(const v of views.values())if(v.type==='pin')v.win.setIgnoreMouseEvents(false)}},{label:'Выйти из Piklo',click:()=>app.quit()}]))
}
function registerStop(){return globalShortcut.register('Ctrl+Alt+F10',()=>find('record')?.webContents.send('action','stop'))}
function settings(){
 return {...cfg,version,defaultRepo:channel.repository,commands,failed,hasKey:!!secrets.key,hasSecret:!!secrets.secret}
}
async function handle(v,cmd,p){
 const {win,data,type,display:d}=v
 switch(cmd){
 case 'init':{
  if(v.waiting)await v.waiting
  const payload={type,data:v.data,cfg:settings(),bounds:v.display.bounds}
  if(type==='editor')v.data={id:data.id,src:data.src}
  return payload
 }
 case 'captureError':if(type==='capture'){
  win.destroy();error(new Error('Не удалось показать снимок. '+String(p).slice(0,240)))
 }break
 case 'painted':if(v.group===captureGroup&&captureGroup){
  const group=v.group
  if(v.painted)break
  v.data={};v.painted=true
  if(!group.views.every(item=>item.painted))break
  if(group.views.some(item=>!currentDisplay(item.display))){
   endCapture(group,true);error(changedDisplay());break
  }
  if(group.views.some(item=>!placeOverlay(item.win,item.display))){
   endCapture(group,true);error(overlayPlacementError());break
  }
  const active=group.views.find(item=>item.display.id===group.display.id)||group.views[0]
  for(const item of group.views)if(item!==active)item.win.showInactive()
  active.win.show();active.win.focus()
 }break
 case 'close':{
  if(v.group)endCapture(v.group,true)
  else win.close()
  break
 }
 case 'min':win.minimize();break
 case 'maximize':win.isMaximized()?win.unmaximize():win.maximize();break
 case 'ignore':win.setIgnoreMouseEvents(true);break
 case 'top':win.setAlwaysOnTop(p);break
 case 'open':if(Object.hasOwn(commands,p)){
  if(v.group)endCapture(v.group)
  else if(type==='window')win.destroy()
  else if(type==='history'&&p!=='settings')win.minimize()
  if(type==='panel'&&['history','settings'].includes(p))win.hide()
  await start(p,type==='capture'?d:undefined)
 }break
 case 'windows':return (await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:360,height:230}})).filter(s=>!s.name.includes('Piklo')&&!s.thumbnail.isEmpty()).map(s=>({id:s.id,name:s.name,img:s.thumbnail.toDataURL()}))
 case 'pick':{
  win.hide();await sleep(200)
  const src=(await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:Math.round(d.size.width*d.scaleFactor),height:Math.round(d.size.height*d.scaleFactor)}})).find(s=>s.id===p)
  if(!src||src.thumbnail.isEmpty()){win.show();throw Error('Окно недоступно')}
  await finish(src.thumbnail.toDataURL(),'done',d);win.close();break
 }
 case 'finish':{
  if(v.group?.paused)break
  const resume=pauseCapture(v)
  try{
   const result=await finish(p.src,p.op,d,p.project)
   if(result===false)resume()
   else if(v.group)endCapture(v.group)
   else if(!win.isDestroyed())win.close()
  }catch(e){resume();throw e}break
 }
 case 'mode':{
  if(!['record','scroll','timer'].includes(p.mode))break
  if(v.group?.paused)break
  const resume=pauseCapture(v)
  try{
   await sleep(220)
   if(win.isDestroyed())break
   if(p.mode==='record'&&!find('record'))p.stopKey=registerStop()
   windowFor(p.mode,p,d)
   if(v.group)endCapture(v.group)
   else win.close()
  }catch(e){resume();throw e}break
 }
 case 'shot':if(['scroll','timer'].includes(type)){win.hide();await sleep(160);try{return await shot(d)}finally{win.showInactive()}}break
 case 'action':return action(p.id,p.op,d)
 case 'text':await clipboard.writeText(p);break
 case 'ocr':return api.recognize(filename(data.id),cfg.lang)
 case 'translate':return api.translate(secrets.key,p.text,p.target)
 case 'history':return (await fsp.readdir(lib)).sort().reverse().flatMap(id=>{try{return [{id,src:url(id),date:Number(id.split('-')[0])}]}catch{return []}})
 case 'folder':{const r=await dialog.showOpenDialog(win,{properties:['openDirectory','createDirectory']});return r.filePaths[0]}
 case 'shortcutCapture':{
  if(type==='settings')await shortcutCapture(!!p&&win.isFocused())
  break
 }
 case 'checkUpdates':if(type==='settings')await checkRelease(true);break
 case 'config':{
  if(type!=='settings')break
  if(savingSettings)throw Error('Настройки уже сохраняются.')
  savingSettings=true
  try{
   await shortcutCapture(false)
   const {shortcuts,errors}=Shortcuts.validate({...cfg.shortcuts,...p.shortcuts},commands)
   if(Object.keys(errors).length)return {shortcutErrors:errors}
   const next={...cfg,shortcuts},newSecrets={...secrets}
   for(const k of Object.keys(defaults))if(k!=='shortcuts'&&k in p)next[k]=p[k]
   for(const k of ['key','secret'])if(p[k]!==undefined)newSecrets[k]=p[k]
   next.hiddenPanelActions=hiddenActions(next.hiddenPanelActions)
   next.updateRepo=updates.repository(next.updateRepo)
   const updateChanged=next.updateRepo!==cfg.updateRepo||next.checkUpdates!==cfg.checkUpdates
   const enc=Object.keys(newSecrets).length?safeStorage.encryptString(JSON.stringify(newSecrets)).toString('base64'):''
   const pending=prepareKeys(shortcuts)
   if(pending.ready)await pending.ready
   if(quitting||Object.keys(pending.errors).length){
    pending.rollback()
    return {shortcutErrors:pending.errors}
   }
   try{
    fs.writeFileSync(config+'.tmp',JSON.stringify({cfg:next,enc}))
    fs.renameSync(config+'.tmp',config)
   }catch(e){pending.rollback();throw e}
   const launchChanged=cfg.launch!==next.launch,daysChanged=cfg.days!==next.days
   if(updateChanged)available=null
   cfg=next;secrets=newSecrets;pending.commit()
   find('panel')?.webContents.send('action',{hiddenPanelActions:cfg.hiddenPanelActions})
   if(updateChanged)checkRelease()
   syncLoginItem(!!cfg.launch,launchChanged)
   if(daysChanged){await prune();refresh()}
   return settings()
  }finally{savingSettings=false}
 }
 case 'import':if(type==='history')return finish(p,'import',d);break
 case 'pdf':{
  const saveAs=await dialog.showSaveDialog(win,{defaultPath:'Piklo.pdf',filters:[{name:'PDF',extensions:['pdf']}]})
  if(!saveAs.canceled)await fsp.writeFile(saveAs.filePath,Buffer.from(p));break
 }
 case 'chunk':if(type==='record'){
  if(!v.part)v.part=filename(newid('webm'))+'.part'
  await fsp.appendFile(v.part,Buffer.from(p))
 }break
 case 'discard':if(type==='record'&&v.part){
  await fsp.unlink(v.part);v.part=null
 }break
 case 'recording':if(type==='record'&&v.part){
  const id=newid('webm')
  await fsp.rename(v.part,filename(id));v.part=null
  refresh()
  if(p.format==='gif'&&p.quickGif){
   try{await quickGif(id,d)}finally{if(!win.isDestroyed())win.close()}
  }else{
   windowFor('video',{id,src:url(id),format:p.format,focus:p.focus},d);win.close()
  }
 }break
 case 'encode':if(type==='video'){
  const id=await exportVideo(data.id,p)
  preview(id,d);if(!cfg.quick)windowFor('history');if(cfg.copyVideo)await copy(id);return id
 }break
 case 'cursor':{const pt=screen.getCursorScreenPoint();return {x:pt.x-d.bounds.x,y:pt.y-d.bounds.y}}
 }
}
ipcMain.handle('capso',(e,cmd,p)=>{const v=views.get(e.sender.id);if(v)return handle(v,cmd,p)})
ipcMain.on('drag',(e,id)=>{if(views.has(e.sender.id))e.sender.startDrag({file:filename(id),icon:nativeImage.createFromPath(icon).resize({width:48})})})
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',(_,argv)=>{
  if(!argv.includes(trayArg))openPanel()
 })
 app.on('window-all-closed',()=>{})
 app.on('before-quit',()=>{quitting=true})
 app.on('will-quit',closeShortcuts)
 app.whenReady().then(async()=>{
  fs.mkdirSync(lib,{recursive:true})
  if(fs.existsSync(config)){
   const saved=JSON.parse(fs.readFileSync(config,'utf8'))
   cfg={...defaults,...saved.cfg,hiddenPanelActions:hiddenActions(saved.cfg?.hiddenPanelActions)}
   if(saved.enc)try{secrets=JSON.parse(safeStorage.decryptString(Buffer.from(saved.enc,'base64')))}catch{error(new Error('Не удалось прочитать сохранённые ключи. Введите их заново.'))}
  }
  if(cfg.launch)try{syncLoginItem(true)}catch(e){console.warn('Cannot register Piklo at login',e.message)}
  session.defaultSession.setDisplayMediaRequestHandler(async(req,callback)=>{
   const v=[...views.values()].find(v=>v.type==='record'&&v.win.webContents.mainFrame===req.frame)
   if(!v)return callback({})
   try{callback({video:await source(v.display,false),...(req.audioRequested?{audio:'loopback'}:{})})}catch{callback({})}
  })
  session.defaultSession.setPermissionCheckHandler((wc,perm)=>['media','display-capture'].includes(perm)&&views.get(wc?.id)?.type==='record')
  session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(['media','display-capture'].includes(perm)&&views.get(wc?.id)?.type==='record'))
  Menu.setApplicationMenu(null)
  tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'assets/icon_32.png')))
  tray.setToolTip('Piklo • Режимы захвата')
  tray.on('click',openPanel)
  for(const event of ['display-added','display-removed','display-metrics-changed'])screen.on(event,invalidateOverlay)
  tray.on('balloon-click',offerUpdate)
  setTimeout(()=>checkRelease(),12000).unref()
  setInterval(()=>checkRelease(),6*60*60*1000).unref()
  await bind();prepare(monitor())
  if(!process.argv.includes(trayArg))openPanel()
  await prune()
  await showUpdateSuccess()
 }).catch(error)
}
