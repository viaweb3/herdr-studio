const fs=require('fs'),vm=require('vm'),assert=require('assert/strict')
let store={},ops=[],props={},tasks=[],folder='/home/dev/projects/sample',spaces=[{id:'s1',name:'Repo',active:true,machine:'buildbox',folder}],clicks=[]
const cx={focus_handle:()=>({focus(){},is_focused:()=>true}),notify(){},timer:{after(){}},spawn(fn){tasks.push(fn(cx))},write_to_clipboard(v){ops.push(v)}}
function box(){let b=new Proxy({},{get:(_,k)=>v=>{if(k==='on_click')clicks.push(v);return b}});return b}
const appHome=()=>process.env.HERDR_APP_HOME,readTextFile=async p=>fs.readFileSync(p,"utf8")
function read(mod,extra={}) { return vm.runInNewContext(fs.readFileSync(process.env.HERDR_APP_HOME+'/mods/studio-'+mod+'/main.js','utf8').replace(/^import .*$/gm,'').replace('export default class','this.Result=class')+';Result',{checking:()=>false,machine:"buildbox",remoteHome:"/home/dev",projectsDir:"/home/dev/projects",treesDir:"/home/dev/worktrees",appHome,readTextFile,View:class{},theme:()=>({}),div:box,v_flex:box,h_flex:box,Input:{new:box},notify(){},focused:()=>({cwd:folder}),shared:k=>store[k],setShared:(k,v)=>store[k]=v,run:(...x)=>ops.push(x),openOverlay:x=>ops.push(x),closeOverlay(){},props:()=>props,machines:()=>[{name:"buildbox",layout:"ready"}],spaces:()=>spaces,InputState:{new:()=>({on(k,f){this[k]=f},focus(){},set_value(v){this.text=v},value(){return this.text||""}})},ScrollHandle:{new:()=>({scroll_to_item(){}})},exec:async()=>({code:0,stdout:'[]'}),...extra}) }
// A native check builds the initial view, even when no machine is available.
{
 const forbidden=()=>assert.fail("Unexpected runtime work during check")
 const quiet={...cx,spawn:forbidden,timer:{after:forbidden,every:forbidden}}
 for(const mod of ["project","session","tools","side","tabs","switch"]){
  const Panel=read(mod,{checking:()=>true,spaces:()=>[],exec:forbidden,
   run:forbidden,nextCommand:forbidden,readTextFile:forbidden,openOverlay:forbidden})
  for(const page of mod==="tools"?["Actions","Git","Review with","Verify with","Handoff"]:[""]){
   props={page}
   const panel=new Panel()
   panel.init({},quiet)
   if(mod==="tabs"){panel.shown=["sample"];panel.measure(quiet)}
   if(mod==="project")assert.deepEqual(Array.from(panel.rows()),[])
  }
 }
 props={}
 const calls=[]
 const Side=read("side",{nextCommand:()=>new Promise(()=>{})})
 new Side().init({},{...cx,spawn:()=>calls.push("listen"),timer:{after:()=>calls.push("tick")}})
 assert.deepEqual(calls,["tick","listen"])
 console.log("PASS quiet checks for six modules and live sidebar registration")
}
;(async()=>{
let S=read('session'),s=new S;s.init({},cx);await Promise.all(tasks);s.wt=true;s.start(1);let b=new S;b.init({},cx);assert.equal(b.at,0);assert.equal(store['studio.last'],undefined)
let p=new (read('project'));p.init({},cx);await Promise.all(tasks);p.launch(folder+'/nested/..//./');assert.equal(ops.pop()[0],'space.select');p.saved=true;p.at=0;store['studio.pins:buildbox']=['/home/dev/projects/old'];p.open(cx);p.load('/home/dev/projects/new',cx);ops=[];await Promise.all(tasks);assert.equal(ops.length,0)
props={page:'Git'};let g=new (read('tools',{exec:async(cmd,args)=>args.includes("status")?{code:0,stdout:'# branch.oid (initial)\n# branch.head main\n1 A. N... 0 0 0 a b foo\n'}:{code:128,stdout:''}}));g.init({},cx);await Promise.all(tasks);assert(g.lines.includes('Initial commit pending'));assert(!store['studio.gitSnapshot']);assert(g.lines.some(x=>x.includes('1 staged')))
let branch="main",fail=false
const load=async page=>{
 props={page};ops=[]
 const tools=new (read('tools',{exec:async(_,args)=>({code:fail?1:0,stdout:args.includes('status')?'# branch.oid abcdef0\n# branch.head '+branch+'\n1 .M N... 0 0 0 a b file\n? notes\n':'git@github.com:example/test.git'})}))
 tools.init({},cx);await Promise.all(tasks);return tools
}
for(const page of ["Review with","Verify with"])for(let i=0;i<4;i++){
 const t=await load(page);t.scope=i;t.reviewer=i;t.render()
 if(i===1||i===3){t.submit(cx);assert.equal(ops.length,0)}
 t.base.set_value("origin/main");t.pr.set_value("123");t.submit(cx);await Promise.all(tasks)
 assert.equal(ops[1][0],"tab.new");assert.equal(ops[1][1].argv[0],["codex","claude","agy-api","agy"][i])
 assert(ops[0].includes(["Uncommitted","origin/main...abcdef0","Commit abcdef0","example/test#123"][i]))
 assert.equal(ops[0].includes("notes"),i===0)
}
const h=await load("Handoff");h.intent.set_value("QA");h.notes.set_value("Offline");h.submit(cx);await Promise.all(tasks);assert.equal(ops.length,1);assert(ops[0].includes("Notes: Offline"))
for(const page of ["Review with","Verify with"]){
 h.setPage(page,cx);await Promise.all(tasks);assert(!h.brief().includes("Offline"))
}
for(const reason of ["dismiss","blur"]){
 const cancelled=await load("Review with")
 props.overlay="dialog"
 cancelled.submit(cx)
 if(reason==="dismiss")props.overlay=null
 else cancelled.handle.is_focused=()=>false
 await Promise.all(tasks)
 assert.equal(ops.length,0)
}
const empty=await load("Git")
empty.folder=null
empty.git(cx)
assert.match(empty.lines[0],/Open a project/)
empty.context(cx)
assert.match(empty.error,/Open a project/)
console.log("PASS dismissed and unfocused submissions, folderless Git and brief")
const race=await load("Handoff")
let resolve,reject
race.snapshot=()=>new Promise((_,r)=>{reject=r})
race.submit(cx);const first=tasks.at(-1)
race.editing=true;race.setPreview(true,cx);assert(!race.editing&&!race.busy)
race.snapshot=()=>new Promise(r=>{resolve=r})
race.submit(cx);const next=tasks.at(-1)
reject(Error());await first;assert(race.busy)
race.setPage("Actions",cx);resolve(race.summary);await next;assert(!race.busy);assert.equal(ops.length,0)
console.log("PASS hidden notes excluded, focus reset, stale async submit suppressed")
const edit=await load("Handoff")
edit.intent.focus();edit.notes.focus();edit.intent.blur();assert.equal(edit.editing,edit.notes)
edit.snapshot=()=>new Promise((_,r)=>{reject=r})
edit.submit(cx);assert(edit.busy);edit.notes.change(null,cx);assert(!edit.busy);reject(Error());await Promise.all(tasks)
assert.equal(ops.length,0)
assert.equal(edit.directory({id:"other",folder:"/other"}),"/other")
console.log("PASS editing race, stale input cancellation and owner directory")
const changed=await load("Review with");branch="other";changed.submit(cx);await Promise.all(tasks);assert.equal(ops.length,0)
fail=true;const bad=await load("Verify with");bad.submit(cx);await Promise.all(tasks);assert.equal(ops.length,0)
const sw=new (read("switch",{agents:()=>[],panes:()=>[{tab:"a",branch:"feature/contrast"},{tab:"b",branch:"main"}]}))
spaces[0].tabs=[{id:"a",name:"Palette",named:true,settled:true},{id:"b",name:"Test",named:true}];spaces[0].branch="main";sw.init({},cx);sw.input.set_value("main");assert(!sw.rows().some(r=>r.tab?.id==="a"));sw.input.set_value("contrast pal");assert.equal(sw.rows().length,1);sw.go(sw.rows()[0]);assert.deepEqual(ops.map(x=>x[0]),["space.select","tab.unsettle","tab.select"])
ops=[];clicks=[];props={page:"Session",target:{space:"s1",tab:"b",terminal:"t2"}}
const menu=new (read("tools",{panes:()=>[{tab:"b",terminal:"t2"}]}))
menu.init({},cx);await Promise.all(tasks);menu.render();clicks[1]();assert.equal(ops[0][1].id,"s1");assert.equal(ops[1][1].id,"b");assert.equal(ops[2][1].terminal,"t2")
ops=[];spaces[0].tabs[1].settled=true;clicks[1]();assert.deepEqual(ops.map(x=>x[0]),["space.select","tab.unsettle","tab.select","pane.focus"])
ops=[];sw.closed=false;sw.at=9;sw.submit();sw.submit();assert.equal(sw.at,0);assert.equal(ops.length,3)
console.log("PASS session menu target, settled tab, reduced results, single submit")
console.log("PASS path and cancellation, Git, 8 review/verify cases, copy-only handoff, branch search and background restore")
})()
;(async()=>{
 const src=fs.readFileSync(process.env.HERDR_APP_HOME+'/mods/studio-tabs/main.js','utf8').replace(/^import .*$/gm,'').replace('export default class','this.Result=class')
 const actions=[],jobs=[]
 let n=0
 const Tabs=vm.runInNewContext(src+';Result',{checking:()=>false,machine:"buildbox",focused:()=>({space:"test",tab:"a",pane:"p",cwd:"/tmp/checkout"}),appHome,readTextFile,View:class{},props:()=>({}),ScrollHandle:{new:()=>({})},spaces:()=>[{id:'test',active:true,folder:'/tmp/offline',machine:'buildbox'}],machines:()=>[{name:'buildbox',layout:'ready'}],nextCommand:()=>n++?new Promise(()=>{}):Promise.resolve('codex'),run:(k,v)=>actions.push([k,v])})
 new Tabs().init({},{spawn:f=>jobs.push(f())})
 await new Promise(r=>setImmediate(r))
 assert.equal(actions.length,1);assert.equal(actions[0][1].folder,'/tmp/checkout');assert.equal(actions[0][0],'tab.new');assert.equal(actions[0][1].argv.join(' '),'codex --no-daemon')
 console.log('PASS direct Codex command mapping (stub only)')
})()
