"use strict";

let pendingRecords=false,saveFlight=null,saveTimer,saveError="",saveConflict=false,sessionFlight=null;
const pendingPrefs=new Set();
const sessionChannel=serverHost&&"BroadcastChannel" in window?new BroadcastChannel("ronu-jobs-session"):null;
const dirty=()=>pendingRecords||pendingPrefs.size>0;
async function api(body){
  const resp=await fetch("/api/tracker",body?{method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Ronu-Tracker":"1"},body:JSON.stringify(body)}:{credentials:"same-origin",cache:"no-store"});
  let value;try{value=await resp.json()}catch{throw Error("The account service is unavailable. Try again.")}
  if(!resp.ok){const e=Error(value.error||"The request could not be saved.");e.status=resp.status;throw e}
  return value;
}
function paintSaveState(){
  const state=$("save-state"),error=$("save-issue");if(!state||!error)return;
  state.textContent=serverUser?(saveError?"Unsaved changes":dirty()||saveFlight?"Saving…":"Saved"):"";
  error.hidden=!saveError;
  $("save-issue-text").textContent=saveError;
  error.querySelector('[data-action="retry-workspace"]').hidden=saveConflict;
  error.querySelector('[data-action="download-workspace"]').hidden=!serverUser||!dirty();
  error.querySelector('[data-action="reload-workspace"]').hidden=!saveConflict;
}
function adopt(result){
  closePanelForm(false);clearTimeout(saveTimer);pendingRecords=false;pendingPrefs.clear();saveError="";saveConflict=false;
  serverUser=result?.user||null;serverRevision=result?.revision||0;
  db=serverUser?TrackerWire.read(result.state,result.preferences):loadDemo();ready=true;
  selectedPosition=db.positions[0]?.id||"";selectedCompany=db.companies[0]?.id||"";
  selectedContact="";networkPosition="";scrollPositions.clear();expandedPairs.clear();openSettings.clear();
  render();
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
function queueSave(preference){
  if(preference)pendingPrefs.add(preference);else pendingRecords=true;
  clearTimeout(saveTimer);
  if(!saveError)saveTimer=setTimeout(flushSaves,preference==="theme"?0:280);
  paintSaveState();
}
async function flushSaves(){
  clearTimeout(saveTimer);
  if(saveFlight)return saveFlight;
  if(!serverUser||!dirty()||saveConflict)return !saveError;
  const userId=serverUser.id;
  saveFlight=(async()=>{
    while(dirty()&&serverUser?.id===userId){
      const records=pendingRecords,key=records?null:pendingPrefs.values().next().value;
      try{
        if(records){
          pendingRecords=false;
          const saved=await api({action:"save",userId,revision:serverRevision,state:TrackerWire.write(db)});
          serverRevision=saved.revision;
        }else{
          pendingPrefs.delete(key);
          const value=key==="theme"?db.theme:key==="positions"?db.prefs:db.tablePrefs[key];
          await api({action:"preference",userId,key,value});
        }
        saveError="";
      }catch(e){
        if(records)pendingRecords=true;else pendingPrefs.add(key);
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
}
function reloadWorkspace(){
  if(!dirty()){location.reload();return}
  openPanelForm("Reload saved workspace","<p>Reloading replaces unsaved edits with the saved copy. Download your changes first if you need them.</p>",
    cancelButton+submitButton("Reload saved copy"),{scope:"aux",submit(){pendingRecords=false;pendingPrefs.clear();location.reload()}});
}
function hasSavedDemo(){
  try{return !!(readLocal("data."+demoId,null)||localStorage.getItem("jt-demo-v1"))}catch{return false}
}
function openImportDemo(){
  if(!serverUser||db.companies.length||db.positions.length||!hasSavedDemo())return;
  const sample=loadDemo(),counts=`${sample.companies.length} companies, ${sample.contacts.length} contacts and ${sample.positions.length} positions`;
  openPanelForm("Import browser data",`<p>Copy ${counts} into this empty account? This includes any sample records in the browser.</p>`,
    cancelButton+submitButton("Import records"),{scope:"aux",submit(){
      const imported=TrackerWire.read(TrackerWire.write(sample));
      mutate(w=>{for(const k of ["companies","contacts","positions","applications","lastId"])w[k]=imported[k]});
      closePanelForm(false);render();notify("Browser records imported.");
    }});
}
const asHex=bytes=>[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,"0")).join("");
async function authProof(password,username,salt){
  const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);
  return asHex(await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode("jobs.ronu.one/v1/"+username+"/"+salt),iterations:600000,hash:"SHA-256"},key,256));
}
function openLogin(create=false,legacy=false){
  if(!serverHost||serverUser||!ready)return;
  const title=create?"Create account":"Sign in",identity=legacy?"Username":"Email address";
  const content=field("username",identity,"",legacy?"text":"email",'required maxlength="254" autocomplete="username" autocapitalize="none" data-autofocus')+
    field("password","Password","","password",`required maxlength="256" autocomplete="${create?"new-password":"current-password"}"`)+
    (create?'<p class="quiet form-note">At least 8 characters, including one uppercase letter and one special character.</p>':
    `<button class="link" type="button" data-form-action="identity">${legacy?"Use email address":"Use an existing username"}</button>`);
  openPanelForm(title,content,cancelButton+submitButton(title),{
    scope:"aux",action(action){if(action==="identity")openLogin(false,!legacy)},
    async submit(form){
      const {username:raw,password}=Object.fromEntries(new FormData(form)),username=raw.trim().toLowerCase();
      if(create&&(Array.from(password).length<8||!/\p{Lu}/u.test(password)||!/[\p{P}\p{S}]/u.test(password))){formError("Use 8 or more characters, one uppercase letter and one special character.");return}
      if(form.dataset.busy)return;
      form.dataset.busy="1";const buttons=[...form.querySelectorAll("button,input")];buttons.forEach(el=>el.disabled=true);
      try{
        const salt=create?asHex(crypto.getRandomValues(new Uint8Array(16))):(await api({action:"salt",username})).salt;
        let proof=await authProof(password,username,salt);
        if(!create&&!legacy)proof=asHex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("ronu-jobs-email-v1:"+proof+":"+password)));
        const result=await api({action:create?"signup":"login",username,salt,proof,...(create?{password}:{})});
        adopt(result);sessionChannel?.postMessage("session");setView("dashboard");
      }catch(e){formError(e.message)}
      finally{delete form.dataset.busy;buttons.forEach(el=>el.disabled=false)}
    }
  });
}
async function signOut(){
  if(!serverUser||!await flushSaves())return;
  try{await api({action:"logout",userId:serverUser.id});adopt(null);sessionChannel?.postMessage("session");setView("profile")}
  catch(e){notify(e.message)}
}
sessionChannel?.addEventListener("message",()=>{
  if(dirty()||saveFlight){saveConflict=true;saveError="The active account changed in another tab. Download your changes before reloading.";paintSaveState()}
  else void loadSession();
});
window.addEventListener("beforeunload",event=>{if(serverUser&&(dirty()||saveFlight)){event.preventDefault();event.returnValue=""}});
window.addEventListener("pageshow",event=>{if(event.persisted&&serverHost&&!dirty())void loadSession()});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&serverUser&&dirty()&&!saveError)void flushSaves()});
