"use strict";
const TrackerWorkbook=(()=>{
  const C=TrackerCodes;
  const maxBytes=32*1024*1024;
  function requireValue(ok,message="This workbook is incomplete. Save it as an Excel .xlsx file and try again."){
    if(!ok)throw Error(message);
  }
  function references(exportId){
    const codes=C.rows.map(r=>[r.list,r.code,r.label,"Yes",String(r.order)]);
    codes.push(["Workbook",exportId,"1","",""]);
    const fields=C.fields.map(f=>[f.code,f.group,f.label,f.rule,C.lookup(f.key)]);
    const columns=(spec)=>Object.entries(spec).map(([label,width])=>({label,width,type:"text"}));
    return [{name:"Codes",reference:true,columns:columns({Table:23,Code:40,Label:36,Active:10,Order:10}),rows:codes},
      {name:"Fields",reference:true,columns:columns({Code:12,Sheet:18,Field:25,"Type or rule":38,Lookup:18}),rows:fields}];
  }
  function exportSheets(sheets,exportId){
    const result=sheets.map(s=>{
      const lock=[C.ids[s.name],...(s.name==="Applications"?["Updated","Contact","Company"]:s.name==="Contacts"?["Company"]:[])];
      s={...s,editable:true,lock};
      if(s.name!=="Applications")return s;
      const stage=s.columns.findIndex(c=>c.label==="Stage"),outcome=s.columns.findIndex(c=>c.label==="Outcome");
      const choices=list=>C.definitions[list].map(([code,label])=>code+" · "+label);
      return {...s,validation:{Stage:choices("statuses"),Outcome:choices("outcomes")},rows:s.rows.map(row=>{
        const copy=row.slice();copy[stage]=C.display("statuses",copy[stage]);copy[outcome]=C.display("outcomes",copy[outcome]);return copy;
      })};
    });
    return [...result,...references(exportId)];
  }

  // Excel rewrites uncompressed workbooks with deflate and shared strings on save.
  async function unzip(file){
    requireValue(file.size<=16*1024*1024,"Choose a workbook up to 16 MB.");
    const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer);
    const num=i=>view.getUint32(i,true),short=i=>view.getUint16(i,true);
    const decoder=new TextDecoder(),entries=new Map();
    let end=bytes.length-22;
    while(end>=0&&end>bytes.length-65558&&num(end)!==0x06054b50)end--;
    requireValue(end>=0&&num(end)===0x06054b50,"Choose an unencrypted .xlsx workbook.");
    const count=short(end+10);
    requireValue(count<=1000);
    let offset=num(end+16),total=0;
    for(let i=0;i<count;i++){
      requireValue(num(offset)===0x02014b50&&!(short(offset+8)&1));
      const nameSize=short(offset+28),name=decoder.decode(bytes.slice(offset+46,offset+46+nameSize));
      requireValue(!entries.has(name));
      entries.set(name,{size:num(offset+24),packed:num(offset+20),method:short(offset+10),crc:num(offset+16),start:num(offset+42)});
      total+=num(offset+24);
      offset+=46+nameSize+short(offset+30)+short(offset+32);
    }
    requireValue(total<=maxBytes,"Workbook is too large when expanded. Import fewer rows at a time.");
    return async function xml(name,optional=false){
      const part=entries.get(name);
      if(!part&&optional)return null;
      requireValue(part&&num(part.start)===0x04034b50&&[0,8].includes(part.method));
      const start=part.start+30+short(part.start+26)+short(part.start+28);
      let data=bytes.subarray(start,start+part.packed);
      if(part.method===8){
        const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        data=new Uint8Array(part.size);
        let n=0;
        while(true){
          const {done,value}=await stream.read();if(done)break;
          if(n+value.length>part.size){await stream.cancel();throw Error("Unexpected workbook size.")}
          data.set(value,n);n+=value.length;
        }
        requireValue(n===part.size);
      }
      requireValue(data.length===part.size&&TrackerExcel.crc32(data)===part.crc);
      const text=decoder.decode(data);
      requireValue(!/<!DOCTYPE|<!ENTITY/i.test(text));
      const doc=new DOMParser().parseFromString(text,"application/xml");
      requireValue(!doc.getElementsByTagName("parsererror").length);
      return doc;
    };
  }
  const tags=(el,tag)=>Array.from(el?.getElementsByTagNameNS("*",tag)||[]);
  const str=el=>tags(el,"t").map(t=>t.textContent).join("").replace(/_x([0-9a-f]{4})_/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
  function cells(row,shared,sheet){
    const result=new Map();
    for(const cell of tags(row,"c")){
      const ref=cell.getAttribute("r"),column=ref?.match(/^[A-Z]+/)?.[0],type=cell.getAttribute("t");
      requireValue(column&&!result.has(column));
      requireValue(!tags(cell,"f").length&&type!=="e",sheet+" · "+ref+" contains a formula or Excel error. Paste its value first.");
      let value=tags(cell,"v")[0]?.textContent??"";
      if(type==="inlineStr")value=str(cell);
      if(type==="s"){requireValue(shared[Number(value)]!==undefined);value=shared[Number(value)]}
      if(type==="b")value=value==="1";
      if(type==="d")value=value.slice(0,10);
      if((!type||type==="n")&&/^\d+\.0+$/.test(value))value=value.split(".")[0];
      if(value!=="")result.set(column,value);
    }
    return result;
  }
  function parseTable(doc,sheet,shared){
    const records=[],headers=new Map(),names=new Set();
    const allowed=sheet==="Codes"?["Table","Code","Label","Active","Order"]:
      sheet==="Logs"?["Log ID","Field","From","To","Time (UTC)","Event type","Position","Company","Contact","Details","Recorded (UTC)",
        "Application step","Application ID","Company ID","Contact ID","Event ID","Field code","Source","Correction ID","Event code","Entity code","Source code"]:
        [C.ids[sheet],...C.byGroup(sheet).map(f=>f.label),...(sheet==="Applications"?["Company","Contact","Updated"]:sheet==="Contacts"?["Company"]:[])];
    const max={Applications:1500,Companies:500,Contacts:2500,Logs:60000,Codes:500};
    for(const row of tags(doc,"row")){
      const n=Number(row.getAttribute("r")),values=cells(row,shared,sheet);
      if(!values.size)continue;
      if(!headers.size){
        for(const [col,v] of values){
          const base=String(v).trim().replace(/\s+\(\d+\)$/,"");
          const name=allowed.find(x=>x.toLowerCase()===base.toLowerCase())||
            (sheet==="Applications"&&base.toLowerCase()==="status"?"Stage":"");
          const key=name+(String(v).trim().match(/\s+\(\d+\)$/)?.[0]||"");
          requireValue(name&&!names.has(key),sheet+" · "+col+n+" has an unknown or repeated heading. Use the exported headings.");
          headers.set(col,key);names.add(key);
        }
        continue;
      }
      requireValue(records.length<max[sheet],sheet+" exceeds the row limit.");
      for(const col of values.keys())requireValue(headers.has(col),sheet+" · "+col+n+" needs a heading.");
      const obj={};
      for(const [col,key] of headers)obj[key]=values.get(col)??"";
      for(const name of names){
        const m=name.match(/^(.*) \((\d+)\)$/);
        if(m)requireValue(names.has(m[1])&&(+m[2]===2||names.has(m[1]+" ("+(+m[2]-1)+")")),"A continuation column is missing in "+sheet+".");
      }
      for(const name of names)if(!/ \(\d+\)$/.test(name)){
        for(let j=2;names.has(name+" ("+j+")");j++){
          const key=name+" ("+j+")";obj[name]=String(obj[name])+obj[key];delete obj[key];
        }
      }
      records.push([n,obj]);
    }
    return records;
  }
  async function read(file){
    requireValue(/\.xlsx$/i.test(file.name),"Choose an Excel .xlsx file.");
    const xml=await unzip(file);
    const wb=await xml("xl/workbook.xml"),rels=await xml("xl/_rels/workbook.xml.rels");
    requireValue(!["1","true"].includes(tags(wb,"workbookPr")[0]?.getAttribute("date1904")),"Save the file with the Excel 1900 date system.");
    const links=new Map(tags(rels,"Relationship").filter(r=>!r.hasAttribute("TargetMode")||r.getAttribute("TargetMode")==="Internal")
      .map(r=>[r.getAttribute("Id"),r.getAttribute("Target")]));
    const shared=tags(await xml("xl/sharedStrings.xml",true),"si").map(str);
    const book={rows:{},exportId:"",format:""};
    for(const node of tags(wb,"sheet")){
      const name=node.getAttribute("name"),sheet=[...C.groups,"Logs","Codes"].find(s=>s.toLowerCase()===name.toLowerCase());
      if(!sheet)continue;
      const id=node.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")||node.getAttribute("r:id");
      const dest=links.get(id);
      requireValue(dest&&!dest.includes("..")&&!book.rows[sheet]);
      const doc=await xml(dest.startsWith("/")?dest.slice(1):"xl/"+dest);
      const rows=parseTable(doc,sheet,shared);
      if(sheet==="Codes"){
        const meta=rows.find(([,r])=>r.Table==="Workbook")?.[1];
        requireValue(meta?.Code,"Use a fresh copy of the Codes reference sheet.");
        book.exportId=meta.Code==="TEMPLATE"?"":String(meta.Code);book.format=String(meta.Label);
      }else if(rows.length)book.rows[sheet]=rows;
    }
    requireValue(Object.keys(book.rows).length,"Add rows to a sheet named Companies, Contacts, Applications or Logs.");
    return book;
  }
  return {read,exportSheets};
})();
