import {View,div} from "gpui-kit";
import {Input,InputState,ScrollHandle,v_flex,h_flex} from "gpui-base";
import {theme,spaces,agents,panes,run,props,closeOverlay} from "herdr";
export default class Switch extends View {
 init(_,c){
  this.handle=c.focus_handle();this.scroll=ScrollHandle.new();this.at=0;
  this.input=InputState.new({placeholder:"Search projects, sessions or branches"});
  this.input.on("change",(_,cx)=>{this.at=0;this.scroll.scroll_to_item(0);cx.notify()});
  this.input.on("submit",()=>this.submit());
  this.input.focus();
 }
 rows(){
  const q=this.input.value().toLowerCase().trim().split(/\s+/),a=agents(),ps=panes(),out=[];
  for(const s of spaces()){
   const add=(name,detail,tab,agent)=>{
    const hay=[s.name,tab?ps.find(p=>p.tab===tab.id&&(!agent||p.terminal===agent.address))?.cwd||s.folder:s.folder,s.machine,name,detail,tab?.name,agent?.program?.name,agent?.title].join(" ").toLowerCase();
    if(q.every(k=>hay.includes(k)))out.push({s,tab,agent,name,detail});
   };
   add(s.name,s.branch||s.machine||"Local");
   for(const t of s.tabs){
    const team=a.filter(x=>x.tab===t.id);
    for(const x of team.length?team:[null]){
     const pane=ps.find(p=>p.tab===t.id&&(x?p.terminal===x.address:p.focused))||ps.find(p=>p.tab===t.id);
     const branch=pane?.branch||(!pane?s.branch:null);
     const title=t.named?t.name:x?.title&&x.title!==x.address?x.title:"Terminal "+t.index;
     add((x?.program?.name?x.program.name+" · ":"")+title,[s.name,branch,t.settled?"Background":""].filter(Boolean).join(" · "),t,x);
    }
   }
  }
  const term=q.join(" ");
  if(term){
   const rank=r=>{const n=r.name.toLowerCase();return n===term?0:n.startsWith(term)?1:n.includes(term)?2:3};
   out.sort((a,b)=>rank(a)-rank(b));
  }
  return out;
 }
 clamp(rows){
  this.at=Math.max(0,Math.min(this.at,rows.length-1));
 }
 submit(){
  const rows=this.rows();this.clamp(rows);this.go(rows[this.at]);
 }
 go(r){
  if(!r||this.closed)return;
  this.closed=true;
  closeOverlay(props().overlay);
  run("space.select",{id:r.s.id});
  if(r.tab?.settled)run("tab.unsettle",{id:r.tab.id});
  if(r.tab)run("tab.select",{id:r.tab.id});
  if(r.agent)run("agent.focus",{terminal:r.agent.address});
 }
 render(){
  const t=theme(),rows=this.rows();
  this.clamp(rows);
  const list=v_flex().id("matches").flex_1().min_h(0).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll);
  if(!rows.length)list.child(div().p(16).text_color(t.muted).child(spaces().length?"No matches":"Open a project with ⇧⌘O"));
  rows.forEach((r,i)=>list.child(h_flex().id("match"+i).h(40).flex_none().items_center().gap(12).px(10).rounded(8)
   .bg(i===this.at?t.selected:t.popover).hover(b=>b.bg(t.hover)).cursor_pointer().on_click(()=>this.go(r))
   .tooltip((r.s.machine||"Local")+" · "+r.s.folder)
   .child(div().flex_1().min_w(0).truncate().child(r.name)).child(div().text_size(12).text_color(t.muted).truncate().child(r.detail))));
  return v_flex().size_full().p(14).gap(10).bg(t.popover).text_color(t.foreground).text_size(14).track_focus(this.handle)
   .on_key_down((e,c)=>{
    if(e.key==="escape"){c.stop_propagation();this.closed=true;closeOverlay(props().overlay);return}
    if(e.key==="enter"){c.stop_propagation();this.submit();return}
    if(!["up","down"].includes(e.key))return;
    this.at=Math.max(0,Math.min(rows.length-1,this.at+(e.key==="up"?-1:1)));
    this.scroll.scroll_to_item(this.at);c.stop_propagation();c.notify();
   }).child(Input.new(this.input).h(40).px(10).rounded(8).bg(t.chrome)).child(list)
   .child(div().px(8).text_size(12).text_color(t.muted).child("↑ ↓   Select      ↵   Switch      Esc   Cancel"));
 }
}
