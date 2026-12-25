async function init(){
 const info=await call('init')
 ;({type,data,cfg,bounds}=info)
 document.body.className=type
 await ({panel,capture:editor,editor,history:library,window:windowsList,settings,quick,pin,ocr,video:videoEditor,record,timer:timed,scroll:scrolling})[type]()
}
init().catch(e=>type==='capture'?call('captureError',e.message):report(e))
