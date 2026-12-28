'use strict';
globalThis.loopReport = (() => {
  const {outcomes,url}=globalThis.DeadLoop
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  function markdown(a) {
    const {repo,mode,coverage:c}=a.data
    const link=n=>mode==='demo'?'#'+n.id:'[#'+n.id+']('+url(repo,n.id,n.comment)+')'
    const lines=['# DeadLoop · '+repo,'',mode+' scan · '+c.inspected+' records · '+c.requests+' requests'+(c.partial?' · **INCOMPLETE**':''),
      '',a.groups.length+' groups · '+a.counts.cycle+' cycle(s) · '+a.counts.stalled+' not planned · '+a.counts.unknown+' unknown',
      '', 'Results cover only the sampled issues and reachable links. Reactions may overlap. A closed decision can be intentional.','']
    for(const g of a.groups){
      const [name,advice]=outcomes[g.kind]
      lines.push('## '+name+' · #'+g.end,'',g.ids.length+' duplicate reports · '+g.plus+' thumbs up · '+g.locked+' locked'+(g.inferred?' · includes comment evidence':''),'',advice,'')
      for(const id of g.ids){
        const n=a.map.get(id)
        lines.push('- '+link(n)+' → '+(n.to?(n.remote||'')+'#'+n.to:'?')+' ('+n.source+')')
      }
      lines.push('')
    }
    return lines.join('\n')
  }
  function html(a) {
    const {repo,mode,coverage:c}=a.data
    const link=(id,r=repo,comment=null)=>mode==='demo'?'#'+id:'<a href="'+url(r,id,comment)+'">'+(r===repo?'':r)+'#'+id+'</a>'
    const cards=a.groups.map(g=>{
      const [name,advice]=outcomes[g.kind]
      const rows=g.ids.map(id=>{
        const n=a.map.get(id)
        return '<li>'+link(id,repo,n.comment)+' '+esc(n.title)+' → '+(n.to?link(n.to,n.remote||repo):'?')+' · '+n.source+' '+esc(n.note)+'</li>'
      })
      return '<section><h2>'+name+' · '+link(g.end)+'</h2><p>'+g.ids.length+' duplicates · '+g.plus+' 👍 · '+g.locked+' locked</p><ol>'+rows.join('')+'</ol><p>'+advice+'</p></section>'
    })
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DeadLoop · '+repo+'</title><style>body{background:#f3f5fb;color:#132039;font:16px/1.6 system-ui;max-width:850px;margin:5% auto;padding:16px;overflow-wrap:anywhere}section{background:white;border-left:4px solid #503dd5;padding:10px 24px;margin:18px 0}a{color:#503dd5}</style><h1>DeadLoop · '+repo+'</h1><p>'+mode+' · '+esc(a.data.at)+' · '+c.inspected+' records · '+c.requests+' requests · '+a.counts.cycle+' cycles</p>'+
      (c.partial?'<b>Incomplete. '+esc(c.warnings.join(' '))+'</b>':'')+
      '<p>Only sampled records and reachable links are covered. Bot and comment links are inferred. Reaction totals may include the same people.</p>'+cards.join('')+'</html>'
  }
  function badge(a) {
    const label=a.data.coverage.partial?'partial':a.counts.cycle+' cycle(s)'
    const color=a.data.coverage.partial?'#895200':a.counts.cycle?'#b52a45':'#157551'
    return '<svg xmlns="http://www.w3.org/2000/svg" width="182" height="24" role="img" aria-label="DeadLoop sample: '+label+'"><rect width="182" height="24" fill="#253246"/><rect x="102" width="80" height="24" fill="'+color+'"/><g fill="white" font-family="sans-serif" font-size="11" text-anchor="middle"><text x="51" y="16">DeadLoop sample</text><text x="142" y="16">'+label+'</text></g></svg>'
  }
  return {esc,markdown,html,badge}
})()
