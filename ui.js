'use strict';
(() => {
  const $=id=>document.getElementById(id)
  const {analyze,simulate,input,outcomes,url}=DeadLoop
  const {esc,html,markdown,badge}=loopReport
  let audit,controller,selected,focus
  const notice=s=>$('notice').textContent=s
  const tag=k=>'<span class="flag '+k+'">'+outcomes[k][0]+'</span>'
  for(const [key,[name]] of Object.entries(outcomes))$('filter').add(new Option(name,key))
  function show(snapshot){
    audit=analyze(snapshot)
    const {repo,mode,coverage:c,at}=audit.data
    const {cycle,stalled,unknown,external}=audit.counts
    const metrics=[[cycle,'Circular groups'],[stalled,'Not planned'],[unknown+external,'Verify manually'],[audit.groups.reduce((n,g)=>n+g.ids.length,0),'Duplicate reports']]
    $('summary').innerHTML='<div class="row"><h2>'+esc(repo)+'</h2><span class="flag">'+mode+' · '+c.inspected+' inspected · '+c.requests+' requests</span></div>'+
      '<div class="metrics">'+metrics.map(([value,name])=>'<div class="metric"><b>'+value+'</b>'+name+'</div>').join('')+'</div>'+
      (c.partial?'<div class="warn">Incomplete scan. '+esc(c.warnings.join(' '))+'</div>':'')+
      '<div class="small">'+(mode==='demo'?'Fictional example · Try closing #202 as a duplicate of #206 below.':esc(at)+' · Results cover the sampled issues and reachable destinations only.')+'</div>'
    $('search').value='';$('filter').value='';$('result').textContent=''
    $('simulate').open=false
    $('from').value=mode==='demo'?'202':'';$('to').value=mode==='demo'?'206':''
    selected=null;focus=null
    render()
  }
  function link(n){
    const text='#'+n.id
    return audit.data.mode==='demo'?text:'<a target="_blank" rel="noopener noreferrer" href="'+url(audit.data.repo,n.id,n.comment)+'">'+text+' ↗</a>'
  }
  function flow(a,id){
    const path=a.trace(id), loop=new Set(a.resolve(id).cycle)
    return '<div class="flow" tabindex="0" aria-label="Duplicate path">'+path.slice(0,80).map(n=>
      '<div class="node '+(loop.has(n.id)?'loop':'')+'">'+link(n)+'<small>'+n.state+'</small></div>'+
      (n.remote?'<span>→ '+n.remote+'#'+n.to+'</span>':'')
    ).map((node,i)=>node+(i<path.length-1?'<div class="arrow">→<small>'+path[i].source+'</small></div>':'')).join('')+
      (path.length>80?'… '+(path.length-80)+' more':'')+'</div>'
  }
  function render(){
    const q=$('search').value.trim().toLowerCase().replace(/^#/,'')
    const matches=n=>n&&(String(n.id).includes(q)||n.title.toLowerCase().includes(q))
    const groups=audit.groups.filter(g=>(!$('filter').value||g.kind===$('filter').value)&&
      (!q||matches(audit.map.get(g.end))||g.ids.some(i=>matches(audit.map.get(i)))))
    if(!groups.includes(selected)){selected=groups[0];focus=null}
    $('total').textContent=groups.length+' groups'
    $('groups').innerHTML=groups.map((g,i)=>'<button data-group="'+i+'" aria-pressed="'+(g===selected)+'"><span class="row">'+tag(g.kind)+'<b>#'+g.end+'</b></span><small>'+g.ids.length+' duplicate(s) · '+g.plus+' thumbs up</small></button>').join('')
    $('groups').onclick=e=>{const b=e.target.closest('[data-group]');if(b){selected=groups[+b.dataset.group];focus=null;render();$('groups').querySelector('[aria-pressed=true]').focus()}}
    if(!selected){$('detail').textContent=audit.groups.length?'No matches. Try another filter.':'No duplicate candidates in this sample. Try a specific issue number.';return}
    const g=selected
    focus=focus||g.cycle[0]||g.ids[0]
    const ids=g.ids.includes(g.end)?g.ids:g.ids.concat(g.end)
    $('detail').innerHTML='<div class="row"><h2>'+outcomes[g.kind][0]+'</h2><span class="small">'+g.locked+' locked duplicates</span></div>'+
      flow(audit,focus)+'<p>'+outcomes[g.kind][1]+'</p>'+
      (g.inferred?'<p class="small">Bot or maintainer comments suggest at least one link. Check the linked comment before acting.</p>':'')+
      '<h3>Evidence</h3><div id="list">'+ids.map(i=>{
        const n=audit.map.get(i)
        if(!n)return '<div class="item">#'+i+' was outside this scan.</div>'
        return '<div class="item"><div>'+link(n)+' &nbsp;'+esc(n.title)+'</div><div class="row"><small>'+
          (n.to?'→ '+(n.remote||'')+'#'+n.to+' · '+n.source:n.state)+' · '+n.plus+' 👍 '+(n.locked?' · locked ':'')+
          esc(n.note)+'</small>'+(n.to?'<button data-trace="'+i+'">Trace #'+i+'</button>':'')+'</div></div>'
      }).join('')+'</div>'
    $('detail').onclick=e=>{if(e.target.dataset.trace){focus=Number(e.target.dataset.trace);render();$('detail').querySelector('.flow').focus()}}
  }
  $('search').oninput=$('filter').onchange=()=>{focus=null;render()}
  $('trial').onsubmit=e=>{
    e.preventDefault()
    try{
      const s=simulate(audit.data,$('from').value,$('to').value)
      $('result').innerHTML=tag(s.result.kind)+' · '+s.changed.length+' issues change outcome or final destination.'+
        flow(s.after,$('from').value)+'<p>'+outcomes[s.result.kind][1]+' This preview changes nothing on GitHub.</p>'
    }catch(err){$('result').textContent=err.message}
  }
  $('real').onclick=()=>{$('repo').value='anthropics/claude-code';$('seeds').value='4182, 5528'}
  $('sample').onclick=()=>{notice('');show(loopDemo)}
  $('scan').onsubmit=async e=>{
    e.preventDefault()
    if(controller)return
    controller=new AbortController()
    $('go').hidden=true;$('cancel').hidden=false;$('sample').disabled=$('load').disabled=true
    try{
      const data=await DeadLoopGitHub.scan({...input($('repo').value,$('seeds').value),
        budget:Number($('budget').value),signal:controller.signal,
        onProgress:p=>notice('Reading GitHub · Request '+p.requests+' · '+p.issues+' records. Previous results remain below.')})
      show(data);notice('')
    }catch(err){notice((controller.signal.aborted?'Scan stopped':err.message)+' · Previous results retained. Check the repository, network or API quota.')}
    finally{controller=null;$('go').hidden=false;$('cancel').hidden=true;$('sample').disabled=$('load').disabled=false}
  }
  $('cancel').onclick=()=>controller?.abort()
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0];if(!file)return
    try{
      if(file.size>16000000)throw Error('Maximum size is 16 MB.')
      show(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));notice('')
    }catch{notice('Cannot open file. Choose a valid DeadLoop snapshot under 16 MB.')}
    $('file').value=''
  }
  for(const [ext,fn] of Object.entries({md:markdown,html,svg:badge,json:a=>JSON.stringify(a.data,null,2)})){
    $(ext).onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([fn(audit)],{type:'application/octet-stream'}))
      a.download='deadloop.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
  }
  show(loopDemo)
})()
