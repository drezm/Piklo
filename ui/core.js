'use strict'
const Core=(()=>{
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
 function box(a,b,w,h,ratio=0){
  let dx=clamp(b.x,0,w)-a.x,dy=clamp(b.y,0,h)-a.y
  if(ratio){
   const width=Math.min(Math.max(Math.abs(dx),Math.abs(dy)*ratio),dx<0?a.x:w-a.x,(dy<0?a.y:h-a.y)*ratio)
   dx=(dx<0?-1:1)*width;dy=(dy<0?-1:1)*width/ratio
  }
  return {x:Math.min(a.x,a.x+dx),y:Math.min(a.y,a.y+dy),w:Math.abs(dx),h:Math.abs(dy)}
 }
 function pixels(r,w,h,W,H){
  const x=clamp(Math.round(r.x*W/w),0,W-1),y=clamp(Math.round(r.y*H/h),0,H-1)
  return {x,y,w:clamp(Math.round((r.x+r.w)*W/w)-x,1,W-x),h:clamp(Math.round((r.y+r.h)*H/h)-y,1,H-y)}
 }
 // Find downward displacement from sparse RGB samples. Reject unrelated pages.
 function shift(a,b,w,h){
  const step=Math.max(1,Math.floor(w/64)),top=Math.floor(h*.06),end=Math.floor(h*.94)
  function score(d,limit){
   let total=0,n=0
   for(let y=top;y<end-d;y+=Math.max(1,Math.floor((end-top-d)/42))){
    for(let x=3;x<w-3;x+=step){
     const i=4*(y*w+x),j=i+4*w*d
     total+=Math.abs(a[j]-b[i])+Math.abs(a[j+1]-b[i+1])+Math.abs(a[j+2]-b[i+2]);n+=3
    }
    if(n>1500&&total/n>limit*4+20)return Infinity
   }
   return total/n
  }
  let best=score(0,Infinity),delta=0
  if(best<1)return 0
  for(let d=1;d<h*.76;d++){
   const error=score(d,best)
   if(error<best){best=error;delta=d;if(error===0)break}
  }
  return best<10&&delta?delta:-1
 }
 return {box,clamp,pixels,shift}
})()
if(typeof module!=='undefined')module.exports=Core
