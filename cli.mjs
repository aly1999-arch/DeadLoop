import './engine.js'
import './github.js'
import './demo.js'
import './report.js'
import {readFileSync,writeFileSync,appendFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
const {input,analyze,simulate,outcomes}=globalThis.DeadLoop
const {markdown,html,badge}=globalThis.loopReport

async function run(args){
  const opt={},pos=[]
  for(let i=0;i<args.length;i++){
    const key=args[i]
    if(!key.startsWith('--')){pos.push(key);continue}
    if(['--strict','--demo','--help'].includes(key))opt[key]=true
    else if(['--issues','--budget','--pages','--out','--input','--propose','--fail-on'].includes(key)&&args[i+1]&&!args[i+1].startsWith('--'))opt[key]=args[++i]
    else throw Error('Unknown option or missing value. Try --help.')
  }
  if(opt['--help']||!args.length){
    console.log('node cli.mjs OWNER/REPO | ISSUE_URL | --input snapshot.json | --demo\n  [--issues 12,24] [--budget 40] [--pages 2] [--strict]\n  [--propose 12:24] [--out reports] [--fail-on cycle|review|none]')
    return
  }
  if(pos.length+Number(!!opt['--demo'])+Number(!!opt['--input'])!==1)throw Error('Select one source.')
  if(!pos.length && (opt['--strict']||opt['--issues']||opt['--pages']||opt['--budget']))throw Error('Live scan options need a repository.')
  const gate=opt['--fail-on']||'none'
  if(!['none','cycle','review'].includes(gate))throw Error('Invalid gate.')
  const token=process.env.GH_TOKEN||process.env.GITHUB_TOKEN
  if(pos.length&&opt['--strict']&&!token)throw Error('Strict scans require GH_TOKEN or GITHUB_TOKEN.')
  const raw=opt['--demo']?globalThis.loopDemo:opt['--input']?JSON.parse(readFileSync(opt['--input'],'utf8').replace(/^\uFEFF/,'')):
    await globalThis.DeadLoopGitHub.scan({...input(pos[0],opt['--issues']),token,
      strict:!!opt['--strict'],pages:Number(opt['--pages']||2),budget:Number(opt['--budget']||40)})
  let a=analyze(raw)
  if(opt['--propose']){
    const pair=opt['--propose'].split(':')
    if(pair.length!==2)throw Error('Use --propose FROM:TO')
    const s=simulate(raw,...pair)
    console.error('Simulation only. Result:',outcomes[s.result.kind][0], '· changed destinations:',s.changed.length)
    a=s.after
  }
  const md=markdown(a)
  console.log(md)
  for(const warning of a.data.coverage.warnings)console.error(warning)
  if(opt['--out']){
    const dir=opt['--out']
    mkdirSync(dir,{recursive:true})
    for(const [file,body] of Object.entries({'snapshot.json':JSON.stringify(a.data,null,2),'report.md':md,'report.html':html(a),'badge.svg':badge(a)}))writeFileSync(join(dir,file),body)
  }
  if(process.env.GITHUB_ACTIONS==='true' && process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,md.slice(0,160000)+'\n')
  if(a.data.coverage.partial)process.exitCode=2
  else if((gate!=='none'&&a.counts.cycle)||(gate==='review'&&(a.counts.stalled||a.counts.unknown||a.counts.external)))process.exitCode=1
}
run(process.argv.slice(2)).catch(err=>{console.error('DeadLoop:',err.message);process.exitCode=2})
