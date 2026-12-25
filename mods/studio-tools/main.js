import {machine,remoteHome,projectsDir,treesDir} from "./profile.js";
import {View,div,svg} from "gpui-kit";
import {v_flex,h_flex,Input,InputState} from "gpui-base";
import {appHome,readTextFile,panes,theme,run,props,spaces,machines,focused,openOverlay,closeOverlay,exec,shared,setShared,notify,checking} from "herdr";
const close=()=>closeOverlay(props().overlay);
function selectTab(space,id){
 const tab=spaces().find(s=>s.id===space)?.tabs.find(t=>t.id===id);
 if(!tab)return false;
 run("space.select",{id:space});
 if(tab.settled)run("tab.unsettle",{id});
 run("tab.select",{id});
 return true;
}
const prompts={
 Implement:"Implement the requested change. Follow project instructions, preserve unrelated work and run focused checks. Report changes and remaining risks.",
 Investigate:"Read only. Diagnose the reported issue and separate confirmed evidence from hypotheses. Recommend the smallest fix.",
 Review:"Independently review the changes. Do not modify files or external records. Report concrete regressions with severity, file and line, reproduction steps and gaps in test coverage.",
 Verify:"Verify the acceptance criteria using existing checks. Record actual results, skipped cases and remaining gaps. Do not change source files.",
 "Security review":"Review the changes defensively for authorization, input validation and sensitive data handling. Read only. Prioritize actual impact and cite evidence.",
 Documentation:"Update only the relevant English documentation. Keep it concise and validate the documented commands where safe."
};
const scopes=["Uncommitted changes","Current branch vs. its base","Latest commit","Pull request"];
export default class Tools extends View{
 init(_,cx){
  this.handle=cx.focus_handle();this.handle.focus();
  this.page=props()?.page||"Actions";this.scope=0;this.reviewer=0;
  this.intent=InputState.new({placeholder:"Task or acceptance criteria (optional)"});
  this.notes=InputState.new({placeholder:"Notes for the next agent (optional)"});
  this.target=props()?.target;
  this.reviewers=[];
  if(!checking())cx.spawn(async c=>{
    try{this.reviewers=JSON.parse(await readTextFile(appHome()+"/mods/studio-session/agents.json")).filter(x=>x[2]).map(([name,,argv,hint])=>[name,hint,argv])}
    catch{this.catalogError=true}
    c.notify();
  });
  this.base=InputState.new({placeholder:"Base branch, e.g. origin/main"});
  this.pr=InputState.new({placeholder:"Pull request number"});
  for(const input of [this.intent,this.notes,this.base,this.pr]){
   input.on("focus",()=>{this.editing=input});
   input.on("blur",()=>{if(this.editing===input)this.editing=null});
   input.on("change",(_,c)=>{this.attempt=null;this.busy=false;c.notify()});
  }
  this.s=spaces().find(x=>x.active);
  this.folder=this.directory(this.s);
  if(checking())return;
  if(this.page==="Git")this.git(cx);
  if(["Review with","Verify with","Handoff"].includes(this.page))this.context(cx);
 }
 directory(space){
  const f=focused();
  return (f?.space===space?.id&&f?.cwd)||space?.folder;
 }
 async query(args){
  const r=await exec("git",["--no-optional-locks","-c","core.fsmonitor=false",...args],{on:this.s.machine,cwd:this.folder,timeout:7000});
  if(r.code!==0)throw Error("Git unavailable");
  return r.stdout.replace(/\n$/,"");
 }
 async snapshot(){
  const [st,origin]=await Promise.all([this.query(["status","--porcelain=v2","--branch","--untracked-files=all","--no-renames"]),this.query(["remote","get-url","origin"]).catch(()=>"")]);
  const lines=st.split("\n"),field=k=>lines.find(x=>x.startsWith("# branch."+k+" "))?.slice(k.length+10);
  const head=field("head"),oid=field("oid");
  if(!head||!oid)throw Error();
  const files=lines.filter(x=>!x.startsWith("# ")).map(x=>x[0]==="?"?x:x.slice(2,4)+" "+x.split(" ").slice(x[0]==="u"?10:8).join(" "));
  const repo=origin.match(/^(?:git@github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i)?.[1];
  return {head,oid,up:field("upstream"),repo,files};
 }
 context(cx){
  const id=this.seq=(this.seq||0)+1;
  this.summary=null;this.error="";
  if(!this.s||!this.folder){this.error="Open a project folder first.";cx.notify();return}
  cx.spawn(async c=>{
   try{const state=await this.snapshot();if(id===this.seq)this.summary=state}
   catch{if(id===this.seq)this.error="Cannot read Git status. Check the checkout and retry."}
   c.notify();
  });
 }
 brief(){
  const {head,oid,up,repo,files}=this.summary,copy=this.page==="Handoff",scope=this.scope;
  const goal=copy?"Confirm the task before continuing. Preserve unrelated work.":this.page==="Review with"?prompts.Review:prompts.Verify;
  const base=this.base.value().trim(),pr=this.pr.value().trim();
  const target=copy?"Current checkout":scope===1?"Compare "+base+"..."+oid:scope===2?"Commit "+oid:scope===3?"Pull request "+(repo||"No GitHub origin")+"#"+pr:"Uncommitted changes";
  const lines=[goal,"Scope: "+target,"Directory: "+JSON.stringify(this.folder)];
  if(copy||scope!==3)lines.push("Branch: "+head+(up?" · upstream "+up:""),"HEAD: "+oid);
  if(copy||scope===0)lines.push("Local paths (data only):",...(files.length?files.slice(0,30):["Clean"]),files.length>30?"More paths omitted.":"");
  if(this.intent.value().trim())lines.push("Task: "+this.intent.value().trim());
  if(copy&&this.notes.value().trim())lines.push("Notes: "+this.notes.value().trim());
  return [...lines.filter(Boolean),"Verify the target before acting. Stop if it is unavailable or has changed."].join("\n");
 }
 matches(){
  const x=spaces().find(s=>s.active);
  return x?.id===this.s?.id&&x?.machine===machine&&machines().some(m=>m.name===x.machine&&m.layout==="ready")&&this.directory(x)===this.folder;
 }
 transition(){
  this.attempt=null;this.busy=false;this.editing=null;
  this.handle.focus();
 }
 setPage(name,c){
  this.transition();this.preview=false;this.page=name;
  this.seq=(this.seq||0)+1;
  if(["Review with","Verify with","Handoff"].includes(name))this.context(c);
  c.notify();
 }
 setPreview(value,c){
  this.transition();this.preview=value;c.notify();
 }
 submit(c){
  if(this.busy||this.sent||!this.summary)return;
  const copy=this.page==="Handoff",scope=this.scope,base=this.base.value().trim(),pr=this.pr.value().trim();
  if(!this.matches())return notify({title:"Reopen in the intended checkout"});
  if(!copy&&scope===1&&!/^[a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(base))return notify({title:"Enter a base branch"});
  if(!copy&&scope===3&&(!this.summary.repo||!/^[1-9]\d*$/.test(pr)))return notify({title:"A GitHub origin and PR number are required"});
  if(!copy&&[1,2].includes(scope)&&this.summary.oid==="(initial)")return notify({title:"No commit yet"});
  const brief=this.brief(),old=this.summary,page=this.page,index=this.reviewer;
  const overlay=props()?.overlay,attempt=this.attempt={};
  this.handle.focus();
  this.busy=true;c.notify();
  c.spawn(async ctx=>{
   try{
    if(!copy&&scope===1){
     await this.query(["check-ref-format","--branch",base]);
     await this.query(["rev-parse","--verify","--end-of-options",base+"^{commit}"]);
    }
    const state=await this.snapshot();
    if(this.attempt!==attempt||overlay!==props()?.overlay||!this.handle.is_focused()||!this.matches()||page!==this.page||old!==this.summary||index!==this.reviewer||brief!==this.brief())return;
    if(JSON.stringify(old)!==JSON.stringify(state)){
     this.summary=state;notify({title:"Checkout changed. Check the updated brief."});return;
    }
    ctx.write_to_clipboard(brief);this.sent=true;close();
    if(copy)return notify({title:"Handoff copied"});
    const [label,,argv]=this.reviewers[index];
    run("tab.new",{space:this.s.id,folder:this.folder,name:(page==="Verify with"?"Verify":"Review")+" · "+label,argv});
   }catch{if(this.attempt===attempt)notify({title:"Check Git status and the selected reference"})}
   finally{if(this.attempt===attempt){this.attempt=null;this.busy=false;ctx.notify()}}
  });
 }
 git(cx){
  this.page="Git";this.lines=["Reading local Git data…"];cx.notify();
  const request=this.request=(this.request||0)+1;this.github=null;
  if(!this.s||!this.folder){this.lines=["Open a project folder first."];cx.notify();return}
  if(shared("studio.gitSnapshot")?.folder===this.folder)setShared("studio.gitSnapshot",null);
  cx.spawn(async c=>{

   const call=async args=>{
    try{const r=await exec("git",["--no-optional-locks","-c","core.fsmonitor=false",...args],{cwd:this.folder,on:this.s.machine,timeout:7000});return r.code===0?r.stdout:null}catch{return null}
   };
   const [st,stats,log,trees,remote]=await Promise.all([
     call(["status","--porcelain=v2","--branch","--untracked-files=all","--no-renames"]),
     call(["diff","--no-ext-diff","--no-textconv","--numstat","--no-renames","HEAD","--"]),
     call(["log","-1","--format=%h  %s"]),call(["worktree","list","--porcelain"]),call(["remote","get-url","origin"])]);
   if(request!==this.request||this.page!=="Git")return;
   if(!st||!st.startsWith("# branch.")){this.lines=["Git unavailable or this folder is not a repository."];c.notify();return}
   const lines=st.replace(/\n$/,"").split("\n"),field=k=>lines.find(x=>x.startsWith("# branch."+k+" "))?.split(" ").slice(2).join(" ");
   const branch=field("head"), initial=field("oid")==="(initial)",up=field("upstream"),ab=field("ab")?.match(/^\+(\d+) -(\d+)$/);
   const files=lines.filter(x=>!x.startsWith("# ")).map(x=>x.startsWith("? ")?("?"+x):x.slice(2,4)+" "+x.split(" ").slice(({1:8,2:9,u:10})[x[0]]||2).join(" "));
   const m=remote?.trim().match(/^(?:git@github[.]com:|https:\/\/github[.]com\/|ssh:\/\/git@github[.]com\/)([a-z0-9_.-]+\/[a-z0-9_.-]+?)(?:[.]git)?$/i);
   this.github=m?"https://github.com/"+m[1]:null;
   const totals=[0,0];let binary=0;
   for(const x of (stats||"").split("\n")){if(x.startsWith("-\t"))binary++;const n=x.match(/^(\d+)\t(\d+)\t/);if(n){totals[0]+=Number(n[1]);totals[1]+=Number(n[2])}}
   if(stats!==null&&!binary&&!initial&&branch&&branch!=="(detached)"&&this.folder.startsWith(remoteHome+"/"))
    setShared("studio.gitSnapshot",{branch,folder:this.folder,machine:this.s.machine,changes:files.length,added:totals[0],removed:totals[1],time:Date.now(),ahead:ab?.[1],behind:ab?.[2]});
   this.lines=[branch+(up?" · "+up+" (cached)"+(ab?" ↑"+ab[1]+" ↓"+ab[2]:""):" · no upstream"),this.folder,
    files.length+" changed · "+files.filter(x=>![".","?"," "].includes(x[0])).length+" staged · "+files.filter(x=>x[1]!==".").length+" unstaged / new",
    initial?"Initial commit pending":stats===null?"Diff unavailable":"Tracked lines  +"+totals[0]+" −"+totals[1]+(binary?" · "+binary+" binary":""),
    ...(initial?[]:[log?.trim()||"Commit unavailable"]),
    ...(trees===null?["Worktrees unavailable"]:trees.split("\n").filter(l=>l.startsWith("worktree ")).map(l=>l.slice(9))),
    ];
   c.notify();
  });
 }
 render(){
  const t=theme(),s=this.s;
  const root=v_flex().size_full().p(18).gap(10).bg(t.popover).text_size(13).text_color(t.foreground);
  root.track_focus(this.handle).on_key_down((e,c)=>{
   if(e.key==="escape"){this.transition();close();c.stop_propagation();return}
   if(e.key==="space"&&e.modifiers.alt&&this.summary&&["Handoff","Review with","Verify with"].includes(this.page)){
    this.setPreview(!this.preview,c);c.stop_propagation();return;
   }
   if(this.page==="Git"&&e.key==="enter"){c.stop_propagation();this.changes();return}
   if(e.key==="enter"&&!this.editing&&this.page==="Handoff"&&this.submit){c.stop_propagation();this.submit(c)}
  });
  const list=v_flex().id("list-"+this.page).flex_1().min_h(0).overflow_y_scrollbar().mode("hover");
  let idx=0;
  const row=(name,hint,action)=>list.child(h_flex().id("r"+idx++).h(38).flex_none().px(10).gap(9).items_center().rounded(7).cursor_pointer().hover(b=>b.bg(t.hover)).on_click(action)
    .child(div().flex_1().min_w(0).truncate().tooltip(name).child(name)).child(div().text_color(t.muted).text_size(12).child(hint)));
  const line=text=>list.child(div().px(10).py(7).text_color(t.muted).child(text));
  const page=(name,c)=>this.setPage(name,c);
  root.child(h_flex().items_center().px(8).child(div().font_semibold().text_size(18).flex_1().child(this.page))
   .child(div().id("back").cursor_pointer().p(6).on_click((_,c)=>this.preview?this.setPreview(false,c):["Actions","Session"].includes(this.page)?close():page("Actions",c)).child(["Actions","Session"].includes(this.page)?"Close":"← Back")));
  const wt=action=>{close();openOverlay({mod:"worktree",kind:"dialog",width:560,height:action==="open"?480:340,props:{space:s.id,folder:this.folder,action}})};
  if(this.page==="Session"){
   const {space,tab,terminal}=this.target;
   const owner=spaces().find(x=>x.id===space),entry=owner?.tabs.find(x=>x.id===tab);
   const select=()=>{
    if(terminal&&!panes().some(x=>x.tab===tab&&x.terminal===terminal))return false;
    if(!selectTab(space,tab))return false;
    if(terminal)run("pane.focus",{terminal});return true;
   };
   if(!entry)return root.child(div().child("Session closed"));
   line(owner.name+" · "+entry.name);
   row("Open","",()=>{if(select())close()});
   if(terminal)row("Peek","",()=>{close();run("terminal.peek",{terminal})});
   if(owner.machine===machine)for(const name of ["Review with","Verify with","Handoff"])row(name+"…","",(_,c)=>{
    if(!select())return notify({title:"Reopen the session"});
    c.timer.after(100,ctx=>{
     const f=focused();if(f?.space!==space||f.tab!==tab||terminal&&f.terminal!==terminal)return notify({title:"Select the target session first"});
     this.s=owner;this.folder=f.cwd||owner.folder;page(name,ctx);
    });
   });
   for(const [label,cmd] of [["Rename","tab.rename"],["Move to background","tab.settle"],["Close session","tab.close"]])
    row(label,"",()=>{close();run(cmd,{id:tab})});
  }else if(this.page==="Git"){
   this.changes=()=>{close();run("layout.select",{stack:"panel-body",child:"changes"});run("layout.show",{id:"panel"})};
   row("View changes","Native diff  ↵",this.changes);
   row("Refresh local status","No fetch",(_,c)=>this.git(c));
   row("Open worktree","↗",()=>wt("open"));row("New worktree","↗",()=>wt("new"));
   if(this.github)for(const [name,path] of [["Repository",""],["Pull requests","/pulls"]])row(name,"Copy GitHub link",(_,c)=>{c.write_to_clipboard(this.github+path);notify({title:"Link copied"})});
   for(const x of this.lines||[])line(x);
  }else if(["Review with","Verify with","Handoff"].includes(this.page)){
   const copy=this.page==="Handoff",state=this.summary;
   if(this.error){line(this.error);row("Retry","",(_,c)=>this.context(c))}
   else if(!state)line("Reading local Git status…");
   else if(this.preview){
    for(const text of this.brief().split("\n"))line(text);
    row("Back to details","",(_,c)=>{this.setPreview(false,c)});
   }else{
    line(this.folder+" · "+state.head+(copy||!this.scope?" · "+state.files.length+" changed":""));
    if(!copy){
     for(const [i,x] of scopes.entries())row(x,i===this.scope?"✓":"",(_,c)=>{this.transition();this.scope=i;c.notify()});
     if(this.scope===1||this.scope===3)list.child(Input.new(this.scope===1?this.base:this.pr).h(36).flex_none().px(10).bg(t.chrome).text_color(t.foreground));
     if(this.scope===3)line(state.repo||"No supported GitHub origin");
     if(this.scope===2)line(state.oid);
     const options=h_flex().gap(4).px(6).h(36).flex_none().items_center();
     this.reviewers.forEach(([name,warning],i)=>options.child(div().id("reviewer"+i).rounded(8).px(10).py(6).cursor_pointer()
      .bg(this.reviewer===i?t.selected:t.popover).text_color(this.reviewer===i?t.accent:t.foreground)
      .hover(b=>b.bg(t.hover)).tooltip(warning||name).on_click((_,c)=>{this.transition();this.reviewer=i;c.notify()}).child(name)));
     list.child(options);
    }
    for(const field of copy?[this.intent,this.notes]:[this.intent])list.child(Input.new(field).h(36).flex_none().px(10).rounded(8).bg(t.chrome).text_color(t.foreground));
    if(copy){line("Up to 30 paths · No chat or file contents");for(const f of state.files.slice(0,4))line(f)}
    else line([this.reviewers[this.reviewer]?.[1],"Instructions only · Paste and send manually"].filter(Boolean).join(" · "));
    row("Preview full brief","⌥ Space",(_,c)=>{this.setPreview(true,c)});
   }
   if(state&&(copy||this.reviewers.length)){
    const title=copy?"Copy handoff brief":"Copy brief & open "+this.reviewers[this.reviewer][0];
    root.child(list).child(h_flex().id("submit").h(40).flex_none().rounded(20).items_center().justify_center().bg(t.solid).text_color(t.solid_foreground).font_semibold().cursor_pointer().opacity(this.busy?0.6:1).on_click((_,c)=>this.submit(c)).child(this.busy?"Checking checkout…":title));
    return root;
   }
   if(this.catalogError&&!copy)line("Agent definitions unavailable");
  }else if(this.page==="Templates"){
   line("Copy a task brief. Add your instructions before sending.");
   for(const [k,v] of Object.entries(prompts))row(k,"Copy",(_,c)=>{c.write_to_clipboard(v);close();notify({title:k+" copied"})});
  }else{
   if(this.folder&&s){
     if(s.machine===machine){
      for(const [name,hint] of [["Review with","⇧⌘R"],["Verify with","⇧⌘V"],["Handoff","⇧⌘H"]])row(name+"…",hint,(_,c)=>page(name,c));
      row("Open terminal here","Terminal",()=>{close();run("tab.new",{space:s.id,folder:this.folder,name:"Terminal"})});
     }
     row("Git & worktrees",s.branch||"Local status",(_,c)=>this.git(c));
     row("Hide current tab","Keep running",()=>{close();run("tab.settle")});
   }
   if(s)line("Close space ends its terminals. Hide keeps them running.");
   row("Task templates","Copy only",(_,c)=>page("Templates",c));
   row("Open project","⇧⌘O",()=>{close();run("mod.open",{name:"studio-project"})});
   for(const w of spaces())for(const tab of w.tabs.filter(x=>x.settled))row(w.name+" / "+tab.name,"Restore",()=>{if(selectTab(w.id,tab.id))close()});
   line("⌃V   Paste an image into a remote terminal.   ⌘⇧P   All commands.");
  }
  return root.child(list);
 }
}
