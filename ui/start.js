function launcher(){
 main.innerHTML='<header><img src="../assets/icon_32.png" alt="">Piklo<span class="fill"></span>'+btn('close','x','Закрыть')+'</header>'+
 '<div class="row launcher-actions">'+btn('area','scan','Сделать скриншот','Скриншот')+btn('record','film','Выделить область для GIF','Записать GIF')+'</div>'
 icons()
 listen($('.launcher-actions'),id=>call('chooseCapture',id))
}
async function init(){
 const info=await call('init')
 ;({type,data,cfg,bounds}=info)
 document.body.className=type
 await ({launcher,capture:editor,editor,history:library,window:windowsList,settings,quick,pin,ocr,video:videoEditor,record,timer:timed,scroll:scrolling})[type]()
}
init().catch(e=>type==='capture'?call('captureError',e.message):report(e))
