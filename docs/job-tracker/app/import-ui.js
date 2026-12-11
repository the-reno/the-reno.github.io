"use strict";
let applyingWorkbook=false;
function importControls(){
  const canUndo=TrackerImport.lastBatch(db.logs||[]);
  return (canUndo?btn("Undo import","undo-import","small"):"")+btn("Import Excel","import-excel")+btn("Export to Excel","export-excel","primary");
}
function downloadWorkbook(sheets,selected,id,name){
  const blob=TrackerExcel.toBlob(TrackerWorkbook.exportSheets(sheets,id),selected);
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download=name+".xlsx";
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function newTemplate(){
  downloadWorkbook(TrackerSheets.fromWorkspace(M.emptyWorkspace()),1,"TEMPLATE","job-tracker-template");
}
function startWorkbook(){
  if(applyingWorkbook)return;
  const body=`<div class="import-guide"><p>Upload any combination of Companies, Contacts and Applications. Logs are created automatically.</p>
    <button type="button" class="link" data-form-action="template">Download blank template</button></div>
    <label class="field">Excel workbook<input type="file" name="workbook" accept=".xlsx" required data-autofocus></label>
    <details class="more-fields"><summary>Link records and update existing data</summary>
      <p>Use a company’s ID or exact name. To link new rows, enter the same key, such as NEW-C1, in Company ID on each sheet. Create new records with blank IDs or new keys.</p>
      <p>For updates, edit a current export and keep the Codes sheet. Change To on Logs to correct history. Missing rows keep their saved values.</p>
      <p>Use dates in YYYY-MM-DD format. New positions default to Mapped with today as Date found.</p></details>`;
  openPanelForm("Import Excel",body,cancelButton+submitButton("Review changes"),{
    action(name){if(name==="template")newTemplate()},
    submit(form){
      const file=form.elements.namedItem("workbook").files[0];
      if(file)void reviewWorkbook(file);
    }
  });
}
function showPreview(plan,book){
  const events=plan.events?.filter(e=>TrackerCodes.groupOf(e))||[];
  const creating=events.filter(e=>e.eventCode==="EV01").length,changes=events.length-creating;
  const action=book.undo?"Undo import":"Confirm import";
  if(plan.already)return {html:"<p>This workbook has already been imported.</p>",ready:false};
  if(plan.issues.length){
    const errors=plan.issues.map(x=>`<li><strong>${esc(x.where)}</strong><br>${esc(x.message)}</li>`).join("");
    return {html:`<div role="alert"><strong>Review ${plan.issues.length===100?"the first 100":plan.issues.length} ${plan.issues.length===1?"issue":"issues"}</strong>
      <p>Correct the workbook and choose the file again.</p></div><ol class="import-errors">${errors}</ol>`,ready:false};
  }
  if(!events.length)return {html:"<p>All records match. There are no changes to import.</p>",ready:false};
  const titles={Companies:"Company",Contacts:"Contact",Applications:"Application"};
  const rows=events.map(e=>{
    const group=TrackerCodes.groupOf(e),id=group==="Applications"?e.applicationId:group==="Contacts"?e.contactId:e.companyId;
    const row=plan.data[group].find(r=>r.id===id);
    const title=row?(group==="Applications"?row.title:row.name):e.summary;
    const change=Object.entries(e.changes).map(([key,v])=>{
      const val=x=>x===""||x==null?"—":cellText(x);
      return `<tr><th>${esc(TrackerLogFields.label(group,key))}</th><td>${esc(val(v.from))}</td><td>${esc(val(v.to))}</td></tr>`;
    }).join("");
    const label=e.eventCode==="EV01"?"Add":e.eventCode==="EV39"?"Remove":e.meta?.historical?"Correct history":"Update";
    return `<details class="import-record"${events.length<=3?" open":""}><summary>${label} · ${titles[group]} · ${esc(title)}</summary>
      <table><thead><tr><th>Field</th><th>From</th><th>To</th></tr></thead><tbody>${change}</tbody></table></details>`;
  }).join("");
  const summary=book.undo?"Review the records and values to reverse.":`${creating} new · ${changes} ${changes===1?"update":"updates"} · ${plan.skipped} unchanged`;
  return {ready:true,action,html:`<strong>${summary}</strong><div class="import-records">${rows}</div>`};
}
async function reviewWorkbook(file,undo=false){
  const owner=serverUser?.id,opening=panelForm;
  if(applyingWorkbook)return;
  if(!undo)$("form-submit").disabled=true;
  try{
    if(serverUser&&!(await flushSaves()))throw Error("Resolve unsaved changes before importing.");
    const book=undo?{undo:TrackerImport.lastBatch(db.logs||[])}:await TrackerWorkbook.read(file);
    const today=M.localDay(),batch=await TrackerImport.fingerprint(book);
    if(owner!==serverUser?.id||view!=="database"||opening!==panelForm)return;
    const plan=TrackerImport.plan(db,book,today,batch);
    if(serverUser&&new TextEncoder().encode(JSON.stringify(book)).length>1490000)
      throw Error("This workbook exceeds the import limit. Include only the sheets and rows you need to change.");
    const preview=showPreview(plan,book),revision=serverRevision,snapshot=db;
    const choose='<button type="button" class="link" data-form-action="choose">Choose file</button>';
    const footer=cancelButton+(undo?"":choose)+(preview.ready?submitButton(preview.action):"");
    openPanelForm(undo?"Undo last import":"Review import",preview.html,footer,{
      action(name){if(name==="choose")startWorkbook()},
      submit(){
        if(preview.ready&&!applyingWorkbook)void confirmWorkbook({book,batch,today,owner,revision,snapshot});
      }
    });
  }catch(e){
    if(opening!==panelForm)return;
    if(undo)notify(e.message);
    else{formError(e.message);$("form-submit").disabled=false}
  }
}
async function confirmWorkbook({book,batch,today,owner,revision,snapshot}){
  const currentPanel=panelForm;
  applyingWorkbook=true;
  const controls=[...$("form-footer").querySelectorAll("button")];
  controls.forEach(b=>b.disabled=true);
  try{
    if(db!==snapshot||serverUser?.id!==owner||serverRevision!==revision)throw Error("The tracker changed. Review the workbook again.");
    if(owner){
      await api({action:"workbook",book,today,revision,userId:owner});
      if(serverUser?.id!==owner)return;
      const saved=await api();
      if(saved.user?.id!==owner)throw Error("Sign in to the original account.");
      if(dirty())throw Error("Reload the tracker to see your saved import.");
      adopt(saved);
    }else{
      const saved=demoWithLogs();
      if(JSON.stringify(TrackerJournal.collections(saved))!==JSON.stringify(TrackerJournal.collections(snapshot))||JSON.stringify(saved.logs)!==JSON.stringify(snapshot.logs))throw Error("Your browser records changed. Reload before importing.");
      const plan=TrackerImport.plan(saved,book,today,batch);
      if(plan.already||plan.issues.length)throw Error("Review the workbook again.");
      const next=TrackerWire.readWorkspace({...plan.data,lastId:plan.lastId,Logs:saved.logs},{theme:saved.theme});
      next.prefs=saved.prefs;next.tablePrefs=saved.tablePrefs;
      TrackerJournal.addLocal(next,plan.events);
      const key=storagePrefix+"data."+demoId,json=JSON.stringify(next);
      try{localStorage.setItem(key,json)}catch{throw Error("The import exceeds the browser’s storage. Choose a smaller workbook.")}
      memory.set("data."+demoId,json);db=next;
      selectedPosition=db.positions[0]?.id||"";selectedCompany=db.companies[0]?.id||"";selectedContact="";networkPosition="";
      closePanelForm(false);
    }
    databaseBooks.delete(db);
    render();notify(book.undo?"Import reversed.":"Excel import saved.");
  }catch(e){
    if(panelForm===currentPanel)formError(e.message);else notify(e.message);
  }finally{applyingWorkbook=false;controls.forEach(b=>b.disabled=false)}
}
