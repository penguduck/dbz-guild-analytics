/* Local XLSX writer: exports only visible table cells; no external service or dependencies. */
'use strict';
const GuildExcel=(()=>{
 const enc=new TextEncoder();
 const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
 const colors={good:'17683F',near:'795316',bad:'A22849',exempt:'315BB0',unknown:'655674'};
 const numeric=new Set(['Current Kills','Old Kills','Kills Difference','Current Might','Old Might','Might Difference','Points (Hunt)','Points (Purchase)']);
 const percentages=new Set(['Hunts & Purchases','Total Percentage','Hunt (%)','Purchase (%)','Kill Failure Rate','Hunt Failure Rate','Failure Rate']);
 const text=el=>(el.innerText??el.textContent??'').trim();
 function readTable(table){
  const headers=Array.from(table.tHead.rows[0].cells,text);
  const rows=Array.from(table.tBodies).flatMap(body=>Array.from(body.rows)).map(row=>Array.from(row.cells,(td,i)=>{
   const header=headers[i], displayed=text(td);
   const item=td.querySelector('[data-export-value]'), colored=td.querySelector('.good,.near,.bad,.exempt,.unknown');
   const color=Object.keys(colors).find(k=>colored?.classList.contains(k))||'';
   const kind=percentages.has(header)?'percent':numeric.has(header)?'number':'';
   if(kind){
    let raw=item?.dataset.exportValue;
    if(raw==null){const plain=displayed.replace(/,/g,'').replace(/%$/,'').trim();if(/^[-+]?\d+(?:\.\d+)?$/.test(plain))raw=plain;}
    if(raw!=null&&raw!==''&&Number.isFinite(Number(raw))){
     const suffix=Array.from(td.querySelectorAll('small'),text).filter(Boolean).join(' · ');
     // Numeric values stay numeric, with the displayed EX/evaluation notes in the Excel number format.
     return {value:Number(raw)/(kind==='percent'?100:1),kind,color,note:suffix,prefix:displayed.startsWith('≥')?'≥ ':''};
    }
   }
   return {value:displayed,kind:'text',color};
  }));
  return {headers,rows};
 }
 const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
 function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
 function zip(entries){
  let offset=0,centralSize=0;const local=[],central=[];
  for(const [name,content] of Object.entries(entries)){
   const n=enc.encode(name),data=enc.encode(content),crc=crc32(data);
   const a=new Uint8Array(30+n.length),v=new DataView(a.buffer);
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);a.set(n,30);
   const b=new Uint8Array(46+n.length),w=new DataView(b.buffer);
   w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);b.set(n,46);
   local.push(a,data);central.push(b);offset+=a.length+data.length;centralSize+=b.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  const output=new Uint8Array(offset+centralSize+22);let p=0;for(const part of [...local,...central,end]){output.set(part,p);p+=part.length;}return output;
 }
 function col(i){let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s;}
 function workbook(model,sheet='Report'){
  const {headers,rows}=model;if(!headers.length)throw Error('No columns to export.');
  const formats=[],styles=[],styleMap=new Map();
  const fonts=['<font><sz val="11"/><name val="Calibri"/></font>','<font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font>',...Object.values(colors).map(rgb=>'<font><b/><color rgb="FF'+rgb+'"/><sz val="11"/><name val="Calibri"/></font>')];
  const formatId=code=>{let i=formats.indexOf(code);if(i<0){i=formats.length;formats.push(code);}return 164+i;};
  const literal=s=>'"'+String(s).replace(/["\r\n]/g,' ').slice(0,100)+'"';
  function style(cell,header=false){
   let id=0;if(cell.kind==='number'||cell.kind==='percent'){let code=cell.kind==='percent'?(Number.isInteger(cell.percentDigits)&&cell.percentDigits>=0&&cell.percentDigits<=2?'0'+(cell.percentDigits?'.'+'0'.repeat(cell.percentDigits):'')+'%':'0.00%'):'#,##0.##';if(cell.kind==='number'&&Number.isInteger(cell.value))code='#,##0';if(cell.prefix)code=literal(cell.prefix)+code;if(cell.note)code+=literal('  '+cell.note);id=formatId(code);}
   const font=header?1:colors[cell.color]?Object.keys(colors).indexOf(cell.color)+2:0,fill=header?2:0;
   const key=[id,font,fill].join(':');if(!styleMap.has(key)){styleMap.set(key,styles.length);styles.push({id,font,fill});}return styleMap.get(key);
  }
  style({kind:'text'});
  function cellXml(cell,i,r,header=false){
   const ref=col(i)+r,sty=style(cell,header);
   if(typeof cell.value==='number'&&Number.isFinite(cell.value))return '<c r="'+ref+'" s="'+sty+'"><v>'+cell.value+'</v></c>';
   return '<c r="'+ref+'" s="'+sty+'" t="inlineStr"><is><t xml:space="preserve">'+xml(cell.value)+'</t></is></c>';
  }
  const sheetRows='<row r="1" ht="30" customHeight="1">'+headers.map((value,i)=>cellXml({value,kind:'text'},i,1,true)).join('')+'</row>'+rows.map((row,i)=>'<row r="'+(i+2)+'" ht="'+(row.some(c=>String(c.value).includes('\n'))?32:21)+'" customHeight="1">'+row.map((c,j)=>cellXml(c,j,i+2)).join('')+'</row>').join('');
  const range='A1:'+col(headers.length-1)+(rows.length+1);
  const widths=headers.map((h,i)=>{const max=Math.max(h.length+3,...rows.map(row=>{const c=row[i];return Math.max(...String(c?.value??'').split('\n').map(s=>s.length))+(c?.note?.length??0)+(c?.kind==='percent'?7:3);}));return '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.min(46,Math.max(14,max+2))+'" customWidth="1"/>';}).join('');
  const sheetXml=decl+'<worksheet xmlns="'+ns+'"><dimension ref="'+range+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+widths+'</cols><sheetData>'+sheetRows+'</sheetData><autoFilter ref="'+range+'"/></worksheet>';
  const stylesXml=decl+'<styleSheet xmlns="'+ns+'"><numFmts count="'+formats.length+'">'+formats.map((f,i)=>'<numFmt numFmtId="'+(164+i)+'" formatCode="'+xml(f)+'"/>').join('')+'</numFmts><fonts count="'+fonts.length+'">'+fonts.join('')+'</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF6534AE"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+styles.length+'">'+styles.map(s=>'<xf numFmtId="'+s.id+'" fontId="'+s.font+'" fillId="'+s.fill+'" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return zip({
   '[Content_Types].xml':decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
   '_rels/.rels':decl+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
   'xl/workbook.xml':decl+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="'+xml(sheet)+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
   'xl/_rels/workbook.xml.rels':decl+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
   'xl/worksheets/sheet1.xml':sheetXml,'xl/styles.xml':stylesXml
  });
 }
 function download(model,name,sheet){
  const bytes=workbook(model,sheet),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return {readTable,workbook,download};
})();
