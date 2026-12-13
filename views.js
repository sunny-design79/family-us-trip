'use strict';
// v2.3 screens: "오늘" home, 예약(항공/숙소/렌터카), 체크리스트, and kind-specific edit forms.
// Uses globals from app.js (items, member, members, el, btn, link, edit, change, parent, offline, demo, go)
// and itinerary.js (fmtTime, isoDay, daysDiff, reservationChoices).

const priorities={urgent:'긴급',normal:'일반'};
const BOOKING_KINDS=['flight','hotel','car'];
let checklistFilter='open';

// ---------- small helpers ----------
const localToday=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const shortDate=d=>isoDay(d)?new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')):'';
const mapsDir=q=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(q);
const sortByTime=(a,b)=>((a.day||'9999')+(a.time_local||'99')).localeCompare((b.day||'9999')+(b.time_local||'99'));
const memberName=id=>members.find(m=>m.user_id===id)?.display_name||(id&&id===member?.user_id?member.display_name:'');
const isDone=x=>x.state==='done'||x.state==='cancelled';
function tripRange(){
 const trip=items.find(x=>x.kind==='trip'&&isoDay(x.day));
 const days=items.filter(x=>x.kind==='schedule'&&isoDay(x.day)).map(x=>x.day).sort();
 const start=trip&&(!days.length||trip.day<=days[0])?trip.day:days[0];
 const end=[trip?.end_day,days.at(-1)].filter(isoDay).sort().at(-1);
 return {trip,start,end};
}
function untilText(day,time){
 if(!isoDay(day)||!time)return '';
 const mins=Math.round((new Date(day+'T'+fmtTime(time)+':00').getTime()-Date.now())/60000);
 if(!Number.isFinite(mins))return '';
 if(mins<=0)return '진행 중';
 if(mins<60)return mins+'분 후';
 return Math.floor(mins/60)+'시간 '+(mins%60)+'분 후';
}
function parkingLine(x,cls='parking-line'){
 const p=el('p',undefined,cls+(x.parking?'':' missing'));
 p.append(el('b','🅿 주차 '),document.createTextNode(x.parking||'주차정보 미입력'));
 return p;
}

