"use strict";

let saveFlight=null,saveTimer,saveError="",saveConflict=false,sessionFlight=null;
const saveQueue=[];
const sessionChannel=serverHost&&"BroadcastChannel" in window?new BroadcastChannel("ronu-jobs-session"):null;
const dirty=()=>saveQueue.length>0;
async function api(body){
  const resp=await fetch("/api/tracker?format=4",body?{method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Ronu-Tracker":"1"},body:JSON.stringify({...body,format:4})}:{credentials:"same-origin",cache:"no-store"});
  let value;try{value=await resp.json()}catch{throw Error("The account service is unavailable. Try again.")}
  if(!resp.ok){const e=Error(value.error||"The request could not be saved.");e.status=resp.status;throw e}
  return value;
}
function paintSaveState(){
  const state=$("save-state"),error=$("save-issue");if(!state||!error)return;
  state.textContent=serverUser?(saveError?"Unsaved changes":dirty()||saveFlight?"Saving…":"Saved"):"";
  error.hidden=!saveError;
  $("access-wait").textContent=saveError&&!ready?"Account access is temporarily unavailable.":"Checking your session…";
  $("save-issue-text").textContent=saveError;
  error.querySelector('[data-action="retry-workspace"]').hidden=saveConflict;
  error.querySelector('[data-action="download-workspace"]').hidden=!serverUser||!dirty();
  error.querySelector('[data-action="reload-workspace"]').hidden=!saveConflict;
}
function adopt(result,home=false){
  const signedOut=Boolean(serverUser&&!result?.user);
  if(serverUser?.id!==result?.user?.id)resetDatabaseView();
  closePanelForm(false);clearTimeout(saveTimer);saveQueue.length=0;saveError="";saveConflict=false;
  serverUser=result?.user||null;serverRevision=result?.revision||0;
  db=serverUser?TrackerWire.readWorkspace(result.workspace,result.preferences):demoWithLogs();ready=true;
  selectedPosition=db.positions[0]?.id||"";selectedCompany=db.companies[0]?.id||"";
  selectedContact="";networkPosition="";scrollPositions.clear();expandedPairs.clear();openSettings.clear();
  const goHome=home||signedOut;
  setView(goHome?(serverUser?"dashboard":"welcome"):routeView(),goHome?"replace":false);
}
async function loadSession(){
  if(sessionFlight)return sessionFlight;
  sessionFlight=(async()=>{
    try{const result=await api();if(!dirty()&&!saveFlight)adopt(result)}
    catch{saveError="Your workspace could not be loaded. Retry to reconnect.";paintSaveState()}
    finally{sessionFlight=null}
  })();
  return sessionFlight;
}
function queueSave(preference,event){
  const operationId=crypto.randomUUID();
  if(event?.kind==="export"||event?.kind==="backup"){
    saveQueue.push({action:"workspaceEvent",event,operationId});
  }else if(preference){
    const value=preference==="theme"?db.theme:preference==="positions"?db.prefs:db.tablePrefs[preference];
    saveQueue.push({action:"preference",key:preference,value:M.copy(value),operationId});
  }else{
    const state=TrackerWire.write(db);
    for(const r of Object.values(state.records))r.history=[];
    saveQueue.push({action:"save",state,event,operationId});
  }
  clearTimeout(saveTimer);
  if(!saveError)saveTimer=setTimeout(flushSaves,0);
  paintSaveState();
}
async function flushSaves(){
  clearTimeout(saveTimer);
  if(saveFlight)return saveFlight;
  if(!serverUser||!dirty()||saveConflict)return !saveError;
  const userId=serverUser.id;
  saveFlight=(async()=>{
    while(dirty()&&serverUser?.id===userId){
      const operation=saveQueue[0];
      try{
        const result=await api({...operation,userId,revision:serverRevision});
        if(result.revision!=null)serverRevision=result.revision;
        saveQueue.shift();
        if(result.logs?.length){
          const known=new Set(db.logs.map(e=>e.seq));
          db.logs=db.logs.concat(result.logs.filter(e=>!known.has(e.seq)));
          databaseBooks.delete(db);
          refreshVisibleLogs();
        }
        saveError="";
      }catch(e){
        saveConflict=e.status===401||e.status===409;
        saveError=e.message||"The changes could not be saved.";return false;
      }
    }
    return true;
  })();
  try{return await saveFlight}finally{saveFlight=null;paintSaveState()}
}
async function retryWorkspace(){
  if(!ready||!serverUser){await loadSession();return}
  saveError="";await flushSaves();paintSaveState();
}
function downloadWorkspace(){
  const blob=new Blob([JSON.stringify(db,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="job-tracker-"+M.localDay()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  if(serverUser)void api({action:"workspaceEvent",userId:serverUser.id,operationId:crypto.randomUUID(),event:{kind:"backup"}}).catch(()=>notify("Copy downloaded. Its log entry could not be saved."));
}
function reloadWorkspace(){
  if(!dirty()){location.reload();return}
  openPanelForm("Reload saved workspace","<p>Reloading replaces unsaved edits with the saved copy. Download your changes first if you need them.</p>",
    cancelButton+submitButton("Reload saved copy"),{scope:"aux",submit(){saveQueue.length=0;location.reload()}});
}
function hasSavedDemo(){
  try{return !!(readLocal("data."+demoId,null)||localStorage.getItem("jt-demo-v1"))}catch{return false}
}
function browserImport(){
  const sample=demoWithLogs(),wire=TrackerWire.write(sample),imported=TrackerWire.read(wire);
  const firms=new Map(),jobs=new Map(),people=new Map();
  sample.companies.forEach((c,i)=>{
    const firm=wire.companies[i];firms.set(c.id,String(firm.id));
    sample.contacts.filter(p=>p.companyId===c.id).forEach((p,j)=>people.set(p.id,String(firm.contacts[j].id)));
  });
  sample.positions.forEach((p,i)=>jobs.set(p.id,String(wire.positions[i][8])));
  // The account creates its own initial records. Keep the prior activity and translate linked field values too.
  const history=sample.logs.filter(e=>!e.meta?.demoBaseline).map(e=>{
    const changes=M.copy(e.changes||{});
    for(const [key,ids] of [["companyId",firms],["contactId",people]]){
      if(!changes[key])continue;
      for(const dir of ["from","to"]){
        const ref=changes[key][dir];
        if(ref)changes[key][dir]=ids.get(String(ref))||ref;
      }
    }
    return {type:e.type,summary:e.summary,step:e.step,occurredAt:e.occurredAt,changes,
      applicationId:jobs.get(e.applicationId)||"",companyId:firms.get(e.companyId)||"",contactId:people.get(e.contactId)||""};
  });
  return {imported,history};
}

function openImportDemo(){
  if(!serverUser||db.companies.length||db.positions.length||!hasSavedDemo())return;
  const sample=loadDemo(),counts=`${sample.companies.length} companies, ${sample.contacts.length} contacts and ${sample.positions.length} positions`;
  openPanelForm("Import browser data",`<p>Copy ${counts} into this empty account? This includes any sample records in the browser.</p>`,
    cancelButton+submitButton("Import records"),{scope:"aux",submit(){
      const {imported,history}=browserImport();
      mutate(w=>{for(const k of ["companies","contacts","positions","applications","lastId"])w[k]=imported[k]},null,{kind:"import",history});
      closePanelForm(false);render();notify("Browser records imported.");
    }});
}
const asHex=bytes=>[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,"0")).join("");
async function authProof(password,username,salt){
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);
  return asHex(await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode("jobs.ronu.one/v1/"+username+"/"+salt),iterations:600000,hash:"SHA-256"},key,256));
}
function setAccessIdentity(form,legacy){
  const input=form.elements.username;
  input.type=legacy?"text":"email";
  $("identity-label").textContent=legacy?"Username":"Email address";
  $("identity-switch").textContent=legacy?"Use email address":"Use an existing username";
}
function switchAccessIdentity(){
  const form=$("access-form");
  if(!form||form.dataset.busy||form.dataset.mode!=="signin")return;
  setAccessIdentity(form,form.elements.username.type==="email");
  $("access-error").hidden=true;form.elements.username.focus();
}
function paintWelcomeAccess(){
  const slot=$("access-form-slot");
  $("access-links").hidden=serverHost;
  $("access-wait").hidden=!serverHost||ready;
  if(!serverHost||!ready){slot.replaceChildren();return}
  if(!slot.firstElementChild)slot.append($("access-template").content.cloneNode(true));
  const form=$("access-form"),create=view==="signup",mode=create?"signup":"signin";
  if(form.dataset.mode===mode)return;
  form.dataset.mode=mode;
  const title=create?"Create account":"Sign in",alternative=create?"signin":"signup";
  $("access-title").textContent=title;$("access-submit").textContent=title;
  $("access-switch-label").textContent=create?"Already have an account?":"New here?";
  const link=$("access-switch");link.textContent=create?"Sign in":"Create account";
  link.dataset.route=alternative;link.href="?view="+alternative;
  $("access-error").hidden=true;$("password-help").hidden=!create;$("identity-switch").hidden=create;
  const password=form.elements.password;password.value="";password.autocomplete=create?"new-password":"current-password";
  if(create)password.setAttribute("aria-describedby","password-help");else password.removeAttribute("aria-describedby");
  setAccessIdentity(form,false);
}
async function submitAccess(form){
  if(!serverHost||!ready||serverUser||form.dataset.busy)return;
  const username=form.elements.username.value.trim().toLowerCase(),password=form.elements.password.value;
  const create=form.dataset.mode==="signup",legacy=form.elements.username.type==="text",error=$("access-error");
  error.hidden=true;
  if(create&&(Array.from(password).length<8||!/\p{Lu}/u.test(password)||!/[\p{P}\p{S}]/u.test(password))){
    error.textContent="Use at least 8 characters, one uppercase letter, and one special character.";
    error.hidden=false;form.elements.password.focus();return;
  }
  form.dataset.busy="1";form.setAttribute("aria-busy","true");
  const buttons=[...form.querySelectorAll("button,input")],submit=$("access-submit");
  buttons.forEach(el=>el.disabled=true);submit.textContent=create?"Creating account…":"Signing in…";
  try{
    const salt=create?asHex(crypto.getRandomValues(new Uint8Array(16))):(await api({action:"salt",username})).salt;
    let proof=await authProof(password,username,salt);
    if(!create&&!legacy)proof=asHex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("ronu-jobs-email-v1:"+proof+":"+password)));
    const result=await api({action:create?"signup":"login",username,salt,proof,...(create?{password}:{})});
    adopt(result,true);sessionChannel?.postMessage("session");$("workspace").focus({preventScroll:true});
  }catch(e){error.textContent=e.message;error.hidden=false}
  finally{
    delete form.dataset.busy;form.removeAttribute("aria-busy");
    buttons.forEach(el=>el.disabled=false);submit.textContent=create?"Create account":"Sign in";
  }
}
async function signOut(){
  if(!serverUser||!await flushSaves())return;
  try{await api({action:"logout",userId:serverUser.id});adopt(null,true);sessionChannel?.postMessage("session");$("workspace").focus({preventScroll:true})}
  catch(e){notify(e.message)}
}
sessionChannel?.addEventListener("message",()=>{
  if(dirty()||saveFlight){saveConflict=true;saveError="The active account changed in another tab. Download your changes before reloading.";paintSaveState()}
  else void loadSession();
});
window.addEventListener("beforeunload",event=>{if(serverUser&&(dirty()||saveFlight)){event.preventDefault();event.returnValue=""}});
window.addEventListener("pageshow",event=>{if(event.persisted&&serverHost&&!dirty())void loadSession()});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&serverUser&&dirty()&&!saveError)void flushSaves()});
