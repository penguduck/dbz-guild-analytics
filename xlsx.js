/* Minimal OOXML reader for the guild bot's .xlsx exports. No external dependencies. */
async function readWorkbook(file) {
 const b=await file.arrayBuffer(), v=new DataView(b), u=new Uint8Array(b), dec=new TextDecoder();
 const u16=i=>v.getUint16(i,true), u32=i=>v.getUint32(i,true);
 if(b.byteLength<22||b.byteLength>2e6) throw Error('File must be a valid XLSX under 2 MB');
 let end=b.byteLength-22; while(end>=Math.max(0,b.byteLength-65557)&&u32(end)!==0x06054b50)end--;
 if(end<0||u32(end)!==0x06054b50)throw Error('Not a valid XLSX ZIP');
 let p=u32(end+16), files=new Map();
 for(let k=0;k<u16(end+10);k++){
  if(u32(p)!==0x02014b50)throw Error('Invalid ZIP directory');
  const method=u16(p+10), size=u32(p+20), expanded=u32(p+24), n=u16(p+28), off=u32(p+42),name=dec.decode(u.slice(p+46,p+46+n));
  files.set(name,{method,size,expanded,off});p+=46+n+u16(p+30)+u16(p+32);
 }
 async function xml(name){
  const f=files.get(name);if(!f)return null;if(f.expanded>20e6)throw Error('Worksheet too large');
  const o=f.off;if(u32(o)!==0x04034b50)throw Error('Invalid ZIP entry');
  const start=o+30+u16(o+26)+u16(o+28), raw=u.slice(start,start+f.size);
  let bytes;if(f.method===0)bytes=raw;else if(f.method===8)bytes=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());else throw Error('Unsupported ZIP compression');
  if(bytes.length!==f.expanded)throw Error('Corrupt XLSX entry');
  const doc=new DOMParser().parseFromString(dec.decode(bytes),'application/xml');if(doc.querySelector('parsererror'))throw Error('Malformed workbook XML');return doc;
 }
 const list=(d,n)=>d?Array.from(d.getElementsByTagNameNS('*',n)):[];
 const shared=list(await xml('xl/sharedStrings.xml'),'si').map(s=>list(s,'t').map(t=>t.textContent).join(''));
 const workbook=await xml('xl/workbook.xml'),sheet=list(workbook,'sheet')[0];if(!sheet)throw Error('No worksheet');
 const rid=sheet.getAttribute('r:id'), rel=list(await xml('xl/_rels/workbook.xml.rels'),'Relationship').find(r=>r.getAttribute('Id')===rid);
 let target=rel?.getAttribute('Target')||'worksheets/sheet1.xml'; target=target.startsWith('/')?target.slice(1):'xl/'+target;
 const doc=await xml(target);if(!doc)throw Error('Cannot find first worksheet');
 const rows=list(doc,'row').map(row=>{
  const a=[];for(const c of list(row,'c')){
   const ref=c.getAttribute('r')||'', letters=ref.match(/^[A-Z]+/)?.[0];if(!letters)continue;
   const i=[...letters].reduce((n,l)=>n*26+l.charCodeAt(0)-64,0)-1;
   const t=c.getAttribute('t'), val=list(c,'v')[0]?.textContent;
   a[i]=t==='inlineStr'?list(c,'t').map(x=>x.textContent).join(''):t==='s'?shared[Number(val)]:val==null?null:t==='str'||t==='d'?val:Number(val);
  }return a;
 });return rows;
}
const dateISO=v=>typeof v==='number'?new Date(Date.UTC(1899,11,30)+Math.round(v*86400000)).toISOString().slice(0,19):typeof v==='string'&&/^\d{4}-\d\d-\d\d/.test(v)?v.slice(0,19):null;
function parseExports(guild,gift){
 const gh=guild[0]||[], fh=gift[0]||[];
 function rowMapper(headers,required){for(const k of required)if(!headers.includes(k))throw Error('Missing column: '+k);return row=>Object.fromEntries(headers.map((h,i)=>[h,row[i]??null]));}
 const gr=rowMapper(gh,['IGG ID','Name','Rank','Might','Old Might','Might Difference','Kills','Old Kills','Kills Difference']), fr=rowMapper(fh,['User ID','Name','Total','Hunt','Purchase','Points (Hunt)','Goal Percentage (Hunt)','Points (Purchase)','Goal Percentage (Purchase)','First Hunt Time','Last Hunt Time',...['Hunt','Purchase'].flatMap(t=>[1,2,3,4,5].map(i=>'L'+i+' ('+t+')'))]);
 const numeric=(v,k)=>{if(v===null||v==='')return null;const n=Number(v);if(!Number.isFinite(n))throw Error('Invalid '+k);return n;};
 const ids=new Map(), roster=new Set();let ignored=0, unmatched=0;
 const total=gift.slice(1).map(fr).find(r=>String(r['User ID'])==='0'&&r.Name==='Total');
 for(const a of gift.slice(1)){const r=fr(a),id=String(r['User ID']??'');if(id==='0'||!id){ignored++;continue;}if(!/^[1-9]\d*$/.test(id))throw Error('Invalid gift user ID');if(ids.has(id))throw Error('Duplicate gift ID '+id);ids.set(id,r);}
 const rows=[];
 function applyGift(obj,f){
  if(!f)return;
  for(const [key,col] of Object.entries({total_gifts:'Total',hunt_count:'Hunt',purchase_count:'Purchase',hunt_points:'Points (Hunt)',purchase_points:'Points (Purchase)',hunt_percentage:'Goal Percentage (Hunt)',purchase_percentage:'Goal Percentage (Purchase)'})){
   const n=numeric(f[col],col);obj[key]=n===null?null:key.endsWith('percentage')?n*100:n;
  }
  for(const t of ['hunt','purchase'])for(let i=1;i<=5;i++)obj[t+'_l'+i]=numeric(f['L'+i+' ('+(t==='hunt'?'Hunt':'Purchase')+')'],'Gift level');
  obj.first_hunt_time=dateISO(f['First Hunt Time']);obj.last_hunt_time=dateISO(f['Last Hunt Time']);
 }
 for(const a of guild.slice(1)){const r=gr(a),id=String(r['IGG ID']??'');if(!id&&!r.Name)continue;if(!/^[1-9]\d*$/.test(id)||roster.has(id))throw Error('Invalid or duplicate roster ID '+id);roster.add(id);
  const f=ids.get(id);if(!f)unmatched++;
  const obj={igg_id:id,player_name:String(r.Name??'').trim(),on_roster:true,rank:String(r.Rank??''),old_name:r['Old Name']??null,might:numeric(r.Might,'Might'),reported_old_might:numeric(r['Old Might'],'Old Might'),reported_might_difference:numeric(r['Might Difference'],'Might Difference'),kills:numeric(r.Kills,'Kills'),reported_old_kills:numeric(r['Old Kills'],'Old Kills'),bot_kills_difference:numeric(r['Kills Difference'],'Kills Difference')};
  if(!obj.player_name||obj.kills===null)throw Error('Incomplete roster row '+id);
  applyGift(obj,f);rows.push(obj);
 }
 if(roster.size<1||roster.size>100)throw Error('Roster must contain 1–100 accounts.');
 let outside=0;
 for(const [id,f] of ids){if(roster.has(id))continue;outside++;const obj={igg_id:id,player_name:String(f.Name??'').trim()||'Unknown',on_roster:false};applyGift(obj,f);rows.push(obj);}
 return {rows,rosterCount:roster.size,ignored,outside,unmatched,start:dateISO(total?.['First Hunt Time'])?.slice(0,10),end:dateISO(total?.['Last Hunt Time'])?.slice(0,10)};
}
