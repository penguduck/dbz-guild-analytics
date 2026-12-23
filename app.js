'use strict';
const URL_BASE='https://aytevochvvgkdfgscqvo.supabase.co', KEY='sb_publishable_kpyVYBAWhrJ0T0lkTX7kBw_PZwrb4gP';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v==null?'—':new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(v);
const compact=v=>v==null?'—':new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2}).format(v);
const pct=v=>v==null?'—':num(v)+'%';
let token=null, role='viewer', weeks=[], rows=[], current=null, preview=null, page='overview', sort={key:'kill_failure_rate',asc:false}, cache=new Map(), adminWeeks=[], replacement=null, exWeekSelection=null, failureRows=[], allTimeSelected=false, allTimeRows=[];
function notify(message,error=false){$('notice').hidden=!message;$('notice').textContent=message||'';$('notice').className=error?'error':'';}
async function request(path,{method='GET',body,auth=true,prefer}={}){
 const headers={apikey:KEY,'Content-Type':'application/json'};if(auth&&token)headers.Authorization='Bearer '+token;if(prefer)headers.Prefer=prefer;
 const res=await fetch(URL_BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 const text=await res.text();let data=null;try{data=JSON.parse(text)}catch{}
 if(!res.ok)throw Error(data?.message||data?.msg||data?.error_description||('Request failed ('+res.status+')'));
 return data;
}
const rpc=(name,body,auth=true)=>request('/rest/v1/rpc/'+name,{method:'POST',body,auth});
const table=(name,query='',opts={})=>request('/rest/v1/'+name+'?'+query,opts);
const cfg=[['kills_difference','min_kills','exempt_kills','Kills',compact],['gift_percentage','min_gift_pct','exempt_gift','Hunt + Purchase',pct]];
function oldKills(r){return r.calculation_source==='Historical'&&r.kills_difference!=null&&r.kills!=null?Number(r.kills)-Number(r.kills_difference):r.reported_old_kills;}
function metricStatus(r,[key,target,exempt]){
 if(r.on_roster===false)return 'unknown';
 const known=r[key]!=null&&r[key]!==''&&r[target]!=null&&r[target]!==''&&Number.isFinite(Number(r[key]))&&Number.isFinite(Number(r[target]));
 if(known&&Number(r[key])+(key==='gift_percentage'?1e-8:0)>=Number(r[target]))return 'good';
 if(r[exempt])return 'exempt';
 if(!known||(key==='gift_percentage'&&r.gift_partial))return 'unknown';
 return Number(r[key])+1e-8>=.8*Number(r[target])?'near':'bad';
}
function status(r){if(r.on_roster===false)return ['Additional Players','unknown'];const s=cfg.map(c=>metricStatus(r,c));if(s.includes('bad'))return ['Failed','bad'];if(s.includes('near'))return ['Near Goal','near'];if(r.is_new_member&&!s.includes('good'))return ['New Member','exempt'];if(s.includes('unknown'))return ['No Data','unknown'];if(s.every(x=>x==='exempt'))return ['Exempt','exempt'];return ['Passed','good'];}
const pill=(label,c)=>'<span class="pill '+c+'">'+esc(label)+'</span>';
function metric(r,c){const cls=metricStatus(r,c);return '<span class="'+cls+'"'+exportValue(r[c[0]],c[0]==='gift_percentage'?'percent':'number')+'>'+(c[0]==='gift_percentage'&&r.gift_partial&&r.gift_percentage!=null?'≥ ':'')+c[4](r[c[0]])+(r[c[2]]?' <small>EX</small>':'')+'</span>';}
const empty=(title,desc)=>'<div class="panel empty"><h2>'+esc(title)+'</h2>'+esc(desc)+'</div>';
function isOwnerSession(){return Boolean(token)&&role==='owner';}
function hasDashboardAccess(){return Boolean(token)&&['owner','dashboard_admin'].includes(role);}
const publicPages=['members','kills','hunts','profile'],dashboardPages=['overview','failures','admin'],ownerPages=[];
function canOpenPage(p){return publicPages.includes(p)||p==='signin'||(dashboardPages.includes(p)&&hasDashboardAccess())||(ownerPages.includes(p)&&isOwnerSession());}
// Keep only the existing, short-lived access token per browser tab. Never store passwords or refresh tokens.
const SESSION_KEY='pengu-dbz-auth-v1', LOGOUT_KEY='pengu-dbz-logout-v1';
let sessionRecord=null, expiryTimer=null;
function logoutMarker(){try{return localStorage.getItem(LOGOUT_KEY)||'';}catch{return '';}}
function jwtExpiry(value){
 try{const b=value.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');const exp=Number(JSON.parse(atob(b)).exp)*1000;return Number.isFinite(exp)?exp:0;}catch{return 0;}
}
function validSessionRecord(record){
 return Boolean(record&&typeof record.token==='string'&&record.token.length<20000&&jwtExpiry(record.token)>Date.now()&&record.marker===logoutMarker());
}
function clearStoredSession(){
 sessionRecord=null;if(expiryTimer!==null){clearTimeout(expiryTimer);expiryTimer=null;}
 try{sessionStorage.removeItem(SESSION_KEY);}catch{}
}
function expireBrowserSession(){
 clearUploadState();adminUnlockPrompted=false;token=null;role='viewer';clearStoredSession();cache.clear();rows=[];failureRows=[];allTimeRows=[];killsAllTimeRows=[];adminWeeks=[];
 location.reload();
}
function rememberSession(marker=logoutMarker()){
 const record={token,marker};
 if(!validSessionRecord(record))return;
 sessionRecord=record;
 try{sessionStorage.setItem(SESSION_KEY,JSON.stringify(record));}catch{}
 if(expiryTimer!==null)clearTimeout(expiryTimer);
 expiryTimer=setTimeout(expireBrowserSession,Math.max(0,Math.min(2147483647,jwtExpiry(token)-Date.now())));
}
async function restoreSession(){
 let record;try{record=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');}catch{}
 if(!validSessionRecord(record)){clearStoredSession();return;}
 token=record.token;
 try{
  role=await rpc('dbz_get_role_v119',{});
  if(!hasDashboardAccess()||!validSessionRecord(record))throw Error('Session no longer available.');
  rememberSession(record.marker);
 }catch{token=null;role='viewer';clearStoredSession();}
}
function openProfileWithSession(event){
 if(!hasDashboardAccess())return; // Public link retains normal noopener new-tab behavior.
 event.preventDefault();
 const hash=event.currentTarget.hash||event.currentTarget.getAttribute('href');
 if(!routePlayerKey(hash))return;
 if(!validSessionRecord(sessionRecord)){if(sessionRecord){expireBrowserSession();return;}location.hash=hash;return;}
 let child;
 try{
  // Open a same-origin blank page on the user's click and explicitly copy only this session.
  // Sever the opener before loading the profile; no token is placed in the URL or localStorage.
  child=window.open('about:blank','_blank');
  if(!child)throw Error('New tab blocked.');
  child.sessionStorage.setItem(SESSION_KEY,JSON.stringify(sessionRecord));
  child.opener=null;
  child.location.replace(new URL(hash,location.href).href);
 }catch{
  try{child?.close();}catch{}
  // If the browser disallows the new tab or storage, preserve the current login in this tab.
  $('profile').close();location.hash=hash;
 }
}
function broadcastSignOut(){
 try{localStorage.setItem(LOGOUT_KEY,String(Date.now())+'-'+Math.random().toString(36).slice(2));}catch{}
}
function checkBrowserSession(){
 if(sessionRecord&&!validSessionRecord(sessionRecord))expireBrowserSession();
}
function updateRefreshVisibility(){const b=$('refresh');if(b)b.hidden=!canManageUploads();}
const dirtyAdminForms=new Set();
function clearDirtyForm(id){dirtyAdminForms.delete(id);}
function hasUnsavedChanges(){return page==='admin'&&(dirtyAdminForms.size>0||Boolean(preview)||Boolean(replacement));}
function confirmDiscardChanges(){return !hasUnsavedChanges()||confirm('You have unsaved changes. Continue and discard them?');}
function markAdminDirty(e){if(page!=='admin'||!canManageUploads())return;const el=e.target;if(el.id==='req-week')return;const form=el.closest?.('form');if(['import-form','requirements','exemption','individual-edit-form','preset-form','preset-edit-form'].includes(form?.id))dirtyAdminForms.add(form.id);}
function scrollActiveNav(){const nav=document.querySelector?.('nav[aria-label="Main navigation"]'),active=nav?.querySelector?.('[data-page="'+page+'"]');if(!active||nav.scrollWidth<=nav.clientWidth)return;const a=active.getBoundingClientRect(),n=nav.getBoundingClientRect();if(a.left<n.left)nav.scrollLeft+=a.left-n.left-8;else if(a.right>n.right)nav.scrollLeft+=a.right-n.right+8;}
function updateNavigation(){
 updateRefreshVisibility();
 document.querySelectorAll('[data-page]').forEach(a=>{a.hidden=!canOpenPage(a.dataset.page);});
 $('account-link').hidden=hasDashboardAccess();$('account-signout').hidden=!hasDashboardAccess();
 $('account-role').textContent=isOwnerSession()?'Owner':hasDashboardAccess()?'Admin':'';
 $('account-role').hidden=!hasDashboardAccess();
 $('dashboard-access').textContent='Pengu Dashboard ('+(isOwnerSession()?'Owner':hasDashboardAccess()?'Admin':'Public')+')';
 $('home-link').href=hasDashboardAccess()?'#overview':'#members';
}
function validatePrivacy(data,privileged){if(!Array.isArray(data)||data.some(r=>!r.player_key||(!privileged&&r.igg_id!=='**********')))throw Error('Database privacy update v1.4 required. Ask the owner to run DBz-mask-igg-v1.4.sql.');return data;}
async function getRows(id,admin=false){const privileged=isOwnerSession();if(admin&&!privileged)throw Error('Admin required');const key=(privileged?'a':'p')+id;if(!cache.has(key)){const data=validatePrivacy(await rpc('dbz_week_stats',{p_id:id},privileged),privileged);if(data.some(r=>r.total_failure_points==null||!Object.hasOwn(r,'kill_evaluated_weeks')||!Object.hasOwn(r,'hunt_evaluated_weeks')))throw Error('Database v1.18 update required. Run DBz-failure-rates-v1.18.sql in Supabase.');if(data.some(r=>r.exemption_success_credit_v128!==true))throw Error('Database v1.28 update required. Run DBz-exemption-success-v1.28.sql in Supabase.');cache.set(key,data);}return cache.get(key);}
// Week numbering is based on the reporting end date, in seven-day blocks of that month.
function reportingLabel(w){
 const d=new Date(w.week_end+'T00:00:00Z');
 const month=new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(d);
 return 'W'+Math.ceil(d.getUTCDate()/7)+' - '+month+String(d.getUTCFullYear()).slice(-2)+' · '+w.week_start+' – '+w.week_end;
}
function shortWeekLabel(w){const d=new Date(w.week_end+'T00:00:00Z');return new Intl.DateTimeFormat('en',{month:'short',year:'numeric',timeZone:'UTC'}).format(d)+' · Week '+Math.ceil(d.getUTCDate()/7);}
function adminExplanation(copy){return '';}
let rankingsAllTime=false,rankingsAllTimeRows=[],killsAllTime=false,killsAllTimeRows=[],overviewAllTime=false;
function syncWeekSelector(){
 const all=page==='members',killHistory=page==='kills',guildHistory=page==='overview'&&hasDashboardAccess();
 $('week').innerHTML=(all?'<option value="all">All Members (All Time)</option>':killHistory?'<option value="kills-all">All Time</option>':guildHistory?'<option value="overview-all">All Time</option>':'')+(weeks.map(w=>'<option value="'+esc(w.id)+'" title="'+esc(w.week_start+' – '+w.week_end)+'">'+esc(shortWeekLabel(w))+'</option>').join('')||(!all&&!killHistory&&!guildHistory?'<option value="">No published weeks</option>':''));
 $('week').value=all&&(allTimeSelected||current==null)?'all':killHistory&&(killsAllTime||current==null)?'kills-all':guildHistory&&(overviewAllTime||current==null)?'overview-all':(current==null?'':String(current));
 const selected=weeks.find(w=>String(w.id)===$('week').value);$('week').title=selected?selected.week_start+' – '+selected.week_end:'';showPublicationInfo();
}
let publicationTimes=new Map(),lastPublicRefresh=0;
function showPublicationInfo(){
 const el=$('publication-info');if(!el)return;const w=weeks.find(x=>String(x.id)===$('week').value)||weeks[0],value=w&&publicationTimes.get(String(w.id));
 const date=value?new Date(value):null;el.hidden=!date||!Number.isFinite(date.getTime());el.textContent=el.hidden?'':'Published '+new Intl.DateTimeFormat('en',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);
}
async function loadPublic(){
 cache.clear();allTimeRows=[];rankingsAllTimeRows=[];killsAllTimeRows=[];resetRateComparisons();renderedSort.clear();
 weeks=await table('weeks','select=id,week_start,week_end,published&published=eq.true&order=week_end.desc',{auth:false});
 if(!weeks.some(w=>w.id===current))current=weeks[0]?.id??null;
 publicationTimes=new Map();try{const info=await rpc('dbz_publication_info_v140',{},false);if(Array.isArray(info))publicationTimes=new Map(info.map(x=>[String(x.week_id),x.published_at]));}catch(e){console.warn('Publication metadata unavailable',e);}
 syncWeekSelector();rows=current==null?[]:await getRows(current);lastPublicRefresh=Date.now();
}
function rateColor(rate,evaluated=Infinity){return rate==null||evaluated<2?'unknown':rate<=25?'good':rate<=50?'near':'bad';}
function rateStats(failures,evaluated){
 const f=validNumber(failures),n=validNumber(evaluated);
 return {failures:f??0,evaluated:n??0,rate:f!==null&&n!==null&&n>0?100*f/n:null};
}
// Compare each displayed cumulative rate with the previous published reporting week.
let combinedWeeks=new Map(),combinedPriorWeeks=new Map(),comparisonRows=new Map(),comparisonReady=false;
function resetRateComparisons(){combinedWeeks.clear();combinedPriorWeeks.clear();comparisonRows.clear();comparisonReady=false;}
function goalCounts(r,k){return {failures:validNumber(r[k+'_failure_points']),evaluated:validNumber(r[k+'_evaluated_weeks'])};}
function priorGoalCounts(r,k,weekly){
 const now=goalCounts(r,k);if(now.failures===null||now.evaluated===null)return null;
 const evaluated=weekly?.on_roster!==false&&weekly?.[k+'_evaluated']===true;
 const failure=evaluated?Number(weekly['weekly_'+k+'_failure']):0;
 if((evaluated&&(![0,1].includes(failure)||now.evaluated<1))||failure>now.failures)return null;
 return {failures:now.failures-failure,evaluated:now.evaluated-(evaluated?1:0)};
}
async function prepareRateComparisons(targetRows){
 resetRateComparisons();
 const selected=weeks.find(w=>String(w.id)===String(current));if(!selected)return;
 const eligible=weeks.filter(w=>w.week_end<=selected.week_end).slice().sort((a,b)=>b.week_end.localeCompare(a.week_end));
 comparisonRows=new Map(rows.map(r=>[r.player_key,r]));comparisonReady=eligible.length>1;
 // Only ambiguous combined samples need history: one evaluated kill and one hunt
 // could be the same week or two different weeks. Other samples are decided by max(k,h).
 const pending=new Map();
 for(const r of targetRows){
  const k=goalCounts(r,'kill'),h=goalCounts(r,'hunt'),weekly=comparisonRows.get(r.player_key);
  const pk=priorGoalCounts(r,'kill',weekly),ph=priorGoalCounts(r,'hunt',weekly);
  const needCurrent=k.evaluated===1&&h.evaluated===1;
  const needPrior=pk?.evaluated===1&&ph?.evaluated===1;
  if(needCurrent||needPrior)pending.set(r.player_key,{needCurrent,needPrior,c:0,p:0,ck:false,ch:false,pk:false,ph:false});
 }
 function observe(weekRows,isCurrent){
  for(const r of weekRows){
   const item=pending.get(r.player_key);if(!item||r.on_roster===false)continue;
   const k=r.kill_evaluated===true,h=r.hunt_evaluated===true;if(!k&&!h)continue;
   if(item.needCurrent){item.c++;item.ck||=k;item.ch||=h;combinedWeeks.set(r.player_key,item.c);if(item.ck&&item.ch||item.c>=2)item.needCurrent=false;}
   if(item.needPrior&&!isCurrent){item.p++;item.pk||=k;item.ph||=h;combinedPriorWeeks.set(r.player_key,item.p);if(item.pk&&item.ph||item.p>=2)item.needPrior=false;}
   if(!item.needCurrent&&!item.needPrior)pending.delete(r.player_key);
  }
 }
 observe(rows,true);
 try{for(let i=1;i<eligible.length&&pending.size;i+=4){const batch=await Promise.all(eligible.slice(i,i+4).map(w=>getRows(w.id)));for(const data of batch)observe(data,false);}}
 catch(e){console.warn('Combined evaluated-week comparison incomplete',e);}
}
function memberRate(r,type){
 const prefix=type==='kills'?'kill':type==='hunts'?'hunt':'total';
 const out=rateStats(r[prefix+'_failure_points'],r[prefix+(prefix==='total'?'_evaluated_goals':'_evaluated_weeks')]);
 if(type==='total'){const k=validNumber(r.kill_evaluated_weeks)||0,h=validNumber(r.hunt_evaluated_weeks)||0;out.weeks=Math.max(k,h,combinedWeeks.get(r.player_key)||0);}
 if(!comparisonReady)return out;
 const weekly=comparisonRows.get(r.player_key);
 if(type==='total'){
  const k=priorGoalCounts(r,'kill',weekly),h=priorGoalCounts(r,'hunt',weekly);
  if(k&&h){out.previous=rateStats(k.failures+h.failures,k.evaluated+h.evaluated);out.previous.weeks=Math.max(k.evaluated,h.evaluated,combinedPriorWeeks.get(r.player_key)||0);}
 }else{
  const prior=priorGoalCounts(r,prefix,weekly);if(prior)out.previous=rateStats(prior.failures,prior.evaluated);
 }
 return out;
}
function rateArrow(s){
 const p=s.previous;if(!p||s.rate===null||p.rate===null||(s.weeks??s.evaluated)<2||(p.weeks??p.evaluated)<2)return '';
 const delta=s.rate-p.rate,dir=Math.abs(delta)<1e-10?'stable':delta>0?'up':'down';
 const msg=(dir==='up'?'Increased':dir==='down'?'Decreased':'Unchanged')+' vs previous reporting week: '+pct(p.rate)+' → '+pct(s.rate);
 return '<span class="rate-arrow '+dir+'" role="img" aria-label="'+esc(msg)+'" title="'+esc(msg)+'">'+(dir==='up'?'↑':dir==='down'?'↓':'–')+'</span>';
}
function rateDisplay(s){return '<span class="'+rateColor(s.rate,s.weeks??s.evaluated)+' failure-rate-value"'+exportValue(s.rate,'percent')+'>'+pct(s.rate)+'</span>'+rateArrow(s)+(s.rate===null?'':'<br><small class="muted failure-rate-sample">'+num(s.failures)+' / '+num(s.evaluated)+'</small>'+((s.weeks??s.evaluated)<2?'<br><small class="muted insufficient-data">Insufficient data</small>':''));}
function simpleRate(s){const label=s.rate===null?'No evaluated goals':num(s.failures)+' missed / '+num(s.evaluated)+' evaluated goals'+(s.evaluated<2?' · Insufficient data':'');return '<span class="'+rateColor(s.rate,s.weeks??s.evaluated)+' failure-rate-value" title="'+esc(label)+'"'+ exportValue(s.rate,'percent')+'>'+pct(s.rate)+'</span>'+rateArrow(s)+(s.rate!==null&&s.evaluated<2?'<small class="muted simple-rate-note">1 week</small>':'');}
function displayRate(s){return hasDashboardAccess()?rateDisplay(s):simpleRate(s);}
function weeklyRate(records,type){
 const k=type==='kills'?'kill':'hunt';
 const evaluated=records.filter(r=>r&&r[k+'_evaluated']===true);
 return rateStats(evaluated.reduce((n,r)=>n+Number(r['weekly_'+k+'_failure']),0),evaluated.length);
}
function profileRates(history){
 const ordered=chronological(history),all=ordered.map(x=>x.r),prior=all.slice(0,-1),recent=all.slice(-4),priorRecent=prior.slice(-4);
 const compared=(now,before,type)=>({...weeklyRate(now,type),previous:weeklyRate(before,type)});
 return {kills:compared(all,prior,'kills'),hunts:compared(all,prior,'hunts'),recentKills:compared(recent,priorRecent,'kills'),recentHunts:compared(recent,priorRecent,'hunts')};
}
function aggregateRate(roster,type){
 const s=roster.map(r=>memberRate(r,type));
 return rateStats(s.reduce((n,x)=>n+x.failures,0),s.reduce((n,x)=>n+x.evaluated,0));
}
function rateCard(label,s,detail){
 return metricCard(label,pct(s.rate)+rateArrow(s),s.rate===null?'No evaluated goals':num(s.failures)+' / '+num(s.evaluated)+' '+detail+((s.weeks??s.evaluated)<2?' · Insufficient data':''),rateColor(s.rate,s.weeks??s.evaluated));
}
function rateLegend(){return '<div class="failure-rate-legend"><span class="good">Reliable ≤25%</span><span class="near">Needs improvement &gt;25–50%</span><span class="bad">Unreliable &gt;50%</span><span class="muted">Insufficient data: fewer than 2 evaluated weeks</span><span class="muted">— No evaluated goals</span></div>';}
function metricCard(label,value,detail,cls=''){return '<div class="metric"><small>'+label+'</small><strong class="'+cls+'">'+value+'</strong><small>'+detail+'</small></div>';}
function summary(data){data=data.filter(r=>r.on_roster!==false);const counts={good:0,bad:0,near:0,unknown:0,exempt:0};data.forEach(r=>counts[status(r)[1]]++);const known=data.filter(r=>r.kills_difference!=null),sum=known.reduce((n,r)=>n+Number(r.kills_difference),0);return {counts,known:known.length,sum};}
function overview(){
 if(!rows.length)return empty('No published statistics yet','The guild administration can import and publish the first reporting week.');
 const roster=rows.filter(r=>r.on_roster!==false), extras=rows.filter(r=>r.on_roster===false), {counts,known,sum}=summary(roster);
 const joined=roster.filter(r=>r.membership_status==='New Member').length, returned=roster.filter(r=>r.membership_status==='Returned').length, unknown=roster.filter(r=>r.membership_status==='Unknown').length;
 const cards='<div class="grid">'+metricCard('Guild Members',roster.length+' / 100',(100-roster.length)+' open slots · end of week')+metricCard('Kills Difference',known?compact(sum):'—',known+' of '+roster.length+' comparable members')+metricCard('All goals passed',counts.good,'Exempt goals only count if met','good')+metricCard('Below goal',counts.bad+counts.near,counts.unknown+' missing data · '+counts.exempt+' exempt','bad')+'</div>';
 const names={good:'Passed',near:'Near goal',bad:'Failed',unknown:'No data',exempt:'Exempt / new'};
 const colors={good:'var(--green)',near:'var(--yellow)',bad:'var(--red)',unknown:'var(--muted)',exempt:'var(--blue)'};
 const completion='<div class="panel"><h2>Weekly compliance</h2><div class="bar">'+Object.keys(counts).map(k=>'<span style="width:'+100*counts[k]/Math.max(1,roster.length)+'%;background:'+colors[k]+'"></span>').join('')+'</div>'+Object.entries(counts).map(([k,v])=>'<div class="split"><span class="'+k+'">'+names[k]+'</span><b>'+v+'</b></div>').join('')+'</div>';
 const goals='<div class="panel"><h2>Requirement breakdown</h2>'+cfg.map(c=>{const eligible=roster.filter(r=>['good','near','bad'].includes(metricStatus(r,c))),passed=eligible.filter(r=>metricStatus(r,c)==='good').length;return '<div class="split"><b>'+c[3]+'</b><span>'+passed+' / '+eligible.length+' passed</span></div><div class="bar"><span style="width:'+(eligible.length?100*passed/eligible.length:0)+'%;background:var(--green)"></span></div><small class="muted">'+(roster.length-eligible.length)+' exempt or missing</small>';}).join('')+'</div>';
 const movement='<div class="panel"><h2>Membership activity</h2><div class="grid">'+metricCard('New members',unknown?'—':joined,'First observed with previous Guild List')+metricCard('Returned',unknown?'—':returned,'Known ID absent from previous Guild List')+metricCard('Unknown membership',unknown,'No previous weekly guild list')+metricCard('Additional Players',extras.length,'Not in current roster')+'</div><div id="left-count"></div></div>';
 const failures='<div class="panel"><div class="split"><h2>Failure Rates</h2><a href="#failures">View all →</a></div><div class="grid">'+
 rateCard('Kill Failure Rate',aggregateRate(roster,'kills'),'evaluated weeks')+
 rateCard('Hunt Failure Rate',aggregateRate(roster,'hunts'),'evaluated weeks')+
 rateCard('Kills · this week',weeklyRate(roster,'kills'),'evaluated players')+
 rateCard('Hunts · this week',weeklyRate(roster,'hunts'),'evaluated players')+
 '</div>'+rateLegend()+'</div>' ;return cards+'<div class="two">'+completion+goals+'</div>'+movement+failures+'<div class="panel"><h2>Top kill gains</h2>'+memberTable(roster.filter(r=>r.kills_difference!=null).sort((a,b)=>b.kills_difference-a.kills_difference).slice(0,5))+'</div>';
}
async function showLeftCount(){const w=weeks.find(x=>x.id===current);if(!w)return;const d=new Date(w.week_end+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-7);const prior=weeks.find(x=>x.week_end===d.toISOString().slice(0,10));if(!prior)return;const p=await getRows(prior.id), currentIds=new Set(rows.filter(r=>r.on_roster!==false).map(r=>r.player_key));const left=p.filter(r=>r.on_roster!==false&&!currentIds.has(r.player_key));if(page==='overview'&&$('left-count'))$('left-count').innerHTML='<p><b>'+left.length+' no longer in Guild List</b> since the previous Guild List.</p>';}
const cols=[['player_name','Member'],['kills_difference','Kills Difference'],['gift_percentage','Hunts & Purchases'],['status','Status'],['kill_failure_rate','Kill Failure Rate'],['hunt_failure_rate','Hunt Failure Rate']];
// Export only the rendered, role-appropriate weekly table, never the source data.
function exportValue(value,kind){
 if(value==null||value===''||!Number.isFinite(Number(value)))return '';
 return ' data-export-value="'+esc(Number(value))+'" data-export-kind="'+kind+'"';
}
function exportHeading(title,type){
 return '<div class="table-heading"><h2>'+esc(title)+'</h2>'+(hasDashboardAccess()?'<button type="button" class="secondary export-button" data-export-table="'+type+'">Export</button>':'')+'</div>';
}
function exportVisibleTable(type){
 if(!hasDashboardAccess()||page!==type||!['members','kills','hunts'].includes(type))throw Error('Admin access required.');
 if(type==='members'&&allTimeSelected)throw Error('Choose a reporting week first.');
 const allKills=type==='kills'&&killsAllTime;
 const w=weeks.find(w=>String(w.id)===String(current));
 const container=$(type==='members'?'member-table':'report-table');
 let source=container?.querySelector('table'),scratch=null;
 if(w&&type==='members'&&memberMode==='cards'){scratch=document.createElement('div');scratch.className='export-scratch';scratch.setAttribute('aria-hidden','true');scratch.inert=true;scratch.innerHTML=memberTable(filteredMemberRows,true);document.body.appendChild(scratch);source=scratch.querySelector('table');}
 if((!w&&!allKills)||!source){scratch?.remove();throw Error('No table available to export.');}
 const label=type[0].toUpperCase()+type.slice(1);
 const suffix=allKills?'All_Time':reportingLabel(w).split(' · ')[0].replace(/\s+/g,'')+'_'+w.week_end;
 try{const model=GuildExcel.readTable(source);GuildExcel.download(model,'DBz_'+label+'_'+suffix+'.xlsx',label);}finally{scratch?.remove();}
}
let memberMode='table',filteredMemberRows=[];
try{const pref=localStorage.getItem('pengu-member-view');memberMode=pref==='cards'||pref==='table'?pref:(typeof matchMedia==='function'&&matchMedia('(max-width:675px)').matches?'cards':'table');}catch{}
const REMEMBER_PLAYER_KEY='pengu-my-player-v1';
function usablePlayerKey(id){return typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);}
function readRememberedPlayer(){try{const id=localStorage.getItem(REMEMBER_PLAYER_KEY);return usablePlayerKey(id)?id:null;}catch{return null;}}
let rememberedPlayer=readRememberedPlayer();
function rememberButton(id){if(!usablePlayerKey(id))return '';const saved=rememberedPlayer===id,label=saved?'Forget player':'Remember player';return '<button type="button" class="remember-player'+(saved?' remembered':'')+'" data-remember-player="'+esc(id)+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+saved+'">'+(saved?'★':'☆')+'</button>';}
function syncRememberButtons(){
 document.querySelectorAll('[data-remember-player]').forEach(b=>{const saved=b.dataset.rememberPlayer===rememberedPlayer,label=saved?'Forget player':'Remember player';b.classList.toggle('remembered',saved);b.textContent=saved?'★':'☆';b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(saved));b.title=label;});
}
function changeRememberedPlayer(id){
 if(!usablePlayerKey(id))return false;
 rememberedPlayer=rememberedPlayer===id?null:id;
 let persistent=true;
 try{if(rememberedPlayer)localStorage.setItem(REMEMBER_PLAYER_KEY,rememberedPlayer);else localStorage.removeItem(REMEMBER_PLAYER_KEY);}catch{persistent=false;}
 syncRememberButtons();
 if(!persistent)notify('Browser storage is unavailable. The selection is only remembered for this visit.');
 return true;
}
async function findRememberedSnapshot(id){
 const selected=weeks.find(w=>String(w.id)===String(current));
 if(!allTimeSelected&&selected){const row=rows.find(r=>r.player_key===id&&onRoster(r));if(row)return {w:selected,r:row,selected:true};}
 // Absent from the selected roster: show the last observed roster week, explicitly labelled.
 // Reuse cached published rows and cap parallel requests.
 const ordered=weeks.slice().sort((a,b)=>b.week_end.localeCompare(a.week_end));let additional=null;
 for(let i=0;i<ordered.length;i+=6){
  const batch=await Promise.all(ordered.slice(i,i+6).map(async w=>({w,r:(await getRows(w.id)).find(r=>r.player_key===id)})));
  const found=batch.find(x=>onRoster(x.r));if(found)return {...found,selected:false};
  if(!additional)additional=batch.find(x=>x.r);
 }
 return additional?{...additional,selected:false}:null;
}
function rememberedCard(item,id){
 if(!item)return '<div class="panel my-player-card"><div class="split"><h2>My Player</h2>'+rememberButton(id)+'</div><p class="muted">No published statistics found.</p><button class="player" data-player="'+esc(id)+'">View profile ↗</button></div>';
 const {w,r,selected}=item;const rate=(type)=>selected?memberRate(r,type):rateStats(r[(type==='kills'?'kill':'hunt')+'_failure_points'],r[(type==='kills'?'kill':'hunt')+'_evaluated_weeks']);
 return '<div class="panel my-player-card"><div class="split"><h2>My Player</h2>'+rememberButton(id)+'</div><div class="split"><button type="button" class="player my-player-name" data-player="'+esc(id)+'">'+esc(r.player_name)+'</button>'+pill(...status(r))+'</div><small class="muted">'+(selected?'':'Last recorded · ')+esc(shortWeekLabel(w))+'</small><div class="member-card-stats">'+goalProgress(r,cfg[0])+goalProgress(r,cfg[1])+'<div><small>Kill Failure Rate</small><strong>'+simpleRate(rate('kills'))+'</strong></div><div><small>Hunt Failure Rate</small><strong>'+simpleRate(rate('hunts'))+'</strong></div></div><button type="button" class="member-card-profile" data-player="'+esc(id)+'">View My Profile ↗</button></div>';
}
async function renderRememberedPlayer(){
 const target=$('remembered-player');if(!target||page!=='members')return;
 const id=rememberedPlayer;if(!id){target.hidden=true;target.innerHTML='';return;}
 const route=location.hash,week=current,all=allTimeSelected,session=token;
 const stillActive=()=>page==='members'&&location.hash===route&&current===week&&allTimeSelected===all&&rememberedPlayer===id&&token===session&&$('remembered-player')===target;
 target.hidden=false;target.innerHTML='<div class="panel my-player-card"><div class="split"><h2>My Player</h2>'+rememberButton(id)+'</div><small class="muted">Loading…</small></div>';
 try{const item=await findRememberedSnapshot(id);if(stillActive())target.innerHTML=rememberedCard(item,id);}
 catch(e){if(stillActive())target.innerHTML='<div class="panel my-player-card"><div class="split"><h2>My Player</h2>'+rememberButton(id)+'</div><small class="muted">Unable to load saved player.</small><button type="button" class="player" data-player="'+esc(id)+'">View profile ↗</button></div>';}
}
function memberColumns(){return hasDashboardAccess()?cols:cols.map(([key,label])=>[key,key==='kills_difference'?'Weekly Kills':label]);}
function memberSortValue(r,key){
 if(key==='status')return status(r)[0];
 if(key==='kill_failure_rate')return memberRate(r,'kills').rate??r[key]??null;
 if(key==='hunt_failure_rate')return memberRate(r,'hunts').rate??r[key]??null;
 if(key==='total_failure_rate')return memberRate(r,'total').rate??r[key]??null;
 return r[key]??null;
}
function compareValue(x,y,asc){
 if(x==null)return y==null?0:1;if(y==null)return -1;
 return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true,sensitivity:'base'}))*(asc?1:-1);
}
function memberTable(data,withTrend=false){
 const columns=memberColumns();
 return '<div class="table-scroll'+(withTrend?' sticky-table':'')+'"><table><thead><tr>'+columns.map(([k,t],i)=>'<th data-sort="'+k+'" '+(withTrend?'tabindex="0" aria-sort="'+(sort.key===k?(sort.asc?'ascending':'descending'):'none')+'" ':'')+(k==='player_name'?'class="sticky-name"':k==='status'?'class="center"':i>0?'class="num"':'')+'>'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr><td class="sticky-name"><button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button>'+(hasDashboardAccess()||['New Member','Returned'].includes(r.membership_status)?'<br><small class="muted">'+esc(r.membership_status||'Unknown')+'</small>':'')+'</td><td class="num">'+metric(r,cfg[0])+(hasDashboardAccess()?'<br><small class="muted">'+esc(r.calculation_source==='Historical'?'Previous week':r.calculation_source==='Bot'?'Recorded':'No data')+'</small>':'')+'</td><td class="num">'+metric(r,cfg[1])+'</td><td class="center">'+pill(...status(r))+'</td><td class="num">'+displayRate(memberRate(r,'kills'))+'</td><td class="num">'+displayRate(memberRate(r,'hunts'))+'</td>'+'</tr>').join('')+'</tbody></table></div>'+(data.length?'':'<p class="muted">No matching members.</p>');
}
function viewToggle(){return '<div class="view-toggle" aria-label="Member view"><button type="button" data-member-mode="table" aria-pressed="'+(memberMode==='table')+'">Table View</button><button type="button" data-member-mode="cards" aria-pressed="'+(memberMode==='cards')+'">Card View</button></div>';}
function cardSort(){return '<div class="card-sort" id="card-sort"'+(memberMode==='cards'?'':' hidden')+'><label for="member-sort">Sort by</label><select id="member-sort">'+memberColumns().map(([k,t])=>'<option value="'+k+'"'+(sort.key===k?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select><button type="button" id="member-sort-direction" aria-label="Change sort direction">'+(sort.asc?'↑ Ascending':'↓ Descending')+'</button></div>';}
function goalProgress(r,c){
 const key=c[0],value=validNumber(r[key]),goal=validNumber(r[c[1]]),state=metricStatus(r,c);
 const label=key==='kills_difference'?'Weekly Kills':'Hunts & Purchases';
 const goalLabel=goal===null?'—':key==='kills_difference'?compact(goal):pct(goal);
 const bar=value!==null&&goal!==null&&goal>0&&r.on_roster!==false?'<div class="simple-goal-track" role="progressbar" aria-label="'+esc(label)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.min(100,Math.max(0,100*value/goal)).toFixed(1)+'" aria-valuetext="'+esc(c[4](value)+' / '+goalLabel)+'"><span class="'+state+'" style="width:'+Math.min(100,Math.max(0,100*value/goal))+'%"></span></div>':'';
 return '<div class="simple-goal"><small>'+label+'</small><strong>'+metric(r,c)+'</strong><small>Goal: '+goalLabel+'</small>'+bar+'</div>';
}
function memberCards(data){
 const field=(title,value)=>'<div><small>'+esc(title)+'</small><strong>'+value+'</strong></div>';
 const admin=hasDashboardAccess();
 return data.length?'<div class="member-card-grid">'+data.map(r=>'<article class="member-card"><div class="member-card-heading"><button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button>'+pill(...status(r))+'</div>'+(admin?'<p class="muted member-card-note">'+esc(r.membership_status||'Unknown')+'</p>':'')+'<div class="member-card-stats">'+(admin?field('Kills Difference',metric(r,cfg[0]))+field('Hunts & Purchases',metric(r,cfg[1])):goalProgress(r,cfg[0])+goalProgress(r,cfg[1]))+field('Kill Failure Rate',displayRate(memberRate(r,'kills')))+field('Hunt Failure Rate',displayRate(memberRate(r,'hunts')))+'</div><button class="member-card-profile" data-player="'+esc(r.player_key)+'">View Member Profile ↗</button></article>').join('')+'</div>':'<p class="muted">No matching members.</p>';
}
function renderMembers(){return '<div id="remembered-player" hidden></div><div class="panel">'+exportHeading('Member performance','members')+'<div class="filters"><input id="search" placeholder="'+(isOwnerSession()?'Search name or IGG ID':'Search name')+'" aria-label="Search members">'+(hasDashboardAccess()?'<select id="status-filter" aria-label="Filter by status"><option value="">All guild members</option><option value="Additional Players">Additional Players (not on Guild List)</option>'+['Passed','Near Goal','Failed','No Data','New Member','Exempt'].map(s=>'<option>'+s+'</option>').join('')+'</select>':'')+'</div>'+viewToggle()+(hasDashboardAccess()?cardSort()+rateLegend():'')+'<div id="member-table"></div></div>';}
function updateMembers(){const search=$('search').value.toLowerCase(),f=hasDashboardAccess()?($('status-filter')?.value||''):'';let data=rows.filter(r=>(r.player_name.toLowerCase().includes(search)||(isOwnerSession()&&r.igg_id.includes(search)))&&(f?(f==='New Member'?r.on_roster!==false&&r.is_new_member:status(r)[0]===f):r.on_roster!==false));data.sort((a,b)=>compareValue(memberSortValue(a,sort.key),memberSortValue(b,sort.key),sort.asc));filteredMemberRows=data;$('member-table').innerHTML=memberMode==='cards'?memberCards(data):memberTable(data,true);}
function setMemberMode(mode){
 if(page!=='members'||!['table','cards'].includes(mode))return;
 memberMode=mode;try{localStorage.setItem('pengu-member-view',mode);}catch{}
 document.querySelectorAll('[data-member-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.memberMode===mode)));
 if(allTimeSelected||current==null){updateDirectory();return;}
 if(hasDashboardAccess()&&$('card-sort'))$('card-sort').hidden=mode!=='cards';updateMembers();
}
// The latest published cumulative summary contains every historical roster member.
function directoryMatches(search){
 const q=search.trim().toLowerCase(),admin=isOwnerSession();
 if(!q)return [];
 return allTimeRows.filter(r=>r.ever_member&&(String(r.player_name||'').toLowerCase().includes(q)||(admin&&String(r.igg_id||'').includes(q))))
 .sort((a,b)=>a.player_name.localeCompare(b.player_name,undefined,{sensitivity:'base'}));
}
function directoryResults(search){
 if(!search.trim())return '<p class="muted">Enter a player name'+(isOwnerSession()?' or IGG ID':'')+' to search the published history.</p>';
 const matching=directoryMatches(search);
 if(!matching.length)return '<p class="muted">No matching members found.</p>';
 if(memberMode==='cards')return '<div class="member-card-grid">'+matching.map(r=>'<article class="member-card"><div class="member-card-heading"><button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button>'+pill(r.current_member?'Current Member':'Former Member',r.current_member?'good':'unknown')+'</div>'+(isOwnerSession()?'<p class="muted">IGG ID '+esc(r.igg_id)+'</p>':'')+'<div class="member-card-stats"><div><small>Last recorded</small><strong>'+esc(r.last_seen||'—')+'</strong></div></div><button class="member-card-profile" data-player="'+esc(r.player_key)+'">View Member Profile ↗</button></article>').join('')+'</div>';
 return '<div class="table-scroll"><table><thead><tr><th>Name</th>'+(isOwnerSession()?'<th>IGG ID</th>':'')+'<th>Membership</th><th>Last recorded</th></tr></thead><tbody>'+matching.map(r=>'<tr><td><button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button></td>'+(isOwnerSession()?'<td>'+esc(r.igg_id)+'</td>':'')+'<td>'+pill(r.current_member?'Current Member':'Former Member',r.current_member?'good':'unknown')+'</td><td>'+esc(r.last_seen||'—')+'</td></tr>').join('')+'</tbody></table></div>';
}
function updateDirectory(){if($('directory-search')&&$('directory-results')){$('directory-results').innerHTML=directoryResults($('directory-search').value);enableSortTables($('directory-results'),'directory');}}
async function renderAllMembers(){
 $('view').innerHTML='<div id="remembered-player" hidden></div><div class="panel"><h2>All Members (All Time)</h2>'+adminExplanation('Find current or former guild members in all published weeks.')+'<div class="filters"><input id="directory-search" type="search" placeholder="'+(isOwnerSession()?'Search name or IGG ID':'Search name')+'" aria-label="Search historical members"></div>'+viewToggle()+'<div id="directory-results" aria-live="polite">Loading members…</div></div>';
 if(!weeks.length){allTimeRows=[];$('directory-results').textContent='No published history yet.';await renderRememberedPlayer();return;}
 const privileged=isOwnerSession();
 allTimeRows=validatePrivacy(await rpc('dbz_member_directory_v119',{p_id:weeks[0].id},privileged),privileged);
 $('directory-search').oninput=updateDirectory;updateDirectory();await renderRememberedPlayer();
}
const renderedSort=new Map();
function sortableValue(cell,header){
 const value=cell?.querySelector('[data-export-value]')?.dataset.exportValue;
 if(value!=null&&value!=='')return Number(value);
 const plain=(cell?.querySelector('.player')?.textContent??cell?.innerText??cell?.textContent??'').trim();
 if(!plain||plain==='—'||plain==='— No Data')return null;
 const n=plain.replace(/,/g,'').replace(/%$/,'');
 if(!['IGG ID','Name','Member','Old Name','Rank','Remarks','Membership','Status'].includes(header)&&/^[-+]?\d+(?:\.\d+)?$/.test(n))return Number(n);
 return plain;
}
function applyRenderedSort(table,state){
 const heads=Array.from(table.tHead.rows[0].cells),head=heads[state.index];if(!head)return;
 heads.forEach((h,i)=>h.setAttribute('aria-sort',i===state.index?(state.asc?'ascending':'descending'):'none'));
 const body=table.tBodies[0];if(!body)return;
 Array.from(body.rows).map((row,i)=>({row,i,v:sortableValue(row.cells[state.index],head.textContent.trim())})).sort((a,b)=>compareValue(a.v,b.v,state.asc)||a.i-b.i).forEach(x=>body.appendChild(x.row));
}
function enableSortTables(root,scope,defaultLabel=null){
 if(!root?.querySelectorAll)return;
 Array.from(root.querySelectorAll('.table-scroll > table')).forEach((table,i)=>{
  if(!table.tHead?.rows[0]||!table.tBodies.length)return;
  const key=scope+':'+i;table.dataset.sortScope=key;table.parentElement.classList.add('sticky-table');
  const heads=Array.from(table.tHead.rows[0].cells);
  heads.forEach((h,n)=>{h.dataset.uiSort=String(n);h.tabIndex=0;h.setAttribute('aria-sort','none');});
  const nameIndex=heads.findIndex(h=>['Name','Member','Name / membership'].includes(h.textContent.trim()));
  if(nameIndex>=0){heads[nameIndex].classList?.add?.('sticky-name');for(const row of Array.from(table.tBodies[0].rows))row.cells[nameIndex]?.classList?.add?.('sticky-name');}

  const state=renderedSort.get(key);
  if(state)applyRenderedSort(table,state);
  else if(defaultLabel){const index=heads.findIndex(h=>h.textContent.trim()===defaultLabel);if(index>=0){heads[index].setAttribute('aria-sort','descending');renderedSort.set(key,{index,asc:false});}}
 });
}
function sortTableHeader(button){
 const table=button.closest('table');if(!table?.dataset.sortScope)return;
 const key=table.dataset.sortScope,index=Number(button.dataset.uiSort),old=renderedSort.get(key);
 const state={index,asc:old?.index===index?!old.asc:true};renderedSort.set(key,state);applyRenderedSort(table,state);
}
function renderReport(type){return '<div class="panel">'+exportHeading(type==='kills'?'Kill statistics':'Hunt & Purchase statistics',type)+''+adminExplanation('Failure Rate = missed goals / evaluated weeks through the selected reporting week. Achievements during exemptions count as passes; unmet exempt goals and missing data are excluded.')+'<div class="filters"><input id="report-search" placeholder="'+(isOwnerSession()?'Search name or IGG ID':'Search name')+'" aria-label="Search report">'+(hasDashboardAccess()?'<select id="report-filter" aria-label="Filter report"><option value="all">All Guild Members</option><option value="below">Below goal this week</option><option value="exempt">Exempt this week</option>'+(type==='hunts'?'<option value="additional">Additional Players</option>':'')+'</select>':'')+'</div><div id="report-table">'+reportTable(type)+'</div></div>';}
function publicRemark(r,type){if(r.on_roster===false)return 'Additional Player';if(r.is_new_member)return 'New Member';if(r.permanent_exception&&(type==='kills'?r.exempt_kills:r.exempt_gift))return 'Exempt';if(type==='hunts'&&r.rank_exempt_gift)return 'R3 · Hunt Exempt';if(type==='kills'?r.exempt_kills:r.exempt_gift)return 'Exempt';if(r.membership_status==='Returned')return 'Returned';return '';}
function reportTable(type,filter='all',search=''){
 const kills=type==='kills', admin=isOwnerSession(), reduced=!admin;
 const c=cfg[kills?0:1],fail=kills?'kill_failure_points':'hunt_failure_points';
 const data=rows.filter(r=>(filter==='additional'?r.on_roster===false:r.on_roster!==false)&&(!search||r.player_name.toLowerCase().includes(search)||(admin&&r.igg_id.includes(search)))&&(filter==='below'?['near','bad'].includes(metricStatus(r,c)):filter==='exempt'?r[c[2]]===true:true));
 data.sort((a,b)=>{const x=validNumber(a[c[0]]),y=validNumber(b[c[0]]);if(x===null)return y===null?0:1;if(y===null)return -1;return y-x;});
 const name=r=>'<button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button>';
 const common=[
  ...(data.some(r=>publicRemark(r,type))?[['Remarks',r=>esc(publicRemark(r,type))]]:[]),
  ['Failure Rate',r=>displayRate(memberRate(r,type)),'center'],
  ['Status',r=>{const s=metricStatus(r,c);return pill(({good:'Passed',near:'Below goal',bad:'Failed',exempt:'Exempt',unknown:'No Data'})[s],s);},'center']
 ];
 const currentKills=['Current Kills',r=>num(r.kills),'num'];
 const killDiff=['Kills Difference',r=>metric(r,[...c.slice(0,4),num]),'num'];
 const columns=kills&&reduced?[
  ['Name',name],killDiff,currentKills,...common
 ]:kills?[
  ['IGG ID',r=>esc(r.igg_id)],['Name',name],['Rank',r=>esc(r.rank||'—')],
  ['Current Might',r=>num(r.might),'num'],['Old Might',r=>num(r.effective_old_might),'num'],
  ['Might Difference',r=>num(r.might_difference),'num'],killDiff,currentKills,
  ['Old Kills',r=>num(oldKills(r)),'num'],['Old Name',r=>esc(r.old_name||'—')],...common
 ]:reduced?[
  ['Name',name],['Hunts & Purchases',r=>metric(r,c),'num'],...common,['Level 1',r=>Number(r.hunt_l1)>0?pill('Yes','bad'):'','center']
 ]:[
  ['Name',name],['Total Percentage',r=>metric(r,c),'num'],
  ['Points (Hunt)',r=>num(r.hunt_points),'num'],['Points (Purchase)',r=>num(r.purchase_points),'num'],
  ['Hunt (%)',r=>pct(r.hunt_percentage),'num'],['Purchase (%)',r=>pct(r.purchase_percentage),'num'],
  ...common,['Level 1',r=>Number(r.hunt_l1)>0?pill('Yes','bad'):'','center']
 ];
 const headerClass=(label,cls)=>label==='Failure Rate'||label==='Status'||label==='Level 1'?'center':cls==='num'?'num':'';
 return '<div class="table-scroll"><table class="report-table '+(reduced?'report-simple':kills?'report-full':'report-hunts')+'"><thead><tr>'+columns.map(([label,,cls])=>'<th scope="col"'+(headerClass(label,cls)?' class="'+headerClass(label,cls)+'"':'')+'>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+columns.map(([,value,cls])=>'<td'+(cls?' class="'+(typeof cls==='function'?cls(r):cls)+'"':'')+'>'+value(r)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(data.length?'':'<p class="muted">No matching members.</p>');
}
function goalReliability(r,type){
 const v=memberRate(r,type);
 return v.rate===null||v.evaluated<2?'insufficient':v.rate<=25?'reliable':v.rate<=50?'improvement':'unreliable';
}
function reliability(r){
 const levels=['kills','hunts'].map(type=>goalReliability(r,type));
 return levels.includes('unreliable')?'unreliable':levels.includes('improvement')?'improvement':levels.every(x=>x==='reliable')?'reliable':'insufficient';
}
function filteredFailureRows(source,level,goals,search='',owner=false){
 const q=search.trim().toLowerCase();
 const selected=['kills','hunts'].filter(type=>goals.has(type));
 // Two selected goals require both to match; zero selected goals require either.
 const matchesLevel=r=>!level||(selected.length?selected.every(type=>goalReliability(r,type)===level):['kills','hunts'].some(type=>goalReliability(r,type)===level));
 const matching=source.filter(r=>r.ever_member&&r.current_member&&matchesLevel(r)&&(!q||String(r.player_name||'').toLowerCase().includes(q)||(owner&&String(r.igg_id||'').includes(q))));
 const order=selected.length===1&&selected[0]==='hunts'?['hunts','kills']:['kills','hunts'];
 return matching.sort((a,b)=>compareValue(memberRate(a,order[0]).rate,memberRate(b,order[0]).rate,false)||compareValue(memberRate(a,order[1]).rate,memberRate(b,order[1]).rate,false)||String(a.player_name||'').localeCompare(String(b.player_name||'')));
}
// Failure exports use the visible table (including any manually selected sort order).
function failureRateCell(s){
 const label=s.rate===null?'No evaluated goals':s.evaluated<2?'Insufficient data: fewer than two evaluated weeks':'';
 const rateClass=rateColor(s.rate,s.evaluated),countColor=s.evaluated===0?'unknown':s.failures>0?'bad':'good';
 return '<span class="'+rateClass+' failure-rate-value"'+exportValue(s.rate,'percent')+' data-failure-color="'+rateClass+'"'+(label?' title="'+esc(label)+'"':'')+'>'+pct(s.rate)+'</span>'+rateArrow(s)+'<br><small class="muted failure-rate-sample" data-failure-color="'+countColor+'">'+num(s.failures)+'/'+num(s.evaluated)+'</small>';
}
function visibleFailureTable(){
 if(!hasDashboardAccess()||page!=='failures')throw Error('Admin access required.');
 const source=$('failure-table')?.querySelector('table');
 if(!source)throw Error('No failure table available.');
 return source;
}
function failureExportName(){
 const w=weeks.find(w=>String(w.id)===String(current));
 return 'DBz_Failures_'+(w?.week_end||'report')+'.xlsx';
}
// Rebuild the five-column export from the three visible cells, retaining row order.
const FAILURE_EXPORT_HEADERS=['Name','Kill Failures','Kill Failure Rate','Hunt Failures','Hunt Failure Rate'];
function failureExportRecords(source){
 const txt=node=>String(node?.innerText??node?.textContent??'').trim();
 const goal=cell=>{
  const rate=cell.querySelector('.failure-rate-value'),count=cell.querySelector('.failure-rate-sample');
  if(!rate||!count)throw Error('Failure report is not ready.');
  const raw=rate.dataset.exportValue;
  return {count:txt(count),countColor:count.dataset.failureColor,rate:txt(rate),raw:raw!=null&&raw!==''&&Number.isFinite(Number(raw))?Number(raw):null,rateColor:rate.dataset.failureColor};
 };
 return Array.from(source.tBodies).flatMap(body=>Array.from(body.rows)).map(row=>({name:txt(row.cells[0].querySelector('.player')||row.cells[0]),kills:goal(row.cells[1]),hunts:goal(row.cells[2])}));
}
function failureExcelModel(source){
 const text=(value,color='')=>({kind:'text',value,color});
 const rate=g=>g.raw===null?text(g.rate,g.rateColor):{kind:'percent',value:g.raw/100,color:g.rateColor,percentDigits:(String(Math.round(g.raw*100)/100).split('.')[1]||'').length};
 return {headers:FAILURE_EXPORT_HEADERS.slice(),rows:failureExportRecords(source).map(r=>[text(r.name),text(r.kills.count,r.kills.countColor),rate(r.kills),text(r.hunts.count,r.hunts.countColor),rate(r.hunts)])};
}
function exportFailureExcel(){
 GuildExcel.download(failureExcelModel(visibleFailureTable()),failureExportName(),'Failures');
}
function failureClipboardText(source){
 const data=failureExportRecords(source);
 const w=weeks.find(w=>String(w.id)===String(current));
 const clean=value=>String(value).replace(/[\r\n]+/g,' ');
 return ['Failures'+(w?' · '+shortWeekLabel(w):'')+' ('+data.length+')',...data.map(r=>clean(r.name)+' — Kills: '+r.kills.count+' ('+r.kills.rate+') · Hunts: '+r.hunts.count+' ('+r.hunts.rate+')')].join('\n');
}
async function copyFailureReport(){
 const value=failureClipboardText(visibleFailureTable());
 try{
  if(typeof navigator!=='undefined'&&navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);notify('Copied for WhatsApp.');return;}
 }catch{}
 // Some mobile browsers block clipboard access. Offer a selectable text fallback.
 const input=$('failure-copy-text'),dialog=$('failure-copy-dialog');input.value=value;dialog.showModal();input.focus();input.select();
 try{if(document.execCommand?.('copy')){dialog.close();notify('Copied for WhatsApp.');}}catch{}
}
async function renderFailures(){
 const requestedRoute=typeof location!=='undefined'?location.hash:null;
 if(!hasDashboardAccess())throw Error('Dashboard sign-in required');
 $('view').innerHTML=empty('Loading failures','Calculating failure rates…');
 const privileged=isOwnerSession();failureRows=validatePrivacy(await rpc('dbz_failure_summary_v13',{p_id:current},true),privileged);
 if(page!=='failures')return;
 await prepareRateComparisons(failureRows);if(requestedRoute!==null&&location.hash!==requestedRoute){setTimeout(()=>run(render),0);return;}if(page!=='failures')return;
 const goals=new Set(['kills']);
 $('view').innerHTML='<div class="panel"><h2>Failures</h2><div class="filters"><input id="failure-search" placeholder="'+(privileged?'Search name or IGG ID':'Search name')+'" aria-label="Search members"><select id="reliability-filter" aria-label="Reliability"><option value="">All reliability levels</option><option value="reliable">Reliable</option><option value="improvement">Needs improvement</option><option value="unreliable" selected>Unreliable</option><option value="insufficient">Insufficient data</option></select><div class="failure-goal-toggle" role="group" aria-label="Filter by goal"><button type="button" id="failure-kills" aria-pressed="true">Kills</button><button type="button" id="failure-hunts" aria-pressed="false">Hunts</button></div></div>'+rateLegend()+'<p id="failure-count" class="muted failure-count" role="status" aria-live="polite"></p><div id="failure-table"></div><div class="actions failure-export-actions failure-export-bottom"><button type="button" id="failure-export" class="secondary export-button">Export Excel</button><button type="button" id="failure-copy" class="secondary export-button">Copy for WhatsApp</button></div><dialog id="failure-copy-dialog"><h2>Copy for WhatsApp</h2><label for="failure-copy-text">Select and copy the report</label><textarea id="failure-copy-text" readonly rows="10"></textarea><div class="actions"><button type="button" id="failure-copy-close">Close</button></div></dialog></div>';
 $('failure-export').onclick=()=>run(exportFailureExcel);
 $('failure-copy').onclick=()=>run(copyFailureReport);
 $('failure-copy-close').onclick=()=>$('failure-copy-dialog').close();
 $('reliability-filter').value='unreliable';
 const update=()=>{
  const data=filteredFailureRows(failureRows,$('reliability-filter').value,goals,$('failure-search').value,privileged);
  $('failure-count').textContent=data.length+' '+(data.length===1?'member':'members');
  $('failure-export').disabled=!data.length;$('failure-copy').disabled=!data.length;
  $('failure-table').innerHTML='<div class="table-scroll"><table class="failure-compact-table"><thead><tr><th>Name</th><th class="num">Kill Failure Rate</th><th class="num">Hunt Failure Rate</th></tr></thead><tbody>'+data.map(r=>'<tr><td><button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button></td><td class="num">'+failureRateCell(memberRate(r,'kills'))+'</td><td class="num">'+failureRateCell(memberRate(r,'hunts'))+'</td></tr>').join('')+'</tbody></table></div>'+(data.length?'':'<p class="muted">No matching members.</p>');
  const mode=goals.has('kills')?(goals.has('hunts')?'both':'kills'):(goals.has('hunts')?'hunts':'either');
  enableSortTables($('failure-table'),'failures:'+mode,mode==='hunts'?'Hunt Failure Rate':'Kill Failure Rate');
 };
 for(const type of ['kills','hunts']){
  $('failure-'+type).onclick=()=>{
   if(goals.has(type))goals.delete(type);else goals.add(type);
   for(const g of ['kills','hunts'])$('failure-'+g).setAttribute('aria-pressed',String(goals.has(g)));
   update();
  };
 }
 $('reliability-filter').onchange=update;$('failure-search').oninput=update;update();
}
// Public leaderboard contains only kill statistics. Hunt / purchase rankings require a dashboard session.
function rankingPanel(label,data,format,allTime=false){
 const list=data.slice().sort((a,b)=>b.value-a.value||a.player_name.localeCompare(b.player_name,undefined,{sensitivity:'base'})||String(a.player_key).localeCompare(String(b.player_key))).slice(0,10);
 const max=Math.max(1,...list.map(r=>r.value));
 return '<div class="panel"><h2>'+esc(label)+'</h2>'+(allTime?'<p class="muted">Average per valid reporting week · current and former guild members. Missing kill comparisons and non-roster weeks are excluded; valid zero gains count.</p>':'')+(list.length?list.map((r,i)=>'<div class="split"><span><small class="muted">'+(i+1)+'</small> <button class="player" data-player="'+esc(r.player_key)+'">'+esc(r.player_name)+'</button>'+(allTime?'<br><small class="muted">'+num(r.validWeeks)+' valid week'+(r.validWeeks===1?'':'s')+(r.currentMember?'':' · Former Member')+'</small>':'')+'</span><b title="'+esc(num(r.value))+'">'+esc(format(r.value))+'</b></div><div class="bar"><span style="background:var(--accent);width:'+Math.min(100,Math.max(0,100*r.value/max))+'%"></span></div>').join(''):'<p class="muted">No comparable published statistics yet.</p>')+'</div>';
}
function rankings(){
 const specs=[['kills_difference','Kills Difference',compact]];
 if(hasDashboardAccess())specs.push(['hunt_points','Hunt points',num],['purchase_points','Purchase points',num]);
 return '<div class="'+(specs.length>1?'two leaderboards-grid':'leaderboards-single')+'">'+specs.map(([k,label,fmt])=>rankingPanel(label,rows.filter(r=>r.on_roster!==false&&validNumber(r[k])!==null).map(r=>({player_key:r.player_key,player_name:r.player_name,value:Number(r[k])})),fmt)).join('')+'</div>';
}
function computeAllTimeRankings(history){
 const ordered=history.slice().sort((a,b)=>a.w.week_end.localeCompare(b.w.week_end)),players=new Map();
 for(const {w,data} of ordered)for(const r of data){
  if(!onRoster(r))continue;
  const id=r.player_key;let p=players.get(id);
  if(!p){p={player_key:id,player_name:r.player_name,total:0,validWeeks:0,currentMember:false};players.set(id,p);}
  p.player_name=r.player_name;p.currentMember=w.week_end===ordered.at(-1)?.w.week_end;
  const value=killValue(r);if(value!==null){p.total+=value;p.validWeeks++;}
 }
 return [...players.values()].filter(p=>p.validWeeks>0).map(p=>({...p,value:p.total/p.validWeeks}));
}
async function renderAllTimeRankings(){
 const route=location.hash;
 $('view').innerHTML=empty('Loading all-time rankings','Calculating average kill gains from published reporting weeks…');
 const history=[],published=weeks.slice();
 for(let i=0;i<published.length;i+=6){history.push(...await Promise.all(published.slice(i,i+6).map(async w=>({w,data:await getRows(w.id)}))));}
 if(location.hash!==route){setTimeout(()=>run(render),0);return;}
 if(page!=='rankings'||!rankingsAllTime)return;
 rankingsAllTimeRows=computeAllTimeRankings(history);
 $('view').innerHTML='<div class="leaderboards-single">'+rankingPanel('Average Kill Difference',rankingsAllTimeRows,compact,true)+'</div>';
}

// All-time kills: comparable activity and evaluated requirements are separate denominators.
function computeAllTimeKills(history){
 const ordered=history.slice().sort((a,b)=>a.w.week_end.localeCompare(b.w.week_end)),players=new Map();
 const latest=ordered.at(-1)?.w.week_end;
 for(const {w,data} of ordered)for(const r of data){
  if(!onRoster(r))continue;
  const id=r.player_key;let p=players.get(id);
  if(!p){p={player_key:id,total:0,validWeeks:0,failures:0,evaluated:0,latestEvaluated:0,latestFailure:0};players.set(id,p);}
  p.player_name=r.player_name;p.igg_id=r.igg_id;p.currentMember=w.week_end===latest;
  const value=killValue(r);
  if(value!==null){p.total+=value;p.validWeeks++;}
  if(r.kill_evaluated===true){
   const f=Number(r.weekly_kill_failure);
   if(f===0||f===1){p.evaluated++;p.failures+=f;if(w.week_end===latest){p.latestEvaluated=1;p.latestFailure=f;}}
  }
 }
 return [...players.values()].filter(p=>p.validWeeks>=2).map(p=>({...p,average:p.total/p.validWeeks,rate:{...rateStats(p.failures,p.evaluated),previous:rateStats(p.failures-p.latestFailure,p.evaluated-p.latestEvaluated)}}));
}
function allTimeKillsTable(filter='all',search=''){
 const query=search.trim().toLowerCase();
 const data=killsAllTimeRows.filter(p=>(filter==='all'||(filter==='current'?p.currentMember:!p.currentMember))&&(!query||p.player_name.toLowerCase().includes(query)||(isOwnerSession()&&String(p.igg_id??'').includes(query)))).sort((a,b)=>b.average-a.average||a.player_name.localeCompare(b.player_name,undefined,{sensitivity:'base'})||String(a.player_key).localeCompare(String(b.player_key)));
 return '<div class="table-scroll"><table><thead><tr><th>Name</th><th class="num">Average Kill Difference</th><th class="num">Evaluated Weeks</th><th class="center">Failure Rate</th></tr></thead><tbody>'+data.map(p=>'<tr><td><button class="player" data-player="'+esc(p.player_key)+'">'+esc(p.player_name)+'</button><br><small class="muted">'+(p.currentMember?'Current Member':'Former Member')+'</small></td><td class="num"><span'+exportValue(p.average,'number')+'>'+num(p.average)+'</span></td><td class="num">'+num(p.validWeeks)+'</td><td class="center">'+displayRate(p.rate)+'</td></tr>').join('')+'</tbody></table></div>'+(data.length?'':'<p class="muted">No matching members with at least two valid kill comparisons.</p>');
}
async function renderAllTimeKills(){
 const route=location.hash;
 $('view').innerHTML=empty('Loading all-time kills','Calculating averages from published reporting weeks…');
 const history=[],published=weeks.slice();
 for(let i=0;i<published.length;i+=6){history.push(...await Promise.all(published.slice(i,i+6).map(async w=>({w,data:await getRows(w.id)}))));}
 if(location.hash!==route){setTimeout(()=>run(render),0);return;}
 if(page!=='kills'||!killsAllTime)return;
 killsAllTimeRows=computeAllTimeKills(history);
 $('view').innerHTML='<div class="panel">'+exportHeading('All-time kill statistics','kills')+''+adminExplanation('Average Kill Difference includes valid comparisons from at least two published roster weeks, including exemptions and valid zero gains. Evaluated Weeks counts these comparisons; Failure Rate uses only evaluated kill goals.')+'<div class="filters"><input id="report-search" placeholder="'+(isOwnerSession()?'Search name or IGG ID':'Search name')+'" aria-label="Search all-time kills">'+(hasDashboardAccess()?'<select id="report-filter" aria-label="Filter guild membership"><option value="all">All Historical Guild Members</option><option value="current">Current Guild Members</option><option value="former">Former Guild Members</option></select>':'')+'</div><div id="report-table">'+allTimeKillsTable()+'</div></div>';
 const update=()=>{$('report-table').innerHTML=allTimeKillsTable(hasDashboardAccess()?($('report-filter')?.value||'all'):'all',$('report-search').value);enableSortTables($('report-table'),'kills-all','Average Kill Difference');};
 if(hasDashboardAccess()&&$('report-filter'))$('report-filter').onchange=update;$('report-search').oninput=update;update();
}

function guildCompliance(records,type){
 const k=type==='kills'?'kill':'hunt',eligible=records.filter(r=>r.on_roster!==false&&r[k+'_evaluated']===true);
 return eligible.length?100*eligible.filter(r=>Number(r['weekly_'+k+'_failure'])===0).length/eligible.length:null;
}
async function renderHistory(){const requestedRoute=location.hash,published=weeks.slice().reverse(),data=[];for(let i=0;i<published.length;i+=6){data.push(...await Promise.all(published.slice(i,i+6).map(async w=>{const records=await getRows(w.id);return {w,...summary(records),kills:guildCompliance(records,'kills'),hunts:guildCompliance(records,'hunts')};})));}if(location.hash!==requestedRoute){setTimeout(()=>run(render),0);return;}if(page!=='overview'||!overviewAllTime||!hasDashboardAccess())return;const max=Math.max(1,...data.map(d=>d.sum));$('view').innerHTML='<div class="panel"><h2>New kills by reporting week</h2><div class="trend">'+data.slice(-16).map(d=>'<div class="trend-item"><strong>'+ (d.known?compact(d.sum):'—')+'</strong><div class="trend-block" style="height:'+(d.known?85*d.sum/max:0)+'%;opacity:'+(d.known?1:.2)+'"></div>'+esc(d.w.week_end)+'</div>').join('')+'</div></div><div class="panel">'+profileLineChart(data.map(d=>({w:d.w,r:d})), 'guild', $('view').clientWidth||640)+'</div><div class="panel"><h2>Historical results</h2><div class="table-scroll"><table><thead><tr><th>Week ending</th><th class="num">New kills</th><th class="num">Comparable</th><th class="num">Passed</th><th class="num">Below goal</th><th class="num">No data</th><th class="num">Exempt</th></tr></thead><tbody>'+data.slice().reverse().map(d=>'<tr><td>'+esc(d.w.week_end)+'</td><td class="num">'+(d.known?compact(d.sum):'—')+'</td><td class="num">'+d.known+'</td><td class="num">'+d.counts.good+'</td><td class="num">'+(d.counts.bad+d.counts.near)+'</td><td class="num">'+d.counts.unknown+'</td><td class="num">'+d.counts.exempt+'</td></tr>').join('')+'</tbody></table></div></div>';}
// Player history: no extra endpoint or identity data is exposed.
function profileRoute(id){return '#profile/'+encodeURIComponent(String(id));}
function routePlayerKey(hash){const m=String(hash).match(/^#profile\/([a-zA-Z0-9-]{1,80})$/);return m?m[1]:null;}
function chronological(history){return history.slice().sort((a,b)=>a.w.week_end.localeCompare(b.w.week_end));}
function observedHistory(history){const ordered=chronological(history),first=ordered.findIndex(x=>x.r);return first<0?[]:ordered.slice(first);}
function validNumber(raw){if(raw==null||raw==='')return null;const n=Number(raw);return Number.isFinite(n)&&n>=0?n:null;}
function onRoster(r){return Boolean(r&&r.on_roster===true);}
function killValue(r){return onRoster(r)?validNumber(r.kills_difference):null;}
function giftValue(r){return onRoster(r)&&!r.gift_partial?validNumber(r.gift_percentage):null;}
function consecutive(a,b){return Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z')===7*86400000;}
async function loadPlayerHistory(id){
 const result=[];
 // Bound parallel requests on mobile and reuse the per-role week cache.
 for(let i=0;i<weeks.length;i+=6){
  const batch=weeks.slice(i,i+6);
  result.push(...await Promise.all(batch.map(async w=>({w,r:(await getRows(w.id)).find(x=>x.player_key===id)}))));
 }
 return result;
}
function profileSummary(history){
 const ordered=chronological(history), roster=ordered.filter(x=>onRoster(x.r)), valid=roster.map(x=>killValue(x.r)).filter(x=>x!==null);
 const latest=ordered.slice().reverse().find(x=>x.r)?.r;
 return {average:valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null,validWeeks:valid.length,rosterWeeks:roster.length,
  firstSeen:roster[0]?.w.week_end||null,lastSeen:roster.at(-1)?.w.week_end||null,
  currentMember:onRoster(ordered.at(-1)?.r),total:validNumber(latest?.total_failure_points)};
}
function membershipEvents(history){
 const ordered=chronological(history),events=[];let ever=false;
 ordered.forEach((x,i)=>{
  const present=onRoster(x.r),prev=i>0?onRoster(ordered[i-1].r):false;
  if(present&&!ever){
   events.push({date:x.w.week_end,event:i>0?'First observed entry':'First recorded on roster',state:'good',detail:i>0?'Previously not on the published roster.':'Earlier membership is not known.'});
   ever=true;
  }else if(present&&!prev){
   events.push({date:x.w.week_end,event:'Return observed',state:'good',detail:'Present again after a published absence.'});
  }else if(!present&&prev){
   events.push({date:x.w.week_end,event:'Departure observed',state:'unknown',detail:'No longer on the published roster.'});
  }
 });
 return events;
}
function exemptionEvents(history){
 return chronological(history).filter(({r})=>onRoster(r)&&(r.exempt_kills||r.exempt_gift)).map(({w,r})=>{
  const reasons=[];
  if(r.is_new_member)reasons.push('New member');
  if(r.permanent_exception)reasons.push('Permanent account');
  if(r.rank_exempt_gift)reasons.push('R3 hunt exemption');
  if(Number(r.reported_old_kills)===0&&r.reported_old_kills!=null&&r.kills_difference==null&&r.exempt_gift)reasons.push('No recorded kill baseline');
  // Do not infer the original private exemption reason from overlapping flags.
  if(!reasons.length)reasons.push('Recorded exemption');
  return {date:w.week_end,scope:[r.exempt_kills?'Kills':'',r.exempt_gift?'Hunt + Purchase':''].filter(Boolean).join(' · '),reason:reasons.join(' · ')};
 });
}
const lineSeries={
 guild:{title:'Guild Performance History',description:'Percentage of evaluated roster members who passed each goal. Achievements during exemptions count as passes. Unmet exempt goals and missing results are excluded; weeks with no evaluated members have gaps.',suffix:'%',integer:false,fixedMax:100,series:[{label:'Kills Compliance',cls:'primary',get:r=>r?.kills??null},{label:'Hunts Compliance',cls:'secondary',get:r=>r?.hunts??null}]},
 kills:{title:'Kill Difference over time',description:'New kills in each published reporting week. Missing comparisons and absent members create gaps.',suffix:'',integer:true,
  series:[{label:'Kills Difference',cls:'primary',get:r=>killValue(r)},{label:'Weekly goal',cls:'goal',get:r=>killValue(r)!==null&&(!r.exempt_kills||metricStatus(r,cfg[0])==='good')?validNumber(r.min_kills):null}]},
 hunts:{title:'Hunt Performance over time',description:'Hunt + Purchase percentages by week. Combined totals are omitted if either component is missing.',suffix:'%',integer:false,
  series:[{label:'Combined',cls:'primary',get:r=>giftValue(r)},{label:'Hunt',cls:'secondary',get:r=>onRoster(r)?validNumber(r.hunt_percentage):null},{label:'Purchase',cls:'tertiary',get:r=>onRoster(r)?validNumber(r.purchase_percentage):null},{label:'Weekly goal',cls:'goal',get:r=>giftValue(r)!==null&&(!r.exempt_gift||metricStatus(r,cfg[1])==='good')?validNumber(r.min_gift_pct):null}]}
};
function profileLineChart(history,kind,availableWidth=640){
 const original=lineSeries[kind],admin=hasDashboardAccess();
 const spec=admin||kind==='guild'?original:{...original,series:original.series.slice(0,1)},timeline=observedHistory(history);
 const data=timeline.map(({w,r})=>({date:w.week_end,values:spec.series.map(s=>s.get(r))}));
 const content=data.some(p=>p.values.some(v=>v!==null));
 if(!content)return '<section class="profile-kill-chart"><h2>'+esc(spec.title)+'</h2><p class="muted">No comparable published data yet.</p></section>';
 // All x-values represent observations; real gaps between report dates also break the line.
 // Render at its actual pixel dimensions rather than stretching an SVG viewBox.
 const fitted=Math.min(740,Math.max(330,Number(availableWidth)||640));
 const width=Math.ceil(Math.max(fitted,64+data.length*76)),height=216,left=53,right=34,top=16,bottom=34;
 const plotW=width-left-right,plotH=height-top-bottom;
 const max=Math.max(spec.integer?4:1,...data.flatMap(p=>p.values.map(v=>v??0)));
 const rawStep=max/4,magnitude=10**Math.floor(Math.log10(rawStep));
 let step=([1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(x=>x*magnitude>=rawStep)||10)*magnitude;
 if(spec.integer)step=Math.max(1,Math.ceil(step));
 if(spec.fixedMax)step=spec.fixedMax/4;
 const yMax=4*step, fmt=n=>spec.suffix?num(n)+'%':compact(n);
 const x=i=>left+(data.length===1?plotW/2:i*plotW/(data.length-1)),y=v=>top+plotH*(1-v/yMax);
 const fixed=v=>Number(v.toFixed(2));
 const grid=[0,1,2,3,4].map(i=>'<line class="profile-line-grid" x1="'+left+'" y1="'+fixed(y(i*step))+'" x2="'+(width-right)+'" y2="'+fixed(y(i*step))+'"/><text class="profile-line-tick" x="'+(left-6)+'" y="'+fixed(y(i*step)+4)+'" text-anchor="end">'+esc(fmt(i*step))+'</text>').join('');
 const dates=data.map((p,i)=>{
  const date=new Date(p.date+'T00:00:00Z');
  const text=admin?new Intl.DateTimeFormat('en',{day:'numeric',month:'short',year:'2-digit',timeZone:'UTC'}).format(date):new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(date)+String(date.getUTCFullYear()).slice(-2)+' W'+Math.ceil(date.getUTCDate()/7);
  return '<text class="profile-line-tick" x="'+fixed(x(i))+'" y="'+(height-16)+'" text-anchor="'+('middle')+'">'+esc(text)+'</text>';
 }).join('');
 const lines=spec.series.map((s,si)=>{
  let segments=[],segment=[];
  data.forEach((p,i)=>{
   const v=p.values[si];
   if(v===null||(i>0&&!consecutive(data[i-1].date,p.date))){if(segment.length)segments.push(segment);segment=[];}
   if(v!==null)segment.push([fixed(x(i)),fixed(y(v))]);
  });
  if(segment.length)segments.push(segment);
  const paths=segments.filter(a=>a.length>1).map(a=>'<polyline class="profile-series '+s.cls+'" points="'+a.map(p=>p.join(',')).join(' ')+'"/>').join('');
  const dots=data.map((p,i)=>p.values[si]===null?'':'<circle class="profile-point '+s.cls+'" cx="'+fixed(x(i))+'" cy="'+fixed(y(p.values[si]))+'" r="'+(s.cls==='goal'?1.8:3)+'"><title>'+esc(p.date+' · '+s.label+': '+num(p.values[si])+spec.suffix)+'</title></circle>').join('');
  return paths+dots;
 }).join('');
 const legend=spec.series.filter((s,i)=>data.some(p=>p.values[i]!==null)).map(s=>'<span><i class="profile-line-key '+s.cls+'"></i>'+esc(s.label)+'</span>').join('');
 return '<section class="profile-kill-chart"><h2>'+esc(spec.title)+'</h2>'+(spec.series.length>1?'<div class="profile-chart-legend">'+legend+'</div>':'')+'<div class="profile-line-scroll" tabindex="0" aria-label="Scrollable '+esc(spec.title)+' chart"><svg class="profile-line-svg" role="img" aria-label="'+esc(spec.title)+'" viewBox="0 0 '+width+' '+height+'" width="'+width+'" height="'+height+'" style="width:'+width+'px;min-width:'+width+'px;height:'+height+'px" xmlns="http://www.w3.org/2000/svg"><title>'+esc(spec.title)+'</title>'+grid+dates+lines+'</svg></div></section>';
}
// Weekly failure cells reflect awarded points, not cumulative totals.
function failureTimelineState(r,type){
 const c=cfg[type==='kills'?0:1],key=type==='kills'?'weekly_kill_failure':'weekly_hunt_failure';
 if(!onRoster(r))return {key:'absent',label:'Not on roster',symbol:'—'};
 const awarded=validNumber(r[key]);
 if(awarded===1)return {key:'failed',label:'Failed',symbol:'✕'};
 if(awarded===0&&metricStatus(r,c)==='good')return {key:'passed',label:r[c[2]]?'Passed (exempt)':'Passed',symbol:'✓'};
 if(r[c[2]])return {key:'exempt',label:'Exempt',symbol:'E'};
 return {key:'unknown',label:'No data',symbol:'—'};
}
function failureTimeline(history){
 const timeline=observedHistory(history);
 if(!timeline.length)return '<section class="profile-kill-chart"><h2>Failure Timeline</h2><p class="muted">No published member history yet.</p></section>';
 const items=timeline.map(({w,r})=>{
  const kills=failureTimelineState(r,'kills'),hunts=failureTimelineState(r,'hunts');
  const count=onRoster(r)?[r.weekly_kill_failure,r.weekly_hunt_failure].map(validNumber):[];
  // A dash indicates no evaluated or exempt requirements, rather than a clean week.
  const comparable=[kills,hunts].some(s=>['passed','failed','exempt'].includes(s.key));
  const total=comparable&&count.length===2&&count.every(n=>n===0||n===1)?count[0]+count[1]:null;
  const label=shortWeekLabel(w);
  return {date:w.week_end,label,kills,hunts,total};
 });
 const cell=(x,s)=>'<td><span class="failure-cell '+s.key+'" title="'+esc(x.date+' · '+s.label)+'" aria-label="'+esc(s.label)+'">'+esc(s.symbol)+'</span></td>';
 const headers=items.map(x=>'<th scope="col" title="Week ending '+esc(x.date)+'">'+esc(x.label)+(hasDashboardAccess()?'<small>'+esc(x.date)+'</small>':'')+'</th>').join('');
 const rows=['kills','hunts'].map(type=>'<tr><th scope="row" class="timeline-label">'+(type==='kills'?'Kills':'Hunts')+'</th>'+items.map(x=>cell(x,x[type])).join('')+'</tr>').join('');
 const totals='<tr><th scope="row" class="timeline-label">Failures</th>'+items.map(x=>'<td class="timeline-total '+(x.total===null?'unknown':x.total>0?'bad':'good')+'">'+(x.total===null?'—':num(x.total))+'</td>').join('')+'</tr>';
 return '<section class="profile-kill-chart"><h2>Failure Timeline</h2><div class="failure-timeline-scroll" tabindex="0" aria-label="Scrollable weekly failure timeline"><table class="failure-timeline"><thead><tr><th class="timeline-label" scope="col">Goal</th>'+headers+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+(hasDashboardAccess()?'<div class="failure-timeline-legend"><span><i class="failure-cell passed">✓</i>Passed</span><span><i class="failure-cell failed">✕</i>Failed</span><span><i class="failure-cell exempt">E</i>Exempt</span><span><i class="failure-cell unknown">—</i>No data / absent</span></div>':'')+'</section>';
}
function profileKillChart(history,availableWidth){return profileLineChart(history,'kills',availableWidth);}
function profileDataTable(history){
 const data=history.filter(x=>x.r).slice().sort((a,b)=>b.w.week_end.localeCompare(a.w.week_end));
 if(!hasDashboardAccess())return '<div class="table-scroll"><table><thead><tr><th>Week</th><th class="num">Weekly Kills</th><th class="num">Hunts & Purchases</th><th class="center">Status</th></tr></thead><tbody>'+data.map(({w,r})=>'<tr><td title="'+esc(w.week_end)+'">'+esc(shortWeekLabel(w))+'</td><td class="num">'+metric(r,cfg[0])+'</td><td class="num">'+metric(r,cfg[1])+'</td><td class="center">'+pill(...status(r))+'</td></tr>').join('')+'</tbody></table></div>';
 return '<div class="table-scroll"><table><thead><tr><th>Week ending</th><th>Name / membership</th><th class="num">Current Kills</th><th class="num">Old Kills</th><th class="num">Kills Difference</th><th class="num">Hunt</th><th class="num">Purchase</th><th class="num">Combined</th><th class="num">Kill Failures</th><th class="num">Hunt Failures</th><th class="center">Status</th></tr></thead><tbody>'+data.map(({w,r})=>'<tr><td>'+esc(w.week_end)+'</td><td>'+esc(r.player_name)+'<br><small>'+esc(r.membership_status)+'</small></td><td class="num">'+num(r.kills)+'</td><td class="num">'+num(oldKills(r))+'</td><td class="num">'+metric(r,cfg[0])+'</td><td class="num">'+pct(r.hunt_percentage)+'</td><td class="num">'+pct(r.purchase_percentage)+'</td><td class="num">'+metric(r,cfg[1])+'</td><td class="num">'+num(r.kill_failure_points)+'</td><td class="num">'+num(r.hunt_failure_points)+'</td><td class="center">'+pill(...status(r))+'</td></tr>').join('')+'</tbody></table></div>';
}
function historyTables(history){
 const events=membershipEvents(history),exempt=exemptionEvents(history);
 const membership=events.length?'<div class="table-scroll"><table><thead><tr><th>Week ending</th><th>Observed event</th></tr></thead><tbody>'+events.slice().reverse().map(e=>'<tr><td>'+esc(e.date)+'</td><td>'+pill(e.event,e.state)+'<br><small class="muted">'+esc(e.detail)+'</small></td></tr>').join('')+'</tbody></table></div>':'<p class="muted">No roster history recorded.</p>';
 const exceptions=exempt.length?'<div class="table-scroll"><table><thead><tr><th>Week ending</th><th>Exempt from</th><th>Context</th></tr></thead><tbody>'+exempt.slice().reverse().map(e=>'<tr><td>'+esc(e.date)+'</td><td>'+pill(e.scope,'exempt')+'</td><td>'+esc(e.reason)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="muted">No effective exemptions recorded.</p>';
 return collapsibleDetails('Membership History',membership)+collapsibleDetails('Exemptions History',exceptions);
}
function collapsibleDetails(title,content){return '<details class="panel simple-details"><summary>'+esc(title)+'</summary>'+content+'</details>';}
function publicLatestPerformance(history){
 const item=chronological(history).slice().reverse().find(x=>onRoster(x.r));if(!item)return '';
 return '<div class="panel"><div class="split"><h2>'+esc(shortWeekLabel(item.w))+'</h2>'+pill(...status(item.r))+'</div><div class="member-card-stats">'+goalProgress(item.r,cfg[0])+goalProgress(item.r,cfg[1])+'</div></div>';
}
function simpleProfileRates(rates){return '<div class="grid profile-rate-grid">'+metricCard('Kill Failure Rate',simpleRate(rates.kills),'',rateColor(rates.kills.rate,rates.kills.evaluated))+metricCard('Hunt Failure Rate',simpleRate(rates.hunts),'',rateColor(rates.hunts.rate,rates.hunts.evaluated))+'</div>';}
async function renderMemberPage(id){
 const route=location.hash;
 $('view').innerHTML=empty('Loading Member Profile','Retrieving published history…');
 const history=await loadPlayerHistory(id);
 // Navigation requests made while loading are handled once the current render exits.
 if(location.hash!==route){setTimeout(()=>run(render),0);return;}
 const last=chronological(history).slice().reverse().find(x=>x.r)?.r;
 if(!last){$('view').innerHTML=empty('Member not found','No published statistics were found for this profile.')+'<a class="profile-back" href="#members">← Back to Members</a>';return;}
 $('page-title').textContent=last.player_name;$('page-star').innerHTML=rememberButton(id);
 const s=profileSummary(history),rates=profileRates(history),chartWidth=Math.max(330,($('view').clientWidth||680)-44);
 if(!hasDashboardAccess()){
  $('view').innerHTML='<div class="profile-page-intro"><a class="profile-back" href="#members">← Back to Members</a><div class="split">'+pill(s.currentMember?'Current Member':s.rosterWeeks?'Former Member':'Additional Player',s.currentMember?'good':'unknown')+'</div></div>'+
  '<div class="grid simple-profile-summary">'+metricCard('Weekly Average',num(s.average),'')+metricCard('Weeks on roster',num(s.rosterWeeks),'')+'</div>'+
  '<section class="panel"><h2>Player Performance</h2>'+simpleProfileRates(rates)+'</section>'+
  '<div class="panel profile-charts">'+profileLineChart(history,'kills',chartWidth)+profileLineChart(history,'hunts',chartWidth)+failureTimeline(history)+'</div>'+
  historyTables(history)+collapsibleDetails('Weekly results',profileDataTable(history));return;
 }
 $('view').innerHTML='<div class="profile-page-intro"><a class="profile-back" href="#members">← Back to Members</a><div class="split"><div>'+(isOwnerSession()?'<p class="muted">IGG ID '+esc(last.igg_id)+'</p>':'')+''+pill(s.currentMember?'Current Member':s.rosterWeeks?'Former Member':'Additional Player',s.currentMember?'good':'unknown')+'</div><div class="muted profile-date-range">First on roster: '+esc(s.firstSeen||'—')+' · Last on roster: '+esc(s.lastSeen||'—')+'</div></div></div>'+
 '<div class="grid simple-profile-summary">'+metricCard('Weekly Average',num(s.average),'')+metricCard('Weeks on roster',num(s.rosterWeeks),'')+'</div>'+
 '<section class="panel"><h2>Player Performance</h2><div class="grid profile-rate-grid">'+
 rateCard('Lifetime Kill Failure Rate',rates.kills,'evaluated weeks')+
 rateCard('Recent Kill Failure Rate (4 weeks)',rates.recentKills,'evaluated weeks')+
 rateCard('Lifetime Hunt Failure Rate',rates.hunts,'evaluated weeks')+
 rateCard('Recent Hunt Failure Rate (4 weeks)',rates.recentHunts,'evaluated weeks')+'</div>'+rateLegend()+'</section>'+
 '<div class="panel profile-charts">'+profileLineChart(history,'kills',chartWidth)+profileLineChart(history,'hunts',chartWidth)+failureTimeline(history)+'</div>'+historyTables(history)+
 collapsibleDetails('Weekly results',profileDataTable(history));
}
async function profile(id){
 const selected=(page==='members'&&allTimeSelected?allTimeRows.find(r=>r.player_key===id):page==='kills'&&killsAllTime?killsAllTimeRows.find(r=>r.player_key===id):null)||rows.find(r=>r.player_key===id)||failureRows.find(r=>r.player_key===id)||[...cache.values()].flat().find(r=>r.player_key===id);
 $('profile-name').textContent=selected?.player_name||'Player details';$('profile-star').innerHTML=rememberButton(id);
 $('open-profile-page').href=profileRoute(id);
 $('open-profile-page').hidden=false;
 $('profile-body').textContent='Loading…';$('profile').showModal();
 try{
  const history=await loadPlayerHistory(id),latest=chronological(history).slice().reverse().find(x=>x.r)?.r;
  if(!hasDashboardAccess()){
   $('profile-body').innerHTML=simpleProfileRates(profileRates(history))+'<h3>Weekly results</h3>'+profileDataTable(history);enableSortTables($('profile-body'),'popup-profile');return;
  }
  $('profile-body').innerHTML=(isOwnerSession()?'<p class="muted">IGG ID '+esc(selected?.igg_id||latest?.igg_id||'**********')+'</p>':'')+'<div class="grid popup-rate-grid">'+rateCard('Kill Failure Rate',profileRates(history).kills,'evaluated weeks')+rateCard('Hunt Failure Rate',profileRates(history).hunts,'evaluated weeks')+'</div>'+profileDataTable(history)+profileKillChart(history,$('profile-body').clientWidth||640);enableSortTables($('profile-body'),'popup-profile');
 }catch(e){$('profile-body').textContent=e.message;}
}
async function render(){const previousPage=page,profileId=routePlayerKey(location.hash);page=profileId?'profile':location.hash.slice(1)||'members';
 const permanentRedirect=page==='exceptions'&&isOwnerSession();if(page==='exceptions')page=isOwnerSession()?'admin':hasDashboardAccess()?'overview':'members';
 if(page==='rankings')page='kills'; // Keep old bookmark useful without showing the retired page.
 const historyRedirect=page==='history'&&hasDashboardAccess();if(historyRedirect){page='overview';overviewAllTime=true;}
 if(!canOpenPage(page)||page==='profile'&&!profileId){page=hasDashboardAccess()?'overview':'members';}
 if(page!=='admin')adminUnlockPrompted=false;
 if(page==='signin'&&hasDashboardAccess())page='overview';
 if(page==='overview'&&previousPage!=='overview'&&!historyRedirect){
  overviewAllTime=false;const latest=weeks[0]?.id??null;
  if(current!==latest){current=latest;resetRateComparisons();rows=current==null?[]:await getRows(current);}
 }
 if(page==='kills'&&previousPage!=='kills'){
  killsAllTime=false;const latest=weeks[0]?.id??null;
  if(current!==latest){current=latest;resetRateComparisons();rows=current==null?[]:await getRows(current);}
 }
 // Entering Members always starts with the latest published week. A manual selection
 // remains intact while working on that page, including All Members (All Time).
 if(page==='members'&&previousPage!=='members'){
  allTimeSelected=false;
  const latest=weeks[0]?.id??null;
  if(current!==latest){current=latest;resetRateComparisons();rows=current==null?[]:await getRows(current);}
 }
 if(location.hash!=='#'+page&&page!=='profile'){
  const target='#'+page;
  try{
   if(typeof window.history?.replaceState!=='function')throw new Error('History API unavailable');
   window.history.replaceState(null,'',target);
  }catch{location.hash=target;}
 }
 $('page-star').innerHTML='';updateNavigation();document.querySelectorAll('[data-page]').forEach(a=>a.classList.toggle('active',a.dataset.page===page));scrollActiveNav();$('page-title').textContent={overview:'Overview',signin:'Login',profile:'Member Profile',members:'Members',kills:'Kills',hunts:'Hunts',failures:'Failures',exceptions:'Exceptions',rankings:'Leaderboards',history:'History',admin:'Admin'}[page];const priv=page==='admin'||page==='exceptions'||page==='signin';$('public-content').hidden=priv;$('admin-content').hidden=!priv;syncWeekSelector();$('reporting-toolbar').hidden=page==='profile';$('goal-note').parentElement.hidden=true;if(page==='profile'){await renderMemberPage(profileId);enableSortTables($('view'),'profile');return;}if(page==='signin'){renderSignIn();return;}if(page==='admin'){await renderAdmin();if(permanentRedirect)openAdminSection('admin-permanent');return;}$('goal-note').textContent=rows.length?compact(rows[0].min_kills)+' kills · '+pct(rows[0].min_gift_pct)+' Hunt + Purchase':'3M kills · 100% Hunt + Purchase';if(page==='members'&&(allTimeSelected||current==null)){await renderAllMembers();return;}if(!weeks.length){$('view').innerHTML=empty('No published statistics yet','Once the first week is published, the dashboard will appear here.');return;}if(page==='failures'){await renderFailures();return;}if(page==='overview'&&overviewAllTime){$('view').innerHTML=empty('Loading history','Retrieving reporting weeks…');await renderHistory();enableSortTables($('view'),'overview-history');return;}if(page==='kills'&&killsAllTime){await renderAllTimeKills();return;}const requestedRoute=location.hash;if(['overview','members','kills','hunts'].includes(page)){await prepareRateComparisons(rows);}if(page==='members')sort=hasDashboardAccess()?{key:'kill_failure_rate',asc:false}:{key:'player_name',asc:true}; if(location.hash!==requestedRoute){setTimeout(()=>run(render),0);return;} $('view').innerHTML=page==='overview'?overview():page==='members'?renderMembers():page==='kills'||page==='hunts'?renderReport(page):rankings();if(page==='members'){$('search').oninput=updateMembers;if(hasDashboardAccess()){$('status-filter').onchange=updateMembers;$('member-sort').onchange=()=>{sort={key:$('member-sort').value,asc:sort.asc};updateMembers();};$('member-sort-direction').onclick=()=>{sort.asc=!sort.asc;$('member-sort-direction').textContent=sort.asc?'↑ Ascending':'↓ Descending';updateMembers();};}updateMembers();await renderRememberedPlayer();}if(page==='kills'||page==='hunts'){const update=()=>{$('report-table').innerHTML=reportTable(page,hasDashboardAccess()?($('report-filter')?.value||'all'):'all',$('report-search').value.toLowerCase());enableSortTables($('report-table'),page+($('report-table').innerHTML.includes('>Remarks</th>')?':remarks':':plain'),page==='kills'?'Kills Difference':isOwnerSession()?'Total Percentage':'Hunts & Purchases');};if(hasDashboardAccess()&&$('report-filter'))$('report-filter').onchange=update;$('report-search').oninput=update;update();}if(page==='overview'){enableSortTables($('view'),'overview');await showLeftCount();}}
function loginForm(){return '<div class="panel" style="max-width:480px"><h2>Login</h2><form id="login"><div class="field"><label for="username">Username</label><input id="username" type="text" required autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Username"></div><div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required></div><button class="primary">Login</button><p class="muted"><small>Owner recovery: you can also sign in with your existing email address.</small></p></form></div>';}
async function obtainLogin(username,password){
 const identity=username.trim(),emailFallback=identity.includes('@');
 const a=emailFallback?
  await request('/auth/v1/token?grant_type=password',{method:'POST',auth:false,body:{email:identity,password}}):
  await request('/functions/v1/dbz-login',{method:'POST',auth:false,body:{username:identity.toLowerCase(),password}});
 if(!a?.access_token)throw Error('Sign-in failed.');
 token=a.access_token;
 try{
  role=await rpc('dbz_get_role_v119',{});
  if(!hasDashboardAccess()||(emailFallback&&role!=='owner'))throw Error('This account has no administrator access. Use your assigned username.');
  rememberSession();
 }catch(e){token=null;role='viewer';clearStoredSession();throw e;}
}
function renderSignIn(){
 $('admin-view').innerHTML=loginForm();
 $('login').onsubmit=e=>{e.preventDefault();run(async()=>{
  const username=$('username').value,password=$('password').value;
  try{await obtainLogin(username,password);}finally{$('password').value='';}
  failureRows=[];allTimeRows=[];await loadPublic();location.hash='#overview';await render();notify('');
 });};
}
async function signOutSession(){
 if(!confirmDiscardChanges())return;dirtyAdminForms.clear();
 try{if(token){if(role==='dashboard_admin')try{await rpc('dbz_admin_lock_v137',{});}catch{} await request('/auth/v1/logout',{method:'POST'});}}finally{
  clearUploadState();adminUnlockPrompted=false;
  clearStoredSession();broadcastSignOut();
  token=null;role='viewer';preview=null;replacement=null;rows=[];failureRows=[];allTimeRows=[];adminWeeks=[];cache.clear();
  $('profile').close();$('profile-name').textContent='';$('open-profile-page').hidden=true;$('open-profile-page').removeAttribute('href');
  $('profile-body').textContent='';$('view').innerHTML='';$('admin-view').innerHTML='';
  allTimeSelected=false;rankingsAllTime=false;rankingsAllTimeRows=[];killsAllTime=false;killsAllTimeRows=[];overviewAllTime=false;updateNavigation();location.hash='#members';await loadPublic();await render();
 }
}
// Admin write elevation never changes the authenticated dashboard role.
let uploadExpiry=0,uploadTimer=null,adminUnlockPrompted=false,adminReadSnapshot=null;
function canManageUploads(){return isOwnerSession()||Boolean(token&&role==='dashboard_admin'&&uploadExpiry>Date.now());}
function clearUploadState(){uploadExpiry=0;if(uploadTimer!==null){clearTimeout(uploadTimer);uploadTimer=null;}adminReadSnapshot=null;updateRefreshVisibility();}
function setUploadExpiry(value){
 clearUploadState();const expiry=Date.parse(value||'');if(!Number.isFinite(expiry)||expiry<=Date.now())return;
 uploadExpiry=expiry;updateRefreshVisibility();uploadTimer=setTimeout(()=>{clearUploadState();if(page==='admin'&&role==='dashboard_admin'){adminUnlockPrompted=true;notify(hasUnsavedChanges()?'Upload access expired. Unsaved changes were not saved.':'Upload access expired. Administration is read-only.');refreshAdminWhenIdle();}},Math.max(1,expiry-Date.now()));
}
function refreshAdminWhenIdle(){
 if(page!=='admin'||role!=='dashboard_admin')return;
 if(busy){setTimeout(refreshAdminWhenIdle,100);return;}run(renderAdmin);
}
function requireUploadAccess(){if(!canManageUploads())throw Error('Unlock Administration first.');}
async function refreshUploadStatus(){
 if(role!=='dashboard_admin'||!token){clearUploadState();return;}
 const state=await rpc('dbz_admin_status_v137',{});setUploadExpiry(state?.unlocked?state.expires_at:null);
}
function adminAccountPanel(owner,editable){
 if(owner)return '<div class="panel split"><div><h2>Owner panel</h2><span class="muted">Signed in · owner</span></div><button id="logout">Logout</button></div>';
 return '<div class="panel split"><div><h2>Administration</h2>'+pill(editable?'Upload access unlocked':'Read-only',editable?'good':'unknown')+(editable?'<small class="muted admin-unlock-until">Until '+esc(new Date(uploadExpiry).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}))+'</small>':'')+'</div><div class="actions"><button id="'+(editable?'admin-lock':'admin-unlock')+'" class="primary">'+(editable?'Lock Administration':'Unlock Administration')+'</button><button id="logout">Logout</button></div></div>';
}
const adminUnlockDialog=()=>'<dialog id="admin-unlock-dialog"><h2>Unlock Administration</h2><form id="admin-unlock-form"><div class="field"><label for="admin-unlock-password">Upload password</label><input id="admin-unlock-password" type="password" autocomplete="off" required maxlength="72"></div><p id="admin-unlock-error" role="alert" class="bad" hidden></p><div class="actions"><button type="submit" class="primary">Unlock</button><button type="button" id="admin-unlock-cancel">Cancel</button></div></form></dialog>';
function bindAdminAccess(editable){
 $('logout').onclick=()=>run(signOutSession);
 if(isOwnerSession())return;
 if(editable){$('admin-lock').onclick=()=>run(async()=>{if(!confirmDiscardChanges())return;await rpc('dbz_admin_lock_v137',{});clearUploadState();adminUnlockPrompted=true;await renderAdmin();notify('Administration locked.');});return;}
 const dialog=$('admin-unlock-dialog'),field=$('admin-unlock-password'),error=$('admin-unlock-error');
 const open=()=>{field.value='';error.hidden=true;dialog.showModal();adminUnlockPrompted=true;};
 $('admin-unlock').onclick=open;
 $('admin-unlock-cancel').onclick=()=>{field.value='';dialog.close();};
 dialog.addEventListener('close',()=>{field.value='';});
 $('admin-unlock-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  const password=field.value;field.value='';error.hidden=true;
  const result=await rpc('dbz_admin_unlock_v137',{p_password:password});
  if(!result?.ok){error.textContent=result?.message||'Unable to unlock.';error.hidden=false;return;}
  setUploadExpiry(result.expires_at);dialog.close();await renderAdmin();notify('Administration unlocked for 30 minutes.');
 });};
 if(!adminUnlockPrompted)open();
}
async function adminPreviewRows(id){
 if(isOwnerSession())return getRows(id,true);
 if(!hasDashboardAccess())throw Error('Dashboard sign-in required.');
 return validatePrivacy(await rpc('dbz_week_stats',{p_id:Number(id)},true),false);
}
function drawReadOnlyAdmin(snapshot){
 const goals=snapshot.requirements||[],individual=snapshot.individual||[];
 const readTable=(head,body)=>'<div class="table-scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table></div>';
 $('admin-view').innerHTML=adminAccountPanel(false,false)+adminSection('admin-data','Data Management',true)+readTable(['Start','End','State','Actions'],adminWeeks.map(w=>'<tr><td>'+esc(w.week_start)+'</td><td>'+esc(w.week_end)+'</td><td>'+pill(w.published?'Published':'Draft',w.published?'good':'near')+'</td><td><div class="actions"><button data-draft="'+w.id+'">Inspect</button><button data-suggestions="'+w.id+'">Review Exceptions</button><button data-files="'+w.id+'">Files</button></div></td></tr>'))+'<div id="draft-preview"></div></details>'+adminSection('admin-goals','Weekly Goals')+readTable(['Week','Kills','Hunt + Purchase'],adminWeeks.map(w=>{const g=goals.find(r=>String(r.week_id)===String(w.id));return '<tr><td>'+esc(w.week_end)+'</td><td>'+num(g?.min_kills)+'</td><td>'+pct(g?.min_gift_pct)+'</td></tr>';}))+'</details>'+adminSection('admin-exemptions','Individual Exemptions')+readTable(['Member','From','Until','Exempt from','Reason'],individual.map(e=>'<tr><td>'+esc(e.name)+'</td><td>'+esc(e.from_week_end||e.start_date)+'</td><td>'+esc(e.stop_before_week_end?'Before '+e.stop_before_week_end:e.end_date||'Ongoing')+'</td><td>'+esc([e.exempt_kills?'Kills':'',e.exempt_hunt&&e.exempt_purchase?'Hunt + Purchase':e.exempt_hunt||e.exempt_purchase?'Legacy partial':''].filter(Boolean).join(' + '))+'</td><td>'+esc(e.reason||'—')+'</td></tr>'))+'</details>'+adminUnlockDialog();
 bindAdminAccess(false);
}
function selectedWeek(id){const w=adminWeeks.find(w=>String(w.id)===String(id));if(!w)throw Error('Refresh and select the week again.');return w;}
function decodeFile(data){if(!data)return null;const arr=Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));return new File([arr],data.filename,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});}
async function toBase64(file){const arr=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<arr.length;i+=32768)str+=String.fromCharCode(...arr.subarray(i,i+32768));return btoa(str);}
async function fileFor(id,kind){return decodeFile(await rpc('dbz_get_file_v11',{p_id:Number(id),p_kind:kind}));}
async function showFiles(id){openAdminSection('admin-data');const w=selectedWeek(id),list=await rpc('dbz_files_v11',{p_id:w.id});$('draft-preview').innerHTML='<h3>Source files · '+esc(w.week_end)+'</h3><div class="table-scroll"><table><thead><tr><th>Type</th><th>File name</th><th>Size</th><th>Actions</th></tr></thead><tbody>'+['guild','gift'].map(kind=>{const f=list.find(x=>x.kind===kind);return '<tr><td>'+kind.toUpperCase()+'</td><td>'+esc(f?.filename||'Missing')+'</td><td>'+ (f?num(f.bytes/1024)+' KB':'—')+'</td><td>'+(f&&canManageUploads()?'<div class="actions"><button data-download="'+w.id+':'+kind+'">Download</button>'+(role==='owner'?'<button class="danger" data-remove-file="'+w.id+':'+kind+'">Delete file</button>':'')+'</div>':'')+'</td></tr>';}).join('')+'</tbody></table></div>'+(canManageUploads()?'<button data-replace="'+w.id+'" class="primary">Replace / restore files</button>':'');}
async function startReplace(id){requireUploadAccess();if(!confirmDiscardChanges())return;clearDirtyForm('import-form');openAdminSection('admin-import');const w=selectedWeek(id);replacement={week:w,guild:await fileFor(w.id,'guild'),gift:await fileFor(w.id,'gift')};preview=null;$('guild').value='';$('gift').value='';$('guild').required=!replacement.guild;$('gift').required=!replacement.gift;$('import-heading').textContent='Replace files · '+w.week_end;$('replacement-info').innerHTML='<div class="notice">Keep either stored file by leaving its selector empty.<p>Guild: '+esc(replacement.guild?.name||'Missing')+'<br>Gift: '+esc(replacement.gift?.name||'Missing')+'</p><button id="cancel-replace">Cancel replacement</button></div>';$('cancel-replace').onclick=()=>run(async()=>{replacement=null;await renderAdmin();});$('preview').innerHTML='';$('import-heading').scrollIntoView({behavior:'smooth'});}
function scopeLabel(k,g){return [k?'Kills':'',g?'Hunt + Purchase':''].filter(Boolean).join(' + ')||'None';}
function scopeChecks(prefix,k=false,g=false){return '<div class="actions"><label class="check"><input type="checkbox" id="'+prefix+'-k"'+(k?' checked':'')+'>Kills</label><label class="check"><input type="checkbox" id="'+prefix+'-g"'+(g?' checked':'')+'>Hunt + Purchase</label></div>';}
function selectedScope(prefix){const exempt_kills=$(prefix+'-k').checked,exempt_gift=$(prefix+'-g').checked;if(!exempt_kills&&!exempt_gift)throw Error('Select at least one exemption.');return {exempt_kills,exempt_gift};}
function scopeOptions(k,g){return [['kills','Kills'],['gift','Hunt + Purchase'],['both','Kills + Hunts']].map(([value,label])=>'<option value="'+value+'"'+(value===(k&&g?'both':k?'kills':'gift')?' selected':'')+'>'+label+'</option>').join('');}
function validateIndividualDates(start_date,end_date,from_week_end,stop_before_week_end){
 if(!start_date||end_date&&end_date<start_date)throw Error('Choose a valid date range.');
 // A stop date equal to or before the first week is intentionally valid:
 // End from this week can disable the entire individual exemption.
 return {start_date,end_date:end_date||null,from_week_end:from_week_end||null,stop_before_week_end:stop_before_week_end||null};
}
async function renderExceptions(){
 const target=$('permanent-content');if(!target||!canManageUploads())return;
 if(!isOwnerSession()){
  const data=await rpc('dbz_permanent_read_v140',{});
  if(!canManageUploads()||page!=='admin')return;
  target.innerHTML='<div class="table-scroll"><table><thead><tr><th>Name</th><th>Exempt from</th><th>Internal reason</th></tr></thead><tbody>'+data.map(p=>'<tr><td>'+esc(p.display_name)+'</td><td>'+esc(scopeLabel(p.exempt_kills,p.exempt_gift))+'</td><td>'+esc(p.reason||'—')+'</td></tr>').join('')+'</tbody></table></div>'+(data.length?'':'<p class="muted">No permanent accounts configured.</p>');return;
 }
 const [presets,members]=await Promise.all([table('permanent_accounts','select=igg_id,display_name,reason,exempt_kills,exempt_gift&order=display_name'),table('members','select=igg_id,name&order=name')]);
 const configured=new Set(presets.map(p=>String(p.igg_id))),available=members.filter(m=>!configured.has(String(m.igg_id)));
 target.innerHTML='<div class="panel"><h2>Permanent Accounts</h2><p class="muted">Future drafts only. Existing weekly decisions are unchanged.</p><form id="preset-form"><div class="field"><label for="preset-member">Select known player (optional)</label><select id="preset-member"><option value="">Enter IGG ID manually</option>'+available.map(m=>'<option value="'+esc(m.igg_id)+'">'+esc(m.name)+' · '+esc(m.igg_id)+'</option>').join('')+'</select></div><div class="form-grid"><div class="field"><label for="preset-id">IGG ID</label><input id="preset-id" required inputmode="numeric" pattern="[1-9][0-9]{0,19}" placeholder="Player ID"></div><div class="field"><label for="preset-name">Name</label><input id="preset-name" required maxlength="120"></div><div class="field"><label for="preset-reason">Internal reason (optional)</label><input id="preset-reason" placeholder="Bank, bot, special account"></div></div>'+scopeChecks('preset',true,true)+'<button class="primary">Add permanent account</button></form></div><div class="panel"><h2>Configured exceptions</h2><div class="table-scroll"><table><thead><tr><th>Name</th><th>IGG ID</th><th>Exempt from</th><th>Internal reason</th><th>Actions</th></tr></thead><tbody>'+presets.map(p=>'<tr><td>'+esc(p.display_name)+'</td><td>'+esc(p.igg_id)+'</td><td>'+esc(scopeLabel(p.exempt_kills,p.exempt_gift))+'</td><td>'+esc(p.reason||'—')+'</td><td><div class="actions"><button type="button" data-edit-preset="'+esc(p.igg_id)+'">Edit</button><button type="button" class="danger" data-remove-preset="'+esc(p.igg_id)+'">Remove</button></div></td></tr>').join('')+'</tbody></table></div>'+(presets.length?'':'<p class="muted">No permanent accounts configured.</p>')+'</div><dialog id="preset-edit-dialog"><h2>Edit permanent account</h2><p class="muted" id="preset-edit-igg"></p><form id="preset-edit-form"><div class="field"><label for="preset-edit-name">Name</label><input id="preset-edit-name" maxlength="120" required></div><div class="field"><label for="preset-edit-reason">Internal reason (optional)</label><input id="preset-edit-reason" placeholder="Bank, bot, special account"></div>'+scopeChecks('preset-edit')+'<div class="actions"><button type="submit" class="primary">Save changes</button><button type="button" id="preset-edit-cancel">Cancel</button></div></form></dialog>';
 $('preset-member').onchange=()=>{const m=available.find(x=>String(x.igg_id)===$('preset-member').value);$('preset-id').value=m?m.igg_id:'';$('preset-name').value=m?m.name:'';};
 $('preset-form').onsubmit=e=>{e.preventDefault();run(async()=>{const igg=$('preset-id').value.trim();if(configured.has(igg))throw Error('This account is already configured. Use Edit in the list below.');await table('permanent_accounts','',{method:'POST',body:{igg_id:igg,display_name:$('preset-name').value.trim(),reason:$('preset-reason').value.trim()||null,...selectedScope('preset')}});clearDirtyForm('preset-form');await renderExceptions();notify('Permanent account added. New drafts will suggest this exception.');});};
 let editing=null;
 target.querySelectorAll('[data-edit-preset]').forEach(b=>b.onclick=()=>{
  if(role!=='owner'||!token)return;
  editing=presets.find(p=>String(p.igg_id)===b.dataset.editPreset);if(!editing)return;
  $('preset-edit-igg').textContent='IGG ID '+editing.igg_id;
  $('preset-edit-name').value=editing.display_name;$('preset-edit-reason').value=editing.reason||'';$('preset-edit-k').checked=editing.exempt_kills;$('preset-edit-g').checked=editing.exempt_gift;
  $('preset-edit-dialog').showModal();
 });
 $('preset-edit-cancel').onclick=()=>{if(dirtyAdminForms.has('preset-edit-form')&&!confirm('Discard changes to this exception?'))return;$('preset-edit-dialog').close();clearDirtyForm('preset-edit-form');editing=null;};
 $('preset-edit-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  if(role!=='owner'||!token||!editing)throw Error('Owner access required.');
  const display_name=$('preset-edit-name').value.trim();if(!display_name)throw Error('Enter a name.');
  const reason=$('preset-edit-reason').value.trim()||null;
  const changed=await table('permanent_accounts','igg_id=eq.'+encodeURIComponent(editing.igg_id),{method:'PATCH',prefer:'return=representation',body:{display_name,reason,...selectedScope('preset-edit')}});
  if(!Array.isArray(changed)||changed.length!==1)throw Error('Account no longer available. Refresh and try again.');
  $('preset-edit-dialog').close();clearDirtyForm('preset-edit-form');editing=null;await renderExceptions();notify('Permanent account updated. Weekly exception decisions are unchanged.');
 });};

}
async function showSuggestions(id){
 if(!isOwnerSession()){
  openAdminSection('admin-data');const w=selectedWeek(id),data=await rpc('dbz_admin_suggestions_v137',{p_id:w.id});
  $('draft-preview').innerHTML='<div class="notice"><h3>Exception Suggestions · '+esc(w.week_end)+'</h3><p><strong>'+num(data.r3)+'</strong> R3 Guild Members exempt from Hunts.</p><div class="table-scroll"><table><thead><tr><th>Guild Member</th><th>Weekly exception</th></tr></thead><tbody>'+(data.suggestions||[]).map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+pill(x.enabled?scopeLabel(x.exempt_kills,x.exempt_gift)+' exempt':'Requirements apply',x.enabled?'exempt':'unknown')+'</td></tr>').join('')+'</tbody></table></div></div>';return;
 }
 openAdminSection('admin-data');const w=selectedWeek(id), [suggestions,stats]=await Promise.all([table('weekly_account_exceptions','week_id=eq.'+w.id+'&select=igg_id,enabled,exempt_kills,exempt_gift'),getRows(w.id,true)]);
 const r3=stats.filter(r=>r.on_roster&&r.rank_exempt_gift), owner=role==='owner';
 $('draft-preview').innerHTML='<div class="notice"><div class="split"><h3>Exception Suggestions · '+esc(w.week_end)+'</h3>'+(owner&&!w.published?'<button data-refresh-suggestions="'+w.id+'">Refresh suggestions</button>':'')+'</div><p class="muted">Changes here apply only to this reporting week.</p><p><strong>'+r3.length+'</strong> R3 Guild Members exempt from Hunts; Kills remain required unless another exception applies.</p><div class="table-scroll"><table><thead><tr><th>Guild Member</th><th>IGG ID</th><th>Weekly exception</th><th>Actions</th></tr></thead><tbody>'+suggestions.map(x=>{const r=stats.find(s=>s.igg_id===x.igg_id);return '<tr><td>'+esc(r?.player_name||'Not in current Guild List')+'</td><td>'+esc(x.igg_id)+'</td><td>'+pill(x.enabled?scopeLabel(x.exempt_kills,x.exempt_gift)+' exempt':'Requirements apply',x.enabled?'exempt':'unknown')+'</td><td>'+(owner?'<div class="actions"><select aria-label="Weekly exemption scope">'+scopeOptions(x.exempt_kills,x.exempt_gift)+'</select><button data-save-weekly-scope="'+w.id+':'+esc(x.igg_id)+'">Save scope</button><button data-toggle-suggestion="'+w.id+':'+x.igg_id+':'+(x.enabled?'false':'true')+'">'+(x.enabled?'Disable this week':'Enable this week')+'</button></div>':'Owner only')+'</td></tr>';}).join('')+'</tbody></table></div>'+(suggestions.length?'':'<p class="muted">No permanent account suggestions match this week.</p>')+'</div>';
}
function publicationSummaryMarkup(d){
 const metrics=[['Guild members',num(d.roster)+' / 100'],['New members',num(d.new_members)],['Returned members',num(d.returned)],['Departed members',num(d.departed)],['Missing Kill Data',num(d.missing_kills)],['Missing Hunt Data',num(d.missing_hunts)],['Individual Exemptions',num(d.individual)],['Permanent Exceptions',num(d.permanent)]];
 return '<p class="muted">Week ending '+esc(d.week_end)+'</p><dl class="publication-metrics">'+metrics.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>'+((d.missing_kills>0||d.missing_hunts>0)?'<p class="near">Some data is missing. Review before publishing.</p>':'')+pill(d.ready?'Ready to publish':'Not ready to publish',d.ready?'good':'bad');
}
async function showPublicationSummary(id){
 requireUploadAccess();
 if(hasUnsavedChanges()&&!confirmDiscardChanges())return;
 const w=selectedWeek(id),data=await rpc('dbz_publication_summary_v140',{p_id:w.id});
 if(!canManageUploads()||page!=='admin')return;
 const dialog=$('publication-dialog');$('publication-summary').innerHTML=publicationSummaryMarkup(data);
 $('publication-confirm').disabled=!data.ready;$('publication-cancel').onclick=()=>dialog.close();
 $('publication-confirm').onclick=()=>run(async()=>{
  requireUploadAccess();if(!data.ready)throw Error('Week is not ready to publish.');
  await rpc('dbz_set_published_v11',{p_id:w.id,p_publish:true,p_expected_revision:data.revision});
  dialog.close();await loadPublic();await renderAdmin();notify('Week published; history recalculated.');
 });dialog.showModal();
}
const publicationDialog=()=>'<dialog id="publication-dialog"><h2>Publication Summary</h2><div id="publication-summary"></div><div class="actions"><button type="button" id="publication-cancel">Cancel</button><button type="button" id="publication-confirm" class="primary">Publish week</button></div></dialog>';
function openAdminSection(id){const section=$(id);if(section)section.open=true;}
function adminSection(id,title,open=false){return '<details class="panel admin-details" id="'+id+'"'+(open?' open':'')+'><summary>'+title+'</summary>';}
async function renderAdmin(){
 if(!hasDashboardAccess()){$('admin-view').innerHTML=empty('Dashboard sign-in required','Sign in to view Administration.');return;}
 replacement=null;preview=null;dirtyAdminForms.clear();
 const owner=isOwnerSession();
 if(!owner){await refreshUploadStatus();adminReadSnapshot=await rpc('dbz_admin_snapshot_v137',{});adminWeeks=adminReadSnapshot.weeks||[];if(!canManageUploads()){drawReadOnlyAdmin(adminReadSnapshot);return;}}
 else adminWeeks=await table('weeks','select=id,week_start,week_end,published,updated_at&order=week_end.desc');
 const openState=Object.fromEntries(['admin-import','admin-data','admin-goals','admin-exemptions','admin-permanent','admin-logs'].map(id=>[id,$(id)?.open??(id==='admin-import')]));
 $('admin-view').innerHTML=adminAccountPanel(owner,true)+adminSection('admin-import','<span id="import-heading">Import weekly Excel exports</span>',openState['admin-import'])+'<p class="muted">Choose both exports from the same reporting date.</p><div id="replacement-info"></div><form id="import-form"><div class="form-grid"><div class="field"><label for="guild">GUILD_LIST (.xlsx)</label><input type="file" id="guild" accept=".xlsx" required></div><div class="field"><label for="gift">GIFT_STATS (.xlsx)</label><input type="file" id="gift" accept=".xlsx" required></div></div><button class="primary">Validate & preview</button></form><div id="preview"></div></details>'+adminSection('admin-data','Data Management',openState['admin-data'])+'<div class="table-scroll"><table><thead><tr><th>Start</th><th>End</th><th>State</th><th>Actions</th></tr></thead><tbody>'+adminWeeks.map(w=>'<tr><td>'+esc(w.week_start)+'</td><td>'+esc(w.week_end)+'</td><td>'+pill(w.published?'Published':'Draft',w.published?'good':'near')+'</td><td><div class="actions"><button data-draft="'+w.id+'">Inspect</button><button data-suggestions="'+w.id+'">Review Exceptions</button><button data-files="'+w.id+'">Files</button>'+(!w.published?'<button class="primary" data-publish="'+w.id+'">Publish</button>':'<button data-unpublish="'+w.id+'">Unpublish</button>')+(owner?'<button class="danger" data-delete-week="'+w.id+'">Delete week</button>':'')+'</div></td></tr>').join('')+'</tbody></table></div><div id="draft-preview"></div></details>'+adminSection('admin-goals','Weekly Goals',openState['admin-goals'])+'<form id="requirements"><div class="form-grid"><div class="field"><label for="req-week">Week</label><select id="req-week">'+adminWeeks.map(w=>'<option value="'+w.id+'">'+esc(w.week_end)+'</option>').join('')+'</select></div><div class="field"><label for="req-k">Kills</label><input type="number" id="req-k" min="0" required value="3000000"></div><div class="field"><label for="req-g">Hunt + Purchase (combined %)</label><input type="number" id="req-g" min="0" step="any" required value="100"></div></div><button '+(!adminWeeks.length?'disabled':'')+'>Save requirements</button></form></details>'+adminSection('admin-exemptions','Individual Exemptions',openState['admin-exemptions'])+'<div class="field"><label for="ex-week">Reporting week</label><select id="ex-week">'+adminWeeks.map(w=>'<option value="'+w.id+'">'+esc(w.week_end)+'</option>').join('')+'<option value="">All exemptions</option></select></div><form id="exemption"><div class="form-grid"><div class="field"><label for="ex-id">Member</label><select id="ex-id"></select></div><div class="field"><label for="ex-reason">Internal reason</label><input id="ex-reason" placeholder="Vacation, bank, etc."></div><div class="field"><label for="ex-mode">Duration</label><select id="ex-mode"><option value="week">Selected week only</option><option value="two">Selected week + next week (2 weeks)</option><option value="range">Custom date range</option><option value="ongoing">Ongoing / permanent</option></select></div><div id="ex-dates" class="form-grid"><div class="field"><label for="ex-start">From</label><input type="date" id="ex-start"></div><div class="field"><label for="ex-end">Until</label><input type="date" id="ex-end"></div></div></div><div class="actions"><label class="check"><input type="checkbox" id="ex-k">Kills</label><label class="check"><input type="checkbox" id="ex-g">Hunt + Purchase</label></div><button class="primary">Add exemption</button></form><div id="ex-list"></div><dialog id="individual-edit-dialog"><h2>Edit individual exemption</h2><p class="muted" id="individual-edit-member"></p><form id="individual-edit-form"><div class="field"><label for="individual-edit-reason">Internal reason</label><input id="individual-edit-reason"></div>'+scopeChecks('individual-edit')+'<p class="muted" id="individual-legacy-note" hidden>Legacy partial Hunt exemption is retained unless you change the Hunt + Purchase selection.</p><div class="form-grid"><div class="field"><label for="individual-edit-start">Start date</label><input type="date" id="individual-edit-start" required></div><div class="field"><label for="individual-edit-end">End date (blank = ongoing)</label><input type="date" id="individual-edit-end"></div><div class="field"><label for="individual-edit-first">First reporting week ending (optional)</label><input type="date" id="individual-edit-first"></div><div class="field"><label for="individual-edit-stop">Stop before reporting week ending (optional)</label><input type="date" id="individual-edit-stop"></div></div><p class="muted">Optional reporting-week limits preserve exact weekly boundaries. Changing start or end dates clears their corresponding limit. Existing skipped weeks are retained.</p><div class="actions"><button type="submit" class="primary">Save changes</button><button type="button" id="individual-edit-cancel">Cancel</button></div></form></dialog></details>'+adminSection('admin-permanent','Permanent Exceptions',openState['admin-permanent'])+'<div id="permanent-content"></div></details>'+(owner?adminSection('admin-logs','Import History',openState['admin-logs'])+'<div id="logs"></div></details>':'')+publicationDialog();
 bindAdminAccess(true);
 for(const id of ['guild','gift'])$(id).onchange=()=>{preview=null;$('preview').innerHTML='';};
 $('import-form').onsubmit=e=>{e.preventDefault();run(async()=>{requireUploadAccess();preview=null;const g=$('guild').files[0]||replacement?.guild,f=$('gift').files[0]||replacement?.gift;if(!g||!f)throw Error('Both source files required.');const [gr,fr]=await Promise.all([readWorkbook(g),readWorkbook(f)]);const p=parseExports(gr,fr);const dates=[g.name,f.name].map(n=>n.match(/\d{4}-\d{2}-\d{2}/)?.[0]);if(dates[0]&&dates[1]&&dates[0]!==dates[1])throw Error('File dates do not match.');if(p.end&&dates.some(d=>d&&d!==p.end))throw Error('File date differs from gift reporting end.');const end=p.end||dates[0]||replacement?.week.week_end||'';if(replacement&&end!==replacement.week.week_end)throw Error('Replacement files must match the selected week.');preview={...p,guild:g,gift:f,dates,end};$('preview').innerHTML='<div class="notice"><p>'+esc(g.name)+'<br>'+esc(f.name)+'</p><b>'+p.rosterCount+' guild members</b><p>'+p.unmatched+' missing gift rows · '+p.outside+' additional players retained separately · '+p.ignored+' anonymous/total rows excluded.</p><p class="muted">Old Kills = 0 means no recorded previous value, not necessarily a new member. Valid differences are retained; historical fallback and membership are calculated on the server.</p></div><div class="form-grid"><div class="field"><label for="p-start">Period start</label><input type="date" id="p-start" value="'+esc(p.start||replacement?.week.week_start||'')+'"></div><div class="field"><label for="p-end">Period end</label><input type="date" id="p-end" value="'+esc(end)+'" '+(end?'readonly':'')+'></div></div><div class="table-scroll"><table><thead><tr><th>Name</th><th>Guild Member</th><th class="num">Current Kills</th><th class="num">Old Kills</th><th class="num">Kills Difference</th><th class="num">Hunt</th><th class="num">Purchase</th></tr></thead><tbody>'+p.rows.map(r=>'<tr><td>'+esc(r.player_name)+'</td><td>'+(r.on_roster?'Yes':'Additional Player')+'</td><td class="num">'+compact(r.kills)+'</td><td class="num">'+num(r.reported_old_kills)+'</td><td class="num">'+num(r.bot_kills_difference)+'</td><td class="num">'+pct(r.hunt_percentage)+'</td><td class="num">'+pct(r.purchase_percentage)+'</td></tr>').join('')+'</tbody></table></div><button id="save-draft" class="primary">'+(replacement?.week.published?'Replace published week':'Save draft')+'</button>'; $('save-draft').onclick=()=>run(async()=>{requireUploadAccess();if(!preview)throw Error('No preview');const start=$('p-start').value,end=$('p-end').value;if(!start||!end)throw Error('Choose both dates.');if(replacement&&end!==replacement.week.week_end)throw Error('Selected week does not match.');if(!replacement&&adminWeeks.some(w=>w.week_end===end))throw Error('This week exists. Use Data Management → Files → Replace.');if(replacement&&!confirm(replacement.week.published?'Replace published data immediately and recalculate later weeks?':'Replace the existing draft and recalculate results?'))return;const savedWeek=await rpc('dbz_import_v11',{p_start:start,p_end:end,p_guild:preview.guild.name,p_gift:preview.gift.name,p_guild_b64:await toBase64(preview.guild),p_gift_b64:await toBase64(preview.gift),p_rows:preview.rows,p_expected_id:replacement?.week.id??null,p_expected_revision:replacement?.week.updated_at??null});const message=replacement?.week.published?'Published week replaced; affected history recalculated.':'Draft saved. Inspect the results before publishing.';preview=null;replacement=null;await loadPublic();await renderAdmin();await showSuggestions(savedWeek);$('draft-preview').scrollIntoView({behavior:'smooth'});notify(message);});});};
 {
 const members=await table('members','select=igg_id,name&order=name');$('ex-id').innerHTML=members.map(m=>'<option value="'+esc(m.igg_id)+'">'+esc(m.name)+' · '+esc(m.igg_id)+'</option>').join('');
 const ex=await table('exemptions','select=*&order=start_date.desc');const skips=await table('exemption_week_skips','select=exemption_id,week_end');
 if(exWeekSelection===null||!adminWeeks.some(w=>String(w.id)===exWeekSelection)&&exWeekSelection!=='')exWeekSelection=String(adminWeeks[0]?.id??'');
 $('ex-week').value=exWeekSelection;if(!exWeekSelection)$('ex-mode').value='ongoing';
 const exWeek=()=>adminWeeks.find(w=>String(w.id)===$('ex-week').value);
 const applies=(x,w)=>x.start_date<=w.week_end&&(!x.end_date||x.end_date>=w.week_start)&&(!x.from_week_end||x.from_week_end<=w.week_end)&&(!x.stop_before_week_end||x.stop_before_week_end>w.week_end);
 function drawExemptions(){const w=exWeek(),filtered=w?ex.filter(x=>applies(x,w)):ex;const skipped=x=>w&&skips.some(z=>z.exemption_id===x.id&&z.week_end===w.week_end);$('ex-list').innerHTML='<div class="table-scroll"><table><thead><tr><th>Member</th><th>Duration</th><th>Exempt</th><th>Reason</th><th>State</th><th>Actions</th></tr></thead><tbody>'+filtered.map(x=>'<tr><td>'+esc(members.find(m=>m.igg_id===x.igg_id)?.name||x.igg_id)+'</td><td>'+esc(x.from_week_end?'From week ending '+x.from_week_end:x.start_date)+' – '+esc(x.stop_before_week_end?'Before '+x.stop_before_week_end:x.end_date||'Ongoing')+'</td><td>'+[x.exempt_kills?'Kills':'',x.exempt_hunt&&x.exempt_purchase?'Hunt + Purchase':x.exempt_hunt||x.exempt_purchase?'Legacy partial (review)':''].filter(Boolean).join(', ')+'</td><td>'+esc(x.reason||'')+'</td><td>'+pill(skipped(x)?'Skipped this week':w?'Active this week':x.stop_before_week_end?'Ends before '+x.stop_before_week_end:x.end_date?'Date range':'Ongoing',skipped(x)?'unknown':'exempt')+'</td><td><div class="actions">'+(w?(skipped(x)?'<button data-restore-ex="'+x.id+':'+w.week_end+'">Restore this week</button>':'<button data-skip-ex="'+x.id+':'+w.week_end+'">Skip this week</button>')+'<button class="danger" data-end-ex="'+x.id+':'+w.week_end+'">End from this week</button>':'')+'<button type="button" data-edit-individual="'+esc(x.id)+'">Edit</button><button type="button" class="danger" data-remove-individual="'+esc(x.id)+'">Remove</button></div></td></tr>').join('')+'</tbody></table></div>'+(filtered.length?'':'<p class="muted">No exemptions for this selection.</p>');}
 let editingIndividual=null,legacyHuntChanged=false;
 $('ex-list').onclick=e=>{
  const b=e.target.closest('button[data-edit-individual],button[data-remove-individual]');if(!b||!canManageUploads())return;
  const x=ex.find(item=>String(item.id)===(b.dataset.editIndividual||b.dataset.removeIndividual));if(!x)return;
  if(b.dataset.removeIndividual){
   if(!confirmDiscardChanges()||!confirm('Remove this individual exemption entirely? All affected historical weeks and failure rates will be recalculated.'))return;
   run(async()=>{requireUploadAccess();const result=await table('exemptions','id=eq.'+encodeURIComponent(x.id),{method:'DELETE',prefer:'return=representation'});if(!Array.isArray(result)||result.length!==1)throw Error('Exemption no longer available. Refresh and try again.');await loadPublic();await renderAdmin();notify('Individual exemption removed. Affected statistics recalculated.');});return;
  }
  editingIndividual=x;legacyHuntChanged=false;
  $('individual-edit-member').textContent=members.find(m=>m.igg_id===x.igg_id)?.name||x.igg_id;
  $('individual-edit-reason').value=x.reason||'';
  $('individual-edit-k').checked=Boolean(x.exempt_kills);$('individual-edit-g').checked=Boolean(x.exempt_hunt&&x.exempt_purchase);
  $('individual-legacy-note').hidden=Boolean(x.exempt_hunt)===Boolean(x.exempt_purchase);
  $('individual-edit-start').value=x.start_date;$('individual-edit-end').value=x.end_date||'';$('individual-edit-first').value=x.from_week_end||'';$('individual-edit-stop').value=x.stop_before_week_end||'';
  $('individual-edit-dialog').showModal();
 };
 $('individual-edit-start').onchange=()=>{$('individual-edit-first').value='';};
 $('individual-edit-end').onchange=()=>{$('individual-edit-stop').value='';};
 $('individual-edit-g').onchange=()=>{legacyHuntChanged=true;};
 $('individual-edit-cancel').onclick=()=>{if(dirtyAdminForms.has('individual-edit-form')&&!confirm('Discard changes to this exemption?'))return;$('individual-edit-dialog').close();editingIndividual=null;clearDirtyForm('individual-edit-form');};
 $('individual-edit-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  if(!canManageUploads()||!editingIndividual)throw Error('Upload access locked.');
  const dates=validateIndividualDates($('individual-edit-start').value,$('individual-edit-end').value,$('individual-edit-first').value,$('individual-edit-stop').value);
  const old=editingIndividual,exempt_kills=$('individual-edit-k').checked,g=$('individual-edit-g').checked;
  const partial=Boolean(old.exempt_hunt)!==Boolean(old.exempt_purchase)&&!legacyHuntChanged;
  const exempt_hunt=partial?old.exempt_hunt:g,exempt_purchase=partial?old.exempt_purchase:g;
  if(!exempt_kills&&!exempt_hunt&&!exempt_purchase)throw Error('Select at least one exemption.');
  if(!confirm('Save changes to this individual exemption? Affected historical results may change.'))return;
  const changed=await table('exemptions','id=eq.'+encodeURIComponent(old.id),{method:'PATCH',prefer:'return=representation',body:{...dates,reason:$('individual-edit-reason').value,exempt_kills,exempt_hunt,exempt_purchase}});
  if(!Array.isArray(changed)||changed.length!==1)throw Error('Exemption no longer available. Refresh and try again.');
  $('individual-edit-dialog').close();editingIndividual=null;await loadPublic();await renderAdmin();notify('Individual exemption updated. Affected statistics recalculated.');
 });};
 function drawExForm(){const w=exWeek(),mode=$('ex-mode').value,custom=mode==='range'||(mode==='ongoing'&&!w);$('ex-dates').hidden=!custom;$('ex-start').required=custom;$('ex-end').required=mode==='range';$('ex-end').disabled=mode!=='range';if(w&&!$('ex-start').value)$('ex-start').value=w.week_start;}
 $('ex-week').onchange=()=>{exWeekSelection=$('ex-week').value;$('ex-start').value=exWeek()?.week_start||'';drawExemptions();drawExForm();};$('ex-mode').onchange=drawExForm;drawExemptions();drawExForm();
 $('exemption').onsubmit=e=>{e.preventDefault();run(async()=>{requireUploadAccess();if(!$('ex-id').value||!['ex-k','ex-g'].some(k=>$(k).checked))throw Error('Select member and at least one exemption.');const w=exWeek(),mode=$('ex-mode').value;if((mode==='week'||mode==='two')&&!w)throw Error('Select a reporting week first.');let start,end=null,from=null,stop=null;if(w&&mode!=='range'){start=w.week_start;from=w.week_end;if(mode==='week'||mode==='two'){const d=new Date(w.week_end+'T00:00:00Z');if(mode==='two')d.setUTCDate(d.getUTCDate()+7);end=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+1);stop=d.toISOString().slice(0,10);}}else{start=$('ex-start').value;if(mode==='range')end=$('ex-end').value;if(!start||(mode==='range'&&(!end||end<start)))throw Error('Choose a valid date range.');}
 await table('exemptions','',{method:'POST',body:{igg_id:$('ex-id').value,start_date:start,end_date:end,from_week_end:from,stop_before_week_end:stop,reason:$('ex-reason').value,exempt_kills:$('ex-k').checked,exempt_hunt:$('ex-g').checked,exempt_purchase:$('ex-g').checked}});await loadPublic();notify('Exemption saved. Published results reflect it immediately.');await renderAdmin();});};
 const loadReq=async()=>{if(!$('req-week').value)return;const [r]=await table('requirements','week_id=eq.'+$('req-week').value+'&select=*');if(r){$('req-k').value=r.min_kills;$('req-g').value=r.min_gift_pct;}};
 $('req-week').onchange=()=>run(async()=>{clearDirtyForm('requirements');await loadReq();});await loadReq();$('requirements').onsubmit=e=>{e.preventDefault();run(async()=>{requireUploadAccess();if(!confirm('Save goals for this week? Published results will change immediately.'))return;const updated=await table('requirements','week_id=eq.'+$('req-week').value,{method:'PATCH',prefer:'return=representation',body:{min_kills:Number($('req-k').value),min_gift_pct:Number($('req-g').value)}});if(!Array.isArray(updated)||updated.length!==1)throw Error('Requirements not saved. Check upload access and refresh.');clearDirtyForm('requirements');await loadPublic();notify('Requirements updated.');});};
 }
 await renderExceptions();
 if(owner){const logs=await table('import_logs','select=imported_at,guild_file,gift_file,status,imported_members,uploaded_by&order=imported_at.desc&limit=50');$('logs').innerHTML='<div class="table-scroll"><table><thead><tr><th>Date</th><th>Action</th><th>Members</th><th>File</th>'+(owner?'<th>User ID</th>':'')+'</tr></thead><tbody>'+logs.map(l=>'<tr><td>'+esc(l.imported_at?.slice(0,16))+'</td><td>'+esc(l.status)+'</td><td>'+num(l.imported_members)+'</td><td>'+esc(l.guild_file||'—')+'</td>'+(owner?'<td>'+esc(l.uploaded_by||'—')+'</td>':'')+'</tr>').join('')+'</tbody></table></div>';}
}
let busy=false;async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){notify(e.message,true)}finally{busy=false}}
document.addEventListener('click',e=>{const b=e.target.closest('button,th');if(!b)return;if(b.dataset.rememberPlayer){if(changeRememberedPlayer(b.dataset.rememberPlayer)&&page==='members')void renderRememberedPlayer();return;}if(b.dataset.exportTable)run(()=>exportVisibleTable(b.dataset.exportTable));if(b.dataset.player)run(()=>profile(b.dataset.player));if(b.dataset.memberMode)setMemberMode(b.dataset.memberMode);if(b.dataset.uiSort!==undefined)sortTableHeader(b);if(b.dataset.sort&&page==='members'&&b.closest('#member-table')){const key=b.dataset.sort;sort={key,asc:sort.key===key?!sort.asc:true};if(hasDashboardAccess()){$('member-sort').value=key;$('member-sort-direction').textContent=sort.asc?'↑ Ascending':'↓ Descending';}updateMembers();}
 if(b.dataset.draft)run(async()=>{openAdminSection('admin-data');const r=await adminPreviewRows(Number(b.dataset.draft));$('draft-preview').innerHTML='<h3>Week preview · '+r.length+' members</h3>'+memberTable(r);});
 if(b.dataset.removePreset&&isOwnerSession()&&confirm('Remove this permanent account from future suggestions? Existing weekly choices will remain unchanged.'))run(async()=>{await table('permanent_accounts','igg_id=eq.'+b.dataset.removePreset,{method:'DELETE'});await renderExceptions();notify('Permanent account removed from future suggestions.');});
 if(b.dataset.suggestions)run(()=>showSuggestions(b.dataset.suggestions));
 if(b.dataset.refreshSuggestions)run(async()=>{await rpc('dbz_refresh_exception_suggestions_v13',{p_id:Number(b.dataset.refreshSuggestions)});cache.clear();await showSuggestions(b.dataset.refreshSuggestions);notify('New suggestions added. Previously disabled choices are unchanged.');});
 if(b.dataset.saveWeeklyScope)run(async()=>{if(!isOwnerSession())throw Error('Owner access required.');const [id,igg]=b.dataset.saveWeeklyScope.split(':'),w=selectedWeek(id),scope=b.closest('tr').querySelector('select').value;if(!['kills','gift','both'].includes(scope))throw Error('Select a scope.');if(w.published&&!confirm('Change the scope for this published week? Failure totals will be recalculated.'))return;const changed=await table('weekly_account_exceptions','week_id=eq.'+encodeURIComponent(id)+'&igg_id=eq.'+encodeURIComponent(igg),{method:'PATCH',prefer:'return=representation',body:{exempt_kills:scope!=='gift',exempt_gift:scope!=='kills'}});if(!Array.isArray(changed)||changed.length!==1)throw Error('Weekly exception no longer available.');await loadPublic();await showSuggestions(id);notify('Weekly scope updated. Other weeks unchanged.');});
 if(b.dataset.toggleSuggestion)run(async()=>{const [id,igg,enabled]=b.dataset.toggleSuggestion.split(':');const w=selectedWeek(id);if(w.published&&!confirm('Change the exception for this published week? Failure totals will be recalculated.'))return;await table('weekly_account_exceptions','week_id=eq.'+id+'&igg_id=eq.'+igg,{method:'PATCH',body:{enabled:enabled==='true'}});await loadPublic();await showSuggestions(id);notify('Weekly exception updated. Other weeks unchanged.');});
 if(b.dataset.files)run(()=>showFiles(b.dataset.files));
 if(b.dataset.replace)run(()=>startReplace(b.dataset.replace));
 if(b.dataset.download)run(async()=>{requireUploadAccess();const [id,kind]=b.dataset.download.split(':');const f=await fileFor(id,kind);if(!f)throw Error('File missing.');const u=window.URL.createObjectURL(f);const a=document.createElement('a');a.href=u;a.download=f.name;a.click();setTimeout(()=>window.URL.revokeObjectURL(u),1000);});
 if(b.dataset.removeFile&&confirmDiscardChanges()&&confirm('Delete this original file? The whole week will be unpublished and its derived statistics removed until both files are restored. Later weeks will be recalculated.'))run(async()=>{const [id,kind]=b.dataset.removeFile.split(':');const w=selectedWeek(id);await rpc('dbz_remove_file_v11',{p_id:w.id,p_kind:kind,p_expected_revision:w.updated_at});await loadPublic();await renderAdmin();notify('File deleted. Week is incomplete and hidden.');});
 if(b.dataset.deleteWeek&&confirmDiscardChanges()&&confirm('Permanently delete both source files and all weekly statistics? Affected later weeks are recalculated.'))run(async()=>{const w=selectedWeek(b.dataset.deleteWeek);await rpc('dbz_delete_week_v11',{p_id:w.id,p_expected_revision:w.updated_at});await loadPublic();await renderAdmin();notify('Week deleted. History recalculated.');});
 if(b.dataset.publish)run(()=>showPublicationSummary(b.dataset.publish));
 if(b.dataset.unpublish&&confirmDiscardChanges()&&confirm('Hide this week from visitors? Later weeks will be recalculated.'))run(async()=>{requireUploadAccess();const w=selectedWeek(b.dataset.unpublish);await rpc('dbz_set_published_v11',{p_id:w.id,p_publish:false,p_expected_revision:w.updated_at});await loadPublic();await renderAdmin();notify('Week unpublished; history recalculated.');});
 if(b.dataset.skipEx&&confirmDiscardChanges()&&confirm('Skip this exemption for this reporting week only? Other weeks will still use it.'))run(async()=>{requireUploadAccess();const [id,date]=b.dataset.skipEx.split(':');await table('exemption_week_skips','',{method:'POST',body:{exemption_id:Number(id),week_end:date}});await loadPublic();await renderAdmin();notify('Exemption skipped for this week.');});
 if(b.dataset.restoreEx&&confirmDiscardChanges())run(async()=>{requireUploadAccess();const [id,date]=b.dataset.restoreEx.split(':');const changed=await table('exemption_week_skips','exemption_id=eq.'+id+'&week_end=eq.'+date,{method:'DELETE',prefer:'return=representation'});if(!Array.isArray(changed)||changed.length!==1)throw Error('Exemption not restored. Check upload access and refresh.');await loadPublic();await renderAdmin();notify('Exemption restored for this week.');});
 if(b.dataset.endEx&&confirmDiscardChanges()&&confirm('End this exemption from the selected week onward? Earlier weeks will remain unchanged.'))run(async()=>{requireUploadAccess();const [id,date]=b.dataset.endEx.split(':');const changed=await table('exemptions','id=eq.'+id,{method:'PATCH',prefer:'return=representation',body:{stop_before_week_end:date}});if(!Array.isArray(changed)||changed.length!==1)throw Error('Exemption not changed. Check upload access and refresh.');await loadPublic();await renderAdmin();notify('Exemption ended. Earlier weeks retained.');});
});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('th[data-ui-sort],th[data-sort][tabindex]')){e.preventDefault();e.target.click();}});
$('account-signout').onclick=()=>run(signOutSession);$('open-profile-page').onclick=openProfileWithSession;$('close-profile').onclick=()=>$('profile').close();$('week').onchange=()=>run(async()=>{const value=$('week').value;if(page==='members'&&value==='all'){allTimeSelected=true;await render();return;}if(page==='kills'&&value==='kills-all'){killsAllTime=true;await render();return;}if(page==='overview'&&value==='overview-all'&&hasDashboardAccess()){overviewAllTime=true;await render();return;}if(!value)return;allTimeSelected=false;rankingsAllTime=false;killsAllTime=false;overviewAllTime=false;current=Number(value);resetRateComparisons();rows=await getRows(current);await render();});
$('refresh').onclick=()=>run(async()=>{if(!canManageUploads()||!confirmDiscardChanges())return;notify('');await loadPublic();await render();});
const THEME_KEY='dbz-theme-v140';
let themePreference=null;
function setTheme(t,persist=false){document.documentElement.dataset.theme=t;const light=t==='dark';$('theme-icon').textContent=light?'☀︎':'☾';$('theme-label').textContent=light?'Light':'Dark';const label=light?'Switch to light mode':'Switch to dark mode';$('theme').setAttribute('aria-label',label);$('theme').title=label;if(persist){themePreference=t;try{localStorage.setItem(THEME_KEY,t)}catch{}}}
function initTheme(){let media;try{media=window.matchMedia('(prefers-color-scheme: dark)');const stored=localStorage.getItem(THEME_KEY);if(['dark','light'].includes(stored))themePreference=stored;}catch{}setTheme(themePreference||(media?.matches?'dark':'light'));const onChange=e=>{if(!themePreference)setTheme(e.matches?'dark':'light');};if(media?.addEventListener)media.addEventListener('change',onChange);else media?.addListener?.(onChange);$('theme').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark',true);}
initTheme();
let restoringAdminHash=false;
function onHashChange(){if(restoringAdminHash){restoringAdminHash=false;return;}if(page==='admin'&&location.hash!=='#admin'&&hasUnsavedChanges()){if(!confirmDiscardChanges()){try{window.history.replaceState(null,'','#admin');}catch{restoringAdminHash=true;location.hash='#admin';}return;}dirtyAdminForms.clear();preview=null;replacement=null;}run(render);}
function canAutoRefresh(){return !document.hidden&&!busy&&page!=='admin'&&page!=='signin'&&!hasUnsavedChanges()&&!document.querySelector?.('dialog[open]')&&Date.now()-lastPublicRefresh>=300000;}
async function autoRefreshOnReturn(){const hash=location.hash,ids=['search','status-filter','member-sort','report-search','report-filter','failure-search','reliability-filter','directory-search','all-time-kill-search'];const filters=ids.flatMap(id=>$(id)?[[id,$(id).value]]:[]);const oldSort={...sort},oldTableSort=new Map(renderedSort),goalStates=['kills','hunts'].map(g=>[g,$('failure-'+g)?.getAttribute?.('aria-pressed')]),wasLatest=current===weeks[0]?.id;await loadPublic();if(wasLatest&&weeks[0]?.id!=null&&current!==weeks[0].id){current=weeks[0].id;rows=await getRows(current);}if(location.hash!==hash)return;for(const [k,v] of oldTableSort)renderedSort.set(k,v);await render();if(location.hash!==hash)return;for(const [id,value] of filters){const el=$(id);if(!el)continue;el.value=value;if(id==='member-sort'){sort=oldSort;if($('member-sort-direction'))$('member-sort-direction').textContent=sort.asc?'↑ Ascending':'↓ Descending';updateMembers();}else if(el.oninput)el.oninput();else if(el.onchange)el.onchange();}if(page==='failures')for(const [g,state] of goalStates){const el=$('failure-'+g);if(state!=null&&el?.getAttribute('aria-pressed')!==state)el.click();}}
window.addEventListener('hashchange',onHashChange);
window.addEventListener('beforeunload',e=>{if(hasUnsavedChanges()){e.preventDefault();e.returnValue='';}});
document.addEventListener('input',markAdminDirty);document.addEventListener('change',markAdminDirty);
window.addEventListener('storage',e=>{if(e.key===LOGOUT_KEY)checkBrowserSession();if(e.key===REMEMBER_PLAYER_KEY||e.key===null){rememberedPlayer=readRememberedPlayer();syncRememberButtons();if(page==='members')void renderRememberedPlayer();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkBrowserSession();if(canAutoRefresh())run(autoRefreshOnReturn);}});
run(async()=>{await restoreSession();try{await loadPublic()}catch(e){notify('Database connection: '+e.message,true)}await render()});
