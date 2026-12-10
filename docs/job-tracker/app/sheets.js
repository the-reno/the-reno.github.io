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

function fromWorkspace(w){
  const {Companies,Contacts,Applications}=TrackerJournal.collections(w);
  const firm=new Map(Companies.map(c=>[c.id,c.name])),people=new Map(Contacts.map(c=>[c.id,c.name])),jobs=new Map(Applications.map(a=>[a.id,a.title]));
  const logs=(w.logs??TrackerJournal.legacy(w)).slice().sort((a,b)=>b.seq-a.seq);
  const changeText=changes=>Object.entries(changes||{}).map(([key,v])=>{
    const show=x=>typeof x==="object"?JSON.stringify(x):String(x??"");
    return TrackerJournal.label(key)+": "+show(v.from)+" → "+show(v.to);
  }).join("\n");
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
    sheet("Logs",[["Occurred (UTC)",30],["Event type",25],["Position",33],["Company",25],["Contact",23],["Details",48],["Changes",56],
      ["Recorded (UTC)",30],["Application step",17,"boolean"],["Sequence",12],["Application ID",18],["Company ID",18],["Contact ID",18]],
      logs.map(e=>[e.occurredAt,e.type,jobs.get(e.applicationId),firm.get(e.companyId),people.get(e.contactId),e.summary,changeText(e.changes),
        e.recordedAt,Boolean(e.step),String(e.seq),e.applicationId,e.companyId,e.contactId]))
  ];
}
  return {fromWorkspace,columnLetter};
})();