// ---------- 오늘 (home) ----------
function renderHome(root){
 const {trip,start,end}=tripRange();const today=localToday();
 const hero=el('div',undefined,'hero');root.append(hero);
 const schedule=items.filter(x=>x.kind==='schedule'&&x.state!=='cancelled').sort(sortByTime);
 const during=start&&end&&today>=start&&today<=end;
 if(during){
  const todays=schedule.filter(x=>x.day===today);
  const theme=todays.find(x=>x.day_theme)?.day_theme||'';
  hero.append(el('p','TODAY · DAY '+(daysDiff(today,start)+1)),el('h1',theme||'오늘의 일정'),el('p',shortDate(today)+' · '+member.display_name+'님'));
  const nowHM=new Date().toTimeString().slice(0,5);
  const next=todays.find(x=>!x.time_local||fmtTime(x.time_end||x.time_local)>=nowHM)||schedule.find(x=>x.day>today);
  if(next)root.append(nextCard(next));
  root.append(el('h2','오늘 일정 '+todays.length+'개'));
  if(!todays.length)root.append(el('p','오늘 등록된 일정이 없습니다.','muted'));
  const list=el('ol',undefined,'today-list');
  for(const x of todays){
   const li=el('li',undefined,(x===next?'now ':'')+(x.time_local&&fmtTime(x.time_end||x.time_local)<nowHM?'past':''));
   li.append(el('span',formatTime(x),'t'));
   const body=el('div');body.append(el('strong',x.title),parkingLine(x,'parking-mini'));li.append(body);list.append(li);
  }
  root.append(list,btn('DAY 전체 일정 보기',()=>{scheduleFilter=today;go('schedule')},'secondary wide'));
 }else{
  const before=!start||today<start;
  hero.append(el('p',before?'WELCOME ABOARD':'TRIP COMPLETE'),el('h1',trip?.title||'우리 가족 여행'),el('p',member.display_name+'님 · '+(localMode?'개인 기기 저장':demo?'가상 데이터':offline?'오프라인 사본':'가족 공유 공간')));
  if(trip&&before){const d=daysDiff(trip.day,today);if(Number.isFinite(d))hero.append(el('h3','D-'+d))}
  if(!before&&start)hero.append(el('h3','여행 완료 · 수고하셨어요'));
  root.append(prepCard());
  if(before&&start){
   root.append(el('h2','첫날 일정 · '+shortDate(start)));
   const first=schedule.filter(x=>x.day===start).slice(0,4);
   if(!first.length)root.append(el('p','첫날 일정이 아직 없습니다.','muted'));
   const list=el('ol',undefined,'today-list');
   for(const x of first){const li=el('li');li.append(el('span',formatTime(x),'t'));const b=el('div');b.append(el('strong',x.title),parkingLine(x,'parking-mini'));li.append(b);list.append(li)}
   root.append(list);
  }
 }
 if(during)root.append(prepCard());
 const notice=items.filter(x=>x.kind==='notice').sort((a,b)=>String(b.updated_at||b.day||'').localeCompare(String(a.updated_at||a.day||'')))[0];
 if(notice){root.append(el('h2','최근 가족 공지'),card(notice))}
 const grid=el('div',undefined,'grid quick');
 [['notice','📢 가족 공지'],['emergency','☎ 긴급 연락처'],['map','⌖ 지도'],['place','★ 관광지·맛집']].concat(parent()?[['expense','₩ 여행 경비']]:[]).forEach(([k,t])=>grid.append(btn(t,()=>go(k))));
 root.append(el('h2','바로가기'),grid);
}
function nextCard(x){
 const c=el('article',undefined,'card next-card');
 const top=el('div',undefined,'bar');top.append(el('small','다음 일정 · '+(x.day!==localToday()?shortDate(x.day)+' ':'')+formatTime(x)),el('span',untilText(x.day,x.time_local)||'오늘','tag'));
 c.append(top,el('h3',x.title),parkingLine(x));
 if(x.reservation)c.append(el('p','예약: '+x.reservation,'muted'));
 if(x.address)c.append(link('🧭 길찾기 (Google 지도)',mapsDir(x.address)));
 return c;
}
function prepCard(){
 const checks=items.filter(x=>x.kind==='checklist');
 const done=checks.filter(isDone).length;
 const urgent=checks.filter(x=>x.priority==='urgent'&&!isDone(x)).length;
 const c=el('div',undefined,'card prep');
 c.append(el('strong','준비 완료 '+done+' / '+checks.length));
 const bar=el('div',undefined,'progress');const fill=el('span');fill.style.width=(checks.length?Math.round(done/checks.length*100):0)+'%';bar.append(fill);c.append(bar);
 if(urgent)c.append(el('p','긴급 미완료 '+urgent+'개','urgent-text'));
 c.append(btn('체크리스트 열기',()=>go('checklist'),'secondary'));
 return c;
}

// ---------- 예약 ----------
function renderBookings(root){
 root.append(el('h2','예약 정보'),el('p','항공권 · 숙소 · 렌터카를 한곳에서 확인합니다. 시간은 현지 시각입니다.','muted'));
 for(const kind of BOOKING_KINDS){
  const bar=el('div',undefined,'bar section-bar');bar.append(el('h3',{flight:'✈ 항공권',hotel:'🏨 숙소',car:'🚗 렌터카'}[kind]));
  if(parent()&&!offline)bar.append(btn('+ 추가',()=>edit(kind),'secondary small'));
  root.append(bar);
  const rows=items.filter(x=>x.kind===kind).sort(sortByTime);
  if(!rows.length)root.append(el('p','등록된 '+labels[kind]+' 정보가 없습니다.','muted'));
  rows.forEach(x=>root.append(card(x)));
 }
}

