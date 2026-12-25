import {machine,remoteHome,projectsDir,treesDir} from "./profile.js";
import {View,div,svg,image} from "gpui-kit";
import {h_flex,v_flex,Input,InputState} from "gpui-base";
import {appHome,readTextFile,theme,run,spaces,machines,props,closeOverlay,openOverlay,checking} from "herdr";
const host=machine;
const close=()=>closeOverlay(props().overlay);
export default class Sessions extends View {
 choose(){close();openOverlay({mod:"studio-project",kind:"dialog",width:612,height:524,props:{session:true}})}
 init(_,cx){
   this.handle=cx.focus_handle();this.handle.focus();this.at=0;
   this.tools=[];
   if(!checking())cx.spawn(async c=>{
    try{this.tools=JSON.parse(await readTextFile(appHome()+"/mods/studio-session/agents.json"));if(this.tools.length!==5)throw Error()}
    catch{this.tools=[];this.failed=true}
    c.notify();
   });
   this.space=spaces().find(x=>x.active&&x.machine===host);
   this.folder=props()?.folder||this.space?.folder;
   this.name=InputState.new({placeholder:"Session name (optional)"});
   this.name.on("focus",()=>{this.typing=true});this.name.on("blur",()=>{this.typing=false});
   this.wt=false;
   this.name.on("submit",()=>this.start(this.at));
   if(!checking()&&!this.folder)cx.timer.after(1,()=>{if(props()?.overlay)this.choose()});
 }
 start(i){
   if(this.started||!this.tools[i])return;
   const [label,,argv]=this.tools[i];
   if(!machines().some(m=>m.name===host&&m.layout==="ready"))return;
   const name=this.name.value().trim()||label;
   if(!this.folder){this.choose();return}
   const folder=this.folder;
   const s=spaces().find(x=>x.machine===host&&x.folder===folder);
   this.started=true;
   const cmd=argv?{argv}:{};
   close();
   if(this.wt){
     openOverlay({mod:"worktree",kind:"dialog",width:510,height:340,props:{folder,machine:host,action:"new",tab:name,...cmd}});
     return;
   }
   if(s){
     run("space.select",{id:s.id});
     run("tab.new",{space:s.id,folder,name,...cmd});
   }else run("space.new",{machine:host,folder,name:folder.split("/").pop()||host,tab:name,...cmd});
 }
 render(){
   const t=theme(),ready=machines().some(m=>m.name===host&&m.layout==="ready");
   const icon=n=>svg("mods/workspace-chrome/"+n+".svg").size(17).text_color(t.muted);
   const root=v_flex().id("session").size_full().bg(t.popover).p(14).text_color(t.foreground).text_size(14).track_focus(this.handle)
     .on_key_down((e,cx)=>{
       if(e.key==="escape")close();
       else if(this.typing)return;
       else if(/^[1-5]$/.test(e.key)&&!e.modifiers.platform&&!e.modifiers.control&&!e.modifiers.alt){this.at=Number(e.key)-1;}
       else if(e.key==="down"||e.key==="up")this.at=(this.at+(e.key==="up"?4:1))%5;
       else if(e.key==="enter"&&ready)this.start(this.at);
       else return;
       cx.stop_propagation();cx.notify();
     });
   root.child(h_flex().items_center().px(9).h(35).child(div().flex_1().text_size(19).font_semibold().child("New session"))
     .child(div().id("close").p(5).cursor_pointer().on_click(close).child(icon("x"))));
   root.child(h_flex().h(42).items_center().px(10).gap(9).text_size(13).text_color(t.muted)
     .child(div().size(7).rounded_full().bg(ready?t.done:t.blocked))
     .child(div().truncate().child((ready?"Connected · ":"Disconnected · ")+host+"   /   "+(this.folder||"Choose a project first"))));
   if(!this.folder){
     return root.child(div().id("pick").m(10).p(12).rounded(9).cursor_pointer().bg(t.raised).text_color(t.accent)
       .on_click(()=>this.choose()).child("Choose a remote project  →"));
   }
   root.child(Input.new(this.name).h(34).px(10).mx(8).rounded(8).border(1).border_color(t.border).bg(t.chrome).text_color(t.foreground));
   const prefs=h_flex().items_center().gap(6).h(44).px(8).text_size(12);
   for(const [i,x] of ["Current checkout","New worktree"].entries())prefs.child(div().id("mode"+i).p(6).rounded(6).cursor_pointer().bg(this.wt===!!i?t.raised:t.popover).text_color(this.wt===!!i?t.accent:t.muted).on_click((_,c)=>{this.wt=!!i;this.handle.focus();c.notify()}).child(x));
   root.child(prefs.child(div().flex_1()).child(div().id("folder").cursor_pointer().text_color(t.accent).on_click(()=>this.choose()).child("Change project")));
   if(!this.tools.length)return root.child(div().p(16).child(this.failed?"Agent definitions unavailable":"Loading…"));
   this.tools.forEach(([name,key,argv,warning],i)=>{
     if(i===4)root.child(div().h(1).my(8).mx(10).bg(t.border));
     const active=i===this.at;
     const logo=key==="claude"?svg("icons/claude.svg").size(19).text_color(t.blocked):key?image("icons/"+key+".svg").size(20):icon("terminal");
     const row=h_flex().id("tool"+i).h(55).flex_none().rounded(9).px(13).gap(13).items_center().cursor_pointer()
       .hover(h=>h.bg(active?t.raised:t.hover)).on_click(()=>{if(ready)this.start(i)})
       .child(h_flex().size(35).items_center().justify_center().rounded(9).bg(t.chrome).border(1).border_color(t.border).child(logo))
       .tooltip(argv?argv.join(" "):"Login shell")
       .child(div().font_semibold().text_color(active?t.accent:t.foreground).child(name));
     if(warning)row.child(div().text_size(12).text_color(t.blocked).child(warning));
     if(!active)row.child(div().flex_1()).child(div().text_size(12).text_color(t.muted).child(String(i+1)));
     if(active)row.bg(t.raised).child(div().flex_1()).child(div().text_color(t.accent).child("↵"));
     root.child(row);
   });
   return root.child(div().flex_1()).child(h_flex().border_t(1).border_color(t.border).pt(12).px(9).text_size(12).text_color(t.muted)
     .child("1–5   Select      ↵   Start session").child(div().flex_1()).child("Esc   Cancel"));
 }
}
