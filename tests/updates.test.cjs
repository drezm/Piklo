const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const crypto=require('node:crypto'),zlib=require('node:zlib')
const root=process.env.CAPSO_TEST_APP||path.resolve(__dirname,'..')
const {verify,latest,install,repository,newer,noticeFile,noticeFor,consumeNotice}=require(path.join(root,'updates.cjs'))
const {version}=require(path.join(root,'package.json'))
const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519')
function bundle(extra={}){
 const body=zlib.gzipSync(JSON.stringify({'package.json':JSON.stringify({name:'piklo',version:'3.1.0'}),'main.cjs':'main','ui/index.html':'html',...extra}))
 return Buffer.concat([crypto.sign(null,body,privateKey),body])
}
test('GitHub public releases only, no requests without an address',async()=>{
 assert.equal(repository('https://github.com/user/project.git'),'user/project')
 assert.throws(()=>repository('github.com/user/project?abc'))
 assert.throws(()=>repository('../test'))
 assert.ok(newer('0.10.0','0.9.9'))
 assert.equal(newer('1.2.3','1.2.3'),false)
 let requests=0
 const request=async url=>{
  requests++
  assert.equal(url,'https://api.github.com/repos/user/project/releases/latest')
  return JSON.stringify({tag_name:'v3.1.0',assets:[]})
 }
 await assert.rejects(latest('',request))
 assert.equal(requests,0)
 assert.equal((await latest('user/project',request)).link,'https://github.com/user/project/releases/tag/v3.1.0')
 for(const tag_name of ['v0.0.1','../tag','1.0.0-beta'])assert.equal(await latest('u/p',async()=>JSON.stringify({tag_name})),null)
})
test('reject signature, version and path mismatch before changing files',()=>{
 const pkg=bundle()
 assert.throws(()=>verify(pkg,'3.1.0'))
 assert.throws(()=>verify(pkg,'3.1.1',publicKey))
 assert.throws(()=>verify(bundle({'../outside':'bad'}),'3.1.0',publicKey))
 assert.throws(()=>verify(bundle({[noticeFile]:noticeFor('3.1.1')}),'3.1.0',publicKey),/уведомления/)
 pkg[90]^=2
 assert.throws(()=>verify(pkg,'3.1.0',publicKey))
})
test('only verified app files change, failed install restores the previous version',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'piklo-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 fs.mkdirSync(path.join(dir,'ui'))
 const file=path.join(dir,'main.cjs')
 fs.writeFileSync(file,'old')
 const files=verify(bundle({[noticeFile]:noticeFor('3.1.0')}),'3.1.0',publicKey)
 const rename=fs.renameSync
 const hook=t.mock.method(fs,'renameSync',(a,b)=>{
  if(b.endsWith('package.json'))throw Error('locked')
  rename(a,b)
 })
 assert.throws(()=>install(files,dir),/locked/)
 assert.equal(fs.readFileSync(file,'utf8'),'old')
 assert.deepEqual(fs.readdirSync(path.join(dir,'ui')),[])
 hook.mock.restore()
 install(files,dir)
 assert.equal(fs.readFileSync(file,'utf8'),'main')
 assert.equal(fs.readFileSync(path.join(dir,'ui/index.html'),'utf8'),'html')
 assert.equal(fs.readFileSync(path.join(dir,noticeFile),'utf8'),noticeFor('3.1.0'))
})
test('only the first successful startup of the installed target consumes the update notice',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'piklo-notice-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 fs.mkdirSync(path.join(dir,'ui'))
 const marker=path.join(dir,noticeFile)
 assert.equal(consumeNotice(dir),false)
 for(const stale of [noticeFor('0.0.0'),'malformed']){
  fs.writeFileSync(marker,stale)
  assert.equal(consumeNotice(dir),false)
 }
 fs.writeFileSync(marker,noticeFor(version))
 assert.equal(consumeNotice(dir),true)
 assert.equal(consumeNotice(dir),false)
})
