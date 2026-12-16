const {createCanvas,loadImage}=require('@napi-rs/canvas')
const fs=require('node:fs')
async function icons(){
 const source=fs.readFileSync('assets/piklo.svg','utf8')
 for(const n of [16,32,64,128,256]){
  const N=n*4
  const svg=source.replace('width="256" height="256"', 'width="'+N+'" height="'+N+'"')
  const canvas=createCanvas(n,n),g=canvas.getContext('2d')
  g.imageSmoothingQuality='high'
  g.drawImage(await loadImage(Buffer.from(svg)),0,0,n,n)
  fs.writeFileSync('assets/icon_'+n+'.png',canvas.toBuffer('image/png'))
 }
}
icons().catch(e=>{console.error(e);process.exitCode=1})
