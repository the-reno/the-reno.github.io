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
  $("access-wait").textContent=saveError&&!ready?"Account access is temporarily unavailable.":"Checking your session…";
  $("save-issue-text").textContent=saveError;
  error.querySelector('[data-action="retry-workspace"]').hidden=saveConflict;
  error.querySelector('[data-action="download-workspace"]').hidden=!serverUser||!dirty();
  error.querySelector('[data-action="reload-workspace"]').hidden=!saveConflict;
}
function adopt(result,home=false){
  const signedOut=Boolean(serverUser&&!result?.user);
  if(serverUser?.id!==result?.user?.id)resetDatabaseView();
  closePanelForm(false);clearTimeout(saveTimer);pendingRecords=false;pendingPrefs.clear();saveError="";saveConflict=false;
  serverUser=result?.user||null;serverRevision=result?.revision||0;
  db=serverUser?TrackerWire.read(result.state,result.preferences):loadDemo();ready=true;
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
