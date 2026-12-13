'use strict';
const $=id=>document.getElementById(id), config=window.TRIP_CONFIG;
const uuid=()=>crypto.randomUUID?.()||'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(Number(c)^crypto.getRandomValues(new Uint8Array(1))[0]&15>>Number(c)/4).toString(16));
const configured=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url)&&!!config.key&&(config.key.startsWith('sb_publishable_')||/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(config.key)&&(()=>{try{return JSON.parse(atob(config.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon'}catch{return false}})());
const base=config.url.replace(/\/$/,'');
const labels={trip:'여행 기본 정보',schedule:'여행 일정',flight:'항공권',hotel:'숙소',car:'렌터카',checklist:'체크리스트',place:'관광지·맛집',emergency:'긴급 연락처',expense:'여행 경비',notice:'가족 공지',english:'여행 영어',diary:'여행 일기'};
const states={planned:'예정',confirmed:'확정',done:'완료',cancelled:'취소',candidate:'후보'};
let localMode=false;
const LOCAL_KEY='trip-private-local-v2';
function persistLocal(){if(!localMode)return;try{localStorage.setItem(LOCAL_KEY,JSON.stringify(items))}catch{message('기기 저장 실패: 일정 내보내기로 백업하세요.')}}
function startLocal(seed=[]){ demo=true;localMode=true;offline=false;member={role:'parent',display_name:'개인 기기',user_id:'local'};try{const saved=localStorage.getItem(LOCAL_KEY);items=saved?JSON.parse(saved):seed.map(x=>({...x,version:1}));if(!Array.isArray(items))items=seed}catch{items=seed.map(x=>({...x,version:1}))} view='schedule';scheduleFilter='all';status('개인 모드 · 이 기기에만 저장');enter();persistLocal(); }
let session=null,member=null,items=[],members=[],demo=false,offline=false,view='home',editing=null,refreshing=false,epoch=0,cacheAllowed=false,socket=null,heartbeat=null;
// v2.2: queued refresh, change detection (no 5-second re-render when nothing changed), realtime retry.
let refreshQueued=false,lastSync='',rtRetry=0,secretsReady=false;
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
const btn=(text,fn,cls)=>{const n=el('button',text,cls);n.type='button';n.onclick=fn;return n};
const link=(text,url)=>{const a=el('a',text,'map');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
function message(t){$('notice').textContent=t;$('notice').className=t?'warn':'';}
function status(t){$('status').textContent=t}
async function request(path,method='GET',body,token=session?.access_token,prefer){
 const headers={apikey:config.key,'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 if(method!=='GET')headers.Prefer=prefer||'return=representation';
 // v2.2: a stalled mobile request must not block synchronization forever.
 const ctrl=typeof AbortController==='function'?new AbortController():null;const timer=ctrl?setTimeout(()=>ctrl.abort(),method==='GET'?20000:30000):null;
 let r;try{r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:ctrl?.signal});}
 catch(e){throw new Error(e?.name==='AbortError'?'서버 응답 시간 초과 · 네트워크를 확인하세요':'네트워크 연결 실패')}
 finally{if(timer)clearTimeout(timer)}
 const data=await r.json().catch(()=>null);
 if(!r.ok)throw new Error(data?.msg||data?.message||data?.error_description||'요청 실패 '+r.status);
 return data;
}
const parent=()=>member?.role==='parent';
function cacheWrite(){if(cacheAllowed&&!demo&&member){try{localStorage.setItem('trip-offline',JSON.stringify({user:member.user_id,name:member.display_name,items:items.filter(x=>!x.private&&['trip','schedule','place','emergency','english'].includes(x.kind)).map(({details,...x})=>x),at:new Date().toISOString()}))}catch{message('오프라인 저장 공간 부족')}}}
function disconnect(){clearInterval(heartbeat);if(socket){socket.onclose=null;socket.close();socket=null}}
function realtime(){disconnect();if(demo||offline||!session)return;try{
 const ws=new WebSocket(base.replace('https:','wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(config.key)+'&vsn=1.0.0');socket=ws;
 let ref=0;const send=(topic,event,payload)=>{if(ws.readyState===1)ws.send(JSON.stringify({topic,event,payload,ref:String(++ref)}))};

 ws.onopen=()=>{rtRetry=0;send('realtime:family-trip','phx_join',{config:{broadcast:{self:false},presence:{key:''},postgres_changes:[{event:'UPDATE',schema:'public',table:'trip_signal'}]},access_token:session.access_token});heartbeat=setInterval(()=>send('phoenix','heartbeat',{}),25000)};
 ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.event==='postgres_changes')refresh();}catch{}};
 // v2.2: reconnect after mobile background/network loss. Intentional disconnect() clears onclose first.
 ws.onclose=()=>{clearInterval(heartbeat);if(socket!==ws)return;socket=null;const g=epoch,delay=Math.min(60000,5000*2**rtRetry++);setTimeout(()=>{if(g===epoch&&!socket&&session&&!demo&&!offline&&document.visibilityState!=='hidden')realtime()},delay)};
 }catch{}}
async function refresh(){
 if(!session||demo||offline)return;
 if(refreshing){refreshQueued=true;return}
 refreshing=true;const generation=epoch;
 try{
 if(session.expires_at*1000<Date.now()+90000){const renewed=await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token},null);if(generation!==epoch)return;session=renewed;session.expires_at=Math.floor(Date.now()/1000)+session.expires_in;realtime();}
 const m=await request('/rest/v1/family_members?select=*&user_id=eq.'+encodeURIComponent(session.user.id));
 if(generation!==epoch)return;
 if(!m.length){logout();alert('등록된 가족 계정이 아닙니다.');return}
 member=m[0];
 const rows=await request('/rest/v1/trip_items?select=*&order=day.asc.nullslast,time_local.asc.nullslast,created_at.asc'.replace(',created_at.asc',''));
 if(generation!==epoch)return;
 let list=members; if(parent()){list=await request('/rest/v1/family_members?select=*');if(generation!==epoch)return;
  // v2.3: booking confirmation numbers live in a parent-only table. Missing table (SQL not run yet) must not break sync.
  try{const secrets=await request('/rest/v1/trip_item_secrets?select=item_id,confirmation');if(generation!==epoch)return;const map=new Map(secrets.map(s=>[s.item_id,s.confirmation]));for(const r of rows)if(map.has(r.id))r.confirmation=map.get(r.id);secretsReady=true}catch{secretsReady=false}}
 items=rows;members=list;
 const sig=JSON.stringify([member,rows,list]);
 cacheWrite();status('온라인 · '+new Date().toLocaleTimeString('ko-KR'));message('');
 // Re-render only on real changes: open details, the day picker and scroll stay as they are.
 if(sig!==lastSync){lastSync=sig;render()}
 }catch(e){status('동기화 실패');if(generation===epoch)message('연결 또는 인증 확인 필요 · '+e.message+' (수정은 서버 응답 확인 후 반영됩니다.)')}
 finally{refreshing=false;if(refreshQueued){refreshQueued=false;if(generation===epoch)refresh()}}
}
function enter(){ $('login').hidden=true;$('workspace').hidden=false;render(); }
function logout(){hideScheduleImport(true);epoch++;lastSync='';refreshQueued=false;rtRetry=0;disconnect();const old=session;session=null;member=null;items=[];members=[];demo=false;localMode=false;offline=false;cacheAllowed=false;view='home';try{localStorage.removeItem('trip-offline')}catch{}$('workspace').hidden=true;$('login').hidden=false;$('loginForm').reset();if(old)request('/auth/v1/logout','POST',undefined,old.access_token).catch(()=>{});status('로그인 필요');}
$('loginForm').onsubmit=async e=>{e.preventDefault();if(!configured)return;const f=new FormData(e.target);try{status('인증 중');session=await request('/auth/v1/token?grant_type=password','POST',{email:f.get('email'),password:f.get('password')},null);session.expires_at=Math.floor(Date.now()/1000)+session.expires_in;await refresh();if(member){
 // v2.2: keep an existing offline copy of the same account up to date; remove another account's copy.
 try{const c=JSON.parse(localStorage.getItem('trip-offline')||'null');if(c){if(c.user===member.user_id){cacheAllowed=true;cacheWrite()}else localStorage.removeItem('trip-offline')}}catch{}
 enter();realtime();}else{session=null;status('로그인 실패')}}catch(e){session=null;status('로그인 실패');$('setup').textContent='로그인 실패: '+e.message}};
$('local').onclick=()=>startLocal(window.PRIVATE_ITINERARY?.items||[]);
$('demo').onclick=()=>{demo=true;localMode=false;member={role:'parent',display_name:'체험 사용자',user_id:'demo'};items=[{id:'demo1',kind:'trip',title:'가상 가족 여행',day:'2030-01-01',details:'실제 가족 정보가 아닌 체험용 데이터',state:'planned',version:1},{id:'e99fa310-5e70-4aa0-a210-9a4bfb957152',kind:'schedule',title:'공항 도착 (예시)',day:'2030-01-01',city:'예시 도시',state:'candidate',version:1},{id:'demo3',kind:'checklist',title:'충전기 챙기기',state:'planned',version:1}];status('체험 모드 · 공유 안 됨');enter();};
if(!configured){$('setup').textContent='서버 미연결: config.js에 Supabase 공개 설정을 입력하세요.';$('loginForm').querySelector('button').disabled=true;}
else status('로그인 필요');
let cached=null;try{cached=localStorage.getItem('trip-offline')}catch{}
if(cached){$('login').append(btn('이 기기에 저장한 오프라인 사본 열기',()=>{try{const c=JSON.parse(cached);offline=true;member={display_name:c.name,role:'child',user_id:c.user};items=c.items;status('오프라인 사본 · '+c.at);enter();message('읽기 전용 사본입니다. 최신 정보 및 접근 권한은 온라인 로그인 후 확인하세요.')}catch{localStorage.removeItem('trip-offline')}} ,'secondary'))}
// v2.3 menu: 오늘 / 일정 / 예약 / 체크리스트 / 더보기 (지도·가족 설정은 더보기 안)
const nav=[['home','☀ 오늘'],['schedule','▤ 일정'],['bookings','✈ 예약'],['checklist','☑ 체크'],['more','••• 더보기']];
const navGroup={flight:'bookings',hotel:'bookings',car:'bookings',map:'more',family:'more',notice:'more',place:'more',emergency:'more',expense:'more',english:'more',diary:'more',trip:'more'};
function go(v){if(scheduleImportBusy&&v!=='schedule')return;if(v!=='schedule')hideScheduleImport();view=v;render();window.scrollTo(0,0)}
// v2.3.1: views.js may be missing on a phone right after an update (cached 404 / partial deploy).
// Load it again with a fresh URL instead of failing with "renderHome is not defined".
let viewsRetry=0;
function ensureViews(){
 if(typeof renderHome==='function')return true;
 const root=$('content');root.replaceChildren(el('p','화면 파일을 다시 불러오는 중… 잠시만 기다려 주세요.','warn'));
 if(viewsRetry<3&&!document.querySelector?.('script[data-views-retry="'+viewsRetry+'"]')){
  const s=document.createElement('script');s.src='./views.js?v=231&r='+Date.now();s.dataset.viewsRetry=String(viewsRetry);
  s.onload=()=>{if(typeof renderHome==='function')render()};
  s.onerror=()=>{viewsRetry++;if(viewsRetry<3)setTimeout(render,1500);else root.replaceChildren(el('p','화면 파일(views.js)을 불러오지 못했습니다. 인터넷 연결을 확인하고 앱을 완전히 닫았다가 다시 열어 주세요. 계속되면 GitHub에 views.js가 올라가 있는지 확인하세요.','warn'),btn('다시 시도',()=>location.reload()))};
  document.head.append(s);
 }
 return false;
}
function render(){if(!member)return;if(!ensureViews())return;if((view!=='schedule'||!parent()||offline)&&!$('scheduleImportPanel').hidden)hideScheduleImport(true);const root=$('content');root.replaceChildren();$('nav').replaceChildren(...nav.map(([v,t])=>btn(t,()=>go(v),(view===v||navGroup[view]===v)?'active':'')));
 if(view==='home'){renderHome(root);return}
 if(view==='bookings'){renderBookings(root);return}
 if(view==='checklist'){renderChecklist(root);return}
 if(view==='schedule'){renderSchedule(root);return}
 if(view==='map'){root.append(el('h2','여행 지도'),el('p','등록된 주소를 선택하면 외부 지도에서 길찾기를 엽니다. 이동시간은 지도에서 확인하세요.'));items.filter(x=>x.address&&!x.private).forEach(x=>root.append(card(x)));return}
 if(view==='family'){root.append(el('h2','가족 공유'),el('p',member.display_name+' · '+(parent()?'부모 관리자':'자녀/읽기 전용')),el('p','서버 계정은 Supabase 관리자 화면에서 초대 및 권한 부여합니다.'));members.forEach(m=>root.append(el('div',m.display_name+' · '+m.role,'card')));if(!demo&&!offline){root.append(btn(cacheAllowed?'오프라인 저장 끄기':'이 기기에 오프라인 사본 저장',()=>{if(cacheAllowed){cacheAllowed=false;localStorage.removeItem('trip-offline')}else if(confirm('여행 일정과 주소가 이 기기에 남습니다. 개인 기기에서만 사용하세요. 저장할까요?')){cacheAllowed=true;cacheWrite()}render()},'secondary'),btn('지금 동기화',()=>refresh(),'secondary'))}if(localMode){root.append(el('p','개인 모드 데이터는 이 기기에만 저장되고 가족 서버와 동기화되지 않습니다. 비공개 원본 파일도 안전하게 보관하세요.'),btn('이 기기 개인 저장본 삭제',()=>{if(confirm('개인 저장 데이터를 모두 삭제할까요? 원본 HTML 파일은 변경되지 않습니다.')){localStorage.removeItem(LOCAL_KEY);logout()}},'danger'))}if(parent()&&!offline){root.append(el('h3','데이터 백업'),el('p','현재 보이는 모든 여행 정보(일정·항공·숙소·체크리스트·경비 등)를 JSON 파일로 저장합니다. 비공개 정보가 들어 있으니 개인 기기에만 보관하고 GitHub나 공개 채팅방에 올리지 마세요. 일정 부분은 일정 파일 불러오기로 다시 등록할 수 있습니다.','muted'),btn('전체 데이터 백업 내보내기',exportBackup,'secondary'))}root.append(btn('로그아웃 / 체험 종료',logout,'danger'));return}
 if(view==='more'){root.append(el('h2','더보기'));const g=el('div',undefined,'grid');g.append(btn('⌖ 여행 지도',()=>go('map')),btn('♧ 가족 및 설정',()=>go('family')));Object.keys(labels).filter(k=>parent()||k!=='expense').forEach(k=>g.append(btn(labels[k],()=>go(k))));root.append(g,btn('가족 및 설정',()=>go('family'),'secondary'));return}
 const bar=el('div',undefined,'bar');bar.append(el('h2',labels[view]||view));if(parent()&&!offline)bar.append(btn('+ 추가',()=>edit(view)));root.append(bar);
 if(view==='emergency'){const c=el('div',undefined,'card');c.append(el('h3','미국 긴급전화 911'),el('p','경찰·소방·응급 의료'));const a=el('a','911 전화 연결');a.href='tel:911';c.append(a);root.append(c)}
 const rows=items.filter(x=>x.kind===view);if(!rows.length)root.append(el('p','등록된 정보가 없습니다.','muted'));rows.forEach(x=>root.append(card(x)));
 if(view==='expense'){for(const currency of ['USD','KRW'])root.append(el('div',currency+' 합계 '+rows.filter(x=>x.currency===currency&&x.state!=='cancelled').reduce((a,x)=>a+Number(x.amount||0),0).toLocaleString(),'card'))}
}
function exportBackup(){const stamp=new Date().toISOString().slice(0,16).replace(/[-:T]/g,'');const data={format:'family-us-trip-backup-v1',exported_at:new Date().toISOString(),count:items.length,items:items.map(x=>({...x}))};const a=el('a');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download='family-trip-backup-'+stamp+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('백업 파일 '+items.length+'개 항목 저장 · 다운로드 폴더를 확인하세요.')}
function card(x){const c=el('article',undefined,'card');const top=el('div',undefined,'bar');top.append(el('h3',x.title),el('span',states[x.state]||'예정','tag'));c.append(top);const ranged=['flight','hotel','car','trip'].includes(x.kind)&&(x.end_day||x.time_end);
 const meta=ranged?[[x.day&&shortDate(x.day),fmtTime(x.time_local)].filter(Boolean).join(' '),[x.end_day&&shortDate(x.end_day),fmtTime(x.time_end)].filter(Boolean).join(' ')].join(' → ')+(x.city?' · '+x.city:''):[x.day,x.time_local?.slice(0,5),x.city].filter(Boolean).join(' · ');if(meta)c.append(el('p',meta,'muted'));
 if(x.provider||x.code&&x.kind!=='emergency')c.append(el('p',[x.provider,x.code].filter(Boolean).join(' · '),'booking-line'));
 if(x.kind==='emergency'&&x.code){const a=el('a','☎ '+x.code,'map');a.href='tel:'+String(x.code).replace(/[^\d+]/g,'');c.append(a)}
 if(['hotel','place','schedule'].includes(x.kind)&&(x.parking||x.kind==='schedule'))c.append(parkingLine(x));
 if(x.confirmation&&parent())c.append(el('p','예약번호 '+x.confirmation+' (부모만 보임)','secret-line'));if(x.address)c.append(el('p',x.address),link('지도 열기','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(x.address)));if(x.details)c.append(el('p',x.details));if(x.amount!=null)c.append(el('p',x.currency+' '+x.amount));if(x.private)c.append(el('p','부모 전용','muted'));const actions=el('div',undefined,'actions');if(!offline&&(parent()||x.kind==='checklist'&&x.owner_id===member.user_id)){if(x.kind==='checklist')actions.append(btn(x.state==='done'?'미완료':'완료 체크',()=>change(x,{state:x.state==='done'?'planned':'done'}),'secondary'));if(parent()){actions.append(btn('수정',()=>edit(x.kind,x),'secondary'),btn('삭제',async()=>{if(confirm('이 항목을 삭제할까요?'))await change(x,null)},'danger'))}}c.append(actions);return c}
function field(name,title,type='text',value='',options=null){const l=el('label',title);let n;if(options){n=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;n.append(o)}}else n=el(type==='textarea'?'textarea':'input');if(!options&&type!=='textarea')n.type=type;n.name=name;if(type==='checkbox')n.checked=!!value;else n.value=value??'';if(name==='title'){n.required=true;n.maxLength=200}if(type==='number'){n.min=0;n.step='0.01'}l.append(n);return l}
function edit(kind,x=null,defaultDay=null){editing={kind,x:x?{...x}:null};$('editTitle').textContent=labels[kind]+' '+(x?'수정':'추가');const f=$('fields');const err=el('p','','form-error');err.setAttribute('role','alert');editing.err=err;f.replaceChildren(err,...buildForm(kind,x,defaultDay));if(kind==='schedule'&&x)f.append(btn('일정 삭제',async()=>{if(confirm('이 일정을 삭제할까요?')&&await change(x,null))$('editor').close()},'danger'));$('editor').showModal()}
$('cancel').onclick=()=>$('editor').close();
$('editForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const {body,confirmation}=readForm(editing.kind,f);const problem=validateForm(editing.kind,body);if(problem){if(editing.err)editing.err.textContent=problem;alert(problem);return}
 const saved=await change(editing.x,body);if(!saved)return;
 // v2.3: confirmation number goes to the parent-only table (or stays on the device in personal/demo mode).
 if(confirmation!==undefined&&confirmation!==(editing.x?.confirmation||'')){const id=editing.x?.id||saved.id;if(demo){const it=items.find(i=>i.id===id);if(it){it.confirmation=confirmation||undefined;persistLocal();render()}}else if(id){try{if(confirmation)await request('/rest/v1/trip_item_secrets?on_conflict=item_id','POST',[{item_id:id,confirmation}],undefined,'resolution=merge-duplicates,return=representation');else await request('/rest/v1/trip_item_secrets?item_id=eq.'+encodeURIComponent(id),'DELETE');await refresh()}catch(err){alert('예약번호 저장 실패: '+err.message+(secretsReady?'':' · Supabase에 v2.3 SQL(migrate-v23.sql)을 먼저 실행해야 합니다.'))}}}
 $('editor').close()};
let writing=false;
async function change(x,body){if(offline||writing)return false;writing=true;$('save').disabled=true;try{if(demo){if(!body)items=items.filter(i=>i.id!==x.id);else if(x){const current=items.find(i=>i.id===x.id);if(!current)throw Error('수정할 일정이 없습니다.');Object.assign(current,body,{version:(current.version||1)+1,updated_at:new Date().toISOString()})}else items.push({...body,id:uuid(),version:1,updated_at:new Date().toISOString()});persistLocal();render();return body&&!x?items.at(-1):(items.find(i=>i.id===x?.id)||true)}
 const path='/rest/v1/trip_items'+(x?'?id=eq.'+encodeURIComponent(x.id)+'&version=eq.'+x.version:'');const result=await request(path,x?(body?'PATCH':'DELETE'):'POST',body||undefined);if(!result?.length)throw new Error('다른 가족이 먼저 수정했거나 권한이 없습니다. 닫고 최신 정보를 확인하세요.');await refresh();return result[0]||true;
 }catch(e){alert('저장하지 못했습니다: '+e.message+(/column|schema cache|end_day|provider|priority/.test(e.message)?' · Supabase에 v2.3 SQL(migrate-v23.sql)을 먼저 실행해야 합니다.':''));return false}finally{writing=false;$('save').disabled=false}}
setInterval(()=>{if(session&&!demo&&!offline)refresh()},5000);
window.addEventListener('online',()=>{refresh();realtime()});
window.addEventListener('offline',()=>status(localMode?'개인 모드 · 이 기기에 저장':demo?'체험 모드 · 공유 안 됨':'연결 끊김 · 저장 불가'));
window.addEventListener('focus',()=>refresh());
// v2.2: Android often skips 'focus' when returning to an installed app.
document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='visible'&&session&&!demo&&!offline){refresh();if(!socket)realtime()}});
if('serviceWorker'in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{status('오프라인 설치 실패')});

initScheduleImport();
if(window.PRIVATE_ITINERARY){startLocal(window.PRIVATE_ITINERARY.items);$('login').hidden=true;}