// ---------- 체크리스트 ----------
function renderChecklist(root){
 const all=items.filter(x=>x.kind==='checklist');
 const bar=el('div',undefined,'bar');bar.append(el('h2','체크리스트'));
 if(parent()&&!offline)bar.append(btn('+ 추가',()=>edit('checklist')));
 root.append(bar);
 const done=all.filter(isDone),open=all.filter(x=>!isDone(x));
 const urgentOpen=open.filter(x=>x.priority==='urgent'),normalOpen=open.filter(x=>x.priority!=='urgent');
 const sum=el('div',undefined,'card prep');
 sum.append(el('strong','준비 완료 '+done.length+' / '+all.length));
 const pb=el('div',undefined,'progress');const fill=el('span');fill.style.width=(all.length?Math.round(done.length/all.length*100):0)+'%';pb.append(fill);
 sum.append(pb,el('p','긴급 남음 '+urgentOpen.length+' · 일반 남음 '+normalOpen.length+' · 완료 '+done.length,'muted'));root.append(sum);
 const chips=el('div',undefined,'chips');
 for(const [k,t] of [['open','남은 일 '+open.length],['done','완료 '+done.length],['all','전체 '+all.length]]){const b=btn(t,()=>{checklistFilter=k;render()},checklistFilter===k?'chip active':'chip');b.setAttribute('aria-pressed',String(checklistFilter===k));chips.append(b)}
 root.append(chips);
 const byDue=(a,b)=>(a.day||'9999').localeCompare(b.day||'9999')||String(a.title).localeCompare(String(b.title));
 const section=(title,rows,cls)=>{
  const s=el('section',undefined,'check-section '+cls);s.append(el('h3',title+' ('+rows.length+')'));
  if(!rows.length)s.append(el('p','없음','muted'));
  rows.sort(byDue).forEach(x=>s.append(checkRow(x)));root.append(s);
 };
 if(checklistFilter!=='done'){section('🔴 긴급 · 미완료',urgentOpen,'urgent');section('일반 · 미완료',normalOpen,'normal')}
 if(checklistFilter!=='open')section('✅ 완료',done,'done');
 else if(done.length)root.append(btn('✅ 완료된 항목 '+done.length+'개 보기',()=>{checklistFilter='done';render()},'secondary wide'));
 if(!all.length)root.append(el('p','등록된 체크리스트가 없습니다.','muted'));
}
function checkRow(x){
 const row=el('div',undefined,'check-row'+(isDone(x)?' is-done':'')+(x.priority==='urgent'?' is-urgent':''));
 const canToggle=!offline&&(parent()||x.owner_id===member.user_id);
 const box=btn(isDone(x)?'☑':'☐',()=>change(x,{state:isDone(x)?'planned':'done'}),'check-box');
 box.setAttribute('aria-label',(isDone(x)?'미완료로 되돌리기: ':'완료 체크: ')+x.title);
 if(!canToggle){box.disabled=true;box.title='담당자 또는 부모만 체크할 수 있습니다'}
 const body=el('div',undefined,'check-body');body.append(el('strong',x.title));
 const meta=el('div',undefined,'check-meta');
 meta.append(el('span',priorities[x.priority]||'일반','badge '+(x.priority==='urgent'?'urgent':'normal')));
 meta.append(el('span',x.owner_id?'담당 '+(memberName(x.owner_id)||'가족'):'가족 공통','badge'));
 if(isoDay(x.day)){const d=daysDiff(x.day,localToday());meta.append(el('span','마감 '+shortDate(x.day)+(isDone(x)?'':d<0?' · 지남':d===0?' · 오늘':' · D-'+d),'badge'+(!isDone(x)&&d<=0?' urgent':'')))}
 if(x.state==='cancelled')meta.append(el('span','취소','badge'));
 body.append(meta);
 if(x.details)body.append(el('p',x.details,'muted'));
 row.append(box,body);
 if(parent()&&!offline)row.append(btn('수정',()=>edit('checklist',x),'small-edit'));
 return row;
}

