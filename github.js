'use strict';
globalThis.DeadLoopGitHub = (() => {
  const {repoName,issue}=globalThis.DeadLoop
  function basic(row) {
    const id=issue(row.number)
    const labeled=row.labels?.some(l=>String(l.name||l).toLowerCase()==='duplicate')
    const state=row.pull_request?'pr':row.state==='open'?'open':
      row.state_reason==='duplicate'||labeled?'duplicate':
      ['completed','not_planned'].includes(row.state_reason)?row.state_reason:'closed'
    return {id,state,locked:!!row.locked,title:row.title,plus:row.reactions?.['+1']||0}
  }
  function evidence(repo,events) {
    const links=new Map()
    let revoked=false
    for(const e of events) {
      if(e.event==='unmarked_as_duplicate'||e.event==='reopened'){
        links.clear();revoked=true;continue
      }
      if(e.event!=='commented')continue
      const text=String(e.body||'').trim()
      const bot=e.user?.login==='github-actions[bot]'
      const member=['MEMBER','OWNER','COLLABORATOR'].includes(e.author_association)
      if(!bot&&!member)continue
      // Only an explicit first-line declaration, never a numbered suggestion list.
      const m=/^(?:this issue has been automatically closed as a duplicate of|duplicate of|closing (?:this )?as (?:a )?duplicate of|closed as (?:a )?duplicate of)\s+(?:https:\/\/github\.com\/([\w-]+\/[\w.-]+)\/issues\/|(?:([\w-]+\/[\w.-]+))?#)([1-9]\d{0,9})[.!]?[ \t]*(?:\r?\n|$)/i.exec(text)
      if(!m) continue
      let remote
      try { remote=repoName(m[1]||m[2]||repo) } catch { continue }
      links.set(remote+'#'+m[3],{to:issue(m[3]),source:bot?'bot':'comment',comment:e.id,remote})
    }
    if(links.size===1)return [...links.values()][0]
    return {note:links.size?'Conflicting closure comments':revoked?'Link removed or issue reopened':'No explicit destination found'}
  }
  async function scan({repo,seeds=[],budget=40,pages=2,token='',signal,fetcher=globalThis.fetch,onProgress=()=>{},strict=false}) {
    repo=repoName(repo);seeds=[...new Set(seeds.map(issue))]
    if(seeds.length>100||![budget,pages].every(Number.isInteger)||budget<1||budget>2000||pages<1||pages>50)throw Error('Use 1–2000 requests, 1–50 pages and up to 100 seeds.')
    const base='https://api.github.com', prefix='/repos/'+repo+'/issues'
    const coverage={inspected:0,requests:0,partial:false,warnings:[]}
    const nodes=new Map(), queue=new Set(seeds)
    let exhausted=false, graphql=!!token
    const warn=msg=>{coverage.partial=true;if(coverage.warnings.length<25&&!coverage.warnings.includes(msg))coverage.warnings.push(msg)}
    async function request(path,body) {
      if(coverage.requests>=budget||exhausted)throw Error('Request limit reached. Try fewer seeds or raise the budget.')
      signal?.throwIfAborted()
      coverage.requests++
      onProgress({requests:coverage.requests,issues:nodes.size,path})
      const headers={Accept:'application/vnd.github+json'}
      if(token)headers.Authorization='Bearer '+token
      if(body)headers['Content-Type']='application/json'
      const timeout=AbortSignal.timeout(25000)
      const r=await fetcher(base+path,{method:body?'POST':'GET',headers,redirect:'error',credentials:'omit',
        signal:signal?AbortSignal.any([signal,timeout]):timeout,body:body?JSON.stringify(body):undefined})
      if(r.headers.get('x-ratelimit-remaining')==='0')exhausted=true
      if(!r.ok){
        const status=r.status
        if([401,403,429].includes(status))exhausted=true
        const detail=status===404?'Not found or inaccessible':status===401?'Invalid GitHub credentials':
          status===403||status===429?'GitHub access denied or rate limited':'GitHub API request failed'
        throw Object.assign(Error(detail+' (HTTP '+status+').'),{status})
      }
      return r.json()
    }
    function stop(error) {
      signal?.throwIfAborted()
      if(!error.status || exhausted)throw error
    }
    async function destination(n) {
      if(graphql) {
        const [owner,name]=repo.split('/')
        const response=await request('/graphql',{query:
          'query DeadLoop($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){issue(number:$n){duplicateOf{number repository{nameWithOwner}}}}}',
          variables:{owner,name,n:n.id}})
        const current=response.data?.repository?.issue
        if(current?.duplicateOf) return {source:'github',to:issue(current.duplicateOf.number),remote:repoName(current.duplicateOf.repository.nameWithOwner)}
        if(response.errors?.length||!current){
          graphql=false
          warn('GitHub duplicateOf unavailable. Using timeline evidence where allowed.')
        }
      }
      if(strict)return {note:'No authoritative destination available'}
      const all=[]
      for(let page=1;page<=10;page++){
        const items=await request(prefix+'/'+n.id+'/timeline?per_page=100&page='+page)
        if(!Array.isArray(items))throw Error('Unexpected issue timeline.')
        all.push(...items)
        if(items.length<100)return evidence(repo,all)
      }
      warn('Timeline exceeded 1,000 events for #'+n.id)
      return {note:'Incomplete timeline'}
    }
    try {
      if(!seeds.length){
        for(let page=1;page<=pages;page++){
          const rows=await request(prefix+'?state=closed&sort=updated&direction=desc&per_page=100&page='+page)
          if(!Array.isArray(rows))throw Error('Expected a GitHub issue list.')
          for(const row of rows){
            if(row.pull_request)continue
            const n=basic(row)
            if(nodes.has(n.id))continue
            nodes.set(n.id,n);coverage.inspected++
            if(n.state==='duplicate')queue.add(n.id)
          }
          if(rows.length<100)break
        }
      }
      for(const id of queue) {
        let n=nodes.get(id)
        if(!n){
          try{n=basic(await request(prefix+'/'+id))}
          catch(e){
            stop(e)
            if(e.status!==404)throw e
            n={id,state:'missing',note:'Inaccessible or missing'}
            warn('Could not read #'+id)
          }
          if(n.id!==id)throw Error('Unexpected issue response.')
          nodes.set(id,n);coverage.inspected++
        }
        if(n.state!=='duplicate')continue
        try {Object.assign(n,await destination(n))}
        catch(e){stop(e);warn('Could not resolve #'+id+' ('+e.status+').');continue}
        if(n.to && repoName(n.remote||repo)===repo)queue.add(n.to)
      }
    } catch(e){
      signal?.throwIfAborted()
      if(!nodes.size || e.status===401) throw e
      warn(e.message)
    }
    return globalThis.DeadLoop.validate({version:1,repo,mode:seeds.length?'targeted':'recent',
      at:new Date().toISOString(),coverage,nodes:[...nodes.values()]})
  }
  return {scan,basic,evidence}
})()
