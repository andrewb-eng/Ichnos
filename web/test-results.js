// The browser remembers the directory handle only. Keep detailed readings in memory.
function resultDirectory(directory) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('pursuit-results',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('settings')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const tx=db.transaction('settings',directory?'readwrite':'readonly')
      const store=tx.objectStore('settings')
      const request=directory?store.put(directory,'directory'):store.get('directory')
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
      db.close()
    }
  })
}

export const savePanel='<p id="resultSave" role="status"></p>'

export function scores(r) {
  return {medianErrorWidth:r.error,biasXWidth:r.bias?.[0],biasYHeight:r.bias?.[1]}
}

export async function resultSave(test,cal,metrics) {
  const panel=document.querySelector('#resultSave')
  const mode={mode:'readwrite'}
  let folder
  const now=new Date()
  const file='ichnos-'+test+'-'+now.getTime()+'.json'
  const summary=test && JSON.stringify({
    test,completedPT:now.toLocaleString('en-US',{timeZone:'America/Los_Angeles',hour12:true}),
    delayMs:cal.delayMs,calibrationMedianWidth:cal.medianError,pointFit:!!cal.original,pointFallback:cal.pointFallback,
    verticalCorrection:cal.bias && {subtractYHeight:cal.bias.shift,
      checkBeforeHeight:cal.bias.before,checkAfterHeight:cal.bias.after},
    ...metrics
  },null,2)+'\n'
  function show(message,label,action) {
    panel.textContent=message
    if(label) {
      const button=document.createElement('button')
      button.textContent=label
      button.onclick=action
      panel.append(' ',button)
    }
  }
  const off=test?'Result not saved.':'Autosave is off.'
  async function choose() {
    show('Waiting for folder access…')
    try {
      const picked=await window.showDirectoryPicker({...mode,id:'pursuit-results',startIn:'documents'})
      await resultDirectory(picked)
      folder=picked
    } catch(error) {
      const reason=error.name==='AbortError'?'Folder selection canceled.':'Could not remember that folder.'
      return show((test?'Result not saved. ':'')+reason,'Choose results folder',choose)
    }
    return save()
  }
  async function allow() {
    show('Waiting for permission…')
    try {
      if(await folder.requestPermission(mode)!=='granted') return show(off+' Access denied.','Choose results folder',choose)
    } catch {
      return show(off+' Folder unavailable.','Choose results folder',choose)
    }
    return save()
  }
  async function save() {
    if(!folder) return show(off,'Choose results folder',choose)
    try {
      if(await folder.queryPermission(mode)!=='granted') return show(off,'Allow folder access',allow)
      if(!test) return show('Autosave on · '+folder.name,'Change folder',choose)
      show('Saving summary…')
      const handle=await folder.getFileHandle(file,{create:true})
      const writer=await handle.createWritable()
      await writer.write(summary)
      await writer.close()
      show('Summary saved locally in '+folder.name+'.')
    } catch {
      show(off+' Could not write here.','Choose results folder and retry',choose)
    }
  }
  if(!window.showDirectoryPicker) return show(off+' Open in Chrome for local autosave.')
  try {
    folder=await resultDirectory()
  } catch {
    return show(off+' Chrome could not open folder settings.','Choose results folder',choose)
  }
  return save()
}
