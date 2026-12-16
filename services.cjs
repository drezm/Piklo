const crypto=require('node:crypto')
const {promisify}=require('node:util')
const run=promisify(require('node:child_process').execFile)
const path=require('node:path')
const fs=require('node:fs/promises')
const {clamp}=require('./ui/core.js')
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
const mac=(k,x)=>crypto.createHmac('sha256',k).update(x).digest()
async function upload(cfg,file){
 const {account,bucket,access,secret,publicUrl}=cfg
 if(!/^[a-f0-9]{32}$/i.test(account)||!/^[a-z0-9-]{3,63}$/.test(bucket)||!access||!secret||!/^https:\/\//.test(publicUrl))throw Error('Заполните настройки Cloudflare R2 и публичный адрес корзины.')
 const data=await fs.readFile(file),key=crypto.randomUUID()+path.extname(file)
 const host=account+'.r2.cloudflarestorage.com',uri='/'+bucket+'/'+key
 const time=new Date().toISOString().replace(/[:-]|\.\d{3}/g,''),date=time.slice(0,8),scope=date+'/auto/s3/aws4_request'
 const hash=sha(data),names='host;x-amz-content-sha256;x-amz-date'
 const canonical=['PUT',uri,'','host:'+host+'\nx-amz-content-sha256:'+hash+'\nx-amz-date:'+time+'\n',names,hash].join('\n')
 const string=['AWS4-HMAC-SHA256',time,scope,sha(canonical)].join('\n')
 const sig=mac([date,'auto','s3','aws4_request'].reduce(mac,'AWS4'+secret),string).toString('hex')
 const res=await fetch('https://'+host+uri,{method:'PUT',body:data,redirect:'error',headers:{
  'Content-Type':{'.png':'image/png','.gif':'image/gif','.mp4':'video/mp4','.webm':'video/webm'}[path.extname(file)],
  'x-amz-date':time,'x-amz-content-sha256':hash,Authorization:'AWS4-HMAC-SHA256 Credential='+access+'/'+scope+', SignedHeaders='+names+', Signature='+sig
 }})
 if(!res.ok)throw Error('Ошибка R2 '+res.status)
 return publicUrl.replace(/\/+$/,'')+'/'+key
}
async function translate(key,text,target){
 if(!key)throw Error('Добавьте ключ DeepL в настройках перевода.')
 const host=key.endsWith(':fx')?'api-free.deepl.com':'api.deepl.com'
 const res=await fetch('https://'+host+'/v2/translate',{method:'POST',headers:{Authorization:'DeepL-Auth-Key '+key,'Content-Type':'application/json'},body:JSON.stringify({text:[text],target_lang:target}),signal:AbortSignal.timeout(25000)})
 if(!res.ok)throw Error('Ошибка DeepL '+res.status)
 return (await res.json()).translations[0].text
}
const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
async function powershell(code,env){
 return (await run(ps,['-NoProfile','-NonInteractive','-Command',code],{env:{...process.env,...env},windowsHide:true,timeout:45000,maxBuffer:8000000})).stdout
}
async function recognize(file,lang){
 try{return JSON.parse(await powershell(await fs.readFile(path.join(__dirname,'ocr.ps1'),'utf8'),{CAPSO_FILE:file,CAPSO_LANG:lang}))}
 catch{throw Error('Windows OCR недоступен. Проверьте языковой пакет, доступ к PowerShell и размер снимка.')}
}
async function copyFile(file){
 await run(ps,['-NoProfile','-STA','-NonInteractive','-Command','Add-Type -AssemblyName System.Windows.Forms; $files=New-Object System.Collections.Specialized.StringCollection; [void]$files.Add($env:CAPSO_FILE); [System.Windows.Forms.Clipboard]::SetFileDropList($files)'],{env:{...process.env,CAPSO_FILE:file},windowsHide:true})
}
function encodeArgs(input,output,opt={}){
 const n=(v,min,max)=>clamp(Number(v)||0,min,max)
 const args=['-nostdin','-v','error','-i',input,'-ss',String(n(opt.start,0,86400))]
 if(opt.end>opt.start)args.push('-t',String(n(opt.end-opt.start,.05,86400)))
 const zoom=n(opt.zoom,1,4),px=n(opt.x??.5,0,1),py=n(opt.y??.5,0,1)
 const filters=['crop=trunc(iw/'+zoom+'/2)*2:trunc(ih/'+zoom+'/2)*2:(iw-ow)*'+px+':(ih-oh)*'+py]
 const pad=Math.round(n(opt.padding,0,160))
 if(pad)filters.push('pad=iw+'+2*pad+':ih+'+2*pad+':'+pad+':'+pad+':'+(/^#[a-f0-9]{6}$/i.test(opt.color)?opt.color:'black'))
 if(output.endsWith('.gif')){
  // Per-frame palettes let the quick path stream frames without buffering the entire clip.
  filters.push('fps=12',"scale='min(1080,iw)':-2:flags="+(opt.quick?'bicubic':'lanczos'),opt.quick?
   'split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1:dither=bayer':
   'split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse')
  args.push('-filter_complex',filters.join(','),'-an')
 }else{
  const width=[3840,1920,1280][opt.quality]||3840
  filters.push("scale='min("+width+",iw)':-2")
  args.push('-vf',filters.join(','),'-c:v','libx264','-preset','veryfast','-crf',String([17,22,27][opt.quality]||18),'-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart')
 }
 return [...args,output]
}
async function encode(input,output,opt){
 try{await run(path.join(__dirname,'ffmpeg.exe'),encodeArgs(input,output,opt),{windowsHide:true})}
 catch(e){await fs.unlink(output).catch(()=>{});throw Error('Ошибка экспорта. '+(e.stderr||'Проверьте наличие ffmpeg.exe').slice(-400))}
}
module.exports={recognize,copyFile,upload,translate,encodeArgs,encode}
