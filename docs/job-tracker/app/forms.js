"use strict";

const field=(name,label,value="",type="text",attrs="")=>`<label class="field">${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const textarea=(name,label,value="",rows=3,attrs="")=>`<label class="field">${esc(label)}<textarea name="${name}" rows="${rows}" ${attrs}>${esc(value)}</textarea></label>`;
const selectField=(name,label,pairs,value,attrs="")=>`<label class="field">${esc(label)}<select name="${name}" ${attrs}>${opts(pairs,value)}</select></label>`;
function formData(form){return Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,String(v).trim()]))}
function companyOptions(){return db.companies.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c=>[c.id,c.name])}
function currentCompany(){
  return view==="network"?M.company(db,selectedCompany):M.company(db,M.position(db,selectedPosition)?.companyId);
}
function positionFields(values={},companyName="",newRecord=true){
  const employer=values.company??companyName;
  return `${textarea("description","Job description",values.description,3,'maxlength="60000" placeholder="Paste a posting to fill in the details"')}
    <div class="form-grid identity-fields">${field("company","Company",employer,"text",'required maxlength="150" list="company-names" autocomplete="off"')}
    ${field("title","Position title",values.title,"text",'required maxlength="240"'+(newRecord?' data-autofocus':""))}</div>
    <datalist id="company-names">${companyOptions().map(([,name])=>`<option value="${esc(name)}"></option>`).join("")}</datalist>
    <details class="more-fields"><summary>Posting details</summary>
      ${field("url","Official posting link",values.url,"text",'inputmode="url" maxlength="2200"')}
      <div class="form-grid">${field("requisition","Requisition number",values.requisition,"text",'maxlength="150"')}
      ${field("area","Area",values.area,"text",'maxlength="150" list="area-names"')}
      ${field("location","Location",values.location,"text",'maxlength="200"')}${field("salary","Salary",values.salary,"text",'maxlength="180"')}
      ${field("found","Date found",values.found||M.localDay(),"date","required")}${field("published","Date published",values.published,"date")}
      ${field("deadline","Deadline",values.deadline,"date")}</div>
      <datalist id="area-names">${[...new Set(db.positions.map(p=>p.area).filter(Boolean))].map(v=>`<option value="${esc(v)}"></option>`).join("")}</datalist></details>
    <details class="more-fields"><summary>Fit notes</summary>${textarea("fitNotes","Strengths, gaps, or questions",values.fitNotes,3,'maxlength="8000"')}</details>`;
}
function contactChoices(cid){
  return [["","Choose a contact"],...db.contacts.filter(c=>c.companyId===cid).map(c=>[c.id,c.name])];
}
function finishPosition(p,message){
  closePanelForm(false);selectedPosition=p.id;selectedCompany=p.companyId;networkPosition=p.id;
  const key=view==="network"?"network":"positions",visible=tableRows(key).some(row=>row.id===p.id);
  render();notify(visible?message:message+" This position is outside the current filters.");
}
function stageFields(stage="Found",outcome=""){
  return selectField("stage","Application stage",M.stages.slice(1).map(s=>[s,s]),stage)+
    `<div id="close-outcome" ${stage==="Closed"?"":"hidden"}>${selectField("outcome","Closing outcome",[["","Choose an outcome"],...closingOutcomes.map(s=>[s,s])],outcome,stage==="Closed"?"required":"")}</div>`;
}
function tuneOutcome(form){
  const wrap=$("close-outcome");if(!wrap)return;
  const closed=form.elements.stage.value==="Closed";wrap.hidden=!closed;form.elements.outcome.required=closed;
}
function openEditor(kind,editing=null,explicitPosition=""){
  if(kind==="company"){openCompanyForm(editing);return}
  if(kind==="contact"){openContactForm(editing);return}
  if(!["position","application"].includes(kind))return;
  const p=editing?M.position(db,editing):null, a=p&&M.application(db,p.id);
  const source=M.position(db,view==="network"?networkPosition:selectedPosition);
  let choice=explicitPosition||(source&&!M.application(db,source.id)?source.id:"new");
  const context=(view==="network"?M.company(db,selectedCompany)?.name:"")||"";
  const isApplication=kind==="application",hasPicker=isApplication&&!editing;
  let suggestions={},newDraft={},chosenStage="Found",chosenOutcome="";
  const title=editing?"Edit posting":isApplication?"Add application":"Add position";
  function picker(){
    const sorted=db.positions.slice().sort((x,y)=>{
      const cx=M.company(db,x.companyId).name,cy=M.company(db,y.companyId).name;
      return Number(cy===context)-Number(cx===context)||cx.localeCompare(cy)||x.title.localeCompare(y.title);
    });
    return selectField("pick","Position",[["new","New position"],...sorted.map(x=>[x.id,M.company(db,x.companyId).name+" · "+x.title+" · "+M.stageOf(db,x.id)])],choice);
  }
  function body(){
    if(editing)return positionFields(p,M.company(db,p.companyId).name,false)+(a?field("resumeUrl","Résumé link",a.resumeUrl,"text",'inputmode="url" maxlength="2200"')+field("submitted","Date submitted",a.submitted,"date"):"");
    if(!hasPicker)return positionFields({},context);
    if(choice==="new")return picker()+positionFields(newDraft,context)+stageFields(chosenStage,chosenOutcome);
    const existing=M.position(db,choice),app=M.application(db,choice);
    return picker()+`<div class="application-summary"><strong>${esc(existing.title)}</strong> ${stagePill(app?.stage||"Mapped")}<p class="quiet">${esc(M.company(db,existing.companyId).name)}</p></div>`+
      (app?"":stageFields(chosenStage,chosenOutcome));
  }
  function buttonText(){
    if(editing)return "Save changes";
    if(!isApplication)return "Save position";
    return choice!=="new"&&M.application(db,choice)?"Open application":"Add application";
  }
  function updatePosting(form){
    const data=formData(form);
    const result=mutate(w=>{
      const saved=M.savePosition(w,data,editing);
      if(a)M.updateApplication(w,saved.record.id,{resumeUrl:data.resumeUrl,submitted:data.submitted});
      return saved.record.id;
    });
    $("form-error").hidden=true;return result;
  }
  openPanelForm(title,body(),(editing?"":cancelButton)+submitButton(buttonText()),{
    input(el){
      if(el.name!=="description" || editing)return;
      const parsed=M.parsePosting(el.value),form=$("panel-form");
      for(const [key,value] of Object.entries(parsed)){
        const target=form.elements.namedItem(key);if(!target)continue;
        if(!target.value||target.value===suggestions[key]||(key==="company"&&target.value===context&&!target.dataset.touched)){
          target.value=value;suggestions[key]=value;
        }
      }
    },
    change(el){
      const form=$("panel-form");
      if(editing){if(form.checkValidity()){updatePosting(form);refreshTable(view==="network"?"network":"positions");notify("Posting saved.")}return}
      if(el.name==="company")el.dataset.touched="1";
      if(el.name==="stage"){chosenStage=el.value;tuneOutcome(form);return}
      if(el.name==="outcome"){chosenOutcome=el.value;return}
      if(el.name!=="pick")return;
      if(choice==="new")newDraft=formData(form);
      choice=el.value;$("form-fields").innerHTML=body();$("form-submit").textContent=buttonText();$("form-error").hidden=true;
      form.elements.pick?.focus({preventScroll:true});
    },
    submit(form){
      if(editing){const id=updatePosting(form);finishPosition(M.position(db,id),"Posting saved.");return}
      const data=formData(form);
      const result=mutate(w=>{
        let saved;
        if(hasPicker&&choice!=="new"){
          const record=M.position(w,choice);if(!record)throw Error("Choose an existing position.");
          saved={record,existing:true};
        }else saved=M.savePosition(w,data);
        const app=isApplication?M.startApplication(w,saved.record.id,data.stage||"Found",data.outcome):null;
        return {id:saved.record.id,same:saved.existing,app};
      });
      const message=isApplication?(result.app.existing?"Existing application opened.":"Application started at "+result.app.record.stage+"."):(result.same?"Existing position selected.":"Position saved as Mapped.");
      finishPosition(M.position(db,result.id),message);
    }
  });
}
function openCompanyForm(editing){
  const c=editing?M.company(db,editing):null;
  const content=field("name","Company name",c?.name,"text",'required data-autofocus maxlength="150"')+
    field("url","Careers link",c?.url,"text",'inputmode="url" placeholder="https://…" maxlength="2200"')+
    selectField("login","Portal login",[["","Not set up"],["Saved","Saved"]],c?.login||"")+field("lastChecked","Last checked",c?.lastChecked,"date")+
    textarea("notes","Notes",c?.notes,3,'maxlength="4000"');
  openPanelForm(c?"Edit company":"Add company",content,cancelButton+submitButton(c?"Save changes":"Add company"),{
    submit(form){
      const data=formData(form),result=mutate(w=>M.saveCompany(w,data,editing));
      visitCompany(result.record.id);notify(result.existing?"Existing company opened.":c?"Company updated.":"Company added.");
    }
  });
}
function openContactForm(editing){
  const person=editing?db.contacts.find(c=>c.id===editing):null;
  const firm=person?M.company(db,person.companyId):currentCompany();
  const content=field("company","Company",firm?.name,"text",'required maxlength="150" list="contact-company-options"')+
    `<datalist id="contact-company-options">${companyOptions().map(([,name])=>`<option value="${esc(name)}"></option>`).join("")}</datalist>`+
    `<div class="form-grid">${field("name","Name",person?.name,"text",'required data-autofocus maxlength="150"')}${field("title","Job title",person?.title,"text",'maxlength="180"')}</div>
    <div class="form-grid">${field("phone","Phone",person?.phone,"tel",'maxlength="70"')}${field("email","Email",person?.email,"email",'maxlength="250"')}</div>`;
  openPanelForm(person?"Edit contact":"Add contact",content,cancelButton+submitButton(person?"Save changes":"Add contact"),{
    scope:view==="network"?"contacts":"positions",
    submit(form){
      const data=formData(form);
      const result=mutate(w=>{
        const owner=M.saveCompany(w,{name:data.company}).record;
        if(person&&person.companyId!==owner.id&&w.applications.some(a=>a.contactId===person.id))throw Error("This contact is linked to a position at the current company. Update the position’s contact before moving them.");
        return M.saveContact(w,{...data,companyId:owner.id},editing);
      });
      visitCompany(result.record.companyId,result.record.id);notify(result.existing?"Existing contact selected.":person?"Contact updated.":"Contact added.");
    }
  });
}
