"use strict";

const TrackerExcel=(()=>{
  const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const documentRels="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageRels="http://schemas.openxmlformats.org/package/2006/relationships";
  const mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const encoder=new TextEncoder();
  const crcTable=Uint32Array.from({length:256},(_,i)=>{
    let n=i;
    for(let bit=0;bit<8;bit++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n>>>0;
  });
  function crc32(bytes){
    let crc=0xffffffff;
    for(const byte of bytes)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    return (crc^0xffffffff)>>>0;
  }

  // Package UTF-8 XML parts as stored ZIP entries. Each central entry points to its local header.
  function zip(parts){
    const files=[],directory=[];
    let offset=0,centralSize=0;
    for(const [path,xml] of parts){
      const name=encoder.encode(path),data=encoder.encode(xmlHeader+xml),crc=crc32(data);
      const local=new DataView(new ArrayBuffer(30));
      local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(6,0x0800,true);
      local.setUint16(12,33,true);local.setUint32(14,crc,true);
      local.setUint32(18,data.length,true);local.setUint32(22,data.length,true);local.setUint16(26,name.length,true);
      files.push(local.buffer,name,data);
      const entry=new DataView(new ArrayBuffer(46));
      entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);entry.setUint16(6,20,true);
      entry.setUint16(8,0x0800,true);entry.setUint16(14,33,true);entry.setUint32(16,crc,true);
      entry.setUint32(20,data.length,true);entry.setUint32(24,data.length,true);entry.setUint16(28,name.length,true);
      entry.setUint32(42,offset,true);directory.push(entry.buffer,name);
      offset+=local.byteLength+name.length+data.length;centralSize+=entry.byteLength+name.length;
    }
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);end.setUint16(8,parts.length,true);end.setUint16(10,parts.length,true);
    end.setUint32(12,centralSize,true);end.setUint32(16,offset,true);
    return new Blob([...files,...directory,end.buffer],{type:mime});
  }

  function xmlText(value){
    return String(value).replace(/_(?=x[0-9a-f]{4}_)/gi,"_x005F_")
      .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
        ch=>"_x"+ch.charCodeAt(0).toString(16).toUpperCase().padStart(4,"0")+"_")
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\r/g,"&#13;");
  }
  function cell(ref,value,type,format){
    const chosen=format==null?"":' s="'+format+'"';
    if(value==null||value==="")return format==null?"":`<c r="${ref}"${chosen}/>`;
    if(type==="boolean")return `<c r="${ref}"${chosen} t="b"><v>${value?1:0}</v></c>`;
    if(type==="date"&&/^\d{4}-\d\d-\d\d$/.test(value)&&value>="1900-01-01"){
      const stamp=Date.parse(value+"T00:00:00Z");
      if(Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value){
        const serial=(stamp-Date.UTC(1899,11,31))/86400000+(value>="1900-03-01"?1:0);
        return `<c r="${ref}" s="${format??2}"><v>${serial}</v></c>`;
      }
    }
    const style=type==="heading"?' s="1"':chosen;
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
  }
  function worksheet(sheet,selected){
    const letters=sheet.columns.map((_,i)=>TrackerSheets.columnLetter(i));
    const ref="A1:"+letters.at(-1)+(sheet.rows.length+1);
    const format=column=>column.type==="date"?4:column.type==="boolean"?3:5;
    const widths=sheet.columns.map((col,i)=>{
      const style=sheet.editable&&sheet.name!=="Logs"&&col.label!=="Updated"?' style="'+format(col)+'"':"";
      return `<col min="${i+1}" max="${i+1}" width="${col.width}" customWidth="1"${style}/>`;
    }).join("");
    const fieldIdx=sheet.columns.findIndex(c=>c.label==="Field code"),eventIdx=sheet.columns.findIndex(c=>c.label==="Event code");
    const headings=sheet.columns.map(({label},i)=>cell(letters[i]+"1",label,"heading")).join("");
    // Keep new rows editable in spreadsheet apps that ignore column-level protection.
    const rows=sheet.editable&&sheet.name!=="Logs"?sheet.rows.concat(Array.from({length:20},()=>sheet.columns.map(()=>""))):sheet.rows;
    const body=rows.map((row,i)=>{
      const n=i+2;
      return `<row r="${n}">${row.map((value,j)=>{
        const col=sheet.columns[j],label=col.label.replace(/ \(\d+\)$/,"");
        const editable=sheet.name==="Logs"?label==="To"&&row[fieldIdx]&&!["EV04","EV39"].includes(row[eventIdx]):!sheet.lock?.includes(label)||(i>=sheet.rows.length&&label!=="Updated");
        const style=sheet.editable?(editable?format(col):col.type==="date"?2:0):undefined;
        return cell(letters[j]+n,value,col.type,style);
      }).join("")}</row>`;
    }).join("");
    const checks=Object.entries(sheet.validation||{}).map(([label,options])=>{
      const col=letters[sheet.columns.findIndex(c=>c.label===label)];
      return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${col}2:${col}1501"><formula1>&quot;${xmlText(options.join(","))}&quot;</formula1></dataValidation>`;
    });
    const rules=checks.length?`<dataValidations count="${checks.length}">${checks.join("")}</dataValidations>`:"";
    const protect=sheet.reference||sheet.editable?'<sheetProtection sheet="1" autoFilter="0" sort="0"/>':"";
    return `<worksheet xmlns="${main}"><dimension ref="A1:${letters.at(-1)}${rows.length+1}"/><sheetViews><sheetView workbookViewId="0" tabSelected="${selected?1:0}"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>${widths}</cols><sheetData><row r="1" ht="22" customHeight="1">${headings}</row>${body}</sheetData>${protect}<autoFilter ref="${ref}"/>${rules}</worksheet>`;
  }

  const styles=`<styleSheet xmlns="${main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
    <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF284D72"/><bgColor indexed="64"/></patternFill></fill></fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${[0,164,49].map(id=>`<xf numFmtId="${id}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyProtection="1"><protection locked="0"/></xf>`).join("")}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  function toBlob(sheets,activeIndex=0){
    const sheetType="application/vnd.openxmlformats-officedocument.spreadsheetml.";
    const types=sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${sheetType}worksheet+xml"/>`).join("");
    const names=sheets.map((s,i)=>`<sheet name="${xmlText(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("");
    const links=sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${documentRels}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("");
    const parts=[
      ["[Content_Types].xml",`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${sheetType}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${sheetType}styles+xml"/>${types}</Types>`],
      ["_rels/.rels",`<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${documentRels}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml",`<workbook xmlns="${main}" xmlns:r="${documentRels}"><bookViews><workbookView activeTab="${activeIndex}"/></bookViews><sheets>${names}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels",`<Relationships xmlns="${packageRels}">${links}<Relationship Id="rStyles" Type="${documentRels}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml",styles]
    ];
    sheets.forEach((s,i)=>parts.push(["xl/worksheets/sheet"+(i+1)+".xml",worksheet(s,i===activeIndex)]));
    return zip(parts);
  }
  return {toBlob,crc32};
})();
