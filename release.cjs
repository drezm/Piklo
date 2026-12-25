// Local release signing. The private key never goes into the portable or source archives.
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib')
const pem='.runtime/piklo-signing.pem'
if(process.argv.includes('--init')){
 if(fs.existsSync('channel.json')||fs.existsSync(pem))throw Error('Signing key already configured')
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519')
 fs.mkdirSync('.runtime',{recursive:true})
 fs.writeFileSync(pem,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx'})
 fs.writeFileSync('channel.json',JSON.stringify({repository:'',publicKey:publicKey.export({type:'spki',format:'pem'})},null,2)+'\n',{flag:'wx'})
}else{
 const {asset,noticeFile,noticeFor}=require('./updates.cjs')
 const {version}=require('./package.json')
 const names=['main.cjs','preload.cjs','services.cjs','updates.cjs','ocr.ps1','package.json',...fs.readdirSync('ui').filter(n=>/\.(js|html|css)$/.test(n)).map(n=>'ui/'+n)]
 const files=Object.fromEntries(names.map(n=>[n,fs.readFileSync(n,'utf8')]))
 files[noticeFile]=noticeFor(version)
 const data=zlib.gzipSync(JSON.stringify(files),{level:9})
 const pkg=Buffer.concat([crypto.sign(null,data,fs.readFileSync(pem)),data])
 const key=require('./channel.json').publicKey
 if(!crypto.verify(null,data,key,pkg.subarray(0,64)))throw Error('Wrong signing key')
 fs.mkdirSync('dist',{recursive:true})
 fs.writeFileSync('dist/'+asset,pkg)
 console.log('Piklo',version,asset,pkg.length)
}
