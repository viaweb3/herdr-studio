import {machine,remoteHome,projectsDir,treesDir} from "./profile.js";
import {View,div,svg} from "gpui-kit";
import {h_flex,v_flex,InputState,Input,ScrollHandle} from "gpui-base";
import {shared,setShared,theme,run,spaces,props,exec,closeOverlay,openOverlay,checking} from "herdr";
const host=machine, home=remoteHome;
const scan='import os,json; print(json.dumps(sorted(d.name for d in os.scandir(".") if not d.name.startswith(".") and d.is_dir())))';
const close=()=>closeOverlay(props().overlay);
const clean=p=>{
 const parts=[];
 for(const x of p.split("/")){
   if(x==="..")parts.pop();
   else if(x&&x!==".")parts.push(x);
 }
 return "/"+parts.join("/");
};
const parent=p=>p.slice(0,p.lastIndexOf("/"))||"/";
export default class Projects extends View {
 init(_,cx){
   this.scroll=ScrollHandle.new();this.handle=cx.focus_handle();this.handle.focus();
   this.input=InputState.new({placeholder:"Search folders or paste an absolute path"});
   this.input.on("change",(_,c)=>{if(this.saved&&this.loading){this.req++;this.loading=false}this.at=-1;this.scroll.scroll_to_item(0);c.notify()});
   this.input.on("submit",(_,c)=>this.open(c));
   this.input.focus();
   this.load(props()?.initial||shared("studio.directory:"+machine)||projectsDir,cx);
 }
 load(path,cx){
   path=clean(path);
   const id=this.req=(this.req||0)+1;
   this.saved=false;this.path=path;this.loading=true;this.error=false;this.names=[];this.at=-1;
   this.input.set_value("");
   if(checking()){this.loading=false;return}
   cx.spawn(async ctx=>{
     try{
       const r=await exec("python3",["-c",scan],{on:host,cwd:path,timeout:8000});
       if(id!==this.req)return;
       if(r.code)throw Error();
       this.names=JSON.parse(r.stdout);
       if(path.startsWith(home+"/")||path===home)setShared("studio.directory:"+machine,path);
     }catch{if(id!==this.req)return;this.error=true}
     this.loading=false;ctx.notify();
   });
 }
 direct(){
   const q=this.input.value().trim();
   return q.startsWith("/")?q:q==="~"||q.startsWith("~/")?home+q.slice(1):null;
 }
 rows(){
   const q=this.input.value().trim().toLowerCase();
   const pinned=shared("studio.pins:"+machine)||[], recent=shared("studio.recent:"+machine)||[];
   const base=this.saved?[...new Set([...pinned,...recent])]:this.names;
   if(this.direct())return [];
   return base.filter(n=>{let i=0;for(const ch of (this.saved?(n.startsWith(home+"/")?n.slice(home.length+1):n):n).toLowerCase())if(ch===q[i])i++;return i===q.length})
     .sort((a,b)=>Number(b.toLowerCase().startsWith(q))-Number(a.toLowerCase().startsWith(q)));
 }
 get index(){return this.at<0 && this.input.value().trim()?0:this.at}
 child(n){return this.saved?n:(this.path==="/"?"":this.path)+"/"+n}
 pin(path,c){
   const pins=shared("studio.pins:"+machine)||[];
   setShared("studio.pins:"+machine,pins.includes(path)?pins.filter(p=>p!==path):[path,...pins]);
   this.at=-1;c.notify();
 }
 open(cx){
   if(this.loading)return;
   const direct=this.direct();
   if(direct){this.load(direct,cx);cx.notify();return}
   const q=this.input.value().trim(),n=this.rows()[this.index];
   if((this.error&&!this.saved)||((q||this.saved)&&!n))return;
   const folder=n?this.child(n):this.path;
   if(this.saved){
     const id=++this.req;this.loading=true;
     cx.spawn(async c=>{
       try{
         const r=await exec("test",["-d",folder],{on:host,timeout:5000});
         if(id!==this.req)return;
         if(r.code)throw Error();
         this.launch(folder);
       }catch{if(id!==this.req)return;this.loading=false;this.error=true;c.notify()}
     });return;
   }
   this.launch(folder);
 }
 launch(folder){
   folder=clean(folder);
   if(folder.startsWith(home+"/")||folder===home)setShared("studio.recent:"+machine,[folder,...(shared("studio.recent:"+machine)||[]).filter(p=>p!==folder)].slice(0,12));
   const s=spaces().find(x=>x.machine===host&&x.folder&&clean(x.folder)===folder);
   const session=props()?.session;
   close();
   if(session)openOverlay({mod:"studio-session",kind:"dialog",width:560,height:554,props:{folder}});
   else if(s)run("space.select",{id:s.id});
   else run("space.new",{machine:host,folder,name:folder.split("/").pop()||host});
 }
 render(){
   const t=theme(),rows=this.rows(),path=this.path;
   const ico=(n,c=t.muted)=>svg("mods/workspace-chrome/"+n+".svg").size(16).text_color(c);
   const button=(id,fn)=>h_flex().id(id).rounded(7).px(6).h(27).items_center().cursor_pointer().hover(h=>h.bg(t.hover)).on_click(fn);
   const root=v_flex().id("project").size_full().bg(t.popover).p(15).text_size(14).text_color(t.foreground).track_focus(this.handle)
     .on_key_down((e,c)=>{
       if(e.key==="escape"){this.req++;close()}
       else if(e.key==="down"||e.key==="up")this.at=Math.min(rows.length-1,Math.max(-1,this.index+(e.key==="down"?1:-1)));
       else if(e.key==="right"&&rows[this.index])this.load(this.child(rows[this.index]),c);
       else if(e.key==="left"&&!this.input.value())this.load(parent(path),c);
       else return;
       if(this.at>=0)this.scroll.scroll_to_item(this.at);
       c.stop_propagation();c.notify();
     });
   root.child(h_flex().h(33).items_center().px(9).child(div().flex_1().font_semibold().text_size(19).child("Open project"))
     .child(button("x",()=>{this.req++;close()}).child(ico("x"))));
   root.child(h_flex().h(40).items_center().px(9).gap(9).text_size(13).text_color(t.muted)
     .child(div().size(7).rounded_full().bg(this.error?t.blocked:this.loading?t.dim:t.done)).child(host).child(div().flex_1()).child(button("saved",(_,c)=>{if(this.saved){this.load(this.path,c);c.notify();return}this.req++;this.loading=false;this.error=false;this.saved=true;this.at=-1;this.input.set_value("");c.notify()}).child(this.saved?"Browse":"Pinned & recent")));
   root.child(h_flex().h(40).flex_none().mx(7).px(12).gap(9).bg(t.chrome).rounded(9).border(1).border_color(t.border).items_center()
     .child(ico("search")).child(Input.new(this.input).flex_1().h_full().text_color(t.foreground)));
   const nav=h_flex().h(49).flex_none().px(6).items_center().text_size(13).text_color(t.muted)
     .child(button("up",(_,c)=>this.load(parent(path),c)).tooltip("Up").child(ico("chevron-left")))
     .child(button("home",(_,c)=>this.load(home,c)).child("Home")).child(ico("chevron-right"))
     .child(div().flex_1().truncate().text_color(t.foreground).tooltip(path).child(path.startsWith(home+"/")?path.slice(home.length+1):path));
   nav.child(button("works",(_,c)=>this.load(projectsDir,c)).child("Projects")).child(button("trees",(_,c)=>this.load(treesDir,c)).child("Worktrees"));
   root.child(this.saved?div().p(12).text_color(t.muted).child(this.error?"Unavailable folder · choose another":"Pinned & recent"):nav);
   const list=v_flex().id("dirs"+path).flex_1().min_h(0).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll);
   if(!rows.length)list.child(div().p(12).text_color(t.muted).child(this.loading?"Loading…":this.direct()?"Press Enter to browse this path":this.saved?"No saved matches":this.error?"Cannot open folder. Check SSH or go up.":this.input.value()?"No matches":"No subfolders"));
   rows.forEach((n,i)=>{
     const on=i===this.index;
     const r=h_flex().id("entry"+i).h(44).flex_none().rounded(8).px(11).gap(12).items_center().cursor_pointer()
       .hover(h=>h.bg(on?t.raised:t.hover)).on_click((_,c)=>{this.at=on?-1:i;c.notify()})
       .child(ico("folder",on?t.accent:t.muted)).child(div().flex_1().truncate().child(n));
     const full=this.child(n), pinned=(shared("studio.pins:"+machine)||[]).includes(full);
     r.child(button("pin"+i,(_,c)=>{c.stop_propagation();this.pin(full,c)}).tooltip(pinned?"Unpin":"Pin").child(ico("pin",pinned?t.accent:t.dim)));
     if(on)r.bg(t.raised).text_color(t.accent).child(ico("check",t.accent));
     r.child(button("go"+i,(_,c)=>{c.stop_propagation();this.load(this.child(n),c)}).tooltip("Browse folder").child(ico("chevron-right")));
     list.child(r);
   });
   const enabled=!this.loading&&(this.direct()||((!this.error||this.saved)&&((!this.saved&&!this.input.value().trim())||!!rows[this.index])));
   return root.child(list).child(h_flex().h(52).flex_none().border_t(1).border_color(t.border).pt(12).items_center().gap(12).px(6)
     .child(div().flex_1().text_size(12).text_color(t.muted).child("↑ ↓   Select     →   Browse"))
     .child(button("cancel",()=>{this.req++;close()}).child("Cancel"))
     .child(button("open",(_,c)=>this.open(c)).px(16).h(36).rounded(18).bg(t.solid).text_color(t.solid_foreground)
       .hover(h=>h.bg(t.solid).opacity(0.88)).opacity(enabled?1:0.45).child(this.direct()?"Browse path":props()?.session?"Choose agent":rows[this.index]?"Open project":"Open this folder")));
 }
}
