// Shared between Node, the offline viewer and GitHub Actions.
'use strict';
globalThis.DeadLoop = (() => {
  const fail = message => { throw new Error(message) }
  function repoName(input) {
    const s = String(input).trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
    if (!/^[\w-]{1,100}\/[\w.-]{1,150}$/.test(s) || /\/\.{1,2}$/.test(s)) fail('Enter owner/repository or its GitHub URL.')
    return s.toLowerCase()
  }
  function issue(value) {
    const n = String(value).replace(/^#/,'')
    if (!/^[1-9]\d{0,9}$/.test(n)) fail('Use positive issue numbers, e.g. 4182.')
    return Number(n)
  }
  function input(value, ids='') {
    const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)\/?(?:[?#].*)?$/i.exec(value.trim())
    const seeds = String(ids).trim().split(/[\s,]+/).filter(Boolean).map(issue)
    if (match) seeds.unshift(issue(match[2]))
    if (seeds.length>100) fail('Use at most 100 starting issues.')
    return {repo:repoName(match?match[1]:value),seeds:[...new Set(seeds)]}
  }
  const outcomes = {
    cycle:['Circular closure','Review the links. If unresolved, reopen one representative issue and redirect the others to it.'],
    stalled:['Closed without a fix','Check the final decision and any later reports. It may be intentional.'],
    unknown:['Needs evidence','Inspect the timeline or retry with a token. Missing evidence does not imply a broken link.'],
    external:['Outside repository','Check the external tracker manually. DeadLoop stays in the selected repository.'],
    open:['Open tracker','Direct further reports here if they describe the same issue.'],
    fixed:['Completed','Check the resolution before assuming it applies to all reports.']
  }
  const states = ['open','completed','not_planned','closed','duplicate','missing','pr']
  const sources = ['github','comment','bot','proposal','none']
  function validate(raw) {
    if (raw?.version!==1 || !Array.isArray(raw.nodes) || raw.nodes.length>10000) fail('Expected a DeadLoop v1 snapshot with up to 10,000 issues.')
    const seen=new Set(), repo=repoName(raw.repo)
    const nodes=raw.nodes.map(n=>{
      const id=issue(n.id)
      if(seen.has(id)||!states.includes(n.state)) fail('Duplicate ID or invalid issue state.')
      seen.add(id)
      const source=sources.includes(n.source)?n.source:'none'
      const to=n.to==null?null:issue(n.to)
      if(n.remote&&!to)fail('External destination requires a number.')
      if(to && (n.state!=='duplicate'||source==='none')) fail('Invalid link on #'+id)
      const remote=n.remote?repoName(n.remote):repo
      return {id,state:n.state,to,source,remote:remote===repo?null:remote,
        locked:n.locked===true,plus:Number.isSafeInteger(n.plus)&&n.plus>0?n.plus:0,
        title:String(n.title||'').slice(0,240),note:String(n.note||'').slice(0,160),
        comment:/^\d{1,20}$/.test(String(n.comment))?String(n.comment):null}
    })
    const c=raw.coverage||{}
    const num=x=>Number.isSafeInteger(x)&&x>=0?x:0
    return {version:1,repo,nodes,mode:['demo','sample','targeted','recent','simulation'].includes(raw.mode)?raw.mode:'sample',
      at:String(raw.at||'').slice(0,32),coverage:{requests:num(c.requests),inspected:num(c.inspected),partial:!!c.partial,
      warnings:Array.isArray(c.warnings)?c.warnings.slice(0,25).map(x=>String(x).slice(0,180)):[]}}
  }
  // Resolve each outgoing edge once. All incoming paths share the same result.
  function analyze(snapshot) {
    const data=validate(snapshot), map=new Map(data.nodes.map(n=>[n.id,n]))
    const memo=new Map(), clusters=new Map()
    for(const start of map.keys()){
      if(memo.has(start)) continue
      const path=[], seen=new Map()
      let id=start, result
      while(true) {
        if(memo.has(id)){result=memo.get(id);break}
        if(seen.has(id)){
          const cycle=path.slice(seen.get(id))
          result={kind:'cycle',end:Math.min(...cycle),cycle}
          break
        }
        const n=map.get(id)
        seen.set(id,path.length);path.push(id)
        if(!n || !n.to || n.remote) {
          const kind=n?.remote?'external':({open:'open',completed:'fixed',not_planned:'stalled'})[n?.state]||'unknown'
          result={kind,end:id,cycle:[]}
          break
        }
        id=n.to
      }
      for(const p of path) memo.set(p,result)
    }
    for(const n of map.values()){
      if(n.state!=='duplicate') continue
      const r=memo.get(n.id)
      if(!clusters.has(r.end)) clusters.set(r.end,{...r,ids:[],plus:0,locked:0,inferred:false})
      const g=clusters.get(r.end)
      g.ids.push(n.id);g.plus+=n.plus;g.locked+=Number(n.locked)
      if(n.source==='bot'||n.source==='comment') g.inferred=true
    }
    const rank=k=>Object.keys(outcomes).indexOf(k)
    const groups=[...clusters.values()].sort((a,b)=>rank(a.kind)-rank(b.kind)||b.ids.length-a.ids.length||a.end-b.end)
    const counts=Object.fromEntries(Object.keys(outcomes).map(k=>[k,0]))
    for(const g of groups) counts[g.kind]++
    function trace(start) {
      const list=[], visited=new Set()
      for(let id=issue(start);id;){
        const n=map.get(id)||{id,state:'missing'}
        list.push(n)
        if(visited.has(id)||n.remote)break
        visited.add(id); id=n.to
      }
      return list
    }
    return {data,map,groups,counts,trace,resolve:id=>memo.get(issue(id))}
  }
  function simulate(snapshot,from,to) {
    const before=analyze(snapshot)
    from=issue(from);to=issue(to)
    if(from===to)fail('Choose two different issues.')
    for(const n of [from,to])if(!before.map.has(n)||['missing','pr'].includes(before.map.get(n).state))fail('Both issues must be present. Scan their numbers together first.')
    const data=before.data
    const after=analyze({...data,mode:'simulation',nodes:data.nodes.map(n=>n.id===from?
      {...n,state:'duplicate',source:'proposal',to,remote:null,comment:null,note:'Proposed link only'}:n)})
    const changed=data.nodes.filter(n=>{
      const a=before.resolve(n.id),b=after.resolve(n.id)
      return a.kind!==b.kind||a.end!==b.end
    }).map(n=>n.id)
    return {after,changed,result:after.resolve(from)}
  }
  const url=(repo,id,comment)=>'https://github.com/'+repoName(repo)+'/issues/'+issue(id)+(comment?'#issuecomment-'+comment:'')
  return {repoName,issue,input,outcomes,validate,analyze,simulate,url}
})()
