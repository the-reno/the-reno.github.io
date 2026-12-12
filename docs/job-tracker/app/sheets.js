"use strict";

const TrackerSheets=(()=>{
  function columnLetter(index){
    let n=index+1, letters="";
    while(n>0){n--;letters=String.fromCharCode(65+n%26)+letters;n=Math.floor(n/26)}
    return letters;
  }

  // Excel limits individual cells. Adjoining columns preserve long postings in the workbook and on screen.
  function cellParts(value){
    if(typeof value!=="string"||value.length<254)return [value??""];
    const parts=[];
    let start=0,lineFeeds=0;
    for(let i=0;i<value.length;i++){
      const code=value.charCodeAt(i);
      if(i-start>=32767||(code===10&&lineFeeds===253)){
        let end=i;
        if(code>=0xdc00&&code<=0xdfff&&value.charCodeAt(i-1)>=0xd800&&value.charCodeAt(i-1)<=0xdbff)end--;
        parts.push(value.slice(start,end));start=end;lineFeeds=0;
      }
      if(code===10)lineFeeds++;
    }
    parts.push(value.slice(start));return parts;
  }

  function sheet(name,fields,records){
    const counts=fields.map(()=>1);
    const values=records.map(record=>record.map((value,i)=>{
      const parts=cellParts(value);counts[i]=Math.max(counts[i],parts.length);return parts;
    }));
    const columns=fields.flatMap(([label,width,type="text"],i)=>
      Array.from({length:counts[i]},(_,part)=>({label:part?label+" ("+(part+1)+")":label,width,type})));
    const rows=values.map(record=>record.flatMap((parts,i)=>
      Array.from({length:counts[i]},(_,part)=>parts[part]??"")));
    return {name,columns,rows};
  }

function logSheet(w,logs,collections,firm,people,jobs){
    const groups={Profile:new Map([["",{theme:w.theme}]])};
    for(const [name,records] of Object.entries(collections))groups[name]=new Map(records.map(r=>[String(r.id),r]));
    const values=[],targets=[],stepFields=new Set(["stage","nextStep","followUp","submitted","outcome"]);
    const printable=v=>v==null?"":typeof v==="object"?JSON.stringify(v):v;
    for(const event of logs){
      const e=TrackerCodes.tag(event);
      const subject=TrackerLogFields.subject(e),group=subject?.group;
      const record=subject&&groups[group]?.get(subject.id);
      const fields=Object.entries(e.changes||{}).filter(([k,v])=>k&&v&&typeof v==="object"&&Object.hasOwn(v,"from")&&Object.hasOwn(v,"to"));
      if(!fields.length)fields.push(["",{}]);
      for(const [key,change] of fields){
        const code=TrackerCodes.field(group,key)?.code||"";
        const logId=TrackerCodes.logId(e,key);
        values.push([logId,key?TrackerLogFields.label(group,key):"",printable(change.from),printable(change.to),
          e.occurredAt,e.type,jobs.get(e.applicationId),firm.get(e.companyId),people.get(e.contactId),e.summary,e.recordedAt,
          Boolean(e.step)&&(!key||stepFields.has(key)),e.applicationId,e.companyId,e.contactId,
          String(e.seq),code,TrackerCodes.labels.get(e.sourceCode),e.meta?.corrects,e.eventCode,e.entityCode,e.sourceCode]);
        targets.push(key&&e.eventCode!=="EV04"&&subject&&TrackerLogFields.editable(group,key,record)?{...subject,key,seq:logId}:null);
      }
    }
    const result=sheet("Logs",[["Log ID",13],["Field",19],["From",24],["To",24],["Time (UTC)",28],["Event type",23],["Position",31],
      ["Company",25],["Contact",23],["Details",42],["Recorded (UTC)",28],["Application step",17,"boolean"],
      ["Application ID",18],["Company ID",18],["Contact ID",18],["Event ID",12],["Field code",14],["Source",25],["Correction ID",16],
      ["Event code",14],["Entity code",14],["Source code",14]],values);
    // Keep the five audit columns together even for descriptions spanning several Excel cells.
    const baseColumns=[],continued=[];
    result.columns.forEach((c,i)=>(/\s\(\d+\)$/.test(c.label)?continued:baseColumns).push(i));
    if(continued.length){
      const order=baseColumns.concat(continued);
      result.columns=order.map(i=>result.columns[i]);
      result.rows=result.rows.map(r=>order.map(i=>r[i]));
    }
    result.targets=targets;
    return result;
  }

function fromWorkspace(w){
  const collections=TrackerJournal.collections(w),{Companies,Contacts,Applications}=collections;
  const firm=new Map(Companies.map(c=>[c.id,c.name])),people=new Map(Contacts.map(c=>[c.id,c.name])),jobs=new Map(Applications.map(a=>[a.id,a.title]));
  const logs=(w.logs??TrackerJournal.legacy(w)).slice().sort((a,b)=>
    String(b.occurredAt||"").localeCompare(a.occurredAt||"")||b.seq-a.seq);
  return [
    sheet("Applications",[
      ["Position",33],["Company",25],["Stage",20],["Area",21],["Location",23],["Date found",15,"date"],
      ["Contact",22],["Next step",44],["Follow-up",15,"date"],["Submitted",15,"date"],["Updated",15,"date"],["Outcome",22],
      ["Published",15,"date"],["Deadline",15,"date"],["Salary",18],["Requisition number",22],["Posting link",40],
      ["Job description",60],["Fit notes",42],["Résumé file",25],["Résumé link",40],["Archived",13,"boolean"],
      ["Application ID",18],["Company ID",18],["Contact ID",18]
    ],Applications.map(a=>[a.title,firm.get(a.companyId),a.stage,a.area,a.location,a.found,people.get(a.contactId),a.nextStep,a.followUp,
      a.submitted,a.updated,a.outcome,a.published,a.deadline,a.salary,a.requisition,a.url,a.description,a.fitNotes,a.resumeName,a.resumeUrl,
      Boolean(a.archived),a.id,a.companyId,a.contactId])),
    sheet("Companies",[["Company",26],["Careers link",40],["Portal login status",21],["Last checked",15,"date"],["Notes",52],["Company ID",18]],
      Companies.map(c=>[c.name,c.url,c.login||"Not set up",c.lastChecked,c.notes,c.id])),
    sheet("Contacts",[["Name",24],["Company",26],["Job title",27],["Email",34],["Phone",22],["Contact ID",18],["Company ID",18]],
      Contacts.map(c=>[c.name,firm.get(c.companyId),c.title,c.email,c.phone,c.id,c.companyId])),
    logSheet(w,logs,collections,firm,people,jobs)
  ];
}
  return {fromWorkspace,columnLetter};
})();
