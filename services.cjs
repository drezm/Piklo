const crypto=require('node:crypto')
const {promisify}=require('node:util')
const {execFile,spawn}=require('node:child_process')
const run=promisify(execFile)
const {createInterface}=require('node:readline')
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
// Only used when Windows refuses to register this specific configured shortcut.
// The helper only reports the exact chord and exits when its stdin closes.
const printScreenScript=String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;

public static class PikloPrintScreen {
    const int WH_KEYBOARD_LL = 13;
    const int VK_SNAPSHOT = 0x2C, VK_CONTROL = 0x11, VK_SHIFT = 0x10,
        VK_MENU = 0x12, VK_LWIN = 0x5B, VK_RWIN = 0x5C;
    const int WM_KEYDOWN = 0x100, WM_KEYUP = 0x101,
        WM_SYSKEYDOWN = 0x104, WM_SYSKEYUP = 0x105, WM_QUIT = 0x12;
    const int LLKHF_INJECTED = 0x10;
    static volatile bool enabled;
    static bool sawDown, held;
    static readonly HookProc Filter = OnKey;

    [StructLayout(LayoutKind.Sequential)]
    struct Message {
        public IntPtr Window;
        public uint Id;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public int X, Y;
        public uint Private;
    }

    delegate IntPtr HookProc(int code, IntPtr message, IntPtr data);
    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr SetWindowsHookEx(int type, HookProc callback, IntPtr module, uint thread);
    [DllImport("user32.dll")]
    static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")]
    static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
    [DllImport("user32.dll")]
    static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")]
    static extern bool PeekMessage(out Message message, IntPtr window, uint min, uint max, uint remove);
    [DllImport("user32.dll", SetLastError = true)]
    static extern int GetMessage(out Message message, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")]
    static extern bool PostThreadMessage(uint thread, uint message, UIntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")]
    static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr GetModuleHandle(string name);

    static bool IsDown(int key) { return GetAsyncKeyState(key) < 0; }
    static bool ExactChord() {
        return IsDown(VK_CONTROL) && !IsDown(VK_SHIFT) && !IsDown(VK_MENU)
            && !IsDown(VK_LWIN) && !IsDown(VK_RWIN);
    }

    static IntPtr OnKey(int code, IntPtr message, IntPtr data) {
        if (code >= 0 && Marshal.ReadInt32(data) == VK_SNAPSHOT
                && (Marshal.ReadInt32(data, 8) & LLKHF_INJECTED) == 0) {
            long kind = message.ToInt64();
            if (kind == WM_KEYUP || kind == WM_SYSKEYUP) {
                bool wasHeld = held;
                bool releaseOnlyChord = !sawDown && enabled && ExactChord();
                sawDown = false;
                held = false;
                if (releaseOnlyChord) Console.WriteLine("pressed");
                if (wasHeld || releaseOnlyChord) return new IntPtr(1);
            } else if (kind == WM_KEYDOWN || kind == WM_SYSKEYDOWN) {
                if (held) return new IntPtr(1);
                if (!sawDown && enabled && ExactChord()) {
                    sawDown = true;
                    held = true;
                    Console.WriteLine("pressed");
                    return new IntPtr(1);
                }
                sawDown = true;
            }
        }
        return CallNextHookEx(IntPtr.Zero, code, message, data);
    }

    public static void Run() {
        uint thread = GetCurrentThreadId();
        Message message;
        PeekMessage(out message, IntPtr.Zero, 0, 0, 0); // Create the thread message queue.
        IntPtr hook = SetWindowsHookEx(WH_KEYBOARD_LL, Filter, GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) throw new Win32Exception();
        try {
            var input = new Thread(() => {
                for (string line; (line = Console.ReadLine()) != null;) enabled = line == "enable";
                enabled = false;
                PostThreadMessage(thread, WM_QUIT, UIntPtr.Zero, IntPtr.Zero);
            }) { IsBackground = true };
            input.Start();
            Console.WriteLine("ready");
            while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) {}
        } finally {
            UnhookWindowsHookEx(hook);
        }
    }
}
'@
[PikloPrintScreen]::Run()
`
function listenForPrintScreen(onPress,onClose){
 return new Promise((resolve,reject)=>{
  const command=Buffer.from(printScreenScript,'utf16le').toString('base64')
  const child=spawn(ps,['-NoProfile','-NonInteractive','-EncodedCommand',command],{windowsHide:true,stdio:['pipe','pipe','ignore']})
  const lines=createInterface({input:child.stdout})
  let ready=false,closed=false
  const timeout=setTimeout(shutdown,8000)
  function shutdown(){
   if(closed)return
   closed=true
   clearTimeout(timeout)
   lines.close()
   child.stdin.end()
   child.kill()
   if(ready)onClose()
   else reject(Error('Не удалось запустить обработчик Ctrl+PrintScreen.'))
  }
  child.once('error',shutdown)
  child.once('exit',shutdown)
  child.stdin.on('error',shutdown)
  lines.on('line',line=>{
   if(line==='ready'&&!ready){
    ready=true
    clearTimeout(timeout)
    resolve({enable:value=>{if(!closed)child.stdin.write(value?'enable\n':'disable\n')},close:shutdown})
   }else if(line==='pressed'&&ready&&!closed)onPress()
  })
 })
}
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
module.exports={recognize,copyFile,upload,translate,encodeArgs,encode,listenForPrintScreen}
