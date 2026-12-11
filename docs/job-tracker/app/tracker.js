"use strict";

const M=globalThis.TrackerModel;
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const storagePrefix="ronu.jobs.design-preview.v1.";
const shortDate=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric"});
const fullDate=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric"});
function day(value,full=false){
  if(!value)return "—";
  const date=new Date(/^\d{4}-\d\d-\d\d$/.test(value)?value+"T12:00:00":value);
  return Number.isNaN(date.getTime())?"—":(full?fullDate:shortDate).format(date);
}
const titleCase=s=>s.slice(0,1).toUpperCase()+s.slice(1);
const initials=s=>s.trim().split(/\s+/).filter(x=>x!=="&").slice(0,2).map(x=>x[0]).join("").toUpperCase();
const stagePill=s=>`<span class="stage stage-${M.badge[M.stages.indexOf(s)]||"mapped"}">${esc(s)}</span>`;
const btn=(label,act,style="",id="")=>`<button type="button" class="btn ${style}" data-action="${act}"${id?' data-id="'+esc(id)+'"':""}>${esc(label)}</button>`;
const linkBtn=(label,act,id="")=>`<button type="button" class="link" data-action="${act}" data-id="${esc(id)}">${esc(label)}</button>`;
const detailsPair=(name,value)=>`<div><dt>${esc(name)}</dt><dd>${esc(value||"—")}</dd></div>`;
const opts=(pairs,selected)=>pairs.map(([value,name])=>`<option value="${esc(value)}"${value===selected?" selected":""}>${esc(name)}</option>`).join("");
const memory=new Map();
let persistent=true;
function readLocal(name,fallback){
  try{const v=localStorage.getItem(storagePrefix+name);if(v!==null){memory.set(name,v);return JSON.parse(v)}}catch{persistent=false}
  try {return memory.has(name)?JSON.parse(memory.get(name)):fallback} catch {return fallback}
}
function writeLocal(name,value){
  const json=JSON.stringify(value);memory.set(name,json);
  try{localStorage.setItem(storagePrefix+name,json)}catch{persistent=false}
}
const serverHost=location.origin==="https://jobs.ronu.one";
const demoId=location.hostname.endsWith(".chatgpt.site")?readLocal("active","alex"):"guest";
let serverUser=null,serverRevision=0,ready=!serverHost;
function loadDemo(){
  const saved=readLocal("data."+demoId,null);
  if(saved?.version===1&&Array.isArray(saved.positions)&&Array.isArray(saved.companies)){
    const {companies,contacts,positions,applications,prefs,tablePrefs,theme,lastId}=saved;
    return {...M.emptyWorkspace(),logs:saved.logs,companies,contacts,positions,applications,prefs,tablePrefs,theme:theme==="white"?"white":"dark",lastId};
  }
  try{
    const legacy=JSON.parse(localStorage.getItem("jt-demo-v1"));
    if(legacy&&Array.isArray(legacy.positions)&&Array.isArray(legacy.companies)&&Array.isArray(legacy.applications))return TrackerWire.normalizeDemo(legacy);
  }catch{}
  return M.sampleWorkspace(demoId);
}
function demoWithLogs(){
  const w=loadDemo();
  if(!Array.isArray(w.logs))w.logs=TrackerJournal.legacy(w);
  const active=new Set(w.applications.map(a=>a.positionId));
  for(const p of w.positions)if(!active.has(p.id))w.applications.push({id:"app-"+p.id,positionId:p.id,stage:"Mapped",updated:p.found||"",history:[]});
  return w;
}

