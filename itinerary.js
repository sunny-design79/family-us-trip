'use strict';
const reservationChoices=[['불필요','불필요'],['필요','필요'],['권장','권장'],['확정','확정'],['현장 구매','현장 구매'],['확인 필요','확인 필요']];
const scheduleFields=['time_local','time_end','parking','reservation','day_theme'];
const fmtTime=v=>v?.slice(0,5)||'';
const formatTime=x=>[fmtTime(x.time_local),fmtTime(x.time_end)].filter(Boolean).join('~')||'미정';
const isoDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const fmtDate=d=>new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const daysDiff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
let scheduleFilter='all';
// The native file input is a persistent element, outside #content. A 5-second
// online refresh cannot detach it while Android's file chooser is open.
let scheduleImportSource=null,scheduleImportBusy=false,scheduleImportGeneration=0;
function resetScheduleImport(){
 scheduleImportGeneration++;scheduleImportSource=null;
 $('scheduleImportFile').value='';$('scheduleImportText').value='';
 $('importSelectionStatus').textContent='아직 파일이 선택되지 않았습니다.';
 $('importResult').textContent='';$('importRegister').disabled=true;
}
function hideScheduleImport(force=false){
 if(scheduleImportBusy&&!force)return;
 $('scheduleImportPanel').hidden=true;resetScheduleImport();
}
function showScheduleImport(){
 if(!parent()||offline)return;
 if($('scheduleImportPanel').hidden){resetScheduleImport();$('scheduleImportPanel').hidden=false;}
 $('scheduleImportPanel').scrollIntoView?.({block:'start',behavior:'smooth'});
}
function readScheduleText(file){
 if(!file)throw Error('선택된 파일이 없습니다.');
 if(file.size>2000000)throw Error('2MB 이하 JSON 파일을 선택하세요.');
 if(typeof file.text==='function')return file.text();
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(Error('파일을 읽을 수 없습니다.'));
  reader.onabort=()=>reject(Error('파일 읽기가 취소되었습니다.'));
  reader.readAsText(file,'UTF-8');
 });
}
async function previewScheduleImport(source,name){
 const g=++scheduleImportGeneration;
 scheduleImportSource=null;$('importRegister').disabled=true;
 $('importResult').textContent='';$('importSelectionStatus').textContent='파일 확인 중…';
 try{
  const raw=await readScheduleText(source);
  const rows=normalizeSchedule(JSON.parse(raw.replace(/^\uFEFF/,'')));
  if(!rows.length)throw Error('가져올 일정이 없습니다.');
  const plan=planScheduleImport(rows);
  if(g!==scheduleImportGeneration)return;
  scheduleImportSource={size:source.size,text:async()=>raw};
  // v2.2: show what registration will do before anything is written.
  $('importSelectionStatus').textContent=name+' · '+rows.length+'개 확인 완료. 새로 추가 '+plan.next.length+'개 / 기존 일정 갱신 '+plan.matched.length+'개'+(plan.changed?' (그중 '+plan.changed+'개는 시간·주차·예약·DAY 제목이 파일 값으로 바뀝니다. 최근에 직접 고친 일정이 있다면 먼저 일정 내보내기로 백업하세요.)':' (바뀌는 기존 값 없음)')+'. 아래 일정 등록을 눌러주세요.';
  $('importRegister').disabled=false;
 }catch(e){
  if(g!==scheduleImportGeneration)return;
  $('importSelectionStatus').textContent='파일 확인 실패: '+e.message;
 }
}
function initScheduleImport(){
 $('importClose').onclick=()=>hideScheduleImport();
 $('scheduleImportFile').onchange=()=>{
  $('scheduleImportText').value='';
  const f=$('scheduleImportFile').files?.[0];
  if(!f){resetScheduleImport();return}
  return previewScheduleImport(f,f.name||'선택한 파일');
 };
 $('scheduleImportText').oninput=()=>{
  scheduleImportGeneration++;scheduleImportSource=null;
  $('scheduleImportFile').value='';$('importRegister').disabled=true;
  $('importSelectionStatus').textContent='내용 확인 버튼을 눌러주세요.';
  $('importResult').textContent='';
 };
 $('importCheckText').onclick=()=>{
  const raw=$('scheduleImportText').value;
  return previewScheduleImport({size:new Blob([raw]).size,text:async()=>raw},'붙여넣은 JSON');
 };
 $('importRegister').onclick=async()=>{
  if(scheduleImportBusy||!scheduleImportSource)return;
  scheduleImportBusy=true;
  const controls=['importRegister','importClose','scheduleImportFile','scheduleImportText','importCheckText'];
  controls.forEach(id=>$(id).disabled=true);
  $('importResult').textContent='등록 중… 인터넷 연결을 유지해주세요.';
  try{
   const result=await importSchedule(scheduleImportSource,{confirmed:true});
   if(result?.ok){
    scheduleImportSource=null;
    $('scheduleImportFile').value='';$('scheduleImportText').value='';
    $('importSelectionStatus').textContent='등록 완료. 아래 일별 일정표를 확인하세요.';
   }
   $('importResult').textContent=result?.message||'등록 결과를 확인할 수 없습니다. 다시 동기화하세요.';
  }catch(e){$('importResult').textContent='등록 실패: '+e.message}
  finally{
   scheduleImportBusy=false;
   controls.forEach(id=>$(id).disabled=false);
   $('importRegister').disabled=!scheduleImportSource;
  }
 };
}
function renderSchedule(root){
 const rows=items.filter(x=>x.kind==='schedule');
 const dates=[...new Set(rows.map(x=>x.day).filter(isoDay))].sort();
 const tripStart=items.find(x=>x.kind==='trip'&&isoDay(x.day))?.day;
 const start=tripStart&&(!dates.length||tripStart<=dates[0])?tripStart:dates[0];
 // v2.2: list every day from DAY 1 to the last day, so empty days can be selected and filled.
 const allDates=[];if(start&&dates.length){for(let t=Date.parse(start+'T00:00:00Z'),end=Date.parse(dates.at(-1)+'T00:00:00Z');t<=end&&allDates.length<62;t+=86400000)allDates.push(new Date(t).toISOString().slice(0,10))}for(const d of dates)if(!allDates.includes(d))allDates.push(d);allDates.sort();
 const bar=el('div',undefined,'bar');
 bar.append(el('h2','DAY별 여행 일정'));
 if(parent()&&!offline)bar.append(btn('+ 일정 추가',()=>edit('schedule',null,scheduleFilter==='all'?start:scheduleFilter)));
 root.append(bar,el('p','현지 시각 · 일정 행의 수정 버튼으로 시간, 일정, 주차정보, 예약 여부를 변경할 수 있습니다.','muted'));
 // v2.3: parking info is required for every schedule row; show how many are still missing.
 const noParking=rows.filter(x=>!x.parking&&x.state!=='cancelled').length;
 if(noParking)root.append(el('p','🅿 주차정보 미입력 일정 '+noParking+'개 · 주황색 칸을 눌러 입력하세요.','warn parking-warn'));
 if(parent()&&!offline){
  const actions=el('div',undefined,'actions');
  actions.append(btn('일정 파일 불러오기',showScheduleImport,'secondary'),btn('일정 내보내기',()=>exportSchedule(rows),'secondary'));root.append(actions);
 }
 if(!rows.length){root.append(el('p','등록된 일정이 없습니다. 일정 파일을 불러오거나 추가하세요.','muted'));return}
 if(scheduleFilter!=='all'&&!allDates.includes(scheduleFilter))scheduleFilter='all';
 const picker=el('select');picker.setAttribute('aria-label','일자 선택');const all=el('option','전체 일정');all.value='all';picker.append(all);
 for(const d of allDates){const o=el('option','DAY '+(daysDiff(d,start)+1)+' · '+fmtDate(d));o.value=d;picker.append(o)}
 picker.value=scheduleFilter;picker.onchange=()=>{scheduleFilter=picker.value;render()};root.append(picker);
 for(const d of allDates.filter(d=>scheduleFilter==='all'||d===scheduleFilter)){
  const dayRows=rows.filter(x=>x.day===d).sort((a,b)=>(a.time_local||'99').localeCompare(b.time_local||'99'));
  if(!dayRows.length){const section=el('section',undefined,'day-section empty-day');section.dataset.date=d;const header=el('div',undefined,'day-heading');header.append(el('small','DAY '+(daysDiff(d,start)+1)+' · '+fmtDate(d)),el('h3','등록된 일정 없음'));section.append(header);if(parent()&&!offline)section.append(btn('+ 이 날짜 일정 추가',()=>edit('schedule',null,d),'secondary day-add'));root.append(section);continue}
  // v2.2: the most recently edited DAY title wins (previously an edit on a later row could stay hidden).
  const theme=[...dayRows].filter(x=>x.day_theme).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')))[0]?.day_theme||[...new Set(dayRows.map(x=>x.city).filter(Boolean))].slice(0,3).join(' · ');
  const section=el('section',undefined,'day-section');section.dataset.date=d;
  const header=el('div',undefined,'day-heading');header.append(el('small','DAY '+(daysDiff(d,start)+1)+' · '+fmtDate(d)),el('h3',theme||'일별 일정'));section.append(header);
  const wrap=el('div',undefined,'table-wrap'),table=el('table',undefined,'schedule-table');table.setAttribute('role','table');
  table.setAttribute('aria-label','DAY '+(daysDiff(d,start)+1)+' 일정');
  const head=el('thead'),hr=el('tr');
  hr.setAttribute('role','row');for(const t of ['시간','일정','주차정보','예약필요여부']){const th=el('th',t);th.scope='col';th.setAttribute('role','columnheader');hr.append(th)}head.append(hr);table.append(head);
  const tbody=el('tbody');
  for(const x of dayRows){
   const tr=el('tr');tr.setAttribute('role','row');const time=el('td',formatTime(x),'schedule-time');const title=el('td',undefined,'schedule-name');
   title.append(el('strong',x.title));
   if(x.details){const details=el('details',undefined,'schedule-details');details.append(el('summary','세부내용'),el('p',x.details));title.append(details)}
   if(x.address)title.append(link('지도','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(x.address)));
   if(parent()&&!offline)title.append(btn('수정',()=>edit('schedule',x),'small-edit'));
   // v2.3: on phones each row becomes a card (CSS); parking is shown as its own line and flagged when missing.
   const parking=el('td',undefined,'schedule-parking'+(x.parking?'':' missing'));parking.append(el('span','🅿 주차','cell-label'),el('span',x.parking||'주차정보 미입력'));
   if(!x.parking&&parent()&&!offline){parking.onclick=()=>edit('schedule',x);parking.title='눌러서 주차정보 입력'}
   const reservation=el('td',undefined,'schedule-res');reservation.append(el('span',x.reservation||'미입력','reservation '+(x.reservation==='필요'?'required':x.reservation==='확정'?'confirmed':'')));
   if(x.state==='cancelled')tr.classList.add('cancelled');
   for(const td of [time,title,parking,reservation])td.setAttribute('role','cell');
   tr.append(time,title,parking,reservation);tbody.append(tr)
  }
  table.append(tbody);wrap.append(table);section.append(wrap);
  if(parent()&&!offline)section.append(btn('+ 이 날짜 일정 추가',()=>edit('schedule',null,d),'secondary day-add'));
  root.append(section)
 }
 if(scheduleFilter==='all'&&rows.some(x=>!isoDay(x.day))){root.append(el('h3','날짜 미정'));rows.filter(x=>!isoDay(x.day)).forEach(x=>root.append(card(x)))}
}
function readTime(v){if(v===null||v===undefined||v==='')return null;if(typeof v!=='string'||!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v))throw Error('시간 형식이 올바르지 않습니다');return v.length===5?v+':00':v}
function normalizeSchedule(data){
 let list=data?.items;
 // v2.2: a full backup file from this app can also restore its schedule rows.
 if(data?.format==='family-us-trip-backup-v1'&&Array.isArray(list))list=list.filter(x=>x?.kind==='schedule');
 else if(data?.format!=='family-us-trip-itinerary-v2'||!Array.isArray(list))throw Error('지원하는 일정 JSON 형식이 아닙니다.');
 if(list.length>1000)throw Error('일정은 한 번에 1000개까지 등록할 수 있습니다.');
 const ids=new Set,keys=new Set;
 return list.map(x=>{
  if(!x||x.kind!=='schedule'||!isoDay(x.day)||typeof x.title!=='string'||!x.title.trim()||x.title.length>200)throw Error('일정 제목 또는 날짜 형식 오류');
  const id=x.id;if(typeof id!=='string'||!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)||ids.has(id))throw Error('일정 ID 오류 또는 중복');
  const key=x.day+'|'+x.title.trim();if(keys.has(key))throw Error('동일 날짜/제목 중복');ids.add(id);keys.add(key);
  const str=(k,max)=>{if(x[k]==null)return null;if(typeof x[k]!=='string'||x[k].length>max)throw Error(k+' 값 오류');return x[k]};
  const row={id,kind:'schedule',day:x.day,title:x.title.trim(),time_local:readTime(x.time_local),time_end:readTime(x.time_end),day_theme:str('day_theme',500),parking:str('parking',1000),reservation:str('reservation',100),city:str('city',300),address:str('address',1000),details:str('details',10000),state:Object.hasOwn(states,x.state)?x.state:'planned',private:x.private===true};
  if(row.time_end&&(!row.time_local||row.time_end<row.time_local))throw Error('종료시간이 시작시간보다 빠릅니다: '+row.title);
  if(row.reservation&&!reservationChoices.some(([v])=>v===row.reservation))throw Error('예약 여부 값 오류');
  return row;
 })
}
function exportSchedule(rows){
 if(!confirm('일정과 주소가 포함된 비공개 JSON을 저장합니다. 공개 저장소에 올리지 마세요.'))return;
 const data={format:'family-us-trip-itinerary-v2',items:rows.map(({id,kind,day,title,time_local,time_end,day_theme,parking,reservation,city,address,details,state,private:priv})=>({id,kind,day,title,time_local,time_end,day_theme,parking,reservation,city,address,details,state,private:priv}))};
 const a=el('a');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download='private-itinerary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function planScheduleImport(incoming){
 const next=[],matched=[];let changed=0;
 for(const row of incoming){
  const hit=items.find(x=>x.id===row.id)||items.find(x=>x.kind==='schedule'&&x.day===row.day&&x.title===row.title);
  if(hit&&hit.kind!=='schedule')throw Error('다른 종류의 항목과 ID 충돌');
  if(hit){
   const patch=Object.fromEntries(scheduleFields.map(k=>[k,row[k]]));
   // Exact ID is stable across edits and exports. An existing item's title/date may be edited independently.
   if(hit.id===row.id){patch.day=row.day;patch.title=row.title}
   if(!hit.details&&row.details)patch.details=row.details;
   if(!hit.address&&row.address)patch.address=row.address;
   if(!hit.city&&row.city)patch.city=row.city;
   if(Object.entries(patch).some(([k,v])=>(hit[k]??null)!==(v??null)))changed++;
   matched.push([hit,patch]);
  }else next.push(row)
 }
 return {next,matched,changed};
}
async function importSchedule(file,options={}){
 if(!parent()||offline)return {ok:false,message:'부모 계정으로 온라인 로그인해야 등록할 수 있습니다.'};
 if(writing)return {ok:false,message:'다른 저장 작업 중입니다. 잠시 후 다시 등록해주세요.'};
 let added=0,updated=0;
 try{
  const incoming=normalizeSchedule(JSON.parse((await readScheduleText(file)).replace(/^\uFEFF/,'')));
  if(!incoming.length)throw Error('가져올 일정이 없습니다.');
  if(!options.confirmed&&!confirm(incoming.length+'개 일정을 불러옵니다. 기존 동일 ID/일자·제목 항목은 시간, 주차, 예약, 테마를 갱신하고 기존 메모 및 상태는 유지합니다. 다른 일정은 삭제하지 않습니다. 계속할까요?'))return {ok:false,message:'등록 취소'};
  writing=true;message('일정 반영 중…');
  const {next,matched}=planScheduleImport(incoming);
  if(demo){for(const [hit,patch] of matched){Object.assign(hit,patch);updated++}items.push(...next.map(x=>({...x,version:1})));added=next.length;persistLocal();}
  else{
   // Insert first in one atomic request; existing rows use optimistic concurrency.
   if(next.length){const result=await request('/rest/v1/trip_items','POST',next);added=result.length}
   for(const [hit,patch] of matched){
    const result=await request('/rest/v1/trip_items?id=eq.'+encodeURIComponent(hit.id)+'&version=eq.'+hit.version,'PATCH',patch);
    if(!result?.length)throw Error('동시 수정 충돌: '+hit.title);updated++
   }
   await refresh();
  }
  scheduleFilter='all';render();const msg='일정 반영 완료 · 신규 '+added+'개 / 갱신 '+updated+'개';message(msg);return {ok:true,message:msg,added,updated};
 }catch(e){if(!demo)await refresh();const msg='불러오기 중단: '+e.message+' · 신규 '+added+'개 / 갱신 '+updated+'개 완료. 서버 사용 중이면 일정 필드 마이그레이션을 확인하세요.';message(msg);return {ok:false,message:msg,added,updated};}
 finally{writing=false}
}
