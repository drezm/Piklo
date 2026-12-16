async function timed(){
 main.innerHTML='<div class="glass"></div>'
 for(let s=cfg.delay;s>0;s--){$('.glass').textContent=s;await wait(1000)}
 const img=await load(await call('shot'))
 await call('finish',{op:'done',src:png(crop(img,data.sel))})
}
async function scrolling(){
 main.innerHTML='<div class="float"><div class="row drag"><b>Прокрутка</b><span id="height" class="fill"></span>'+btn('close','x','Закрыть')+'</div><div class="row"><small class="fill">Прокрутите на ⅓ окна</small>'+btn('auto','repeat','Автоматически добавлять кадры при прокрутке')+btn('add','plus','Добавить фрагмент','Кадр')+btn('finish',null,'Завершить','Готово','primary')+'</div></div>';icons()
 let prev,output,busy=false,auto
 const r=data.sel
 async function add(quiet=false){
  busy=true
  try{
   const next=crop(await load(await call('shot')),r)
   if(!prev){prev=output=next}
   else{
    const read=c=>c.getContext('2d').getImageData(0,0,r.w,r.h).data
    const dy=Core.shift(read(prev),read(next),r.w,r.h)
    if(dy<=0){if(!quiet)toast(dy===0?'Кадр не изменился':'Нет совпадения. Прокрутите немного назад.');return}
    if(output.height+dy>30000||r.w*(output.height+dy)>80000000){toast('Достигнут предел размера снимка');return}
    const result=drawCanvas(r.w,output.height+dy),g=result.getContext('2d')
    const join=Math.floor((r.h-dy)/2)
    g.drawImage(output,0,0);g.drawImage(next,0,join,r.w,r.h-join,0,result.height-r.h+join,r.w,r.h-join)
    output=result;prev=next
   }
   $('#height').textContent=r.w+' × '+output.height
  }finally{busy=false}
 }
 listen(main,async(id,b)=>{
  if(id==='auto'){
   if(auto){clearInterval(auto);auto=null}
   else auto=setInterval(()=>{if(!busy)add(true)},1100)
   b.classList.toggle('on',!!auto)
  }
  if(id==='add'&&!busy)await add()
  if(id==='finish'&&output){clearInterval(auto);while(busy)await wait(30);await call('finish',{op:'done',src:png(output)})}
 })
 await add()
}
async function record(){
 const {sel:r}=data
 main.innerHTML='<div class="float"><div class="row drag"><span class="rec"></span><b>'+r.w+' × '+r.h+'</b><span class="fill"></span><span id="clock">00:00</span>'+btn('exit','x','Закрыть')+'</div>'+
 '<div class="row options">'+btn('mic','mic','Микрофон','Микрофон')+btn('system','volume-2','Системный звук','Звук')+btn('camera','video','Веб-камера','Камера')+'</div>'+
 '<canvas id="live"></canvas><div class="row"><select id="shape">'+options([['circle','Круг'],['square','Квадрат'],['vertical','Портрет'],['wide','Альбом']])+'</select><input id="scale" class="fill" type="range" min="12" max="66" value="28" title="Размер камеры">'+btn('present','maximize','Камера на весь кадр')+btn('cursor','mouse-pointer-2','Подсветка курсора')+'</div>'+
 '<div id="ready" class="row">'+btn('gif','film','Сохранить сразу после остановки','Записать GIF','fill')+btn('mp4','circle','Начать запись','Записать видео','primary fill')+'</div>'+
 '<div id="controls" hidden class="row">'+btn('restart','rotate-ccw','Начать заново')+btn('pause','pause','Пауза','Пауза')+btn('trim','scissors','Открыть в редакторе перед сохранением')+btn('stop','square','Завершить','Завершить','primary fill')+btn('discard','trash-2','Удалить')+'</div></div>'
 icons()
 const live=$('#live'),lg=live.getContext('2d')
 live.width=360;live.height=130
 lg.fillStyle='#a5a9ae';lg.textAlign='center';lg.font='14px Segoe UI,sans-serif'
 lg.fillText(data.stopKey?'Остановить   Ctrl + Alt + F10':'Остановка кнопкой на панели',180,68)
 const opts={mic:false,system:false,camera:false,cursor:false,present:false}
 const tracks=[],pos={x:.94,y:.9}
 let rec,ctx,job,started,pausedAt,raf,format,stream,camera,busy=false,audio,cursor,checking=false
 function clean(){
  cancelAnimationFrame(raf);tracks.splice(0).forEach(t=>t.stop());audio?.close();audio=null;camera=null
 }
 window.addEventListener('beforeunload',clean)
 const keep=s=>{tracks.push(...s.getTracks());return s}
 async function play(s){
  const v=document.createElement('video');v.srcObject=s;v.muted=true;await v.play();return v
 }
 function move(e){const rect=live.getBoundingClientRect();pos.x=clamp((e.clientX-rect.x)/rect.width,0,1);pos.y=clamp((e.clientY-rect.y)/rect.height,0,1)}
 live.onpointerdown=e=>{live.setPointerCapture(e.pointerId);move(e)}
 live.onpointermove=e=>{if(e.buttons)move(e)}
 live.onpointerup=()=>{for(const k of ['x','y'])if(pos[k]<.12||pos[k]>.88)pos[k]=Math.round(pos[k])}
 function pip(g,v,w,h){
  const shape=$('#shape').value,scale=+$('#scale').value/100
  const side=Math.min(w,h)*scale,ww=opts.present?w:side*(shape==='vertical'?.68:1),hh=opts.present?h:side*(shape==='wide'?.6:1)
  const x=opts.present?0:(w-ww)*pos.x,y=opts.present?0:(h-hh)*pos.y
  const k=Math.max(ww/v.videoWidth,hh/v.videoHeight)
  g.save();g.beginPath();g.roundRect(x,y,ww,hh,opts.present?0:shape==='circle'?ww/2:ww*.09);g.clip()
  g.drawImage(v,x+(ww-v.videoWidth*k)/2,y+(hh-v.videoHeight*k)/2,v.videoWidth*k,v.videoHeight*k);g.restore()
 }
 async function begin(kind){
  if(busy||rec?.state==='recording')return
  if(r.w<4||r.h<4)throw Error('Слишком маленькая область')
  busy=true;format=kind;job='stop'
  const sound=kind!=='gif'
  $('[data-id=trim]').hidden=sound
  const finish=$('[data-id=stop]')
  finish.lastChild.textContent=finish.title=finish.ariaLabel=sound?'Завершить':'Сохранить GIF'
  try{
   const display=keep(await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30},audio:opts.system&&sound}))
   const screenVideo=await play(display)
   const sources=[]
   if(sound&&opts.system){
    if(!display.getAudioTracks().length)throw Error('Нет системного звука. Выключите «Звук» или проверьте устройство.')
    sources.push(new MediaStream(display.getAudioTracks()))
   }
   if(sound&&opts.mic)sources.push(keep(await navigator.mediaDevices.getUserMedia({audio:true})))
   if(opts.camera)camera=await play(keep(await navigator.mediaDevices.getUserMedia({video:true})))
   const canvas=drawCanvas(r.w-r.w%2,r.h-r.h%2),w=canvas.width,h=canvas.height
   ctx=canvas.getContext('2d',{alpha:false})
   live.width=360;live.height=Math.min(480,Math.round(360*h/w));live.style.aspectRatio=w+'/'+h
   const attention=new Uint32Array(24);let lastSample=0
   function frame(){
    const sx=screenVideo.videoWidth/data.W,sy=screenVideo.videoHeight/data.H
    ctx.drawImage(screenVideo,r.x*sx,r.y*sy,r.w*sx,r.h*sy,0,0,w,h)
    if(!checking&&rec?.state==='recording'&&performance.now()-lastSample>65){
     checking=true;lastSample=performance.now()
     call('cursor').then(p=>{
      cursor=p
      const u=(p.x*data.W/bounds.width-r.x)/w,v=(p.y*data.H/bounds.height-r.y)/h
      if(u>=0&&u<1&&v>=0&&v<1){
       const i=Math.floor(u*6)+6*Math.floor(v*4)
       attention[i]++
      }
     }).finally(()=>checking=false)
    }
    if(opts.cursor){
     if(cursor){ctx.fillStyle='#ffd22a80';ctx.beginPath();ctx.arc(cursor.x*data.W/bounds.width-r.x,cursor.y*data.H/bounds.height-r.y,24,0,7);ctx.fill()}
    }
    if(camera)pip(ctx,camera,w,h)
    lg.drawImage(canvas,0,0,live.width,live.height)
    if(rec?.state==='recording'){
     const t=Math.floor((performance.now()-started)/1000)
     $('#clock').textContent=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
    }
    raf=requestAnimationFrame(frame)
   }
   frame()
   stream=keep(canvas.captureStream(kind==='gif'?15:30))
   if(sources.length){
    audio=new AudioContext();await audio.resume()
    const mix=audio.createMediaStreamDestination()
    for(const s of sources)audio.createMediaStreamSource(s).connect(mix)
    stream.addTrack(mix.stream.getAudioTracks()[0])
   }
   let writes=Promise.resolve(),writeError,bytes=0
   rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'+(sources.length?',opus':''),videoBitsPerSecond:[16000000,8000000,4000000][cfg.quality]})
   rec.ondataavailable=e=>{
    if(!e.data.size||writeError)return
    writes=writes.then(async()=>{
     const chunk=new Uint8Array(await e.data.arrayBuffer())
     await call('chunk',chunk);bytes+=chunk.length
    }).catch(err=>{writeError=err;stop('stop')})
   }
   rec.onstop=async()=>{
    clean();rec=null
    await writes
    if(writeError){toast('Ошибка записи на диск. '+writeError.message,10000);busy=false;return}
    if(job==='restart'||job==='discard'){
     await call('discard')
     if(job==='discard')return call('close')
     busy=false;await begin(format);return
    }
    if(!bytes){toast('Нет записанных кадров');busy=false;return}
    const quickGif=format==='gif'&&job!=='trim'
    toast(quickGif?'Сохраняю GIF…':'Открываю редактор…',60000)
    for(const b of all('#controls button,[data-id=exit]'))b.disabled=true
    const peak=attention.indexOf(Math.max(...attention))
    const focus=attention[peak]?{x:(peak%6+.5)/6,y:(Math.floor(peak/6)+.5)/4}:null
    try{await call('recording',{format,focus,quickGif})}
    catch(e){$('[data-id=exit]').disabled=false;report(e)}
   }
   display.getVideoTracks()[0].onended=()=>stop('stop')
   for(const b of all('.options button,#ready button'))b.disabled=true
   for(let i=3;i;i--){$('#clock').textContent='0'+i;await wait(1000)}
   started=performance.now();rec.start(1000);$('#ready').hidden=true;$('#controls').hidden=false
  }catch(e){clean();rec=null;for(const b of all('.options button,#ready button'))b.disabled=false;throw e}
  finally{busy=false}
 }
 function stop(which){
  if(busy||!rec||rec.state==='inactive')return
  busy=true;job=which;rec.stop()
 }
 window.capso.onAction(id=>{if(id==='stop')stop('stop')})
 listen(main,async(id,b)=>{
  if(id in opts){opts[id]=!opts[id];b.classList.toggle('on',opts[id])}
  else if(['mp4','gif'].includes(id))await begin(id)
  else if(id==='exit'){if(!rec||rec.state==='inactive')call('close');else stop('stop')}
  else if(id==='trim')stop('trim')
  else if(id==='pause'&&rec){
   if(rec.state==='recording'){rec.pause();pausedAt=performance.now();b.textContent='Далее'}
   else if(rec.state==='paused'){started+=performance.now()-pausedAt;rec.resume();b.textContent='Пауза'}
  }else if(['stop','restart','discard'].includes(id)){
   if(id==='stop'||confirm('Удалить текущую запись?'))stop(id)
  }
 })
}
async function videoEditor(){
 main.innerHTML=head('Редактор записи')+'<div class="bar"><label>С <input type="number" id="start" min="0" step=".1" value="0"></label><label>до <input type="number" id="end" min="0" step=".1" placeholder="конца"></label>'+btn('in','skip-back','Начало здесь','Начало')+btn('out','skip-forward','Конец здесь','Конец')+(data.focus?btn('suggest','scan-search','Увеличить область, где чаще был курсор'):'')+sep+
 '<label>Масштаб <input id="zoom" type="range" min="1" max="4" value="1" step=".1"></label><label>Поля <input id="padding" type="range" min="0" max="160" value="0"></label><input id="color" type="color" value="#325fa4"></div>'+
 '<div class="stage"><div id="frame"><div id="viewport"><video controls></video></div></div></div>'+
 '<footer><small class="fill">Щёлкните по видео, чтобы задать центр увеличения.</small><select id="quality">'+qualityOptions()+'</select><select id="format">'+options([['mp4','MP4'],['gif','GIF']],data.format)+'</select>'+btn('export','download','Экспортировать','Экспорт','primary')+'</footer>'
 icons()
 const v=$('video');v.src=data.src
 let x=.5,y=.5
 const preview=()=>{
  if(!v.videoWidth)return
  const zoom=+$('#zoom').value,margin=+$('#padding').value,area=$('.stage')
  const k=Math.min(area.clientWidth*.94/(v.videoWidth/zoom+2*margin),area.clientHeight*.94/(v.videoHeight/zoom+2*margin))
  const pad=margin*k
  v.style.width=v.videoWidth/zoom*k+'px';v.style.height=v.videoHeight/zoom*k+'px'
  $('#frame').style.background=$('#color').value
  $('#frame').style.padding=pad+'px'
  v.style.transformOrigin=x*100+'% '+y*100+'%';v.style.transform='scale('+$('#zoom').value+')'
 }
 new ResizeObserver(preview).observe($('.stage'))
 v.onloadedmetadata=()=>{
  preview()
  if(!Number.isFinite(v.duration)){v.currentTime=1e9;v.addEventListener('seeked',()=>v.currentTime=0,{once:true})}
 }
 v.ontimeupdate=()=>{if(+$('#end').value>0&&v.currentTime>=+$('#end').value&&!v.paused){v.pause();v.currentTime=+$('#start').value}}
 v.onclick=e=>{x=clamp(e.offsetX/v.clientWidth,0,1);y=clamp(e.offsetY/v.clientHeight,0,1);preview()}
 for(const el of all('#zoom,#color,#padding'))el.oninput=preview
 listen(main,async(id,b)=>{
  if(id==='suggest'){x=data.focus.x;y=data.focus.y;$('#zoom').value=1.6;preview()}
  if(id==='in'||id==='out')$(id==='in'?'#start':'#end').value=v.currentTime.toFixed(2)
  if(id==='export'){
   const start=+$('#start').value,end=+$('#end').value
   if((end&&end<=start)||start>=v.duration||start<0)return toast('Проверьте начало и конец отрезка.')
   b.disabled=true;b.textContent='Экспорт…';v.pause()
   try{
    const file=await call('encode',{start,end,format:$('#format').value,quality:+$('#quality').value,zoom:+$('#zoom').value,padding:+$('#padding').value,color:$('#color').value,x,y})
    toast('Готово. Запись добавлена в историю.')
    await call('action',{id:file,op:'save'})
   }finally{b.disabled=false;b.textContent='Экспорт'}
  }
 })
}
