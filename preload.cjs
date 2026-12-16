const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('capso',{
 call:(action,data)=>ipcRenderer.invoke('capso',action,data),
 onAction:fn=>ipcRenderer.on('action',(_,message)=>fn(message)),
 drag:id=>ipcRenderer.send('drag',id)
})
