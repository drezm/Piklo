// Exercise all renderer surfaces at their actual initial sizes with simulated IPC.
// Check drag, undo/redo, export pixels, mode switches, settings, OCR, PDF, record,
// small selections and cancelled selections. Windows services need separate live QA.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path')
const {PNG}=require('pngjs'),{pathToFileURL}=require('node:url')
const fs=require('node:fs')
const executablePath=process.env.CHROMIUM||path.join(require('node:os').homedir(),'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell')
const browserOptions={executablePath,headless:true,args:['--allow-file-access-from-files']}
async function run(){
 const browser=await chromium.launch(browserOptions)
 try{
 const page=await browser.newPage()
 const dir=path.resolve('.runtime/checks');fs.mkdirSync(dir,{recursive:true})
 page.setDefaultTimeout(4500)
 const errors=[]
 if(!fs.existsSync(path.join(dir,'webtest.webm')))require('node:child_process').execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=800x400:d=3','-c:v','libvpx',path.join(dir,'webtest.webm')])
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',msg=>{if(['warning','error'].includes(msg.type()))console.log(msg.text().slice(0,200))})
 await page.addInitScript(()=>{
  const type=location.hash.slice(1)
  const c=document.createElement('canvas');c.width=location.search.includes('bench')?3840:1280;c.height=c.width===3840?2160:800
  const g=c.getContext('2d'),grad=g.createLinearGradient(0,0,500,700)
  grad.addColorStop(0,'#7292d2');grad.addColorStop(.55,'#1c3465');grad.addColorStop(1,'#64a597')
  g.fillStyle=grad;g.fillRect(0,0,c.width,c.height);g.fillStyle='white';g.font='600 55px sans-serif';g.fillText('Piklo',415,360)
  const src=c.toDataURL(),id='1797257403504-88aabbccdd.png'
  window.calls=[]
  const project=location.search.includes('reopen')?JSON.parse(sessionStorage.getItem('project')):null
  if(project)project.base=new Uint8Array(project.base)
  let bitmap
  if(location.search.includes('raw')){
   const bytes=new Uint8Array(g.getImageData(0,0,c.width,c.height).data)
   for(let i=0;i<bytes.length;i+=4){const red=bytes[i];bytes[i]=bytes[i+2];bytes[i+2]=red}
   bitmap={bytes,width:c.width,height:c.height}
  }
  navigator.mediaDevices.getDisplayMedia=async()=>{
   setInterval(()=>{g.fillStyle='red';g.fillRect(20+Math.random()*180,50,5,12)},50)
   return c.captureStream(15)
  }
  window.capso={onAction(fn){window.receiveAction=fn},drag(){},async call(cmd,p){
   window.calls.push([cmd,p])
   if(cmd==='init')return {type,data:{id,mode:'area',project,bitmap,src:type==='video'?new URL('../.runtime/checks/webtest.webm',location.href).href:src,sel:{x:50,y:50,w:500,h:300},W:1280,H:800},bounds:{width:1280,height:800},cfg:{version:'0.3.0',updateRepo:'',defaultRepo:'',checkUpdates:true,failed:[],commands:{area:'Выделить область',full:'Весь экран',window:'Окно',ocr:'Распознать текст',record:'Записать экран',scroll:'С прокруткой',timer:'Таймер',translate:'Перевести',history:'История',settings:'Настройки'},shortcuts:{area:'Ctrl+Alt+1'},delay:3,days:30,quality:1,lang:'',target:'RU'}}
   if(cmd==='history')return [{id,src,date:1797257403504}]
   if(cmd==='cursor')return {x:70,y:110}
   if(cmd==='import')return id
   if(cmd==='shot')return src
   if(cmd==='ocr')return [{text:'Piklo',x:415,y:300,w:300,h:60}]
   if(cmd==='windows')return [{name:'Test',id, img:src}]
   if(cmd==='config')return p.shortcuts.timer==='Super+S'?{shortcutErrors:{timer:'Super+S недоступно.'}}:p
  }}
 })
 const id=k=>page.locator('[data-id="'+k+'"]').first()
 const click=k=>id(k).click()
 const snap=async name=>{
  await page.screenshot({path:path.join(dir,name+'.png')})
  const bad=await page.evaluate(()=>[...document.querySelectorAll('button,header,.bar,footer,#hud,canvas,.float')].filter(e=>{
   const r=e.getBoundingClientRect();return e.offsetWidth&&(!e.closest('section,aside'))&&(r.right>innerWidth+1||r.bottom>innerHeight+1||r.left< -1||r.top< -1)
  }).map(e=>[e.outerHTML.slice(0,85),e.getBoundingClientRect().toJSON()]))
  if(bad.length)errors.push([name,bad])
  console.log(name,await page.locator('#toast').textContent())
 }
 const open=async(type,w,h,mode='')=>{
  await page.setViewportSize({width:w,height:h})
  await page.goto(pathToFileURL(path.resolve('ui/index.html')).href+'?'+mode+type+Date.now()+'#'+type)
  await page.waitForSelector('main > *',{timeout:4000});await page.waitForTimeout(140);await snap(type)
 }
 const drag=async(x,y,X,Y)=>{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(X,Y,{steps:6});await page.mouse.up()}
 await page.setViewportSize({width:1280,height:720})
 await page.goto(pathToFileURL(path.resolve('ui/index.html')).href+'?bench#capture')
 await page.waitForSelector('#screen')
 await require('./responsiveness.cjs')(page)
 if(process.env.BENCH_ONLY)return
 await open('panel',452,44)
 assert.equal(await page.locator('.modes').isVisible(),true)
 assert.equal(await page.locator('.modes button.on').count(),0)
 await page.evaluate(()=>window.receiveAction({hiddenPanelActions:['window','history']}))
 assert.equal(await id('window').count(),0)
 assert.equal(await id('history').count(),0)
 assert.equal(await id('area').isVisible(),true)
 assert.equal(await id('close').isVisible(),true)
 await page.evaluate(()=>window.receiveAction({hiddenPanelActions:[]}))
 assert.equal(await page.locator('canvas').count(),0)
 assert.equal(await page.locator('.grip').evaluate(el=>getComputedStyle(el).webkitAppRegion),'drag')
 await click('area')
 assert.deepEqual(await page.evaluate(()=>calls.at(-1)),['open','area'])
 await click('close')
 assert.equal(await page.evaluate(()=>calls.at(-1)[0]),'close')
 await open('panel',320,84)
 await open('capture',1280,800)
 await drag(910,565,255,140)
 await page.locator('#tools [data-id=cancelCapture]').click()
 assert.equal(await page.evaluate(()=>calls.at(-1)[0]),'close')
 await open('capture',1280,800)
 await drag(910,565,255,140)
 await click('arrow');await drag(410,240,610,375)
 await click('rect');await drag(360,270,791,412)
 await click('undo');await click('redo');await snap('selection')
 await page.keyboard.press('Control+c')
 await page.waitForFunction(()=>calls.some(c=>c[0]==='finish'))
 const src=await page.evaluate(()=>Array.from(window.calls.find(c=>c[0]==='finish')[1].src))
 const out=PNG.sync.read(Buffer.from(src))
 assert.equal(out.width,655);assert.equal(out.height,425)
 assert.equal(out.data[((270-140)*655+200)*4],255)
 await require('./editing.cjs')({page,open,drag,click,snap,assert})
 await open('capture',920,610);await click('record');await drag(60,45,890,581);await snap('small');await click('done')
 assert.equal(await page.evaluate(()=>calls.at(-1)[1].mode),'record')
 await open('capture',1280,800);await drag(300,100,301,101);assert.equal(await page.locator('#tools').isVisible(),false)
 await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>calls.at(-1)[0]),'close')
 await open('editor',1120,760)
 await click('pen');await drag(230,320,450,322);await click('text');await page.mouse.click(545,355);assert.equal(await page.evaluate(()=>document.activeElement.id),'labelInput');await page.keyboard.type('Test');await page.keyboard.press('Enter');await snap('edited')
 await open('settings',790,600);await require('./shortcut-ui.cjs')({page,click,assert,snap})
 await click('navigation')
 await page.getByRole('checkbox',{name:'Окно',exact:true}).uncheck()
 await click('general')
 await click('navigation')
 assert.equal(await page.getByRole('checkbox',{name:'Окно',exact:true}).isChecked(),false)
 await click('apply')
 await page.waitForFunction(()=>window.calls.some(([cmd,p])=>cmd==='config'&&p.hiddenPanelActions?.includes('window')))
 await snap('navigation')
 for(const k of ['capture','record','keys','ocr','cloud','about'])await click(k)
 await page.locator('.brand img').evaluate(e=>e.decode());await snap('about');await click('checkUpdates')
 assert.equal(await page.evaluate(()=>calls.at(-1)[0]),'checkUpdates')
 await click('apply');await open('history',1060,730)
 await page.locator('input[type=checkbox]').check();await click('pdf');await page.waitForFunction(()=>calls.some(c=>c[0]==='pdf'))
 const pdf=await page.evaluate(()=>Array.from(calls.find(c=>c[0]==='pdf')[1]))
 await page.locator('#files').setInputFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)})
 await page.waitForFunction(()=>calls.some(c=>c[0]==='import'))
 await open('window',860,560);await open('ocr',690,570);await open('quick',410,226);await open('pin',500,240)
 await open('scroll',360,114);await open('timer',170,100);await open('video',1120,760)
 await open('record',420,330);await click('mp4');await page.waitForTimeout(3500);await snap('recording');await click('pause');await click('pause');await click('stop')
 await page.waitForFunction(()=>calls.some(c=>c[0]==='chunk'&&c[1].length>0)&&calls.some(c=>c[0]==='recording'))
 assert.equal(await page.evaluate(()=>calls.find(c=>c[0]==='recording')[1].quickGif),false)
 await open('record',420,330);await click('gif')
 await page.waitForSelector('#controls:not([hidden])',{timeout:7000})
 await page.waitForTimeout(480)
 await snap('quick-gif')
 assert.match(await id('stop').innerText(),/Сохранить GIF/)
 await click('stop')
 await page.waitForFunction(()=>calls.some(c=>c[0]==='recording'&&c[1].quickGif&&c[1].format==='gif'))
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
