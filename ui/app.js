'use strict'
const $=q=>document.querySelector(q),all=q=>[...document.querySelectorAll(q)],main=$('main')
const {clamp,box,pixels}=Core,call=window.capso.call,wait=ms=>new Promise(r=>setTimeout(r,ms))
let type,data,cfg,bounds,toastId
function toast(message,ms=3800){
 const t=$('#toast');t.textContent=message;t.hidden=false;clearTimeout(toastId);toastId=setTimeout(()=>t.hidden=true,ms)
}
function report(err){toast((err?.message||String(err)).replace(/^Error invoking remote method .*?Error: /,''),6500)}
window.addEventListener('unhandledrejection',e=>report(e.reason))
window.addEventListener('error',e=>report(e.error||e.message))
function esc(s){return String(s??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[c]))}
const annotationIcons={
 'number-circle':'<circle cx="12" cy="12" r="9"/><path d="m10 10 2-2v8m-2 0h4"/>',
 'pixel-mosaic':'<rect x="3" y="3" width="18" height="18" rx="2"/><path fill="currentColor" stroke="none" d="M5 5h6v6H5zm9 0h3v3h-3zm2 5h3v3h-3zM5 14h3v3H5zm5-1h4v4h-4zm5 3h4v3h-4z"/>'
}
const ico=name=>annotationIcons[name]
 ?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+annotationIcons[name]+'</svg>'
 :'<i data-lucide="'+name+'"></i>'
function btn(id,icon,title,label='',cls=''){
 return '<button data-id="'+id+'" class="'+(label?'':'icon ')+cls+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+(icon?ico(icon):'')+esc(label)+'</button>'
}
function icons(){lucide.createIcons()}
function listen(el,fn){el.addEventListener('click',async e=>{const b=e.target.closest('button[data-id]');if(b)await fn(b.dataset.id,b,e)})}
function head(title){return '<header><img src="../assets/icon_32.png">'+esc(title)+'<div class="fill"></div>'+btn('min','minus','Свернуть')+btn('maximize','square','Развернуть')+btn('close','x','Закрыть')+'</header>'}
function drawCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
async function load(src){const img=new Image();img.src=src;await img.decode();return img}
function crop(img,r){
 const c=drawCanvas(r.w,r.h);c.getContext('2d').drawImage(img,r.x,r.y,r.w,r.h,0,0,r.w,r.h);return c
}
function png(c){const src=c.toDataURL();if(src==='data:,')throw Error('Изображение слишком большое');return src}
function options(list,selected){return list.map(([k,label])=>'<option value="'+esc(k)+'" '+(String(k)===String(selected)?'selected':'')+'>'+esc(label)+'</option>').join('')}
function script(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s)})}
listen(document,id=>{if(['close','min','maximize'].includes(id))return call(id)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&type!=='record')call('close')})
