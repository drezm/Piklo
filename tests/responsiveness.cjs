module.exports=async function measure(page){
 const stats=await page.evaluate(async()=>{
  const canvas=document.querySelector('canvas'),rect=canvas.getBoundingClientRect()
  const send=(type,x,y)=>canvas.dispatchEvent(new PointerEvent(type,{clientX:x,clientY:y,pointerId:100,isPrimary:true,buttons:1,bubbles:true}))
  const frame=()=>new Promise(r=>requestAnimationFrame(r))
  // Synthetic pointer events don't create native pointer capture.
  const capture=canvas.setPointerCapture
  canvas.setPointerCapture=()=>{}
  const start=performance.now()
  send('pointerdown',100,95)
  for(let i=0;i<80;i++)send('pointermove',300+i*8,200+i*5)
  send('pointerup',1000,620)
  const select=performance.now()-start
  await frame()
  document.querySelector('[data-id=pen]').click()
  const first=performance.now()
  send('pointerdown',180,305)
  for(let i=0;i<160;i++)send('pointermove',180+i*4,305+60*Math.sin(i/15))
  send('pointerup',820,260)
  const draw=performance.now()-first
  await frame();await frame()
  const total=performance.now()-start
  canvas.setPointerCapture=capture
  return {pixels:canvas.width+'x'+canvas.height,cssWidth:rect.width,select,draw,total}
 })
 console.log('4K synthetic burst, ms',JSON.stringify(stats))
}
