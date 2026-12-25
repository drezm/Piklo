const tools=[
 ['move','mouse-pointer-2','Перемещение (V)'],['arrow','arrow-up-right','Стрелка (A)'],['rect','square','Прямоугольник (R)'],
 ['ellipse','circle','Эллипс (O)'],['text','type','Текст (T)'],['pen','pencil','Карандаш (P)'],
 ['pixel','pixel-mosaic','Пикселизация (B)'],['blur','droplets','Размытие'],['count','number-circle','Нумерация (N)'],
 ['mark','highlighter','Маркер (H)'],['lens','zoom-in','Лупа (L) · щёлкните или потяните от центра'],['crop','crop','Обрезать']
]
const modes=[['area','scan','Область'],['full','monitor','Весь экран'],['window','app-window','Окно'],['scroll','arrow-down-to-line','Прокрутка'],['timer','timer','Таймер'],['ocr','scan-text','Текст'],['record','video','Запись']]
const panelLinks=[['history','history','История'],['settings','settings','Настройки']]
const colors=['#ff5147','#ffab16','#ffdc25','#3ad17b','#169bff','#c270ed','#ffffff','#101114']
const sep='<span class="sep"></span>'
function annotate(c,m,source=c){
 const g=c.getContext('2d'),{a,b,size:s,color,t}=m,r={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}
 g.save();g.strokeStyle=g.fillStyle=color;g.lineWidth=s;g.lineJoin=g.lineCap='round'
 g.beginPath()
 if(t==='arrow'){
  const ang=Math.atan2(b.y-a.y,b.x-a.x),l=Math.min(Math.hypot(b.x-a.x,b.y-a.y)*.55,s*5+5)
  g.moveTo(a.x,a.y);g.lineTo(b.x,b.y)
  for(const d of [-.5,.5]){g.moveTo(b.x,b.y);g.lineTo(b.x-l*Math.cos(ang+d),b.y-l*Math.sin(ang+d))}
  g.stroke()
 }else if(t==='rect'||t==='crop'){
  if(t==='crop'){g.setLineDash([6,4]);g.strokeStyle='white';g.lineWidth=2}
  g.strokeRect(r.x,r.y,r.w,r.h)
 }else if(t==='ellipse'){
  g.ellipse(r.x+r.w/2,r.y+r.h/2,r.w/2,r.h/2,0,0,Math.PI*2);g.stroke()
 }else if(t==='lens'){
  const radius=r.w/2,x=r.x+radius,y=r.y+radius,half=radius/m.zoom
  g.arc(x,y,radius,0,Math.PI*2)
  g.save();g.clip()
  // Sample the composed layers below this lens, including any redactions.
  g.drawImage(source,x-half,y-half,2*half,2*half,r.x,r.y,r.w,r.h)
  g.restore()
  g.stroke()
 }else if(t==='text'){
  g.font=Objects.font(m);g.textBaseline='top';g.shadowBlur=3;g.shadowColor='#0009';g.fillText(m.text||'',a.x,a.y)
 }else if(t==='count'){
  const radius=s*2+9;g.arc(a.x,a.y,radius,0,Math.PI*2);g.fill();g.fillStyle=['#ffffff','#ffdc25','#ffab16'].includes(color)?'#111':'white'
  g.font='bold '+radius+'px Segoe UI, sans-serif';g.textBaseline='middle';g.textAlign='center';g.fillText(m.number,a.x,a.y,radius*1.72)
 }else if(t==='pen'||t==='mark'){
  if(t==='mark'){g.globalAlpha=.4;g.lineWidth=s*4+7;g.strokeStyle=color}
  g.moveTo(a.x,a.y);for(const pt of m.points)g.lineTo(pt.x,pt.y);g.lineTo(b.x,b.y);g.stroke()
 }else if(r.w>=1&&r.h>=1){
  const small=drawCanvas(Math.max(1,Math.floor(r.w/(s+6))),Math.max(1,Math.floor(r.h/(s+6))))
  small.getContext('2d').drawImage(source,r.x,r.y,r.w,r.h,0,0,small.width,small.height)
  g.imageSmoothingEnabled=t==='blur'
  if(t==='blur'){g.beginPath();g.rect(r.x,r.y,r.w,r.h);g.clip();g.filter='blur('+s+'px)'}
  g.drawImage(small,r.x,r.y,r.w,r.h)
 }
 g.restore()
}
function beauty(c,pad,radius,color,shadow){
 if(!pad&&!radius)return c
 const out=drawCanvas(c.width+pad*2,c.height+pad*2),g=out.getContext('2d')
 if(color){g.fillStyle=color;g.fillRect(0,0,out.width,out.height)}
 g.beginPath();g.roundRect(pad,pad,c.width,c.height,radius)
 if(shadow&&pad){g.shadowColor='#0007';g.shadowOffsetY=pad*.16;g.shadowBlur=pad*.55;g.fillStyle='#111';g.fill();g.shadowColor='transparent'}
 g.clip();g.drawImage(c,pad,pad);return out
}
const island=markup=>'<div class="island">'+markup+'</div>'
const toolbarGrip='<span class="grip" title="Перетащите панель">'+ico('grip-vertical')+'</span>'
function captureBar(panel=false){
 const visible=items=>items.filter(([id])=>!cfg.hiddenPanelActions?.includes(id))
 const buttons=visible(modes).map(([id,icon,label])=>btn(id,icon,label,id==='area'?label:'')).join('')
 const links=visible(panelLinks).map(item=>btn(...item)).join('')
 const ratio=panel?'':'<select id="ratio" title="Пропорции">'+options([['0','Свободно'],[1,'1 ∶ 1'],[4/3,'4 ∶ 3'],[16/9,'16 ∶ 9'],[-1,'1920 × 1080'],[-2,'Свой размер']],'0')+'</select>'
 return '<div class="bar modes">'+island(toolbarGrip+buttons)+
  island(ratio+links+(panel?btn('close','x','Закрыть панель'):btn('cancelCapture','x','Отменить захват')))+'</div>'
}
function panel(){
 function render(){
  main.innerHTML=captureBar(true)
  icons()
 }
 render()
 window.capso.onAction(({hiddenPanelActions})=>{
  if(!Array.isArray(hiddenPanelActions))return
  cfg.hiddenPanelActions=hiddenPanelActions
  render()
 })
 listen(main,id=>{if(id!=='close')return call('open',id)})
}
function editorUI(cap){
 const group=island
 const grip=cap?toolbarGrip:''
 const modeBar=cap?captureBar():''
 const palette='<div class="row palette">'+colors.map((c,i)=>'<button data-id="c'+i+'" title="'+c+'" class="swatch" style="background:'+c+'"></button>').join('')+'</div>'
 const lens='<select id="lensZoom" title="Увеличение лупы" aria-label="Увеличение лупы" hidden>'+options([1.5,2,3,4,6,8].map(z=>[z,z+'×']),2)+'</select>'
 const style='<div class="island props">'+lens+'<button data-id="palette" title="Цвет" aria-label="Цвет" id="colorDot"><span></span></button><input id="size" type="range" min="1" max="24" value="4" title="Толщина или размер"><span id="editing" class="row">'+btn('rename','text-cursor-input','Изменить подпись или номер')+btn('remove','trash-2','Удалить (Delete)')+'</span></div>'
 const extra=btn('duplicate','copy-plus','Создать копию (Ctrl+D)','Копия')+btn('raise','bring-to-front','На передний план','Вперёд')+btn('lower','send-to-back','На задний план','Назад')
 const menu='<div id="morePanel" class="island popup" hidden><div id="order">'+extra+'</div>'+btn('pin','pin','Закрепить','Закрепить')+btn('ocrAction','scan-text','Распознать текст','Распознать текст')+btn('translate','languages','Перевести через DeepL','Перевести')+'</div>'
 const bar='<div id="tools" class="bar">'+group(grip+(cap?btn('expand','panel-top','Режимы захвата')+sep:'')+tools.map(t=>btn(...t)).join(''))+style+
 group(btn('undo','undo-2','Отменить (Ctrl+Z)')+btn('redo','redo-2','Повторить (Ctrl+Y)')+(cap?btn('edit','sparkles','Оформить в редакторе'):'')+btn('more','ellipsis','Ещё'))+
 group(btn('copy','copy','Копировать (Ctrl+C)')+btn('save','download','Сохранить (Ctrl+S)')+btn('done','check','Готово (Enter)','Готово','primary')+(cap?btn('cancelCapture','x','Отменить захват'):''))+'</div>'
 const panels=menu+'<div class="island popup" id="colorPanel" hidden>'+palette+'<input id="customColor" type="color" title="Другой цвет"></div>'
 const outline='<div id="outline" hidden><span></span>'+'<i></i>'.repeat(8)+'</div><div id="object" hidden>'+'<i></i>'.repeat(4)+'</div>'
 const sheet='<canvas id="screen"></canvas><canvas id="sketch"></canvas>'
 main.innerHTML=(cap?sheet+'<div id="hud">'+modeBar+bar+'</div>':
 head('Разметка')+bar+'<div class="stage">'+sheet+'</div><footer><label><input id="transparent" type="checkbox" checked>Прозрачный фон</label><input id="bg" type="color" value="#5679ce" title="Цвет фона"><label>Поля <input id="padding" type="range" min="0" max="180" value="0"></label><label>Скругление <input id="radius" type="range" min="0" max="90" value="0"></label><label><input id="shadow" type="checkbox" checked>Тень</label></footer>')+outline+panels
 icons()
}
async function captureImage(){
 if(data.project?.base){
  const uri=URL.createObjectURL(new Blob([data.project.base],{type:'image/png'}))
  try{return await load(uri)}finally{URL.revokeObjectURL(uri);delete data.project.base}
 }
 if(!data.bitmap)return load(data.src)
 const {width,height,bytes}=data.bitmap
 const c=drawCanvas(width,height)
 // NativeImage on Windows uses BGRA. Swap channels in place, one pixel per iteration.
 const values=new Uint32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
 for(let i=0;i<values.length;i++){
  const n=values[i]
  values[i]=0xff000000|(n&0xff00)|((n&255)<<16)|((n>>>16)&255)
 }
 c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer,bytes.byteOffset,bytes.byteLength),width,height),0,0)
 delete data.bitmap
 return c
}
const encodePNG=c=>new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob.arrayBuffer().then(a=>new Uint8Array(a))):reject(Error('Не удалось создать PNG')),'image/png'))
async function editor(){
 const cap=type==='capture',img=await captureImage(),W=img.width,H=img.height,full={x:0,y:0,w:W,h:H}
 const {move,resize,hit,handles,inside,distance,label,stroke}=Objects
 const defaults={padding:0,radius:0,bg:'#5679ce',transparent:true,shadow:true}
 let sel=cap&&data.mode!=='full'?null:full,marks=data.project?.marks||[],style={...defaults,...data.project?.style}
 let tool='move',mode=data.mode==='full'?'area':data.mode||'area',selected=-1,drag,pending,color=colors[0],size=4,ratio=0,manual=false,expanded=false,exporting=false
 const past=[],future=[]
 let magnification=2
 editorUI(cap)
 const canvas=$('#screen'),sketch=$('#sketch'),hud=$('#hud'),outline=$('#outline'),object=$('#object')
 const paint=cap?canvas:drawCanvas(W,H),ctx=paint.getContext('2d')
 paint.width=W;paint.height=H
 const selectedMark=()=>marks[selected]
 const state=()=>({sel,marks,style,selected})
 function commit(before){
  if(before.marks===marks&&before.style===style&&before.sel===sel)return
  past.push(before);if(past.length>100)past.shift()
  future.length=0
 }
 function restore(s){
  if(!s)return
  ;({marks,sel,style,selected}=s)
  choose(selected);pending=drag=null;tool='move'
  if(hud)hud.style.visibility=''
  repaint()
 }
 function choose(index){
  selected=index
  const m=selectedMark()
  if(m){color=m.color;size=m.size}
  if(m?.t==='lens')magnification=m.zoom
 }
 function replace(index,m){marks=marks.with(index,m)}
 function change(fn){
  const before=state()
  fn();commit(before);repaint()
 }
 function frameStyle(c){
  return beauty(c,style.padding,style.radius,style.transparent?null:style.bg,style.shadow)
 }
 function rendered(){
  const flat=!sel.x&&!sel.y&&sel.w===W&&sel.h===H?paint:crop(paint,sel)
  return frameStyle(flat)
 }
 function fit(){
  if(!cap){
   const area=$('.stage'),scale=Math.min(1,area.clientWidth*.96/canvas.width,area.clientHeight*.96/canvas.height)
   for(const c of [canvas,sketch]){c.style.width=canvas.width*scale+'px';c.style.height=canvas.height*scale+'px'}
  }
  metrics=canvas.getBoundingClientRect()
  k=canvas.width/metrics.width
  ky=canvas.height/metrics.height
  decorations()
 }
 let metrics,k=1,ky=1,frame=0,last=null
 const display=p=>({x:(p.x+(cap?0:style.padding-sel.x))/k+metrics.left,y:(p.y+(cap?0:style.padding-sel.y))/ky+metrics.top})
 function point(e){
  return {x:Math.round(clamp((e.clientX-metrics.left)*k+(cap?0:sel.x-style.padding),0,W)),y:Math.round(clamp((e.clientY-metrics.top)*ky+(cap?0:sel.y-style.padding),0,H))}
 }
 function outlinePoints(){
  const {x,y,w,h}=sel
  return [{x,y},{x:x+w/2,y},{x:x+w,y},{x:x+w,y:y+h/2},{x:x+w,y:y+h},{x:x+w/2,y:y+h},{x,y:y+h},{x,y:y+h/2}]
 }
 function place(el,r,points){
  const pos=display(r)
  Object.assign(el.style,{left:pos.x+'px',top:pos.y+'px',width:r.w/k+'px',height:r.h/ky+'px'})
  el.querySelectorAll('i').forEach((item,i)=>{
   const pt=points[i]
   item.hidden=!pt
   if(pt){item.style.left=(pt.x-r.x)/k+'px';item.style.top=(pt.y-r.y)/ky+'px'}
  })
 }
 function decorations(){
  if(!metrics)return
  outline.hidden=!cap||!sel
  if(!outline.hidden){
   place(outline,sel,outlinePoints())
   const tag=outline.firstElementChild
   tag.textContent=Math.round(sel.w)+' × '+Math.round(sel.h)
   tag.style.top=sel.y/ky<26?'6px':'-26px'
   tag.style.left=clamp(sel.w/k/2,58-sel.x/k,innerWidth-58-sel.x/k)+'px'
  }
  const m=selectedMark()
  object.hidden=!m||!!drag||!!$('#labelInput')
  if(!object.hidden){
   const r=Objects.bounds(m,ctx)
   object.classList.toggle('lineOnly',m.t==='arrow')
   place(object,r,handles(m,ctx))
  }
 }
 function position(){
  if(!cap)return
  const w=hud.offsetWidth,h=hud.offsetHeight
  const x=sel?(sel.x+sel.w/2)/k:innerWidth/2
  let y=sel?(sel.y+sel.h)/ky+12:innerHeight-h-38
  if(sel&&y+h>innerHeight-8)y=sel.y/ky-h-12
  if(y<8)y=innerHeight-h-14
  hud.style.left=clamp(manual?hud.offsetLeft:x-w/2,8,innerWidth-w-8)+'px'
  hud.style.top=clamp(manual?hud.offsetTop:y,8,innerHeight-h-8)+'px'
 }
 function sync(){
  const m=selectedMark(),mask=m&&['pixel','blur'].includes(m.t)
  if(cap){
   $('#tools').hidden=!sel||expanded
   $('.modes').hidden=!!sel&&!expanded
   $('[data-id=done]').lastChild.textContent=({record:'Записать',timer:'Таймер',scroll:'Начать',ocr:'Распознать',translate:'Перевести'})[mode]||'Готово'
  }else{
   for(const [key,value] of Object.entries(style)){
    const field=$('#'+key)
    if(typeof value==='boolean')field.checked=value
    else field.value=value
   }
   $('#bg').disabled=style.transparent
  }
  $('#editing').hidden=$('#order').hidden=!m
  $('#lensZoom').hidden=(m?.t||tool)!=='lens'
  $('#lensZoom').value=magnification
  $('[data-id=rename]').hidden=!m||!label(m)
  $('#colorDot').hidden=!!mask
  $('#colorDot span').style.background=color
  $('#customColor').value=color
  $('#size').max=m&&label(m)?64:Math.max(24,size)
  $('#size').value=size
  $('#size').title=(mask?'Сила эффекта':m&&label(m)?'Размер':'Толщина')+' · '+size
  all('[data-id]').forEach(b=>b.classList.toggle('on',b.dataset.id===tool||b.dataset.id===mode||b.dataset.id==='c'+colors.indexOf(color)))
  $('[data-id=undo]').disabled=!past.length;$('[data-id=redo]').disabled=!future.length
  position();decorations()
 }
 let painted=null
 function repaint(skip=-1){
  if(skip!==-1||painted!==marks){
   if(skip===-1&&painted&&painted.length+1===marks.length&&painted.every((m,i)=>m===marks[i])){
    annotate(paint,marks.at(-1))
   }else{
    ctx.clearRect(0,0,W,H);ctx.drawImage(img,0,0)
    marks.forEach((m,i)=>{if(i!==skip)annotate(paint,m)})
   }
   painted=skip===-1?marks:null
  }
  if(!cap){
   const out=style.padding||style.radius?rendered():null
   const w=out?.width??sel.w,h=out?.height??sel.h
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   const g=canvas.getContext('2d');g.clearRect(0,0,w,h)
   if(out)g.drawImage(out,0,0)
   else g.drawImage(paint,sel.x,sel.y,w,h,0,0,w,h)
  }
  if(sketch.width!==canvas.width||sketch.height!==canvas.height){sketch.width=canvas.width;sketch.height=canvas.height}
  fit();sync()
 }
 function paintPending(){
  frame=0
  const g=sketch.getContext('2d')
  if(last){g.clearRect(last.x,last.y,last.w,last.h);last=null}
  if(!pending){decorations();return}
  const dx=cap?0:style.padding-sel.x,dy=cap?0:style.padding-sel.y
  const r=Objects.bounds(pending,ctx),margin=24+pending.size*6
  last={x:r.x-margin+dx,y:r.y-margin+dy,w:r.w+margin*2,h:r.h+margin*2}
  g.save();g.translate(dx,dy)
  if(sel){g.beginPath();g.rect(sel.x,sel.y,sel.w,sel.h);g.clip()}
  annotate(sketch,pending,paint);g.restore()
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(paintPending)}
 function clearPreview(){
  cancelAnimationFrame(frame);frame=0;pending=null
  paintPending()
 }
 function closeMenus(){all('.popup').forEach(el=>el.hidden=true)}
 function popup(panel,b){
  const show=panel.hidden
  closeMenus()
  if(!show)return
  panel.hidden=false
  const r=b.getBoundingClientRect(),h=panel.offsetHeight
  panel.style.left=clamp(r.left+r.width/2-panel.offsetWidth/2,6,innerWidth-panel.offsetWidth-6)+'px'
  panel.style.top=(r.bottom+h+10<innerHeight?r.bottom+6:r.top-h-6)+'px'
 }
 function textInput(p,index=-1){
  const old=marks[index],number=old?.t==='count',el=document.createElement('input')
  const pos=display(p)
  el.id='labelInput';el.placeholder=number?'№':'Введите текст'
  el.value=old?(number?old.number:old.text):''
  if(number){el.inputMode='numeric';el.maxLength=4}
  main.append(el)
  const width=number?95:Math.min(innerWidth-16,Math.max(248,(old?Objects.bounds(old,ctx).w:0)/k+32))
  Object.assign(el.style,{width:width+'px',left:clamp(pos.x-5,6,innerWidth-width-6)+'px',top:clamp(pos.y-4,6,innerHeight-80)+'px',color,fontSize:clamp((size*3+12)/k,14,54)+'px'})
  let cancel=false
  el.onblur=()=>{
   const value=el.value.trim()
   el.remove()
   if(cancel||!value||number&&!/^\d+$/.test(value)){decorations();return}
   if(old&&value===String(number?old.number:old.text)){decorations();return}
   change(()=>{
    if(old)replace(index,number?{...old,number:value}:{...old,text:value})
    else marks=[...marks,{t:'text',a:p,b:p,color,size,text:value}]
    choose(old?index:marks.length-1)
   })
  }
  el.onkeydown=e=>{
   e.stopPropagation()
   if(e.isComposing)return
   if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();cancel=e.key==='Escape';el.blur()}
  }
  el.focus();el.select();decorations()
 }
 function at(p){
  for(let i=marks.length-1;i>=0;i--)if(hit(marks[i],p,ctx,5*k))return i
  return -1
 }
 function handleAt(points,p){return points.findIndex(q=>distance(q,p)<=7*k)}
 function target(p){
  const m=selectedMark()
  if(m){
   const i=handleAt(handles(m,ctx),p)
   if(i>=0)return {kind:'scale',i,idx:selected,cursor:m.t==='arrow'?'crosshair':i%2?'nesw-resize':'nwse-resize'}
  }
  if(cap&&sel&&tool==='move'){
   const i=handleAt(outlinePoints(),p)
   if(i>=0)return {kind:'resize',i,cursor:['nwse','ns','nesw','ew'][i%4]+'-resize'}
  }
  if(cap&&!inside(p,sel))return {kind:'select',cursor:'crosshair'}
  if(tool!=='crop'){
   const idx=at(p)
   if(idx>=0)return {kind:'object',idx,cursor:'move'}
  }
  if(tool==='move')return {kind:cap?'move':'none',cursor:cap?'move':'default'}
  return {kind:'mark',cursor:tool==='text'?'text':'crosshair'}
 }
 function begin(e){
  if(e.button!==0||drag||exporting)return
  $('#labelInput')?.blur();closeMenus()
  const a=point(e),info=e.shiftKey&&tool!=='move'&&inside(a,sel)?{kind:'mark'}:target(a),{kind,idx}=info
  const before=state()
  if(kind==='select'){
   sel=null;choose(-1);tool='move';expanded=false;manual=false
  }else if(kind==='scale'||kind==='object'){
   choose(idx)
   if(e.detail>=2&&label(marks[idx])){e.preventDefault();textInput(marks[idx].a,idx);return}
  }else if(kind==='mark'){
   choose(-1)
   if(tool==='text'){e.preventDefault();textInput(a);return}
   pending={a,b:a,t:tool,size,color}
   if(tool==='lens')pending.zoom=magnification
   if(stroke(pending))pending.points=[a]
   if(tool==='count')pending.number=1+marks.reduce((v,m)=>m.t==='count'?Math.max(v,+m.number):v,0)
  }else{
   choose(-1)
   if(kind==='none'){sync();return}
  }
  drag={...info,a,before,old:marks[idx],changed:false}
  canvas.setPointerCapture(e.pointerId)
  if(hud)hud.style.visibility='hidden'
  object.hidden=true
 }
 function update(e){
  const p=point(e)
  if(!drag){canvas.style.cursor=target(p).cursor;return}
  const {a,kind,before,old,i,idx}=drag,r=before.sel
  if(kind==='select')sel=box(a,p,W,H,e.shiftKey?1:ratio)
  else if(kind==='object'||kind==='scale'){
   if(!drag.changed&&distance(a,p)<2*k)return
   if(!drag.changed)repaint(idx)
   drag.changed=true
   pending=kind==='object'?move(old,p.x-a.x,p.y-a.y):resize(old,i,p,ctx)
  }else if(kind==='move'){
   if(a.x!==p.x||a.y!==p.y)sel={...r,x:clamp(r.x+p.x-a.x,0,W-r.w),y:clamp(r.y+p.y-a.y,0,H-r.h)}
  }else if(kind==='resize'){
   const x=[0,6,7].includes(i)?r.x+r.w:r.x,y=[0,1,2].includes(i)?r.y+r.h:r.y
   const end={x:[1,5].includes(i)?r.x+r.w:p.x,y:[3,7].includes(i)?r.y+r.h:p.y}
   sel=box({x,y},end,W,H,ratio)
  }else if(kind==='mark'){
   p.x=clamp(p.x,sel.x,sel.x+sel.w);p.y=clamp(p.y,sel.y,sel.y+sel.h)
   if(tool==='lens'){
    const reach=distance(a,p)
    const rad=Math.min(Math.max(5,reach<3*k?70*k:reach),sel.w/2,sel.h/2)
    const x=clamp(a.x,sel.x+rad,sel.x+sel.w-rad),y=clamp(a.y,sel.y+rad,sel.y+sel.h-rad)
    pending.a={x:x-rad,y:y-rad};pending.b={x:x+rad,y:y+rad}
   }else pending.b=p
   if(stroke(pending)&&distance(p,pending.points.at(-1))>=1)pending.points.push(p)
  }
  schedule()
 }
 function end(e){
  if(!drag)return
  update(e)
  const {kind,before,idx}=drag
  if(kind==='mark'){
   if(tool==='crop'){
    const r=box(pending.a,pending.b,W,H)
    if(r.w>=4&&r.h>=4)sel=r
    tool='move'
   }else if(tool==='count'||distance(pending.a,pending.b)>=1||pending.points?.length>1){
    marks=[...marks,pending];choose(marks.length-1)
   }
  }else if((kind==='object'||kind==='scale')&&pending){
   replace(idx,pending);choose(idx)
  }
  drag=null
  if(sel!==before.sel&&sel)sel=sel.w<3||sel.h<3?before.sel:pixels(sel,W,H,W,H)
  if(hud)hud.style.visibility=''
  clearPreview()
  if(before.sel||before.marks!==marks)commit(before)
  if(cap&&before.marks===marks)sync()
  else repaint()
 }
 canvas.onpointerdown=begin;canvas.onpointermove=update;canvas.onpointerup=end
 canvas.onpointercancel=()=>{if(drag){clearPreview();restore(drag.before)}}
 canvas.ondblclick=e=>{
  const idx=at(point(e))
  if(idx>=0&&label(marks[idx])&&!$('#labelInput')){choose(idx);textInput(marks[idx].a,idx)}
  else if(idx===-1&&cap&&tool==='move'&&sel)command('done')
 }
 canvas.oncontextmenu=e=>{
  e.preventDefault()
  const idx=at(point(e))
  if(idx>=0){choose(idx);tool='move';sync();popup($('#morePanel'),{getBoundingClientRect:()=>({left:e.clientX,top:e.clientY,bottom:e.clientY,width:0})})}
 }
 function center(w,h){
  const before=state()
  sel=pixels({x:(W-w)/2,y:(H-h)/2,w,h},W,H,W,H)
  if(before.sel)commit(before)
  expanded=false;manual=false;sync()
 }
 function preset(){
  const value=+$('#ratio').value
  ratio=Math.max(0,value)
  $('#customSize')?.remove()
  if(value===-2){
   const form=document.createElement('form');form.className='island';form.id='customSize'
   form.innerHTML='<input aria-label="Ширина" type="number" min="4" max="'+W+'" value="'+Math.min(W,800)+'"> × <input aria-label="Высота" type="number" min="4" max="'+H+'" value="'+Math.min(H,600)+'"><button class="primary">Применить</button>'
   hud.append(form);position()
   form.onsubmit=e=>{e.preventDefault();const [w,h]=[...form.querySelectorAll('input')].map((e,i)=>clamp(+e.value,4,i?H:W));form.remove();center(w,h)}
  }else if(value===-1)center(Math.min(1920,W),Math.min(1080,H))
  else if(ratio){const w=Math.min(W*.6,H*.6*ratio);center(w,w/ratio)}
 }
 if(cap){
  $('#ratio').onchange=preset
  for(const grip of all('.grip')){
   grip.onpointerdown=e=>{
    manual=true;const x=e.clientX-hud.offsetLeft,y=e.clientY-hud.offsetTop;grip.setPointerCapture(e.pointerId)
    grip.onpointermove=e=>{hud.style.left=clamp(e.clientX-x,0,innerWidth-hud.offsetWidth)+'px';hud.style.top=clamp(e.clientY-y,0,innerHeight-hud.offsetHeight)+'px'}
    grip.onlostpointercapture=()=>grip.onpointermove=null
   }
  }
 }else new ResizeObserver(()=>{fit();closeMenus()}).observe($('.stage'))
 window.addEventListener('resize',()=>{fit();position();closeMenus()})
 function adjust(props){
  if(selectedMark())replace(selected,{...selectedMark(),...props})
  if(props.size)size=props.size
  if(props.color)color=props.color
 }
 function continuous(el,apply){
  let before,request
  el.oninput=()=>{
   before??=state()
   apply(el.type==='checkbox'?el.checked:el.type==='range'?+el.value:el.value)
   if(!request)request=requestAnimationFrame(()=>{request=0;repaint()})
  }
  el.onchange=()=>{
   if(!before)return
   commit(before);before=null
   cancelAnimationFrame(request);request=0;repaint()
  }
 }
 continuous($('#size'),v=>adjust({size:v}))
 $('#lensZoom').onchange=e=>{
  magnification=+e.target.value
  if(selectedMark()?.t==='lens')change(()=>adjust({zoom:magnification}))
  e.target.blur()
 }
 continuous($('#customColor'),v=>adjust({color:v}))
 if(!cap)for(const el of all('footer input'))continuous(el,v=>style={...style,[el.id]:v})
 async function finish(id){
  if(exporting)return
  if(!sel)sel=full
  if(id==='done'&&['timer','scroll','record'].includes(mode))return call('mode',{mode,sel,W,H})
  exporting=true
  try{
   const op=id==='ocrAction'?'ocr':id==='done'&&['ocr','translate'].includes(mode)?mode:id
   const layers=marks.filter(m=>{const r=Objects.bounds(m,ctx);return r.x<=sel.x+sel.w&&r.y<=sel.y+sel.h&&r.x+r.w>=sel.x&&r.y+r.h>=sel.y}).map(m=>move(m,-sel.x,-sel.y))
   const editable=(cfg.layers!==false||op==='edit')&&(layers.length||style.padding||style.radius)
   const [src,base]=await Promise.all([encodePNG(rendered()),editable?encodePNG(crop(img,sel)):null])
   const project=editable?{base,marks:layers,style}:null
   await call('finish',{op,src,project})
  }finally{exporting=false}
 }
 async function command(id,b){
  if(exporting||drag)return
  if(id==='more'||id==='palette')return popup($(id==='more'?'#morePanel':'#colorPanel'),b)
  closeMenus()
  if(tools.some(t=>t[0]===id)){
   tool=id;choose(-1)
  }else if(/^c\d$/.test(id))return change(()=>adjust({color:colors[+id[1]]}))
  else if(id==='expand'){expanded=true;manual=false}
  else if(id==='cancelCapture')return call('close')
  else if(['history','settings','window'].includes(id))return call('open',id)
  else if(id==='undo'||id==='redo'){
   const [from,to]=id==='undo'?[past,future]:[future,past]
   if(from.length){to.push(state());restore(from.pop())}
   return
  }else if(modes.some(t=>t[0]===id)){
   if(id==='full'){mode='area';center(W,H)}
   else mode=id
   expanded=false
  }else if(['done','save','copy','edit','pin','ocrAction','translate'].includes(id))return finish(id)
  else if(selectedMark()){
   const m=selectedMark()
   if(id==='rename'&&label(m))return textInput(m.a,selected)
   if(id==='remove')return change(()=>{marks=marks.filter((_,i)=>i!==selected);choose(-1)})
   if(id==='duplicate')return change(()=>{marks=[...marks,move(m,14*k,14*k)];choose(marks.length-1)})
   if(id==='raise'||id==='lower')return change(()=>{
    const others=marks.filter((_,i)=>i!==selected)
    marks=id==='raise'?[...others,m]:[m,...others];choose(id==='raise'?marks.length-1:0)
   })
  }
  sync()
 }
 listen(main,command)
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.popup,#colorDot,[data-id=more]'))closeMenus()})
 document.addEventListener('keydown',e=>{
  if(e.target.matches('input:not([type=range])'))return
  const k=e.code.replace('Key','')
  if(k==='Escape'){
   if(drag)canvas.onpointercancel()
   else if($('.popup:not([hidden])'))closeMenus()
   else if(expanded)expanded=false
   else if(selectedMark()){choose(-1);tool='move'}
   else return
   e.preventDefault();e.stopImmediatePropagation();sync();return
  }
  if(drag||exporting)return
  if(e.ctrlKey||e.metaKey){
   const id={C:'copy',S:'save',Z:e.shiftKey?'redo':'undo',Y:'redo',A:'full',D:'duplicate'}[k]
   if(id){e.preventDefault();command(id)}
  }else if(k==='Tab'&&marks.length){
   e.preventDefault();tool='move';choose((selected<0?(e.shiftKey?marks.length-1:0):selected+(e.shiftKey?-1:1)+marks.length)%marks.length);sync()
  }else if(k==='Enter'&&!e.target.closest('button,select')){e.preventDefault();command('done')}
  else if(k==='R'&&cap&&!sel){const r=$('#ratio');r.selectedIndex=(r.selectedIndex+1)%5;preset()}
  else if(sel){
   if(['Delete','Backspace','F2'].includes(k)){e.preventDefault();command(k==='F2'?'rename':'remove');return}
   if(selectedMark()&&k.startsWith('Arrow')&&!e.target.matches('input[type=range]')){
    e.preventDefault()
    const n=e.shiftKey?10:1
    change(()=>replace(selected,move(selectedMark(),k==='ArrowLeft'?-n:k==='ArrowRight'?n:0,k==='ArrowUp'?-n:k==='ArrowDown'?n:0)));return
   }
   const t={V:'move',A:'arrow',R:'rect',O:'ellipse',T:'text',P:'pen',B:'pixel',N:'count',H:'mark',L:'lens'}[k]
   if(t)command(t)
  }
 },true)
 repaint()
 if(cap)await call('painted')
}
