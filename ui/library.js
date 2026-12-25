const acts={copy:['copy','Копировать'],save:['download','Сохранить'],edit:['pencil','Изменить'],pin:['pin','Закрепить'],ocr:['scan-text','Текст'],translate:['languages','Перевести'],show:['folder-open','В папке'],share:['cloud-upload','В R2'],delete:['trash-2','В корзину']}
const movie=id=>/\.(mp4|webm)$/.test(id)
function media({id,src}){
 return movie(id)?'<video class="preview" muted preload="metadata" src="'+esc(src)+'"></video>':'<img loading="lazy" class="preview" src="'+esc(src)+'">'
}
function actions(id,keys,labels=false){
 return keys.filter(k=>id.endsWith('.png')||!['pin','ocr','translate'].includes(k)).map(k=>btn(k,...acts[k],labels?acts[k][1]:'')).join('')
}
function attachDrag(el,id){el.draggable=true;el.ondragstart=e=>{e.preventDefault();window.capso.drag(id)}}
async function doAction(id,op){
 if(op==='delete'&&!confirm('Переместить этот файл в корзину?'))return false
 const result=await call('action',{id,op})
 if(op==='share'&&result)toast('Ссылка скопирована')
 if(op==='copy')toast('Скопировано',1200)
 return result
}
function quick(){
 main.innerHTML='<div class="float"><div class="row"><div class="fill">'+media(data)+'</div><div class="stack">'+actions(data.id,['copy','save','edit','pin'],true)+'</div></div><div class="row drag">'+ico('grip-vertical')+'<span class="fill"></span>'+actions(data.id,['ocr','translate','share','show'])+btn('close','x','Закрыть')+'</div></div>'
 icons();attachDrag($('.preview'),data.id)
 let timeout
 function expire(){if(cfg.seconds)timeout=setTimeout(()=>call('close'),cfg.seconds*1000)}
 expire();main.onmouseenter=()=>clearTimeout(timeout);main.onmouseleave=expire
 $('.preview').ondblclick=()=>doAction(data.id,'edit')
 listen(main,async id=>{if(acts[id]){clearTimeout(timeout);const result=await doAction(data.id,id);if(result!==false&&id!=='share')await call('close')}})
}
function pin(){
 main.innerHTML=media(data)+'<div class="bar">'+btn('ignore','lock','Пропускать щелчки. Вернуть управление можно из трея.')+btn('copy','copy','Копировать')+btn('close','x','Открепить')+'</div>'
 icons()
 listen(main,id=>id==='copy'?doAction(data.id,id):id==='ignore'?call('ignore'):null)
}
async function windowsList(){
 main.innerHTML=head('Снимок окна')+'<div class="grid"><div class="empty">Список окон…</div></div>'
 const items=await call('windows')
 $('.grid').innerHTML=items.map((s,i)=>'<button data-id="'+i+'" class="tile"><img src="'+esc(s.img)+'"><span>'+esc(s.name)+'</span></button>').join('')||'<div class="empty">Доступных окон нет</div>'
 icons();listen($('.grid'),i=>call('pick',items[i].id))
}
async function library(){
 main.innerHTML=head('История')+'<div class="row wrap toolbar">'+btn('area','scan','Новый снимок','Снимок','primary')+
 '<select id="filter">'+options([['','Все файлы'],['png','Снимки'],['video','Записи'],['gif','GIF']])+'</select><span class="fill muted" id="total"></span>'+
 '<input hidden type="file" id="files" multiple accept="image/png,image/jpeg,image/webp,application/pdf">'+btn('import','file-plus','Открыть изображения или PDF','Открыть')+btn('pdf','file-output','Выберите снимки по порядку','В PDF')+btn('settings','settings','Настройки')+'</div><div class="grid"></div>'
 const selected=new Set()
 let entries=[],importing=false
 function count(){
  const b=$('[data-id=pdf]');b.disabled=!selected.size;b.lastChild.textContent=selected.size?'В PDF ('+selected.size+')':'В PDF'
 }
 async function refresh(){
  entries=await call('history')
  for(const id of selected)if(!entries.some(item=>item.id===id))selected.delete(id)
  const f=$('#filter').value,list=entries.filter(({id})=>!f||(f==='video'?movie(id):id.endsWith(f)))
  $('#total').textContent='Всего '+list.length
  $('.grid').innerHTML=list.map(item=>{
   const {id,date}=item
   return '<div class="tile '+(selected.has(id)?'selected':'')+'" data-key="'+id+'">'+media(item)+'<div class="row">'+(id.endsWith('.png')?'<input type="checkbox" title="Добавить в PDF" '+(selected.has(id)?'checked':'')+'>':'')+'<small class="fill">'+new Date(date).toLocaleString('ru-RU')+'</small><small>'+id.split('.')[1].toUpperCase()+'</small></div><div class="row wrap">'+actions(id,Object.keys(acts))+'</div></div>'
  }).join('')||'<div class="empty">Здесь появятся снимки и записи.</div>'
  icons();count()
  for(const el of all('.tile')){
   const id=el.dataset.key,img=el.querySelector('.preview'),checkbox=el.querySelector('input')
   attachDrag(img,id);img.onclick=()=>doAction(id,'edit')
   if(checkbox)checkbox.onchange=()=>{checkbox.checked?selected.add(id):selected.delete(id);el.classList.toggle('selected',checkbox.checked);count()}
   listen(el,op=>doAction(id,op))
  }
 }
 $('#filter').onchange=refresh
 $('#files').onchange=async e=>{
  importing=true
  try{
   for(const file of e.target.files){
    if(file.type==='application/pdf'){
     const pdf=await import('./vendor/pdf.min.mjs')
     pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',location.href).href
     const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
     for(let i=1;i<=doc.numPages;i++){
      toast('Импорт PDF '+i+' / '+doc.numPages)
      const page=await doc.getPage(i),viewport=page.getViewport({scale:1.75}),canvas=drawCanvas(viewport.width,viewport.height)
      await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
      selected.add(await call('import',png(canvas)))
     }
     await doc.destroy()
    }else{
     const src=URL.createObjectURL(file)
     try{const img=await load(src);await call('import',png(crop(img,{x:0,y:0,w:img.width,h:img.height})))}finally{URL.revokeObjectURL(src)}
    }
   }
  }finally{importing=false;e.target.value='';await refresh()}
 }
 listen($('.toolbar'),async id=>{
  if(id==='import')$('#files').click()
  else if(id==='pdf'){
   if(!window.PDFLib)await script('vendor/pdf-lib.min.js')
   const doc=await PDFLib.PDFDocument.create()
   for(const key of selected){
    const src=entries.find(x=>x.id===key).src,img=await load(src)
    const pageImg=await doc.embedPng(png(crop(img,{x:0,y:0,w:img.width,h:img.height})))
    doc.addPage([img.width,img.height]).drawImage(pageImg,{x:0,y:0,width:img.width,height:img.height})
   }
   await call('pdf',await doc.save())
  }else await call('open',id)
 })
 window.capso.onAction(()=>{if(!importing)refresh()})
 await refresh()
}
const langs=[['RU','Русский'],['EN-US','Английский'],['DE','Немецкий'],['FR','Французский'],['ES','Испанский'],['ZH','Китайский'],['JA','Японский'],['IT','Итальянский'],['PT-BR','Португальский'],['UK','Украинский']]
async function ocr(){
 main.innerHTML=head('Распознавание текста')+'<section class="stack"><div id="ocrimg"><img src="'+esc(data.src)+'"></div><textarea rows="5" placeholder="Распознаю текст…"></textarea><div class="row wrap">'+btn('copy','copy','Копировать','Копировать','primary')+'<select id="target">'+options(langs,cfg.target)+'</select>'+btn('translate','languages','Отправить текст в DeepL','DeepL')+btn('pin','pin','Поверх окон')+btn('settings','settings','Настройки')+'</div><textarea id="result" hidden rows="4"></textarea></section>'
 icons()
 const text=$('textarea'),result=$('#result'),img=$('#ocrimg img')
 let pinned=false
 async function translate(){
  if(!text.value.trim())return
  result.hidden=false;result.value='Перевожу…'
  try{result.value=await call('translate',{text:text.value,target:$('#target').value});result.scrollIntoView()}
  catch(e){result.hidden=true;throw e}
 }
 listen(main,async(id,b)=>{
  if(id==='copy'){await call('text',result.hidden?text.value:result.value);toast('Скопировано')}
  if(id==='translate')await translate()
  if(id==='pin'){pinned=!pinned;b.classList.toggle('on',pinned);await call('top',pinned)}
  if(id==='settings')await call('open','settings')
 })
 await img.decode()
 try{
  const lines=await call('ocr')
  text.value=lines.map(l=>l.text).join('\n')
  for(const l of lines){
   const b=document.createElement('button');b.title=l.text
   Object.assign(b.style,{left:l.x/img.naturalWidth*100+'%',top:l.y/img.naturalHeight*100+'%',width:l.w/img.naturalWidth*100+'%',height:l.h/img.naturalHeight*100+'%'})
   b.onclick=async()=>{await call('text',l.text);toast('Строка скопирована')}
   $('#ocrimg').append(b)
  }
  if(!lines.length)toast('Текст не найден')
  else if(data.translate)await translate()
  else{await call('text',text.value);toast('Текст скопирован')}
 }finally{text.placeholder='Введите текст для перевода'}
}
function qualityOptions(){return options([[0,'Максимум'],[1,'Соцсети'],[2,'Веб']],cfg.quality)}
function settings(){
 const tabs=[['general','settings-2','Основные'],['capture','scan','Снимки'],['navigation','panel-top','Панель захвата'],['record','video','Запись'],['keys','keyboard','Сочетания клавиш'],['ocr','scan-text','Текст и перевод'],['cloud','cloud','Облако'],['about','info','О программе']]
 const state={...cfg,hiddenPanelActions:[...(cfg.hiddenPanelActions||[])],shortcuts:{...cfg.shortcuts}}
 main.innerHTML=head('Настройки')+'<div class="layout"><aside>'+tabs.map(t=>btn(...t,t[2])).join('')+'</aside><section></section></div><div class="toolbar row"><span class="muted fill" id="status"></span>'+btn('apply','check','Сохранить','Сохранить','primary')+'</div>'
 const row=(name,content)=>'<div class="line"><span>'+name+'</span>'+content+'</div>'
 const field=(k,name,t='text',ph='')=>row(name,'<input id="'+k+'" type="'+t+'" '+(t==='checkbox'?(state[k]?'checked':''):'value="'+esc(state[k])+'"')+' placeholder="'+esc(ph)+'">')
 const select=(k,name,opts)=>row(name,'<select id="'+k+'">'+options(opts,state[k])+'</select>')
 function show(id){
  const content={
   general:()=>field('launch','Запускать вместе с Windows','checkbox')+select('days','Хранить историю',[[1,'Сутки'],[7,'Неделю'],[30,'30 дней'],[90,'90 дней'],[0,'Всегда']])+'<p>История хранится на этом компьютере. При сохранении настроек и запуске старые файлы автоматически удаляются из истории. Отдельно сохранённые копии остаются.</p>',
   capture:()=>field('layers','Редактировать слои в истории','checkbox')+'<p>Для новых снимков с разметкой сохраняется исходная область до размытия и пикселизации. В буфер, файл и облако попадает только итоговое изображение.</p>'+field('copy','Копировать снимок в буфер','checkbox')+field('quick','Быстрый просмотр','checkbox')+select('seconds','Скрывать просмотр через',[[5,'5 секунд'],[10,'10 секунд'],[30,'30 секунд'],[0,'Вручную']])+select('delay','Таймер',[[3,'3 секунды'],[5,'5 секунд'],[10,'10 секунд']])+field('autoSave','Сохранять PNG в папку','checkbox')+row('Папка',btn('folder','folder',state.folder||'Выбрать',state.folder||'Выбрать','folder')),
   navigation:()=>'<p>Выберите кнопки для панели запуска и меню захвата. Настройки всегда доступны из меню в трее.</p>'+
    [...modes,...panelLinks].map(([key,icon,label])=>'<label class="line"><span class="row">'+ico(icon)+esc(label)+'</span><input type="checkbox" data-panel-action="'+key+'" '+(state.hiddenPanelActions.includes(key)?'':'checked')+'></label>').join(''),
   record:()=>row('Папка для GIF',btn('gifFolder','folder',state.gifFolder||'Изображения / Piklo',state.gifFolder||'Изображения / Piklo','folder'))+'<p>Кнопка «Сохранить GIF» сразу сохраняет файл. Для обрезки нажмите ножницы вместо остановки.</p>'+field('copyVideo','Копировать файл после экспорта','checkbox')+select('quality','Качество экспорта MP4',[[0,'Максимум · до 3840 px'],[1,'Соцсети · до 1920 px'],[2,'Веб · до 1280 px']])+'<p>Выберите звук и камеру перед началом записи. Перемещайте камеру мышью на миниатюре. Для остановки используйте Ctrl + Alt + F10 или кнопку на панели.</p>',
   keys:()=>'<p class="keyHelp">Нажмите сочетание или вставьте текст через Ctrl+V. Кнопка с клавиатурой включает запись, в том числе для Ctrl+V. Сохраните изменения внизу.</p>'+
    Object.entries(cfg.commands).map(([k,v])=>'<div class="keyRow"><label for="key-'+k+'">'+esc(v)+'</label><div class="row"><input type="text" autocomplete="off" spellcheck="false" id="key-'+k+'" aria-describedby="hint-'+k+'" data-key="'+k+'" value="'+esc(state.shortcuts[k])+'" placeholder="Не назначено">'+btn('listen-'+k,'keyboard','Записать сочетание для «'+v+'»')+btn('clear-'+k,'x','Очистить сочетание для «'+v+'»')+'</div><small id="hint-'+k+'" hidden></small></div>').join(''),
   ocr:()=>select('lang','Язык Windows OCR',[['','Системный'],['ru-RU','Русский'],['en-US','Английский'],['de-DE','Немецкий'],['fr-FR','Французский'],['zh-CN','Китайский']])+select('target','Перевод на',langs)+field('key','Ключ DeepL','password',cfg.hasKey?'Сохранён':'API Key')+'<p>Распознавание работает локально с языковыми пакетами Windows. При переводе текст передаётся DeepL. Ключи защищены хранилищем Windows.</p>',
   cloud:()=>field('account','ID учётной записи')+field('bucket','Имя корзины')+field('access','Access Key ID')+field('secret','Secret Access Key','password',cfg.hasSecret?'Сохранён':'Секретный ключ')+field('publicUrl','Публичный адрес','url','https://…')+'<p>Cloudflare R2 используется только по команде загрузки. Ссылка будет доступна всем, у кого она есть. Удаление из истории не удаляет объект из R2.</p>',
   about:()=>'<div class="brand"><img src="../assets/icon_128.png" width="64" height="64" alt=""><div><b>Piklo</b><small>Версия '+esc(cfg.version||'0.3.0')+' · Windows x64</small></div></div>'+
    '<div>'+field('updateRepo','Репозиторий GitHub','text',cfg.defaultRepo||'владелец/проект')+field('checkUpdates','Проверять обновления каждые 6 часов','checkbox')+'</div>'+
    '<div class="row updateRow">'+btn('checkUpdates','refresh-cw','Проверить обновления','Проверить обновления')+'<small>'+(state.updateRepo||cfg.defaultRepo?'Установка после подтверждения':'Нет источника обновлений')+'</small></div>'+
    '<p>Снимки и запись экрана по мотивам Capso от lzhgus.<br>github.com/lzhgus/Capso · Лицензия MIT</p><small>Electron · Lucide · FFmpeg · PDF.js · pdf-lib</small>'
  }
  if(!content[id])return
  all('aside button').forEach(b=>b.classList.toggle('on',b.dataset.id===id))
  $('section').innerHTML='<h2>'+tabs.find(t=>t[0]===id)[2]+'</h2>'+content[id]();icons()
  for(const input of all('section input,section select')){
   if(input.dataset.key)shortcutInput(input)
   else if(input.dataset.panelAction)input.onchange=()=>{
    const id=input.dataset.panelAction
    state.hiddenPanelActions=state.hiddenPanelActions.filter(key=>key!==id)
    if(!input.checked)state.hiddenPanelActions.push(id)
   }
   else input.oninput=()=>state[input.id]=input.type==='checkbox'?input.checked:typeof cfg[input.id]==='number'?+input.value:input.value
  }
  $('section').scrollTop=0
  if(id==='keys')showErrors()
 }
 let listening=null,remoteErrors={}
 const status=message=>$('#status').textContent=message
 function showErrors(){
  const {errors}=Shortcuts.validate(state.shortcuts,cfg.commands)
  Object.assign(errors,remoteErrors)
  for(const input of all('input[data-key]')){
   const k=input.dataset.key,hint=$('#hint-'+k)
   const issue=errors[k]||((cfg.failed||[]).includes(state.shortcuts[k])?'Это сочетание недоступно в Windows.':'')
   input.setAttribute('aria-invalid',String(!!issue))
   hint.textContent=issue;hint.hidden=!issue
  }
  return errors
 }
 function changed(k,value){
  state.shortcuts[k]=value
  delete remoteErrors[k]
  const errors=showErrors()
  status(Object.keys(errors).length?'Проверьте выделенные сочетания.':'Нажмите «Сохранить», чтобы применить изменения.')
 }
 function shortcutInput(input){
  const k=input.dataset.key,recordButton=$('[data-id="listen-'+k+'"]')
  const done=value=>{
   input.value=value
   changed(k,value)
   input.blur()
  }
  input.onmousedown=e=>{
   if(e.button===0&&document.activeElement!==input){
    e.preventDefault();input.focus();input.select()
   }
  }
  input.onpaste=e=>{
   const text=e.clipboardData?.getData('text/plain')?.trim()
   if(!text)return
   e.preventDefault()
   input.value=text
   changed(k,text)
   input.select()
  }
  input.onfocus=()=>{
   call('shortcutCapture',true)
   input.select()
  }
  input.oninput=()=>changed(k,input.value)
  input.onblur=()=>{
   if(listening===input)listening=null
   recordButton.classList.remove('on')
   const normalized=Shortcuts.parse(input.value)
   if(normalized!==null)input.value=state.shortcuts[k]=normalized
   input.placeholder='Не назначено'
   call('shortcutCapture',false)
   showErrors()
  }
  input.onkeydown=e=>{
   if(e.isComposing)return
   const armed=listening===input
   const plain=!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey
   if(plain&&e.key==='Escape'){
    e.preventDefault();e.stopPropagation()
    input.value=state.shortcuts[k]=cfg.shortcuts[k]||''
    delete remoteErrors[k];input.blur();status('');return
   }
   if(e.key==='Tab'&&(!armed||plain))return
   if(plain&&e.key==='Enter'){e.preventDefault();input.blur();return}
   if(plain&&(e.key==='Delete'||e.key==='Backspace')&&(armed||input.selectionEnd-input.selectionStart===input.value.length)){
    e.preventDefault();done('');return
   }
   if(/^(Control|Alt|AltGraph|Shift|Meta|OS)$/.test(e.key))return
   // Leave native text entry, navigation, select-all, copy and paste intact.
   if(!armed){
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey){
     if(e.code==='KeyA'){e.preventDefault();input.select();return}
     if(/^Key[CVXYZ]$/.test(e.code))return
    }
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!/^(F\d+|PrintScreen|ScrollLock|Insert)$/.test(e.code))return
   }
   e.preventDefault()
   if(e.repeat)return
   const combo=Shortcuts.fromEvent(e)
   if(combo)done(combo)
   else status('Добавьте Ctrl, Alt, Shift или Win либо выберите F-клавишу.')
  }
  // Some Windows keyboards report Print Screen only on release.
  input.onkeyup=e=>{if(e.code==='PrintScreen'||e.key==='PrintScreen'){e.preventDefault();done(Shortcuts.fromEvent(e)||'PrintScreen')}}
 }
 window.addEventListener('blur',()=>{if(document.activeElement?.dataset.key)document.activeElement.blur()})
 status(cfg.failed.length?'Не удалось назначить '+cfg.failed.join(', '):'')
 show('general')
 listen(main,async(id,b)=>{
  if(id.startsWith('listen-')){
   const input=$('#key-'+id.slice(7))
   listening=input;input.focus();input.select();b.classList.add('on')
   status('Нажмите сочетание. Esc отменяет ввод.')
  }else if(id.startsWith('clear-')){
   const k=id.slice(6)
   $('#key-'+k).value='';changed(k,'')
  }else if(id==='gifFolder'){state.gifFolder=await call('folder')||state.gifFolder;show('record')}
  else if(id==='folder'){state.folder=await call('folder')||state.folder;show('capture')}
  else if(id==='checkUpdates'){
   if(state.updateRepo!==cfg.updateRepo)return toast('Сначала сохраните адрес репозитория.')
   b.disabled=true
   try{await call('checkUpdates')}finally{b.disabled=false}
  }else if(id==='apply'){
   if(state.autoSave&&!state.folder)return toast('Выберите папку для сохранения')
   if(cfg.days!==state.days&&state.days&&!confirm('Удалить из истории файлы старше '+state.days+' дней?'))return
   const {shortcuts,errors}=Shortcuts.validate(state.shortcuts,cfg.commands)
   const invalid=issues=>{
    remoteErrors=issues
    show('keys')
    const first=Object.keys(issues)[0]
    $('#key-'+first)?.scrollIntoView({block:'nearest'})
    status('Сочетания не изменены. Проверьте выделенные поля.')
   }
   if(Object.keys(errors).length)return invalid(errors)
   b.disabled=true
   try{
    const result=await call('config',{...state,shortcuts})
    if(result.shortcutErrors)return invalid(result.shortcutErrors)
    cfg=result;state.updateRepo=cfg.updateRepo;state.shortcuts={...cfg.shortcuts};remoteErrors={}
    if($('#updateRepo'))show('about')
    showErrors()
    status(cfg.failed.length?'Недоступны в Windows — '+cfg.failed.join(', '):'Настройки сохранены')
   }finally{b.disabled=false}
  }else if(tabs.some(t=>t[0]===id))show(id)
 })
}
