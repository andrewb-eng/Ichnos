"""Check score files and recovery using a real Chrome storage directory and simulated picker."""
from browser import launch,url

with launch(False) as p:
    p.set_default_timeout(10000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.context.on('request',lambda r:errors.append('unexpected request') if
        r.method!='GET' or not r.url.startswith((url,'blob:','data:')) else None)
    p.goto(url+'?record',wait_until='networkidle',timeout=60000)
    print('Page ready after', round(p.evaluate('performance.now()')), 'ms',flush=True)
    p.evaluate("""async()=>{
      const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('tests',{create:true})
      window.showDirectoryPicker=async()=>dir
      window.files=async()=>{
        const all=[]
        for await(const file of dir.values()) all.push(JSON.parse(await (await file.getFile()).text()))
        return all
      }
      const {results,compareResults,goal}=await import('./tracking-tests.js')
      const {comparisonPage,compareTrackers}=await import('./webeye.js')
      const clip=await (await fetch('five/es9.mp4')).blob()
      const page=html=>document.querySelector('main').innerHTML=html
      const cal={medianError:.02,delayMs:0,vertical:{gain:1,cross:0}}
      const frames=test=>Array.from({length:180},(_,i)=>{
        const t=i*100+50,[x,y]=goal(test,t)
        return [t,x+.07,y+(test==='drift' && i>100?.14:0)]
      })
      window.report=test=>{
        const grid=frames('grid')
        if(test==='compare') return compareResults(page,grid,grid,cal,'es9')
        if(test==='webeye') {
          const rows=grid.map(([t,x,y])=>[t,[x,y],[x-.04,y]])
          return comparisonPage(page,compareTrackers(rows,cal),cal,'es9')
        }
        results(page,test,test==='grid'?[]:frames(test),cal,clip)
      }
    }""")
    p.evaluate("report('grid')")
    p.get_by_text('Result not saved.',exact=False).wait_for()
    assert not p.evaluate('files()')
    p.get_by_text('Choose results folder').click()
    p.get_by_text('Summary saved locally',exact=False).wait_for()
    r,=p.evaluate('files()')
    assert r['valid']==0 and 'medianErrorWidth' not in r
    p.evaluate("""()=>{
      const proto=FileSystemDirectoryHandle.prototype
      const query=proto.queryPermission
      proto.queryPermission=async()=>'prompt'
      proto.requestPermission=async()=>{proto.queryPermission=query;return 'granted'}
      report('compare')
    }""")
    p.get_by_text('Allow folder access').wait_for()
    assert len(p.evaluate('files()'))==1
    p.get_by_text('Allow folder access').click()
    p.get_by_text('Summary saved locally',exact=False).wait_for()
    p.evaluate("""()=>{
      const proto=FileSystemWritableFileStream.prototype
      const close=proto.close
      proto.close=async function(){
        proto.close=close
        await this.abort()
        throw Error('Simulated disk failure')
      }
      report('motion')
    }""")
    p.get_by_text('Result not saved.',exact=False).wait_for()
    p.get_by_text('Choose results folder and retry').click()
    p.get_by_text('Summary saved locally',exact=False).wait_for()
    for test in ['drift','webeye']:
        p.evaluate('report',test)
        p.get_by_text('Summary saved locally',exact=False).wait_for()
    files=p.evaluate('files()')
    assert len(files)==5
    data={f['test']:f for f in files}
    assert data['compare']['pattern']=='repeatable' and data['compare']['sharedDots']==9
    assert data['motion']['withDelayWidth']==data['motion']['withoutDelayWidth']
    assert abs(data['drift']['changeYHeight']-.14)<1e-8
    assert data['webeye']['best']=='WebEyeTrack' and data['webeye']['shared']==108
    assert abs(data['webeye']['pursuit']['medianErrorWidth']-.07)<1e-8
    assert abs(data['webeye']['webEyeTrack']['worstDotWidth']-.03)<1e-8
    assert p.evaluate('files().then(rows=>!JSON.stringify(rows).slice(1).includes("["))')
    assert not errors,errors
    print('PASS five tracking reports, no raw arrays, missing readings, permission recovery, failed close and retry, one file per test')
