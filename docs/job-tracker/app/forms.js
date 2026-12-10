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
  return selectField("stage","Application stage",M.stages.map(s=>[s,s]),stage)+
    `<div id="close-outcome" ${stage==="Closed"?"":"hidden"}>${selectField("outcome","Closing outcome",[["","Choose an outcome"],...closingOutcomes.map(s=>[s,s])],outcome,stage==="Closed"?"required":"")}</div>`;
}
function tuneOutcome(form){
  const wrap=$("close-outcome");if(!wrap)return;
  const closed=form.elements.stage.value==="Closed";wrap.hidden=!closed;form.elements.outcome.required=closed;
}
function openEditor(kind,editing=null,explicitPosition=""){
  if(kind==="company"){openCompanyForm(editing);return;}
  if(kind==="contact"){openContactForm(editing);return;}
  if(!["position","application"].includes(kind))return;
  const id=editing||explicitPosition,p=id?M.position(db,id):null,a=p&&M.application(db,p.id);
  const firm=p?M.company(db,p.companyId)?.name:view==="network"?currentCompany()?.name:"";
  const fields=positionFields(p||{},firm||"",!p)+stageFields(a?.stage||"Mapped",a?.outcome||"")+
    (p?field("resumeUrl","Résumé link",a?.resumeUrl,"text",'inputmode="url" maxlength="2200"')+field("submitted","Date submitted",a?.submitted,"date"):"");
  let suggestions={};
  openPanelForm(p?"Edit posting":"Add position",fields,cancelButton+submitButton(p?"Save changes":"Save position"),{
    input(el){
      if(el.name!=="description"||p)return;
      const parsed=M.parsePosting(el.value),form=$("panel-form");
      for(const [key,value] of Object.entries(parsed)){
        const target=form.elements.namedItem(key);
        if(target&&(!target.value||target.value===suggestions[key]||(key==="company"&&target.value===firm&&!target.dataset.touched))){
          target.value=value;suggestions[key]=value;
        }
      }
    },
    change(el){
      if(el.name==="company")el.dataset.touched="1";
      if(el.name==="stage")tuneOutcome($("panel-form"));
    },
    submit(form){
      const data=formData(form);
      const saved=mutate(w=>{
        const result=M.savePosition(w,data,p?.id);
        const key=result.record.id;
        if(result.existing&&!p)return key;
        const current=M.application(w,key);
        if(current){
          const change={stage:data.stage,outcome:data.outcome||""};
          if(p){change.resumeUrl=data.resumeUrl;change.submitted=data.submitted;}
          M.updateApplication(w,key,change);
        }else M.startApplication(w,key,data.stage,data.outcome);
        return key;
      });
      finishPosition(M.position(db,saved),"Position saved.");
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
