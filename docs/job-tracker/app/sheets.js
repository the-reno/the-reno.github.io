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
    const companies=new Map(w.companies.map(c=>[c.id,c]));
    const positions=new Map(w.positions.map(p=>[p.id,p]));
    const contacts=new Map(w.contacts.map(c=>[c.id,c]));
    const applications=new Map(w.applications.map(a=>[a.positionId,a]));
    const firm=id=>companies.get(id)?.name||"";
    const appRows=[],activity=[];
    for(const a of w.applications){
      const p=positions.get(a.positionId),company=firm(p?.companyId);
      appRows.push([p?.title,company,a.stage,contacts.get(a.contactId)?.name,a.nextStep,a.followUp,
        a.submitted,a.updated,a.outcome,a.resumeName,a.resumeUrl,a.positionId,p?.companyId,a.contactId]);
      for(const h of a.history||[])activity.push([h.at,p?.title,company,h.text,a.positionId,p?.companyId]);
    }
    return [
      sheet("Positions",[
        ["Position",33],["Company",25],["Stage",20],["Area",21],["Location",23],["Date found",15,"date"],
        ["Published",15,"date"],["Deadline",15,"date"],["Salary",18],["Requisition number",22],
        ["Posting link",40],["Job description",60],["Fit notes",42],["Archived",13,"boolean"],["Position ID",18],["Company ID",18]
      ],w.positions.map(p=>[p.title,firm(p.companyId),applications.get(p.id)?.stage||"Mapped",p.area,p.location,p.found,
        p.published,p.deadline,p.salary,p.requisition,p.url,p.description,p.fitNotes,Boolean(p.archived),p.id,p.companyId])),
      sheet("Applications",[
        ["Position",33],["Company",25],["Stage",20],["Contact",22],["Next step",44],["Follow-up",15,"date"],
        ["Submitted",15,"date"],["Updated",15,"date"],["Outcome",22],["Résumé file",25],["Résumé link",40],
        ["Position ID",18],["Company ID",18],["Contact ID",18]
      ],appRows),
      sheet("Companies",[
        ["Company",26],["Careers link",40],["Portal login status",21],["Last checked",15,"date"],["Notes",52],["Company ID",18]
      ],w.companies.map(c=>[c.name,c.url,c.login||"Not set up",c.lastChecked,c.notes,c.id])),
      sheet("Contacts",[
        ["Name",24],["Company",26],["Job title",27],["Email",34],["Phone",22],["Contact ID",18],["Company ID",18]
      ],w.contacts.map(c=>[c.name,firm(c.companyId),c.title,c.email,c.phone,c.id,c.companyId])),
      sheet("Activity",[
        ["Date",15,"date"],["Position",33],["Company",26],["Activity",58],["Position ID",18],["Company ID",18]
      ],activity)
    ];
  }
  return {fromWorkspace,columnLetter};
})();
