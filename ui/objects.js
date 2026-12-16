'use strict'
// Geometry in original image pixels. Keep previous versions immutable for undo.
const Objects=(()=>{
 const {clamp}=Core
 const stroke=m=>m.t==='pen'||m.t==='mark'
 const label=m=>m.t==='text'||m.t==='count'
 const font=m=>'bold '+(m.size*3+12)+'px Segoe UI, sans-serif'
 const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)
 function segment(p,a,b){
  const u=b.x-a.x,v=b.y-a.y
  const t=clamp(((p.x-a.x)*u+(p.y-a.y)*v)/(u*u+v*v||1),0,1)
  return Math.hypot(p.x-a.x-u*t,p.y-a.y-v*t)
 }
 function bounds(m,g){
  const {a,b,size}=m
  if(m.t==='count'){const r=size*2+9;return {x:a.x-r,y:a.y-r,w:r*2,h:r*2}}
  if(m.t==='text'){
   g.font=font(m)
   return {x:a.x,y:a.y,w:Math.ceil(g.measureText(m.text).width),h:size*3+14}
  }
  let x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),right=Math.max(a.x,b.x),bottom=Math.max(a.y,b.y)
  if(stroke(m))for(const p of m.points){
   x=Math.min(x,p.x);y=Math.min(y,p.y);right=Math.max(right,p.x);bottom=Math.max(bottom,p.y)
  }
  return {x,y,w:right-x,h:bottom-y}
 }
 function corners({x,y,w,h}){
  return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
 }
 const handles=(m,g)=>m.t==='arrow'?[m.a,m.b]:corners(bounds(m,g))
 const inside=(p,r,k=0)=>r&&p.x>=r.x-k&&p.x<=r.x+r.w+k&&p.y>=r.y-k&&p.y<=r.y+r.h+k
 function hit(m,p,g,k){
  const tol=k+(m.t==='mark'?m.size*2+3.5:m.size/2)
  if(m.t==='arrow'){
   if(segment(p,m.a,m.b)<tol)return true
   const ang=Math.atan2(m.b.y-m.a.y,m.b.x-m.a.x),l=Math.min(distance(m.a,m.b)*.55,m.size*5+5)
   return [-.5,.5].some(d=>segment(p,m.b,{x:m.b.x-l*Math.cos(ang+d),y:m.b.y-l*Math.sin(ang+d)})<tol)
  }
  if(m.t==='count')return distance(m.a,p)<m.size*2+9+k
  const r=bounds(m,g)
  if(!inside(p,r,tol))return false
  if(m.t==='lens')return distance(p,{x:r.x+r.w/2,y:r.y+r.h/2})<=r.w/2+tol
  if(stroke(m)){
   let prev=m.a
   for(const pt of m.points){if(segment(p,prev,pt)<tol)return true;prev=pt}
   return segment(p,prev,m.b)<tol
  }
  if(m.t==='rect')return !inside(p,r,-tol)
  if(m.t==='ellipse'){
   const dx=Math.abs(p.x-r.x-r.w/2),dy=Math.abs(p.y-r.y-r.h/2)
   const ellipse=t=>Math.hypot(dx/(r.w/2+t),dy/(r.h/2+t))
   return ellipse(tol)<=1&&(r.w<=2*tol||r.h<=2*tol||ellipse(-tol)>=1)
  }
  return true
 }
 function map(m,fn){
  const out={...m,a:fn(m.a),b:fn(m.b)}
  if(stroke(m))out.points=m.points.map(fn)
  return out
 }
 const move=(m,x,y)=>map(m,p=>({x:p.x+x,y:p.y+y}))
 function resize(m,i,p,g){
  if(m.t==='arrow')return {...m,[i?'b':'a']:p}
  const r=bounds(m,g),fixed=corners(r)[(i+2)%4]
  if(m.t==='lens'){
   const dx=i===0||i===3?-1:1,dy=i<2?-1:1
   const side=Math.max(10,Math.round(((p.x-fixed.x)*dx+(p.y-fixed.y)*dy)/2))
   const a={x:fixed.x+Math.min(0,dx*side),y:fixed.y+Math.min(0,dy*side)}
   return {...m,a,b:{x:a.x+side,y:a.y+side}}
  }
  if(label(m)){
   const size=m.t==='count'?(distance(m.a,p)/Math.SQRT2-9)/2:
    ((m.size*3+12)*distance(fixed,p)/Math.max(1,Math.hypot(r.w,r.h))-12)/3
   const out={...m,size:clamp(Math.round(size),1,64)}
   if(m.t==='count')return out
   const next=corners(bounds(out,g))[(i+2)%4]
   return move(out,fixed.x-next.x,fixed.y-next.y)
  }
  const corner=corners(r)[i]
  const scale=(value,start,end,target)=>start===end?value:start+(value-start)*(target-start)/(end-start)
  return map(m,q=>({x:Math.round(scale(q.x,fixed.x,corner.x,p.x)),y:Math.round(scale(q.y,fixed.y,corner.y,p.y))}))
 }
 return {bounds,corners,handles,hit,move,resize,inside,distance,label,stroke,font}
})()
if(typeof module!=='undefined')module.exports=Objects
