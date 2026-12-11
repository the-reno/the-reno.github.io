"use strict";
globalThis.TrackerWire=(()=>{
  function normalizeDemo(s){
    const used=new Set(),ids=[...s.companies.map(c=>c.id),...s.companies.flatMap(c=>(c.contacts||[]).map(p=>p.id)),...s.positions.map(p=>p[8]),...s.applications.map(a=>a[14])];
    let seq=ids.reduce((n,x)=>Math.max(n,Number(x)||0),Number(s.lastId)||0);
    s.records||={};
    for(const p of s.positions){p[8]||=++seq;s.records[p[8]]||={id:p[8]}}
    for(const a of s.applications){
      let p=a[14]?s.positions.find(x=>x[8]===a[14]):s.positions.find(x=>!used.has(x[8])&&a[10]&&x[7]===a[10]);
      let firm=s.companies.find(c=>TrackerModel.norm(c.name)===TrackerModel.norm(a[0]));
      if(!p&&!a[14]&&firm)p=s.positions.find(x=>!used.has(x[8])&&x[0]===firm.id&&TrackerModel.norm(x[2])===TrackerModel.norm(a[2])&&(!a[10]||!x[7]));
      a[14]=p?.[8]||a[14]||++seq;used.add(a[14]);
      if(!p){if(!firm){firm={id:++seq,name:a[0],contacts:[]};s.companies.push(firm)}
        s.positions.push([firm.id,a[1],a[2],a[3],a[9],a[4],a[7],a[10],a[14]])}
      s.records[a[14]]||={id:a[14]};
    }
    s.lastId=seq;return read(s);
  }
  function checkedDate(value){
    if(!value)return "";
    const old=/^\d{1,2} [A-Za-z]{3} \d{4}$/.test(value)?Date.parse(value+" 12:00 GMT"):NaN;
    return Number.isFinite(old)?new Date(old).toISOString().slice(0,10):value;
  }
  function read(s,prefs={}){
    const w=TrackerModel.emptyWorkspace(),sid=n=>String(n);
    w.lastId=Number(s.lastId)||0;
    function track(id){w.lastId=Math.max(w.lastId,Number(id)||0);return sid(id)}
    for(const c of s.companies||[]){
      w.companies.push({id:track(c.id),name:c.name,url:c.url||"",notes:c.notes||"",login:c.login||"",lastChecked:checkedDate(c.last_checked)});
      for(const p of c.contacts||[])w.contacts.push({id:track(p.id),companyId:sid(c.id),name:p.name,title:p.position||"",phone:p.phone||"",email:p.email||""});
    }
    for(const p of s.positions||[]){
      const r=s.records?.[p[8]]||{};
      w.positions.push({id:track(p[8]),companyId:sid(p[0]),area:p[1],title:p[2],location:p[3],salary:p[4],found:p[5],url:p[7]||"",
        description:r.description||"",published:r.published||"",deadline:r.deadline||"",archived:!!r.archived,requisition:r.requisition||"",fitNotes:r.fitNotes||""});
    }
    for(const a of s.applications||[]){
      const r=s.records?.[a[14]]||{};
      const pos=w.positions.find(x=>x.id===sid(a[14]));if(pos){pos.published||=a[5]||"";pos.deadline||=a[6]||""}
      w.applications.push({id:"app-"+a[14],positionId:sid(a[14]),stage:a[7],updated:a[8],nextStep:a[13]||"",followUp:r.due||"",contactId:r.contact?sid(r.contact):"",
        resumeName:a[11]||"",resumeUrl:a[12]||"",submitted:r.submitted||"",outcome:r.outcome||"",history:(r.history||[]).slice().reverse().map(([at,text])=>({at,text}))});
    }
    w.theme=prefs.theme==="white"?"white":"dark";w.prefs={...w.prefs,...prefs.tables?.positions};
    w.tablePrefs={...prefs.tables};delete w.tablePrefs.positions;
    return w;
  }
  function write(w){
    let last=Number(w.lastId)||0;
    for(const row of [...w.companies,...w.contacts,...w.positions]){const n=Number(row.id);if(Number.isSafeInteger(n)&&n>0&&n<2**42)last=Math.max(last,n)}
    function ids(rows){return new Map(rows.map(row=>{const n=Number(row.id);return [row.id,Number.isSafeInteger(n)&&n>0&&n<2**42?n:++last]}))}
    const firms=ids(w.companies),people=ids(w.contacts),jobs=ids(w.positions);
    const names=new Map(w.companies.map(c=>[c.id,c.name])),apps=new Map(w.applications.map(a=>[a.positionId,a]));
    const state={companies:[],positions:[],applications:[],records:{},lastId:last,detailsVersion:1};
    for(const c of w.companies)state.companies.push({id:firms.get(c.id),name:c.name,url:c.url||"",login:c.login||"",notes:c.notes||"",last_checked:c.lastChecked||"",
      contacts:w.contacts.filter(p=>p.companyId===c.id).map(p=>({id:people.get(p.id),name:p.name,position:p.title||"",phone:p.phone||"",email:p.email||""}))});
    for(const p of w.positions){
      const id=jobs.get(p.id),a=apps.get(p.id);
      state.positions.push([firms.get(p.companyId),p.area||"",p.title,p.location||"",p.salary||"",p.found||"",a?.stage||null,p.url||"",id]);
      state.records[id]={id,description:p.description||"",published:p.published||"",deadline:p.deadline||"",archived:!!p.archived,requisition:p.requisition||"",
        fitNotes:p.fitNotes||"",contact:people.get(a?.contactId)||"",due:a?.followUp||"",submitted:a?.submitted||"",outcome:a?.outcome||"",
        history:(a?.history||[]).slice().reverse().map(h=>[h.at,h.text])};
      if(a)state.applications.push([names.get(p.companyId),p.area||"",p.title,p.location||"",p.found||"",p.published||"",p.deadline||"",a.stage,a.updated||"",p.salary||"",p.url||"",a.resumeName||"",a.resumeUrl||"",a.nextStep||"",id]);
    }
    return state;
  }
  function readWorkspace(data,prefs={}){
  const w=TrackerModel.emptyWorkspace();
  w.companies=data.Companies;w.contacts=data.Contacts;w.lastId=data.lastId;w.logs=data.Logs||[];
  w.theme=prefs.theme==="white"?"white":"dark";
  w.prefs={...w.prefs,...prefs.tables?.positions};
  w.tablePrefs={...prefs.tables};delete w.tablePrefs.positions;
  for(const item of data.Applications){
    const {stage,updated,contactId,nextStep,followUp,submitted,outcome,resumeName,resumeUrl,...posting}=item;
    w.positions.push(posting);
    w.applications.push({positionId:item.id,id:"app-"+item.id,stage,updated,contactId,nextStep,followUp,submitted,outcome,resumeName,resumeUrl,history:[]});
  }
  return w;
}

  return {read,write,normalizeDemo,readWorkspace};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TrackerWire;