let db=serverHost?M.emptyWorkspace():demoWithLogs();
const views=["dashboard","network","database","profile"];
const entryViews=["welcome","signin","signup"];
const isEntryView=v=>entryViews.includes(v);
function routeView(){
  const alias=new URL(location.href).searchParams.get("view");
  if(!alias)return "welcome";
  if(alias==="dc")return "network";
  return views.includes(alias)||isEntryView(alias)?alias:"dashboard";
}
let view=routeView();
let selectedPosition=db.positions[0]?.id||"",selectedCompany=db.companies[0]?.id||"",networkPosition="",selectedContact="";
let noticeTimer,panelForm=null,lastFocus=null;
const expandedPairs=new Set();
const closingOutcomes=TrackerLogFields.outcomes;
function mutate(work,preference,event){
  if(!ready)throw Error("Wait for your workspace to load.");
  const before=serverUser?db:demoWithLogs();
  const next=M.copy({...before,logs:[]});
  next.logs=before.logs||[];
  const result=work(next);
  const prefValue=w=>preference==="theme"?w.theme:preference==="positions"?w.prefs:w.tablePrefs?.[preference];
  let events;
  if(preference){
    const from=prefValue(before),to=prefValue(next);
    events=JSON.stringify(from)===JSON.stringify(to)?[]:[{type:preference==="theme"?"Appearance changed":"Table preferences changed",
      summary:preference==="theme"?"Appearance changed":preference+" table settings updated",step:false,changes:{[preference]:{from:from??"",to}}}];
  }else events=TrackerJournal.changes(TrackerJournal.collections(before),TrackerJournal.collections(next),event);
  db=next;
  if(!events.length)return result;
  if(serverUser)queueSave(preference,event);
  else{
    TrackerJournal.addLocal(db,events);writeLocal("data."+demoId,db);
    if(!persistent)notify("Browser storage is unavailable. Changes last for this visit.");
  }
  return result;
}
function applyTheme(){document.documentElement.dataset.theme=db.theme==="white"?"white":"dark"}
function notify(message){
  const box=$("notice");box.textContent=message;box.hidden=false;clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{box.hidden=true},3400);
}
function setView(v,write=true){
  if(!views.includes(v)&&!isEntryView(v))return;
  if(serverUser&&isEntryView(v)){v="dashboard";write="replace"}
  const switchingAccess=isEntryView(view)&&isEntryView(v);
  if(v!==view){openSettings.clear();if(panelForm)closePanelForm(false)}
  view=v;
  if(write){
    const u=new URL(location.href);
    if(v==="welcome"||(v==="dashboard"&&serverUser))u.searchParams.delete("view");else u.searchParams.set("view",v);
    if(v!=="database")u.searchParams.delete("sheet");else if(databaseSheet!=="Applications")u.searchParams.set("sheet",databaseSheet.toLowerCase());
    if(u.href!==location.href)history[write==="replace"?"replaceState":"pushState"](null,"",u);
  }
  render();
  if(!switchingAccess)window.scrollTo(0,0);
}
function detailsLabel(key){return key==="contacts"?"Contact details":"Position details"}
function renderPair(key,level,actions=""){
  return `<div class="record-pair" id="pair-${key}" data-size="${expandedPairs.has(key)?"expanded":"compact"}">
    ${renderTable(key,level,actions)}
    <aside class="pair-panel card" id="pane-${key}" aria-labelledby="label-${key}">
      <div class="pane-head"><h2 id="label-${key}">${detailsLabel(key)}</h2><button type="button" class="icon-control" data-action="size-pane" data-id="${key}" aria-controls="contents-${key}"></button></div>
      <div class="pair-contents" id="contents-${key}"><div class="pane-body pair-read"></div><div class="form-slot" hidden></div></div>
    </aside></div>`;
}
function contactDetail(c){
  const company=M.company(db,c.companyId),email=c.email||"",phone=c.phone||"";
  return `<article class="detail" data-person="${esc(c.id)}"><div class="hline detail-company"><span>${esc(company?.name)}</span>${btn("Edit contact","edit-contact","small",c.id)}</div>
    <h3 class="detail-title">${esc(c.name)}</h3>${c.title?`<p class="contact-title">${esc(c.title)}</p>`:""}
    <p class="compact-contact">${esc(email||phone||"")}</p><dl class="meta-grid contact-facts">${detailsPair("Email",email)}${detailsPair("Phone",phone)}</dl></article>`;
}
function sizeControl(button,expanded,label){
  const action=(expanded?"Compact ":"Expand ")+label.toLowerCase();
  button.textContent=expanded?"−":"+";button.setAttribute("aria-label",action);
  button.title=action;button.setAttribute("aria-expanded",String(expanded));
}
function paintPair(key){
  const pair=$("pair-"+key);if(!pair)return;
  const pane=$("pane-"+key),read=pane.querySelector(".pair-read"),slot=pane.querySelector(".form-slot");
  const editing=panelForm?.scope===key,expanded=expandedPairs.has(key),label=detailsLabel(key);
  pair.dataset.size=expanded?"expanded":"compact";
  $("label-"+key).textContent=editing?panelForm.title:label;
  const button=pane.querySelector("[data-action=size-pane]");
  sizeControl(button,expanded,label);
  const id=currentRow(key),item=key==="contacts"?db.contacts.find(c=>c.id===id):M.position(db,id);
  button.disabled=!item&&!editing;
  if(editing){
    const form=$("panel-form");if(form.parentElement!==slot)slot.append(form);
    form.hidden=!expanded;slot.hidden=!expanded;read.hidden=expanded;
    if(!expanded){read.textContent="Draft in progress.";read.removeAttribute("data-selected")}
    return;
  }
  read.hidden=false;slot.hidden=true;
  const open=new Set([...read.querySelectorAll("details[open]")].map(el=>el.dataset.section));
  const same=read.dataset.selected===id;read.dataset.selected=id;
  read.innerHTML=item?(key==="contacts"?contactDetail(item):detail(item)):
    `<p class="quiet empty-detail">${tableTotal(key)?"No matching ":"No "}${key==="contacts"?"contacts":"positions"}.</p>`;
  if(same)read.querySelectorAll("details").forEach(el=>{el.open=open.has(el.dataset.section)});
}
function paintSide(){
  const aux=$("side-panel"),form=$("panel-form"),slot=$("aux-form-slot"),editing=panelForm?.scope==="aux";
  aux.hidden=!editing;
  if(!panelForm||editing){if(form.parentElement!==slot)slot.append(form);form.hidden=!editing}
  if(editing){
    const expanded=expandedPairs.has("aux");$("pane-label").textContent=panelForm.title;
    sizeControl($("min-pane"),expanded,"Form");slot.hidden=!expanded;
  }else slot.hidden=true;
  document.querySelectorAll(".record-pair").forEach(pair=>paintPair(pair.id.slice(5)));
}
function focusPane(key){
  const pane=key==="aux"?$("side-panel"):$("pane-"+key);
  if(pane&&matchMedia("(max-width:700px)").matches)pane.scrollIntoView({block:"nearest"});
}
function togglePane(key){
  if(expandedPairs.has(key))expandedPairs.delete(key);else expandedPairs.add(key);
  if(key==="aux")paintSide();else {paintPair(key);sizePairedTable(key)}
  if(expandedPairs.has(key))focusPane(key);
}
function openPanelForm(title,content,foot,handlers={}){
  const requested=handlers.scope||(view==="network"?"network":view==="dashboard"?"positions":"aux");
  const scope=$("pane-"+requested)?requested:"aux";
  const previous=panelForm;if(previous&&previous.scope!==scope)closePanelForm(false);
  if(!panelForm)lastFocus=document.activeElement;
  const before=panelForm?.wasExpanded??expandedPairs.has(scope);
  panelForm={...handlers,title,scope,wasExpanded:before};expandedPairs.add(scope);
  $("form-fields").innerHTML=content;$("form-error").textContent="";$("form-error").hidden=true;$("form-footer").innerHTML=foot;
  paintSide();if(scope!=="aux")sizePairedTable(scope);
  $("form-fields").scrollTop=0;focusPane(scope);
  const fields=$("form-fields"),target=fields.querySelector("[data-autofocus]")||fields.querySelector("input:not([type=hidden]),textarea,select");
  target?.focus({preventScroll:true});
}
function formError(msg){$("form-error").textContent=msg;$("form-error").hidden=false}
function closePanelForm(focus=true){
  if(!panelForm)return;
  const {scope,wasExpanded}=panelForm;panelForm=null;
  if(wasExpanded)expandedPairs.add(scope);else expandedPairs.delete(scope);
  $("aux-form-slot").append($("panel-form"));
  $("form-fields").replaceChildren();$("form-footer").replaceChildren();$("form-error").hidden=true;
  paintSide();if(scope!=="aux")sizePairedTable(scope);
  if(focus&&lastFocus?.isConnected)lastFocus.focus({preventScroll:true});
}
const cancelButton='<button type="button" class="btn" data-form-action="cancel">Cancel</button>';
function submitButton(label){return `<button type="submit" class="btn primary" id="form-submit">${esc(label)}</button>`}
function openAddMenu(){
  const menu=$("add-menu"),trigger=$("add-trigger");
  menu.hidden=!menu.hidden;trigger.setAttribute("aria-expanded",String(!menu.hidden));
  if(!menu.hidden)menu.querySelector("button").focus();
}
function closeAddMenu(){const m=$("add-menu");if(m){m.hidden=true;$("add-trigger").setAttribute("aria-expanded","false")}}
function addMenu(){
  return `<div class="add-wrap">
    <button type="button" id="add-trigger" class="btn primary" data-action="add-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="add-menu"><span class="plus" aria-hidden="true">+</span> Add</button>
    <div id="add-menu" class="add-menu" role="menu" aria-label="Add record" hidden>
    ${[["position","Add position"],["company","Add company"],["contact","Add contact"]].map(([action,label])=>`<button type="button" role="menuitem" data-action="create-${action}">${label}</button>`).join("")}</div></div>`;
}
function toolbar(title,count,controls=""){
  return `<div class="toolbar"><div class="heading-set"><h1>${esc(title)}</h1>${count!==null?`<span class="count">${esc(count)}</span>`:""}</div><div class="actions">${controls}</div></div>`;
}
function detail(p){
  const a=M.application(db,p.id),c=M.company(db,p.companyId),stage=a?.stage||"Mapped";
  const stages=M.stages;
  return `<article class="detail" data-record="${esc(p.id)}">
    <div class="hline detail-company">${linkBtn(c.name,"visit-company",c.id)}${btn("Edit posting","edit-position","small",p.id)}</div>
    <h3 class="detail-title">${esc(p.title)}</h3>
    <div class="detail-stage"><select class="stage-select stage-${M.badge[M.stages.indexOf(stage)]}" aria-label="Position stage" data-record-field="stage">${opts(stages.map(x=>[x,x]),stage)}</select><span class="minor">${a?"Updated "+day(a.updated):"Saved "+day(p.found)}</span></div>
    <dl class="meta-grid brief-facts">${detailsPair("Area",p.area)}${detailsPair("Location",p.location)}</dl>
    ${a?`<section class="record-block"><div class="hline"><label for="record-next">Next step</label>${a.nextStep?linkBtn("Mark done","complete-next",p.id):""}</div>
      <textarea id="record-next" data-record-field="nextStep" rows="2" maxlength="2000" placeholder="Add a next step">${esc(a.nextStep)}</textarea>
      <div class="form-grid tight"><label class="field">Company contact<select data-record-field="contactId">${opts(contactChoices(c.id),a.contactId)}</select></label>
      <label class="field">Follow-up<input data-record-field="followUp" type="date" value="${esc(a.followUp)}"></label></div>
      ${a.outcome?`<p class="compact">Outcome · ${esc(a.outcome)}</p>`:""}</section>`:""}
    <details class="record-block" data-section="posting"><summary>Posting details</summary>
      <dl class="meta-grid">${detailsPair("Date found",day(p.found,true))}${detailsPair("Published",day(p.published,true))}${detailsPair("Deadline",day(p.deadline,true))}${detailsPair("Salary",p.salary)}${p.requisition?detailsPair("Requisition",p.requisition):""}${a?.submitted?detailsPair("Submitted",day(a.submitted,true)):""}</dl>
      ${p.url?`<p><a class="link" href="${esc(p.url)}">Open official posting</a></p>`:""}
      ${a?.resumeUrl?`<p><a class="link" href="${esc(a.resumeUrl)}">Open résumé</a></p>`:""}</details>
    <details class="record-block" data-section="description"><summary>Job description</summary><p class="compact description">${esc(p.description||"No description added.")}</p></details>
    <details class="record-block" data-section="fit"><summary>Fit notes</summary><textarea rows="3" aria-label="Fit notes" data-record-field="fitNotes" maxlength="8000" placeholder="Strengths, gaps, or questions">${esc(p.fitNotes)}</textarea></details>
    ${positionLogs(p.id)}
    <div class="detail-end">${linkBtn(p.archived?"Restore position":"Archive position","archive-position",p.id)}</div></article>`;
}
function reconcileSelection(key,rows=tableRows(key)){
  if(rows.some(r=>r.id===currentRow(key)))return;
  const id=rows[0]?.id||"";
  if(key==="contacts")selectedContact=id;
  else if(key==="network")networkPosition=id;
  else selectedPosition=id;
}
function renderDashboard(){
  reconcileSelection("positions");
  return renderPair("positions",1,addMenu());
}
function renderNetwork(){
  if(!M.company(db,selectedCompany)) selectedCompany=db.companies[0]?.id||"";
  const c=M.company(db,selectedCompany),companies=db.companies.slice().sort((a,b)=>a.name.localeCompare(b.name));
  const heading=toolbar("Network",null,addMenu());
  if(!c)return heading+'<section class="card empty"><h2>No companies yet</h2><p class="quiet">Use Add to save a company or position.</p></section>';
  reconcileSelection("network");reconcileSelection("contacts");
  return heading+`<div class="network"><aside class="company-list" aria-label="Companies"><h2>Companies <span class="minor">${companies.length}</span></h2>
    ${companies.map(x=>`<button type="button" class="company-choice ${x.id===c.id?"active":""}" data-action="visit-company" data-id="${esc(x.id)}" aria-pressed="${x.id===c.id}"><strong>${esc(x.name)}</strong><small aria-label="positions">${db.positions.filter(p=>p.companyId===x.id).length}</small></button>`).join("")}</aside>
    <div class="company-content"><label class="mobile-companies field">Company<select id="mobile-company">${opts(companies.map(x=>[x.id,x.name]),c.id)}</select></label>
    <header class="company-head"><div class="hline"><div class="company-name"><h2>${esc(c.name)}</h2>${c.url?`<a class="link" href="${esc(c.url)}">Careers page</a>`:""}</div>${btn("Edit company","edit-company","small",c.id)}</div>
      <div class="company-info"><span>Portal login · ${esc(c.login||"Not set up")}</span><span>${c.lastChecked?"Checked "+day(c.lastChecked):"Not checked yet"}</span>${linkBtn("Mark checked","mark-checked",c.id)}</div>
      ${c.notes?`<details class="company-notes"><summary>Notes</summary><p class="compact">${esc(c.notes)}</p></details>`:""}</header>
    ${renderPair("network",3)}${renderPair("contacts",3)}</div></div>`;
}
function renderProfile(){
  const user=serverUser;
  const signControls=serverHost?btn("Sign in","login","primary")+btn("Create account","signup"):
    '<a class="btn primary" href="https://jobs.ronu.one/?view=signin">Sign in</a><a class="btn" href="https://jobs.ronu.one/?view=signup">Create account</a>';
  const mode=user?"Private workspace":"Browser demo";
  const account=`<section class="card profile-card"><div class="account-row"><div><h2>${mode}</h2>
    <p class="quiet">${user?esc(user.username):"Changes are saved in this browser."}</p></div>
    <div class="actions">${user?btn("Sign out","sign-out"):signControls}</div></div></section>`;
  const appearance=`<section class="card profile-card"><fieldset class="theme-picker"><legend>Appearance</legend>
    <div class="theme-options">${["dark","white"].map(v=>`<label><input type="radio" name="appearance" data-theme-choice value="${v}"${(db.theme||"dark")===v?" checked":""}>
      <span class="theme-swatch swatch-${v}" aria-hidden="true"></span>${titleCase(v)}</label>`).join("")}</div></fieldset></section>`;
  const canImport=user&&!db.companies.length&&!db.positions.length&&hasSavedDemo();
  return `<div class="narrow">${toolbar("Profile",null)}${account}${appearance}
    ${canImport?`<section class="card profile-card"><div class="hline"><h2>Browser records</h2>${btn("Import browser data","import-demo","small")}</div></section>`:""}</div>`;
}
function render(){
  const entry=isEntryView(view);
  $("welcome-header").hidden=!entry;$("welcome-view").hidden=!entry;
  $("workspace-nav").hidden=entry;$("work-grid").hidden=entry;
  $("workspace").classList.toggle("welcome-page",entry);
  document.querySelectorAll(".nav-link").forEach(el=>{if(el.dataset.view===view)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current")});
  $("profile-nav").innerHTML=serverUser?`<span class="avatar" aria-hidden="true">${esc(initials(serverUser.username.split("@")[0]))}</span>Profile`:"Profile";
  $("profile-nav").setAttribute("aria-label","Profile");
  const titles={signin:"Sign in",signup:"Create account"};
  document.title=view==="welcome"?"Job Tracker":(titles[view]||titleCase(view))+" · Job Tracker";applyTheme();paintSaveState();
  if(entry){
    if($("panel-form").parentElement!==$("aux-form-slot"))$("aux-form-slot").append($("panel-form"));
    $("view-content").replaceChildren();paintSide();observeTables();paintWelcomeAccess();return;
  }
  $("access-form-slot").replaceChildren();
  if(!ready){$("view-content").innerHTML='<p class="quiet" role="status">Opening your workspace…</p>';return}
  rememberScroll();
  if($("panel-form").parentElement!==$("aux-form-slot"))$("aux-form-slot").append($("panel-form"));
  $("view-content").innerHTML=({dashboard:renderDashboard,network:renderNetwork,database:renderDatabase,profile:renderProfile}[view])();
  if(view==="database"){sizeDatabaseTable();paintDatabaseRows()}
  paintSide();observeTables();
}
function visitCompany(id,contactId=""){
  closePanelForm(false);
  if(selectedCompany!==id){networkPosition="";selectedContact="";scrollPositions.delete("network");scrollPositions.delete("contacts")}
  selectedCompany=id;if(contactId)selectedContact=contactId;
  setView("network");
}
function selectRow(key,id){
  const item=key==="contacts"?db.contacts.find(c=>c.id===id):M.position(db,id);
  if(!item)return;
  if(key==="contacts")selectedContact=id;else if(key==="network")networkPosition=id;else selectedPosition=id;
  if(panelForm?.scope===key && expandedPairs.has(key))closePanelForm(false);
  const scroll=$("scroll-"+key);
  scroll.querySelectorAll(".data-row").forEach(row=>row.setAttribute("aria-selected",String((row.dataset.pos||row.dataset.contact)===id)));
  paintPair(key);
}
function updateStage(id,stage,outcome){
  mutate(w=>{
    if(M.application(w,id))M.updateApplication(w,id,{stage,...(outcome?{outcome}:{})});
    else M.startApplication(w,id,stage,outcome);
  });
  finishPosition(M.position(db,id),"Stage set to "+stage+".");
}
function handleRecordChange(el){
  const id=el.closest("[data-record]")?.dataset.record,field=el.dataset.recordField;
  if(!id||!field)return;
  try{
    if(field==="stage"){
      if(el.value!=="Closed"){updateStage(id,el.value);return}
      el.value=M.stageOf(db,id);
      openPanelForm("Close position",selectField("outcome","Outcome",[["","Choose an outcome"],...closingOutcomes.map(x=>[x,x])],"","required data-autofocus"),
        cancelButton+submitButton("Close position"),{submit(form){updateStage(id,"Closed",formData(form).outcome)}});
      return;
    }
    mutate(w=>{if(field==="fitNotes")M.position(w,id).fitNotes=el.value.trim();else M.updateApplication(w,id,{[field]:el.value})});
    if(field==="nextStep"){
      const wrap=el.closest("section").querySelector(".hline"),b=wrap.querySelector("button");
      if(b && !el.value.trim()) b.remove();
      if(!b && el.value.trim()) wrap.insertAdjacentHTML("beforeend",linkBtn("Mark done","complete-next",id));
    }
    const activeKey=view==="network"?"network":"positions",table=$("scroll-"+activeKey)?.querySelector("table");
    const rows=tableRows(activeKey),visible=[...(table?.querySelectorAll("tbody tr")||[])];
    if(rows.length!==visible.length || rows.some((p,i)=>visible[i]?.dataset.pos!==p.id))refreshTable(activeKey);
    else if(field==="followUp"){
      const col=shownColumns(activeKey).findIndex(c=>c[0]==="due");
      const cell=visible.find(row=>row.dataset.pos===id)?.cells[col];
      if(cell){cell.textContent=day(el.value);cell.title=el.value}
    }
    if(field!=="fitNotes"){const list=el.closest("[data-record]").querySelector('[data-section="history"]');if(list){
      const buffer=document.createElement("template");buffer.innerHTML=detail(M.position(db,id));
      list.innerHTML=buffer.content.querySelector('[data-section="history"]').innerHTML;
    }}
    notify("Saved.");
  }catch(e){notify(e.message);paintSide()}
}
async function handleAction(name,key){
  if(name==="import-excel"){startWorkbook();return}
  if(name==="undo-import"){await reviewWorkbook(null,true);return}
  if(name==="export-excel"){await exportDatabase();return}
  if(name==="log-field"){openLogFieldForm();return}
  if(name==="log-event"){openLogForm(key);return}
  if(name==="application-logs"){databaseSheet="Logs";const settings=sheetSettings("Logs");settings.filters.clear();settings.filters.set("Application ID",String(key));settings.open=true;settings.mode=detailLogMode.get(key)==="all"?"all":"steps";setView("database");return}
  if(name==="add-menu"){openAddMenu();return}
  closeAddMenu();
  if(name.startsWith("create-")){openEditor(name.slice(7));return}
  if(name.startsWith("edit-")){openEditor(name.slice(5),key);return}
  if(name==="table-settings"){toggleSettings(key);return}
  if(name==="size-pane"){togglePane(key);return}
  if(name==="mark-checked"){mutate(w=>{M.company(w,key).lastChecked=M.localDay()},null,{kind:"check",id:key});render();notify("Company marked checked.");return}
  if(name==="archive-position"){const next=!M.position(db,key).archived;mutate(w=>{M.position(w,key).archived=next});render();notify(next?"Position archived.":"Position restored.");return}
  if(name==="complete-next"){mutate(w=>{const a=M.application(w,key);if(!a?.nextStep)return;a.history.push({at:M.localDay(),text:"Completed: "+a.nextStep});a.nextStep="";a.updated=M.localDay()},null,{kind:"complete",id:key});render();notify("Next step completed.");return}
  if(name==="visit-company"){visitCompany(key);return}
  if(name==="start-position"){openEditor("application",null,key);return}
  if(name==="login"||name==="signup"){setView(name==="login"?"signin":"signup");return}
  if(name==="change-identity"){switchAccessIdentity();return}
  if(name==="sign-out"){await signOut();return}
  if(name==="import-demo"){openImportDemo();return}
  if(name==="download-workspace"){downloadWorkspace();return}
  if(name==="reload-workspace"){reloadWorkspace();return}
  if(name==="retry-workspace"){await retryWorkspace();return}
}
document.addEventListener("DOMContentLoaded",()=>{
  const form=$("panel-form");
  form.addEventListener("submit",event=>{event.preventDefault();try{panelForm?.submit?.(form)}catch(e){formError(e.message)}});
  form.addEventListener("input",event=>{try{panelForm?.input?.(event.target)}catch(e){formError(e.message)}});
  form.addEventListener("change",event=>{try{panelForm?.change?.(event.target)}catch(e){formError(e.message)}});
  document.addEventListener("submit",event=>{
    if(event.target.id==="access-form"){event.preventDefault();void submitAccess(event.target)}
  });
  document.addEventListener("click",event=>{
    const link=event.target.closest("a[data-route]");
    if(link&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
      event.preventDefault();if($("access-form")?.dataset.busy)return;
      setView(link.dataset.route);
      if(link.id==="access-switch")$("access-form")?.elements.username.focus();else $("workspace").focus({preventScroll:true});
      return;
    }
    const target=event.target.closest("button,[data-pos],[data-contact]");
    if(!event.target.closest(".add-wrap"))closeAddMenu();
    if(!target)return;
    if(target.dataset.formAction==="cancel"){closePanelForm();return}
    if(target.dataset.formAction){try{panelForm?.action?.(target.dataset.formAction,target)}catch(e){formError(e.message)}return}
    if(target.dataset.view){setView(target.dataset.view);return}
    if(target.dataset.action){void handleAction(target.dataset.action,target.dataset.id);return}
    if(target.matches(".data-row"))selectRow(target.closest("table").dataset.grid,target.dataset.pos||target.dataset.contact);
  });
  document.addEventListener("keydown",event=>{
    const row=event.target.closest(".data-row");
    if(row&&["Enter"," "].includes(event.key)){event.preventDefault();selectRow(row.closest("table").dataset.grid,row.dataset.pos||row.dataset.contact);return}
    if(event.key==="Escape"&&$("add-menu")&&!$("add-menu").hidden){closeAddMenu();$("add-trigger").focus()}
    if(event.target.closest("#add-menu")&&["ArrowUp","ArrowDown"].includes(event.key)){
      event.preventDefault();const items=[...$("add-menu").querySelectorAll("button")],index=items.indexOf(event.target);items[(index+(event.key==="ArrowDown"?1:-1)+items.length)%items.length].focus();
    }
  });
  document.addEventListener("change",event=>{if(event.target.hasAttribute("data-theme-choice")){mutate(w=>{w.theme=event.target.value},"theme");applyTheme()}else if(event.target.id==="mobile-company")visitCompany(event.target.value);else if(event.target.dataset.recordField)handleRecordChange(event.target)});
  window.addEventListener("popstate",()=>{closePanelForm(false);if(routeView()==="database")databaseSheet=linkedWorksheet();setView(routeView(),false)});
  window.addEventListener("storage",event=>{
    if(!serverUser&&ready&&event.key===storagePrefix+"data."+demoId){db=loadDemo();applyTheme();if(!panelForm)render()}
  });
  render();if(serverHost)void loadSession();
});