// ---------- kind-specific forms ----------
// [name, label, type, options]  type: text|date|time|textarea|select|checkbox|number
const COMMON_TAIL=[['details','메모 (여권·카드번호 입력 금지)','textarea'],['state','상태','select'],['private','부모만 열람','checkbox']];
const CONF=['confirmation','예약번호 (부모만 보임)','text'];
const FORM_SPEC={
 schedule:[['title','일정 이름','text'],['day','현지 날짜','date'],['time_local','시작시간','time'],['time_end','종료시간 (선택)','time'],['parking','주차정보 (필수)','textarea'],['reservation','예약 필요 여부','select'],['day_theme','DAY 제목','text'],['city','도시','text'],['address','주소 (길찾기에 사용)','text'],['details','세부내용','textarea'],['state','상태','select'],['private','부모만 열람','checkbox']],
 flight:[['title','구간 (예: 인천 → 샌프란시스코)','text'],['provider','항공사','text'],['code','편명','text'],['day','출발 날짜','date'],['time_local','출발 시각 (현지)','time'],['end_day','도착 날짜','date'],['time_end','도착 시각 (현지)','time'],['address','공항 · 터미널','text'],CONF,...COMMON_TAIL],
 hotel:[['title','숙소 이름','text'],['day','체크인 날짜','date'],['time_local','체크인 시간','time'],['end_day','체크아웃 날짜','date'],['time_end','체크아웃 시간','time'],['city','도시','text'],['address','주소','text'],['parking','주차정보','textarea'],CONF,...COMMON_TAIL],
 car:[['title','예: SFO 픽업 → LAX 반납','text'],['provider','렌터카 회사','text'],['code','차종','text'],['day','픽업 날짜','date'],['time_local','픽업 시간','time'],['end_day','반납 날짜','date'],['time_end','반납 시간','time'],['address','픽업 장소','text'],CONF,...COMMON_TAIL],
 checklist:[['title','할 일','text'],['priority','중요도','select'],['owner_id','담당자','select'],['day','마감일 (선택)','date'],['details','메모','textarea'],['state','상태','select'],['private','부모만 열람','checkbox']],
 expense:[['title','항목','text'],['day','날짜','date'],['amount','금액','number'],['currency','통화','select'],...COMMON_TAIL],
 place:[['title','장소 이름','text'],['city','도시','text'],['address','주소','text'],['parking','주차정보','textarea'],['reservation','예약 필요 여부','select'],...COMMON_TAIL],
 emergency:[['title','이름 (예: 렌터카 긴급출동)','text'],['code','전화번호','tel'],['address','주소','text'],['details','메모','textarea'],['private','부모만 열람','checkbox']],
 trip:[['title','여행 이름','text'],['day','출발일 (현지)','date'],['end_day','마지막 날','date'],['details','메모','textarea']],
};
const formSpec=kind=>FORM_SPEC[kind]||[['title','제목','text'],['day','날짜','date'],...COMMON_TAIL];
function fieldOptions(name){
 if(name==='state')return Object.entries(states);
 if(name==='reservation')return [['','미입력'],...reservationChoices];
 if(name==='priority')return [['normal','일반'],['urgent','긴급']];
 if(name==='currency')return [['USD','USD'],['KRW','KRW']];
 if(name==='owner_id')return [['','가족 공통'],...members.map(m=>[m.user_id,m.display_name])];
 return null;
}
function buildForm(kind,x,defaultDay){
 const out=[];
 for(const [name,label,type] of formSpec(kind)){
  if(name==='confirmation'&&!parent())continue;
  let value=x?.[name];
  if(name==='day'&&!value)value=defaultDay;
  if(type==='time')value=fmtTime(value);
  if(name==='state')value=value||'planned';
  if(name==='priority')value=value||'normal';
  if(name==='currency')value=value||'USD';
  if(name==='private')value=x?x.private:kind==='expense';
  if(name==='owner_id')value=value||'';
  if(name==='reservation')value=value||'';
  if(name==='day_theme'&&!x)value=items.find(y=>y.kind==='schedule'&&y.day===defaultDay)?.day_theme||'';
  const l=field(name,label,type==='tel'?'tel':type,value,type==='select'?fieldOptions(name):null);
  if(name==='parking'&&kind==='schedule'){
   const input=l.querySelector('textarea');input.required=true;input.placeholder='예: 호텔 셀프주차 $40/박, 스트리트 파킹(미터기), 주차 불필요';
   const quick=el('div',undefined,'quick-fill');
   for(const t of ['주차 불필요','현장 확인','무료 주차','유료 주차'])quick.append(btn(t,()=>{input.value=t},'chip'));
   l.append(quick);
  }
  if(name==='day'&&kind==='schedule')l.querySelector('input').required=true;
  out.push(l);
 }
 return out;
}
function readForm(kind,f){
 const body={kind};let confirmation;
 for(const [name,,type] of formSpec(kind)){
  if(name==='confirmation'){if(parent())confirmation=String(f.get('confirmation')||'').trim();continue}
  if(type==='checkbox'){body[name]=f.has(name);continue}
  const raw=f.get(name);
  if(name==='title'){body.title=String(raw||'').trim();continue}
  if(name==='state'){body.state=raw||'planned';continue}
  if(name==='priority'){body.priority=raw==='urgent'?'urgent':'normal';continue}
  if(name==='currency'){body.currency=raw||'USD';continue}
  const v=typeof raw==='string'?raw.trim():raw;
  body[name]=v===''||v==null?null:v;
 }
 return {body,confirmation};
}
function validateForm(kind,body){
 if(!body.title)return '제목을 입력하세요.';
 if(kind==='schedule'){
  if(!body.day)return '날짜를 입력하세요.';
  if(!body.parking)return '주차정보를 입력하세요. 해당 없으면 "주차 불필요"를 누르세요.';
  if(body.time_end&&(!body.time_local||body.time_end<body.time_local))return '종료시간은 시작시간 이후로 지정하세요.';
 }
 if(body.end_day&&body.day&&body.end_day<body.day)return '끝나는 날짜가 시작 날짜보다 빠릅니다.';
 if(BOOKING_KINDS.includes(kind)&&body.time_end&&body.time_local&&(!body.end_day||body.end_day===body.day)&&body.time_end<body.time_local&&kind!=='flight')return '끝나는 시간이 시작 시간보다 빠릅니다.';
 return '';
}
