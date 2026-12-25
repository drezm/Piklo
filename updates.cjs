const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const zlib=require('node:zlib')
const {version}=require('./package.json')
const signingKey=require('./channel.json').publicKey
const asset='Piklo-update.bin'
// The old updater accepts this path. The file is data and is never executed.
const noticeFile='ui/update-notice.js'
const noticeFor=version=>JSON.stringify(version)+'\n'
function repository(value){
 const name=String(value||'').trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
 if(name&&!/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_-][a-z\d_.-]{0,99}$/i.test(name))throw Error('Введите адрес репозитория github.com/владелец/проект')
 return name
}
function newer(next,current=version){
 const numbers=v=>/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(v)?v.split('.').map(Number):null
 const a=numbers(next),b=numbers(current)
 if(!a||!b)return false
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]
 return false
}
async function read(url,limit){
 const response=await fetch(url,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'Piklo/'+version}})
 if(!response.ok)throw Error(response.status===404?'Репозиторий или релиз недоступен.':'Ошибка GitHub '+response.status)
 const chunks=[]
 let size=0
 for await(const chunk of response.body){
  size+=chunk.length
  if(size>limit)throw Error('Слишком большой ответ сервера.')
  chunks.push(chunk)
 }
 return Buffer.concat(chunks)
}
async function latest(name,request=read){
 const repo=repository(name)
 if(!repo)throw Error('Сначала укажите репозиторий GitHub в разделе «О программе».')
 const release=JSON.parse(await request('https://api.github.com/repos/'+repo+'/releases/latest',1024*1024))
 const tag=release.tag_name||'',next=tag.replace(/^v/,'')
 if(release.draft||release.prerelease||!newer(next))return null
 const base='https://github.com/'+repo+'/releases/'
 const link=base+'tag/'+tag
 if(!release.assets?.some(a=>a.name===asset))return {next,link}
 const data=await request(base+'download/'+tag+'/'+asset,2*1024*1024)
 return {next,link,files:verify(data,next)}
}
function verify(data,next,key=signingKey){
 const body=data.subarray(64)
 if(!newer(next)||!crypto.verify(null,body,key,data.subarray(0,64)))throw Error('Не удалось подтвердить подпись обновления Piklo.')
 const files=JSON.parse(zlib.gunzipSync(body,{maxOutputLength:8*1024*1024}))
 const pkg=JSON.parse(files['package.json'])
 if(pkg.version!==next||pkg.name!=='piklo'||!files['main.cjs']||!files['ui/index.html'])throw Error('Неверная версия пакета.')
 for(const [name,value] of Object.entries(files)){
  if(!/^(?:(?:main|preload|services|updates)\.cjs|package\.json|ocr\.ps1|ui\/[a-zA-Z0-9_-]+\.(?:js|css|html))$/.test(name)||typeof value!=='string')throw Error('Недопустимый файл в обновлении.')
 }
 if(noticeFile in files&&files[noticeFile]!==noticeFor(next))throw Error('Неверная версия уведомления об обновлении.')
 return files
}
// Called only after user confirmation, with verified files. Write package.json last.
function install(files,root=__dirname){
 const changes=[],backups=[]
 try{
  for(const name of [...Object.keys(files).filter(n=>n!=='package.json'),'package.json']){
   const file=path.join(root,name),tmp=file+'.'+crypto.randomUUID()+'.tmp'
   const old=fs.existsSync(file)?fs.readFileSync(file):null
   if(old?.equals(Buffer.from(files[name])))continue
   changes.push({file,tmp,old})
   fs.writeFileSync(tmp,files[name],{flag:'wx'})
  }
  for(const entry of changes){
   fs.renameSync(entry.tmp,entry.file)
   backups.push(entry)
  }
 }catch(e){
  for(const {file,old} of backups.reverse())if(old)fs.writeFileSync(file,old);else fs.unlinkSync(file)
  throw e
 }finally{for(const {tmp} of changes)if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
function consumeNotice(root=__dirname){
 const file=path.join(root,noticeFile)
 try{
  if(fs.readFileSync(file,'utf8')!==noticeFor(version))return false
  fs.unlinkSync(file)
  return true
 }catch(e){if(e.code==='ENOENT')return false;throw e}
}
module.exports={asset,noticeFile,noticeFor,repository,newer,latest,verify,install,consumeNotice}
