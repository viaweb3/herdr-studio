import {machine,remoteHome,projectsDir,treesDir} from "./profile.js";
import {View,div,svg,image} from "gpui-kit";
import {h_flex,v_flex} from "gpui-base";
import {run,theme,props,spaces,agents,terminals,panes,layout,openOverlay,machines,shared,focused,nextCommand,notify} from "herdr";
const ico=(n,c)=>svg("mods/workspace-chrome/"+n+".svg").size(16).flex_none().text_color(c);
const open=name=>run("mod.open",{name:"studio-"+name});
const priority={error:0,blocked:1,done:2};
function pending(){
 const list=agents().filter(a=>a.status in priority);
 const ps=panes(),ss=spaces();
 for(const x of terminals()){
  if(x.status!=="error"&&x.report?.state!=="error"&&!(x.state==="finished"&&x.reason!=="killed"&&Number(x.exit_code)>0&&![130,143].includes(Number(x.exit_code))))continue;
  const pane=ps.find(p=>p.terminal===x.address),s=ss.find(w=>w.tabs.some(t=>t.id===pane?.tab));
  if(!s)continue;
  const i=list.findIndex(a=>a.address===x.address);
  if(i>=0){list[i]={...list[i],status:"error"};continue}
  list.push({address:x.address,tab:pane.tab,space:s.id,space_name:s.name,program:x.program,status:"error",title:pane.title,failedPane:pane.pane});
 }
 return list.sort((a,b)=>priority[a.status]-priority[b.status]);
}
const elapsed=since=>!since?"":Date.now()-since<60000?"<1m":Math.floor((Date.now()-since)/60000)+"m";
function selectTab(space,id){
 const tab=spaces().find(s=>s.id===space)?.tabs.find(t=>t.id===id);
 if(!tab)return false;
 run("space.select",{id:space});
 if(tab.settled)run("tab.unsettle",{id});
 run("tab.select",{id});
 return true;
}
function jump(a){
 if(a.tab){
  if(!selectTab(a.space,a.tab))return;
 }else if(a.space){
  if(!spaces().some(s=>s.id===a.space))return;
  run("space.select",{id:a.space});
 }
 if(a.failedPane)run("pane.focus",{pane:a.failedPane});
 else run("agent.focus",{terminal:a.address});
}
const menu=(space,tab,terminal)=>openOverlay({mod:"studio-tools",kind:"dialog",width:440,height:464,props:{page:"Session",target:{space,tab,terminal}}});
export default class Sidebar extends View {
  init(_,cx){
    this.fold=new Set();
    if(props()?.part!=="status"){
      const tick=c=>{if(agents().some(a=>a.status==="working"||a.status==="blocked"))c.notify();c.timer.after(60000,tick)};
      cx.timer.after(60000,tick);
    }
    this.status=props()?.part==="status";
    if(!this.status&&props())cx.spawn(async()=>{
      for(;;){
        const k=await nextCommand();
        if(k==="attention"){const q=pending(),current=focused()?.terminal,i=q.findIndex(a=>a.address===current);const a=q[i+1]||q[0]; if(a)jump(a);else notify({title:"Nothing needs attention"})}
      }
    });
  }
  render(){
    const t=theme(), all=spaces(), s=all.find(x=>x.active), team=agents();
    if(this.status){
      const n=s?.tabs.filter(t=>!t.settled).length||0;
      const bar=h_flex().size_full().border_t(1).border_color(t.border).px(20).gap(7).items_center().text_size(12).text_color(t.muted);
      if(s&&(s.folder||(focused()?.space===s.id&&focused()?.cwd)))bar.child(h_flex().id("git").items_center().gap(7).p(4).rounded(6).cursor_pointer().hover(h=>h.bg(t.hover)).tooltip("Git status and worktrees").on_click(()=>openOverlay({mod:"studio-tools",kind:"dialog",width:556,height:510,props:{page:"Git"}})).child(ico("git-branch",t.muted)).child(div().truncate().child(s.branch||"Git")));
      const g=shared("studio.gitSnapshot");
      if(g&&s&&g.branch===s.branch&&g.machine===s.machine&&g.folder===(focused()?.cwd||s.folder)&&Date.now()-g.time<300000){
        const summary=(g.ahead||g.behind?"↑"+(g.ahead||0)+" ↓"+(g.behind||0)+"   ":"")+"+"+g.added+" −"+g.removed+"   "+g.changes+" changed";
        bar.child(div().id("snapshot").text_size(12).tooltip("Last local check · "+new Date(g.time).toLocaleTimeString()).child(summary+" · cached"));
      }
      const online=machines().find(m=>m.name===machine)?.layout;
      if(online==="ready"&&s?.machine===machine)bar.child(div().size(7).rounded_full().bg(t.done));
      if(online!=="ready")bar.child(div().text_color(t.blocked).child(online==="loading"?"Connecting…":machine+" offline"));
      return bar.child(div().flex_1()).child(ico("layers",t.muted)).child(n+(n===1?" tab":" tabs"));
    }
    const slim=(layout()?.children?.[0]?.size?.px??254)<185;
    const root=v_flex().size_full().px(slim?4:12).pt(10).gap(2).text_size(14).text_color(t.foreground);
    const row=(id,label,mark,action)=>h_flex().id(id).h(36).flex_none().items_center().gap(10).px(slim?4:10).rounded(8)
      .cursor_pointer().hover(h=>h.bg(t.hover)).on_click(action).child(mark)
      .when(slim,b=>b.justify_center()).when(!slim,b=>b.child(div().flex_1().min_w(0).truncate().child(label)));
    const tiny=x=>div().text_size(12).text_color(t.muted).child(x);
    const group=(name,action)=>h_flex().h(35).flex_none().mt(16).items_center().pl(slim?0:10)
      .when(!slim,b=>b.child(div().flex_1().text_size(12).font_semibold().text_color(t.muted).child(name)))
      .child(div().id(name).size(28).flex().items_center().justify_center().cursor_pointer().rounded(6).hover(h=>h.bg(t.hover)).on_click(action).child(ico("plus",t.muted)));
    for(const [key,title,g,k] of [["session","New session","square-pen","⌘N"],["switch","Search","search","⌘P"]])
      root.child(row(key,title,ico(g,t.muted),()=>open(key)).tooltip(title).when(!slim,b=>b.child(tiny(k))));
    root.child(row("tools","Actions",ico("layers",t.muted),()=>open("tools")).tooltip("Studio actions").when(!slim,b=>b.child(tiny("⇧⌘K"))));
    const list=v_flex().id("studio-list").flex_1().min_h(0).overflow_y_scrollbar().mode("hover");
    const needs=pending();
    if(needs.length){
      if(!slim)list.child(tiny("Needs attention · "+needs.length).mt(18).mx(10).mb(5).font_semibold());
      for(const a of needs){
        const tab=all.find(x=>x.id===a.space)?.tabs.find(t=>t.id===a.tab);
        const title=(tab?.named&&tab.name)||(a.title!==a.address&&a.title)||a.tab_name||a.space_name, program=a.program?.name||a.app||"Agent";
        const label=v_flex().min_w(0).child(div().truncate().child(title)).child(tiny([program,a.space_name,elapsed(a.since)].filter(Boolean).join(" · ")).truncate());
        list.child(row("need"+a.address,label,ico(a.status==="error"?"x":a.status==="blocked"?"clock":"circle-check",a.status==="error"?t.ansi1:t[a.status]),()=>jump(a)).h(slim?36:49)
          .tooltip(program+" · "+title+" · "+a.space_name).on_mouse_down("right",(_,c)=>{c.stop_propagation();menu(a.space,a.tab,a.address)})
          .when(!slim,b=>b.child(tiny(a.status==="error"?"Failed":a.status==="blocked"?"Input":"Done").text_color(a.status==="error"?t.ansi1:t[a.status]))));
      }
    }
    list.child(group("Projects",()=>open("project")));
    if(!all.length&&!slim){
      list.child(tiny("Remote workspace · "+machine).mx(10).mb(4));
      list.child(row("open","Open project",ico("folder-plus",t.muted),()=>open("project")).child(tiny("⇧⌘O")));
      const paths=[...new Set([...(shared("studio.pins:"+machine)||[]),...(shared("studio.recent:"+machine)||[])])].slice(0,5);
      if(paths.length)list.child(tiny("Pinned & recent").mt(14).mx(10));
      for(const path of paths)list.child(row(path,path.split("/").pop(),ico("folder",t.muted),()=>openOverlay({mod:"studio-project",kind:"dialog",width:612,height:524,props:{initial:path}})).tooltip(path));
    }
    for(const x of all){
      const folded=this.fold.has(x.id);
      const arrow=div().id("fold"+x.id).p(2).cursor_pointer().child(ico(folded?"chevron-right":"chevron-down",t.muted))
        .on_click((_,c)=>{c.stop_propagation();if(folded)this.fold.delete(x.id);else this.fold.add(x.id);c.notify()});
      const r=row(x.id,x.name,slim?ico("folder",t.foreground):arrow,()=>run("space.select",{id:x.id}))
        .tooltip((x.machine||"This Mac")+" · "+x.folder)
        .on_mouse_down("right",(_,cx)=>{cx.stop_propagation();openOverlay({mod:"sheet-side",kind:"popup",width:216,height:260,props:{menu:"space",space:x.id}})});
      if(x.active)r.bg(t.selected).font_semibold();
      list.child(r);
      if(folded||slim)continue;
      for(const tab of x.tabs){
        if(tab.settled)continue;
        const children=team.filter(a=>a.tab===tab.id);
        for(const a of children.length?children:[null]){
          const need=needs.find(n=>a?n.address===a.address:n.tab===tab.id);
          const title=tab.named?tab.name:a?.title&&a.title!==a.address?a.title:"Terminal "+tab.index;
          const label=a?.program?.name&&title!==a.program.name?a.program.name+" · "+title:title;
          const active=tab.active&&x.active;
          const item=row("task"+(a?.address||tab.id),label,ico("terminal",a?.status==="working"?t.accent:t.muted),
            ()=>a?jump(a):selectTab(x.id,tab.id)).ml(16).h(31).text_size(13).text_color(active?t.foreground:t.muted).tooltip(label);
          if(need)item.child(div().size(6).rounded_full().bg(need.status==="error"?t.ansi1:t[need.status]));
          else if(a?.status==="working")item.child(tiny(elapsed(a.since||tab.working_since)||"Active").text_color(t.accent));
          item.on_mouse_down("right",(_,c)=>{
            c.stop_propagation();
            menu(x.id,tab.id,a?.address||panes().find(p=>p.tab===tab.id)?.terminal);
          });
          list.child(item);
        }
      }
    }
    const hidden=all.flatMap(x=>x.tabs.filter(tab=>tab.settled).map(tab=>({x,tab})));
    if(hidden.length&&!slim)list.child(tiny("Background · "+hidden.length).mt(18).mx(10).mb(5).font_semibold());
    for(const {x,tab} of hidden)list.child(row("restore"+tab.id,tab.named?tab.name:x.name+" · "+tab.name,ico("archive",t.muted),()=>selectTab(x.id,tab.id)).tooltip("Restore · "+x.name));
    return root.child(list);
  }
}
