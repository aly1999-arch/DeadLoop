import './engine.js'
import './github.js'
import './demo.js'
import './report.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const {input,analyze,simulate,validate}=DeadLoop
const {evidence,scan}=DeadLoopGitHub
const sample=JSON.parse(readFileSync('known-loop.json','utf8'))
const raw=nodes=>({version:1,repo:'alpha/repo',nodes})
const dup=(id,to)=>({id,state:'duplicate',source:'github',to})
const note=(body,role='OWNER')=>({event:'commented',body,author_association:role,id:43})
const run=(fetcher,options={})=>scan({repo:'alpha/repo',fetcher,...options})
const response=x=>Response.json(x)
const closed=number=>({number,state:'closed',state_reason:'duplicate'})
test('known GitHub pair, links and count',()=>{
  const a=analyze(sample)
  assert.equal(a.counts.cycle,1)
  assert.equal(a.groups[0].plus,8)
  assert.deepEqual(a.trace(5528).map(n=>n.id),[5528,4182,5528])
  assert.match(loopReport.markdown(a),/4182#issuecomment-3199920621/)
})
test('repo and issue URL parsing',()=>{
  assert.deepEqual(input('https://github.com/X/App/issues/17#hi','2,#17'),{repo:'x/app',seeds:[17,2]})
  for(const bad of ['https://example.org/a/b','a/..','github.com/a/b','a/b?key=bad','a/../b'])assert.throws(()=>input(bad))
  assert.throws(()=>input('a/b','1,0'))
})
test('chains feeding the same loop form one finding',()=>{
  const a=analyze(loopDemo)
  assert.equal(a.groups[0].ids.length,4)
  assert.deepEqual(a.counts,{cycle:1,stalled:1,unknown:1,external:0,open:1,fixed:1})
  assert.deepEqual(a.trace(333).map(n=>n.id),[333,310,260])
})
test('self loops, inaccessible and cross-repo targets',()=>{
  const a=analyze(raw([dup(1,1),dup(2,99),{...dup(3,1),remote:'other/example'}]))
  assert.equal(a.counts.cycle,1);assert.equal(a.counts.unknown,1);assert.equal(a.counts.external,1)
})
test('simulated feedback does not mutate source',()=>{
  const before=JSON.stringify(loopDemo),s=simulate(loopDemo,202,206)
  assert.equal(s.result.kind,'cycle');assert.equal(s.changed.length,2)
  assert.equal(JSON.stringify(loopDemo),before)
  assert.throws(()=>simulate(loopDemo,202,202));assert.throws(()=>simulate(loopDemo,202,999))
})
test('large chain resolves without recursion',()=>{
  const a=analyze(raw(Array.from({length:10000},(_,i)=>dup(i+1,i===9999?5000:i+2))))
  assert.equal(a.groups[0].cycle.length,5001)
})
test('random graphs agree with an independent walk from each seed',()=>{
  let seed=345
  for(let t=0;t<100;t++){
    const nodes=Array.from({length:50},(_,i)=>dup(i+1,1+((seed=(Math.imul(1664525,seed)+1013904223)>>>0)%53)))
    const a=analyze(raw(nodes))
    for(const {id} of nodes){
      const path=[];let k=id
      while(k<=50&&!path.includes(k)){path.push(k);k=nodes[k-1].to}
      assert.equal(a.resolve(id).end,k>50?k:Math.min(...path.slice(path.indexOf(k))))
    }
  }
})
test('reject forged link data and escape title markup',()=>{
  assert.throws(()=>validate(raw([dup(1,2),dup(1,2)])))
  assert.throws(()=>validate(raw([{...dup(1,2),remote:'https://evil.example/..'}])))
  const a=analyze(raw([{...dup(1,2),title:'<script>alert(1)</script>',comment:'" onclick="x'}]))
  assert.doesNotMatch(loopReport.html(a),/<script>|onclick=/)
  assert.match(loopReport.html(a),/&lt;script/)
})
test('ignore guesses, quotes, strangers and stale relationships',()=>{
  for(const e of [note('Duplicate of #2','NONE'),note('Possible duplicate of #2'),note('> Duplicate of #2'),note('Duplicate of #2 or #3')])
    assert.equal(evidence('x/y',[e]).to,undefined)
  for(const event of ['unmarked_as_duplicate','reopened'])assert.ok(!evidence('x/y',[note('Duplicate of #1'),{event}]).to)
  assert.ok(!evidence('x/y',[note('Duplicate of #1'),note('Duplicate of #2')]).to)
  assert.equal(evidence('x/y',[note('Duplicate of https://github.com/Org/Repo/issues/51')]).remote,'org/repo')
})
test('public REST replay of the observed bot declarations',async()=>{
  const a=await scan({repo:sample.repo,seeds:[4182],fetcher:async path=>{
    const id=path.includes('/4182')?4182:5528, other=id===4182?5528:4182
    if(!path.includes('timeline'))return response(closed(id))
    return response([{...note('This issue has been automatically closed as a duplicate of #'+other+'.\n\nMore','NONE'),user:{login:'github-actions[bot]'}}])
  }})
  assert.equal(a.coverage.requests,4);assert.equal(analyze(a).counts.cycle,1)
})
test('GraphQL current link and no token in snapshot',async()=>{
  const data=await run(async(url,o)=>{
    assert.equal(o.headers.Authorization,'Bearer fake-example')
    if(url.endsWith('/graphql'))return response({data:{repository:{issue:{duplicateOf:{number:4,repository:{nameWithOwner:'alpha/repo'}}}}}})
    return response(url.endsWith('/4')?{number:4,state:'open'}:closed(3))
  },{token:'fake-example',seeds:[3]})
  assert.equal(analyze(data).counts.open,1)
  assert.ok(!JSON.stringify(data).includes('fake-example'))
})
test('budget stops are reported as incomplete',async()=>{
  const a=await run(async()=>response([closed(1)]),{budget:1})
  assert.equal(a.coverage.requests,1);assert.ok(a.coverage.partial)
  assert.equal(analyze(a).counts.unknown,1)
})
test('reopened and pull request rows are not closure edges',async()=>{
  const a=await run(async()=>response([{...closed(1),state:'open'},{...closed(2),pull_request:{}}]))
  assert.equal(a.nodes.length,1);assert.equal(a.nodes[0].state,'open')
})
test('pagination with undo on page two and repeated seed',async()=>{
  const a=await run(async u=>{
    if(u.includes('timeline'))return response(u.includes('page=100&page=1')?Array(100).fill(note('Duplicate of #5')):[{event:'unmarked_as_duplicate'}])
    return response(u.endsWith('page=1')?Array(100).fill(closed(2)):[closed(2)])
  })
  assert.equal(a.coverage.requests,4);assert.equal(a.nodes[0].to,null)
})
test('404 is unknown, rate limit is actionable, cancellation aborts',async()=>{
  const a=await run(async()=>new Response('',{status:404}),{seeds:[1]})
  assert.equal(a.nodes[0].state,'missing');assert.ok(a.coverage.partial)
  await assert.rejects(run(async()=>new Response('',{status:403})),/403/)
  await assert.rejects(run(()=>assert.fail(),{signal:AbortSignal.abort()}))
})
test('CLI offline gates and errors',()=>{
  const cli=(...args)=>spawnSync(process.execPath,['cli.mjs',...args],{encoding:'utf8'})
  assert.equal(cli('--demo').status,0)
  assert.equal(cli('--input','known-loop.json','--fail-on','cycle').status,1)
  assert.equal(cli('--demo','--propose','202:206').status,0)
  assert.equal(cli('--bad').status,2)
})
test('dashboard selectors, filters, simulation and report downloads with a small DOM double',async()=>{
  const html=readFileSync('index.html','utf8')
  const controls=new Map(Array.from(html.matchAll(/ id="([^"]+)"/g),m=>[m[1],{value:'',dataset:{},add(){}}]))
  globalThis.document={getElementById:id=>controls.get(id)}
  globalThis.Option=class{}
  await import('./ui.js')
  const get=id=>controls.get(id)
  assert.match(get('detail').innerHTML,/Circular closure/)
  get('search').value='Proxy';get('search').oninput()
  assert.match(get('detail').innerHTML,/Closed without a fix/)
  get('trial').onsubmit({preventDefault(){}})
  assert.match(get('result').innerHTML,/Circular closure/)
  get('file').files=[{size:40,text:async()=>JSON.stringify(sample)}]
  await get('file').onchange()
  assert.match(get('detail').innerHTML,/3199920621/)
  for(const id of ['json','md','svg','html'])assert.equal(typeof get(id).onclick,'function')
  get('real').onclick()
  assert.equal(get('seeds').value,'4182, 5528')
  delete globalThis.document;delete globalThis.Option
})
test('actual network client against a local mock GitHub transport', async()=>{
  const calls=[]
  const data=await run(async (url,options)=>{
    calls.push(url)
    assert.equal(new URL(url).origin,'https://api.github.com')
    assert.equal(options.redirect,'error')
    if(url.includes('timeline'))return response([note('Duplicate of other/org#7')])
    return response([closed(5)])
  })
  assert.equal(calls.length,2);assert.equal(analyze(data).counts.external,1)
})
test('strict mode does not fall back to a comment',async()=>{
  const data=await run(async url=>url.endsWith('graphql')?response({data:{repository:{issue:{duplicateOf:null}}}}):response([closed(3)]),{strict:true,token:'fake'})
  assert.equal(data.coverage.requests,2);assert.equal(analyze(data).counts.unknown,1)
})

