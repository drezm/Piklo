const {downloadArtifact}=require('@electron/get')
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
async function runtime(){
 const cacheRoot=path.resolve('.runtime')
 const file=fs.existsSync(cacheRoot)&&fs.readdirSync(cacheRoot,{recursive:true}).find(f=>f.endsWith('electron-v45.7.0-win32-x64.zip'))
 const zip=file?path.join(cacheRoot,file):await downloadArtifact({version:'45.7.0',platform:'win32',arch:'x64',artifactName:'electron',cacheRoot})
 if(crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')!=='911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82')throw Error('Electron checksum mismatch')
 return zip
}
if(require.main===module) runtime().then(console.log)
module.exports=runtime
