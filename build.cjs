const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {execFileSync:run}=require('node:child_process')
const runtime=require('./runtime.cjs')
const {version}=require('./package.json')
const versionParts=version.split('.').map(Number)
const out=path.resolve('dist/Piklo'),target=path.join(out,'resources/app')
const mkdir=p=>fs.mkdirSync(p,{recursive:true})
const cp=(s,d)=>fs.cpSync(s,d,{recursive:true})
async function build(){
 const zip=await runtime()
 const ff='.runtime/ffmpeg.zip'
 if(!fs.existsSync(ff))run('curl',['-fL','https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip','-o',ff],{stdio:'inherit'})
 if(crypto.createHash('sha256').update(fs.readFileSync(ff)).digest('hex')!=='b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd')throw Error('FFmpeg checksum mismatch')
 mkdir(target);mkdir('ui/vendor')
 for(const [mod,files,license] of [['lucide',['dist/umd/lucide.min.js'],'LICENSE'],['pdf-lib',['dist/pdf-lib.min.js'],'LICENSE.md'],['pdfjs-dist',['build/pdf.min.mjs','build/pdf.worker.min.mjs'],'LICENSE']]){
  for(const file of files)cp('node_modules/'+mod+'/'+file,'ui/vendor/'+path.basename(file))
  cp('node_modules/'+mod+'/'+license,'ui/vendor/'+mod+'-LICENSE.txt')
 }
 if(!fs.existsSync(path.join(out,'Piklo.exe'))||!fs.existsSync(path.join(target,'package.json'))||JSON.parse(fs.readFileSync(path.join(target,'package.json'),'utf8')).version!==version){
  run('unzip',['-oq',zip,'-d',out,'-x','resources/default_app.asar'])
  const R=await import('resedit'),PE=await import('pe-library')
  const src=path.join(out,'electron.exe')
  const exe=PE.NtExecutable.from(fs.readFileSync(src),{ignoreCert:true})
  const res=PE.NtExecutableResource.from(exe)
  const ico=await require('png-to-ico')([16,32,64,128,256].map(n=>'assets/icon_'+n+'.png'))
  const icons=R.Data.IconFile.from(ico).icons.map(x=>x.data)
  for(const group of R.Resource.IconGroupEntry.fromEntries(res.entries))R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,icons)
  for(const vi of R.Resource.VersionInfo.fromEntries(res.entries)){
   vi.setFileVersion(...versionParts,0,1033);vi.setProductVersion(...versionParts,0,1033)
   vi.setStringValues({lang:1033,codepage:1200},{FileDescription:'Piklo',ProductName:'Piklo',InternalName:'Piklo',OriginalFilename:'Piklo.exe',CompanyName:'Piklo (unofficial)'})
   vi.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe);fs.writeFileSync(path.join(out,'Piklo.exe'),Buffer.from(exe.generate()))
  fs.unlinkSync(src)
 }
 run('unzip',['-joq',ff,'*/bin/ffmpeg.exe','*/LICENSE','*/README.txt','-d',target])
 for(const name of ['LICENSE','README.txt'])fs.renameSync(path.join(target,name),path.join(target,'FFmpeg-'+name))
 for(const name of ['main.cjs','preload.cjs','services.cjs','updates.cjs','channel.json','package.json','ocr.ps1','assets','ui'])cp(name,path.join(target,name))
 cp('LICENSE',path.join(out,'Capso-LICENSE.txt'))
 const manual=fs.readFileSync('docs/README.ru.md','utf8').replace('[English](../README.md)','https://github.com/drezm/Piklo#readme')
 fs.writeFileSync(path.join(out,'README.txt'),manual)
 console.log('Built',out)
 if(process.argv.includes('--zip'))run('zip',['-q','-r','-1','Piklo-x64.zip','Piklo'],{cwd:'dist'})
}
build().catch(e=>{console.error(e);process.exitCode=1})
