// X-Ray V2.1 local rehearsal server. Only fictional demo identities. No external services.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const QRCode=require('./vendor/QRCode');
const seed=require('./data/seed-graph.json');
const domain='@yeonsung.ac.kr',password='DemoXR2026!',otp='246810';
const departments=[{id:'architecture',name:'건축과',code:'XRAY-ARCH'},{id:'interior',name:'실내건축과',code:'XRAY-INTERIOR'}];
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const id=()=>crypto.randomBytes(16).toString('hex');
const now=()=>new Date().toISOString();
const day=(offset=0)=>new Date(Date.now()+offset*86400000+9*3600000).toISOString().slice(0,10);
const clean=(v,max=120)=>String(v??'').trim().slice(0,max);
const copy=v=>JSON.parse(JSON.stringify(v));
function email(v){v=String(v??'').trim().toLowerCase();if(!/^demo-[a-z0-9._+-]{1,58}@yeonsung\.ac\.kr$/.test(v))fail('demo-로 시작하는 가상 학교 이메일만 사용하세요.');return v}
function user(local,name,role,department='architecture',status='approved'){return {email:local+domain,name,role,department,status,grade:2,section:'A'}}
function week(number,title,date,graph=null,ended=false){return {id:id(),number,title,date,manual:null,graph,phase:ended?'ended':'idle',qr:null,active:null,revision:null,attendance:{},votes:{},review:{},files:[],events:[]}}
function fresh(){
 const teacher=user('demo-teacher','시연 교수자','teacher'), student=user('demo-student','시연 수강생','student'),student2=user('demo-student2','시연 수강생 2','student');
 const weeks=seed.course.weeks.map(w=>week(w.number,w.title,day((w.number-3)*7),w.number===3?seed.graph:w.graph||null,w.status==='completed'));
 for(const w of weeks.filter(w=>w.phase==='ended')){w.attendance[student.email]={status:'present',at:now()};w.attendance[student2.email]={status:'present',at:now()}}
 return {version:1,accounts:[teacher,student,student2,user('demo-pending','승인 대기 교수자','teacher','architecture','pending'),user('demo-rejected','승인 거절 교수자','teacher','architecture','rejected'),user('demo-chair','건축과 시연 학과장','chair'),user('demo-admin','시연 관리자','admin')],preapproved:[{email:'demo-preapproved'+domain,department:'architecture'}],
 courses:[{id:'architecture-parking',title:'건축법규',teacher:teacher.email,department:'architecture',grade:2,section:'A',auto:true,code:'XRAY-LAW',members:[student.email,student2.email],weeks}],notices:[],notifications:[]};
}
// The local rehearsal remains file-backed. The isolated hosting adapter may instead
// exchange complete server-only snapshots using its own transactional storage.
function createLms(file){
 const db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):fresh();
 const save=()=>{fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(db));fs.renameSync(temp,file)};
 const {dispatch}=createLmsCore(db,new Map(),new Map(),new Map(),save);
 save();
 return {dispatch};
}
function createLmsFromSnapshot(initial=null){
 if(initial!==null&&(initial.version!==1||!initial.db||
    !Array.isArray(initial.sessions)||!Array.isArray(initial.challenges)||
    !Array.isArray(initial.joinAttempts)))throw Error('Unsupported LMS snapshot version');
 const state=initial===null?null:copy(initial);
 return createLmsCore(state?.db??fresh(),new Map(state?.sessions),new Map(state?.challenges),new Map(state?.joinAttempts),()=>{});
}
function createLmsCore(db,sessions,challenges,joinAttempts,save){
 if(db.version!==1)throw Error('Unsupported LMS data version');
 function snapshot(){
  // Only the server adapter uses this; never expose it through the public dispatch API.
  const now=Date.now(),cutoff=now-60000;
  return copy({version:1,db,sessions:[...sessions].filter(([,s])=>s.expires>now),
   challenges:[...challenges].filter(([,c])=>c.expires>=now),
   joinAttempts:[...joinAttempts].map(([key,times])=>[key,times.filter(t=>t>cutoff)]).filter(([,times])=>times.length)});
 }
 const account=e=>db.accounts.find(a=>a.email===e);
 function loginSession(a){const token=id();sessions.set(token,{email:a.email,expires:Date.now()+12*3600000});return {account:copy(a),token}}
 function actor(token,approved=true){const s=sessions.get(token),a=s&&s.expires>Date.now()&&account(s.email);if(!a)fail('다시 로그인해 주세요.',401);if(approved&&a.status!=='approved')fail('승인된 계정만 이용할 수 있습니다.',403);return a}
 function role(a,...r){if(!r.includes(a.role))fail('접근 권한이 없습니다.',403)}
 function isTeacher(a,c){return a.role==='teacher'&&c.teacher===a.email}
 function enrolled(a,c){return a.role==='student'&&c.members.includes(a.email)}
 function canCourse(a,c){return isTeacher(a,c)||enrolled(a,c)}
 function course(a,cid){const c=db.courses.find(c=>c.id===cid);if(!c||!canCourse(a,c))fail('과목 권한이 없습니다.',403);return c}
 function lecture(c,wid){const w=c.weeks.find(w=>w.id===wid);if(!w)fail('존재하지 않는 강의입니다.',404);return w}
 function autoEnroll(a){if(a.role==='student')for(const c of db.courses){if(c.auto&&c.department===a.department&&c.grade===a.grade&&c.section===a.section&&!c.members.includes(a.email))c.members.push(a.email)}}
 function state(w){if(w.phase==='ended')return 'ended';if(w.manual===false)return 'locked';if(w.manual!==true&&day()<w.date)return 'locked';return w.phase==='idle'?'waiting':w.phase}
 function record(w,e){return w.attendance[e]??{status:'none'}}
 function canLive(w,e){return ['qr','late'].includes(state(w))&&['present','late'].includes(record(w,e).status)&&!record(w,e).kicked}
 function card(c,a){return {id:c.id,title:c.title,teacher:account(c.teacher)?.name??'교수자',department:c.department,grade:c.grade,section:c.section,auto:c.auto,code:isTeacher(a,c)?c.code:undefined,weeks:c.weeks.map(w=>({id:w.id,number:w.number,title:w.title,date:w.date,state:state(w),attendance:enrolled(a,c)?record(w,a.email).status:undefined}))}}
 function notify(to,title,detail,key,link){for(const email of new Set(to)){if(!db.notifications.some(n=>n.email===email&&n.key===key))db.notifications.push({id:id(),email,title,detail,key,link,at:now(),read:false})}}
 function targetNotice(a,n){return n.scope==='all'||(n.scope==='department'&&a.department===n.department)||(n.scope==='course'&&db.courses.some(c=>c.id===n.course&&canCourse(a,c)))}
 function noticeAuth(a,n){return n.author===a.email&&(a.role==='admin'||(a.role==='chair'&&n.department===a.department)||(a.role==='teacher'&&isTeacher(a,db.courses.find(c=>c.id===n.course)??{})))}
 function event(w,e,type){w.events.push({email:e,type,at:now()});if(w.events.length>2000)w.events.shift()}
 function stats(c,w){const total=c.members.length;return Object.entries(w.votes).map(([topic,v])=>{let yes=0,no=0;const comments=[];for(const e of c.members){const x=v[e];if(x?.answer==='yes')yes++;else if(x?.answer==='no'){no++;if(x.comment)comments.push(x.comment)}}return {topic,total,yes,no,unanswered:total-yes-no,yesPercent:total?yes*100/total:0,noPercent:total?no*100/total:0,comments}}).sort((a,b)=>b.noPercent-a.noPercent)}
 function viewWeek(a,c,w){const teacher=isTeacher(a,c),st=state(w),access=teacher||st==='ended'||canLive(w,a.email);
  const own=record(w,a.email);
  return {id:w.id,number:w.number,title:w.title,date:w.date,state:st,manual:w.manual,teacher,access,attendance:teacher?undefined:own.status,kicked:own.kicked||false,graph:access?w.graph:null,active:access?w.active:null,revision:access?w.revision:null,
   files:access?w.files.map(({data,...x})=>x):[],qr:teacher&&st==='qr'?w.qr:null,
   roster:teacher?c.members.map(e=>({email:e,name:account(e)?.name??e,...record(w,e),connected:canLive(w,e)&&Date.now()-(record(w,e).lastSeen||0)<20000})):undefined,
   events:teacher?w.events.slice(-80):undefined,stats:teacher?stats(c,w):undefined,
   myVotes:!teacher&&access?Object.fromEntries(Object.entries(w.votes).filter(([t,v])=>v[a.email]).map(([t,v])=>[t,v[a.email]])):undefined,review:!teacher&&st==='ended'?w.review[a.email]??{}:undefined};
 }
 function prepJoin(w){
  let changed=false;
  if(!w.qr){w.qr=id();changed=true}
  if(!/^\d{6}$/.test(w.joinCode||'')){
   const used=new Set(db.courses.flatMap(c=>c.weeks).filter(x=>x!==w&&x.phase!=='ended').map(x=>x.joinCode));
   if(used.size>=1000000)fail('참여 코드가 모두 사용 중입니다.',503);
   do{w.joinCode=String(crypto.randomInt(1000000)).padStart(6,'0')}while(used.has(w.joinCode));
   changed=true
  }
  return changed
 }
 function joinImage(c,w,origin){const href=origin+'/lms.html?course='+encodeURIComponent(c.id)+'&week='+encodeURIComponent(w.id)+'&qr='+w.qr;const q=new QRCode(-1,1);q.addData(href);q.make();return {href,matrix:q.modules}}
 function admitStudent(a,c,w){
   if(record(w,a.email).kicked)fail('퇴장 처리된 계정입니다.',403);
   if(!['present','late'].includes(record(w,a.email).status))w.attendance[a.email]={status:'present',at:now()};
   save();return viewWeek(a,c,w)
 }
 function dispatch(op,b,token,origin='http://127.0.0.1:4173'){
  if(op==='departments')return departments.map(({id,name})=>({id,name}));
  if(op==='sendOtp'){const e=email(b.email),challenge=id();challenges.set(challenge,{email:e,expires:Date.now()+600000,verified:false});return {challenge,demo:true}}
  if(op==='verifyOtp'){const ch=challenges.get(b.challenge);if(!ch||ch.email!==email(b.email)||ch.expires<Date.now()||String(b.code)!==otp)fail('시연 인증번호 또는 유효 시간이 올바르지 않습니다.');ch.verified=true;return {verified:true,verificationId:b.challenge}}
  if(op==='register'){
   const e=email(b.email),ch=challenges.get(b.verificationId),dept=departments.find(d=>d.id===b.department);
   if(!ch||!ch.verified||ch.email!==e||ch.expires<Date.now())fail('이메일 인증을 먼저 완료하세요.');
   if(account(e))fail('이미 가입된 이메일입니다.');if(!dept||b.departmentCode!==dept.code)fail('학과 인증코드를 확인하세요.');
   if(!['student','teacher'].includes(b.role)||b.password!==password||!clean(b.name,40))fail('시연 계정 정보를 확인하세요.');
   const grade=Number(b.grade||2),section=clean(b.section||'A',2);if(![1,2,3,4].includes(grade)||!['A','B','C','D'].includes(section))fail('학년과 분반을 확인하세요.');
   const approved=b.role==='student'||db.preapproved.some(x=>x.email===e&&x.department===dept.id);
   const a={email:e,name:clean(b.name,40),role:b.role,department:dept.id,status:approved?'approved':'pending',grade,section};db.accounts.push(a);autoEnroll(a);challenges.delete(b.verificationId);save();return loginSession(a)
  }
  if(op==='login'){const a=account(email(b.email));if(!a||a.role!==b.role||b.password!==password)fail('시연 계정 또는 비밀번호가 일치하지 않습니다.',401);return loginSession(a)}
  if(op==='logout'){sessions.delete(token);return {}}
  const a=actor(token,op!=='status');
  if(op==='status')return copy(a);
  if(op==='dashboard'){return {account:copy(a),courses:db.courses.filter(c=>canCourse(a,c)).map(c=>card(c,a)),notifications:db.notifications.filter(n=>n.email===a.email).slice().reverse(),notices:db.notices.filter(n=>targetNotice(a,n)).map(n=>({...n,read:(n.readBy||[]).includes(a.email),readBy:undefined,editable:noticeAuth(a,n)})).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.at.localeCompare(a.at))}}
  if(op==='noticeRead'){const n=db.notices.find(x=>x.id===b.id&&targetNotice(a,x));if(!n)fail('공지를 찾을 수 없습니다.',404);n.readBy??=[];if(!n.readBy.includes(a.email))n.readBy.push(a.email);save();return {}}
  if(op==='notificationRead'){const n=db.notifications.find(n=>n.id===b.id&&n.email===a.email);if(!n)fail('알림을 찾을 수 없습니다.',404);n.read=true;save();return {}}
  if(op==='noticeSave'){
   role(a,'admin','chair','teacher');const previous=b.id?db.notices.find(n=>n.id===b.id):null;
   if(b.id&&(!previous||!noticeAuth(a,previous)))fail('수정 권한이 없습니다.',403);
   const scope=a.role==='admin'?'all':a.role==='chair'?'department':'course';
   const c=scope==='course'?course(a,b.course):null;
   if(c&&!isTeacher(a,c))fail('담당 과목만 공지할 수 있습니다.',403);
   if(!clean(b.title)||!clean(b.body,3000))fail('제목과 내용을 입력하세요.');
   const n={id:previous?.id||id(),author:a.email,authorName:a.name,scope,department:a.department,course:c?.id,courseTitle:c?.title,title:clean(b.title),body:clean(b.body,3000),pinned:!!b.pinned,at:now(),readBy:[]};
   if(previous)db.notices=db.notices.map(x=>x.id===n.id?n:x);else db.notices.push(n);
   notify(db.accounts.filter(x=>x.email!==a.email&&targetNotice(x,n)).map(x=>x.email),n.title,'새 공지사항','notice:'+n.id,{page:'notices'});save();return n.id
  }
  if(op==='noticeDelete'){const n=db.notices.find(n=>n.id===b.id);if(!n||!noticeAuth(a,n))fail('삭제 권한이 없습니다.',403);db.notices=db.notices.filter(x=>x!==n);save();return {}}
  if(op==='adminList'){role(a,'admin','chair');return {accounts:db.accounts.filter(x=>a.role==='admin'||x.department===a.department),preapproved:db.preapproved.filter(x=>a.role==='admin'||x.department===a.department),departments:departments.map(({id,name})=>({id,name}))}}
  if(op==='chairGrant'){role(a,'admin');const t=account(email(b.email));if(!t||t.role!=='teacher'||t.status!=='approved')fail('승인된 교수자만 학과장으로 지정할 수 있습니다.');if(db.accounts.some(x=>x.role==='chair'&&x.department===t.department))fail('이미 학과장이 있습니다. 회수 정책은 미확정입니다.');t.role='chair';save();return {}}
  if(op==='approveTeacher'){role(a,'chair');const t=account(email(b.email));if(!t||t.role!=='teacher'||t.department!==a.department||t.status!=='pending'||!['approved','rejected'].includes(b.status))fail('해당 승인 요청을 처리할 수 없습니다.',403);t.status=b.status;save();return {}}
  if(op==='preapprove'){role(a,'chair');const e=email(b.email);if(!db.preapproved.some(x=>x.email===e&&x.department===a.department))db.preapproved.push({email:e,department:a.department});save();return {}}
  if(op==='enroll'){role(a,'student');const c=db.courses.find(c=>c.code===clean(b.code).toUpperCase());if(!c)fail('과목 코드를 확인하세요.');if(!c.members.includes(a.email))c.members.push(a.email);save();return c.id}
  if(op==='courseCreate'){role(a,'teacher');if(!clean(b.title))fail('과목명을 입력하세요.');const grade=Number(b.grade),section=clean(b.section,2);if(![1,2,3,4].includes(grade)||!['A','B','C','D'].includes(section))fail('학년·분반을 확인하세요.');
   const c={id:id(),title:clean(b.title),teacher:a.email,department:a.department,grade,section,auto:!!b.auto,code:'XRAY-'+id().slice(0,8).toUpperCase(),members:[],weeks:[]};db.courses.push(c);for(const x of db.accounts)autoEnroll(x);save();return c.id}
  if(op==='joinCode'){
   role(a,'student');
   const cutoff=Date.now()-60000, attempts=(joinAttempts.get(a.email)||[]).filter(t=>t>cutoff);
   if(attempts.length>=8)fail('참여 코드 입력 횟수를 초과했습니다. 1분 후 다시 시도하세요.',429);
   const rejectCode=()=>{attempts.push(Date.now());joinAttempts.set(a.email,attempts);fail('입장 가능한 강의가 없거나 코드가 올바르지 않습니다.')};
   if(typeof b.code!=='string'||!/^\d{6}$/.test(b.code)||(!!b.course!==!!b.week))rejectCode();
   const matches=[];
   for(const c of db.courses.filter(c=>enrolled(a,c)&&(!b.course||c.id===b.course))){
    for(const w of c.weeks.filter(w=>(!b.week||w.id===b.week)&&state(w)==='qr'&&w.joinCode===b.code))matches.push({c,w})
   }
   if(matches.length!==1)rejectCode();
   const {c,w}=matches[0],result=admitStudent(a,c,w);joinAttempts.delete(a.email);
   return {course:c.id,week:w.id,access:result.access}
  }
  const c=course(a,b.course);
  if(op==='course')return {...card(c,a),members:isTeacher(a,c)?c.members.map(e=>({email:e,name:account(e)?.name??e})):undefined};
  if(op==='weekCreate'||op==='courseEdit'){if(!isTeacher(a,c))fail('수정 권한이 없습니다.',403);
   if(!clean(b.title))fail('제목을 입력하세요.');if(op==='courseEdit'){c.title=clean(b.title);save();return {}}
   const number=Number(b.number);if(!Number.isInteger(number)||number<1||number>52||c.weeks.some(w=>w.number===number)||!/^\d{4}-\d{2}-\d{2}$/.test(b.date))fail('주차와 날짜를 확인하세요.');
   const w=week(number,clean(b.title),b.date);c.weeks.push(w);c.weeks.sort((a,b)=>a.number-b.number);save();return w.id
  }
  const w=lecture(c,b.week);
  if(op==='week')return viewWeek(a,c,w);
  if(op==='joinQr'){
   role(a,'student');if(state(w)!=='qr'||!w.qr||b.nonce!==w.qr)fail('종료되었거나 올바르지 않은 QR입니다.');
   return admitStudent(a,c,w)
  }
  if(op==='late'){role(a,'student');if(state(w)!=='late'||record(w,a.email).status!=='none'||record(w,a.email).kicked)fail('지각 신청을 할 수 없는 상태입니다.');
    w.attendance[a.email]={status:'pending',at:now()};notify([c.teacher],a.name+' 지각 신청',w.title,'late:'+w.id+':'+a.email,{course:c.id,week:w.id});save();return viewWeek(a,c,w)
  }
  if(op==='heartbeat'||op==='leave'){role(a,'student');if(!canLive(w,a.email))fail('강의실 입장 권한이 없습니다.',403);const r=record(w,a.email);
    if(op==='leave'){if(r.lastSeen){event(w,a.email,'퇴장');r.lastSeen=0;save()}return {}}
    if(!r.lastSeen||Date.now()-r.lastSeen>=20000){if(r.lastSeen)event(w,a.email,'연결 끊김(시간 초과)');event(w,a.email,r.entered?'재접속':'입장');r.entered=true;}
    r.lastSeen=Date.now();save();return viewWeek(a,c,w)
  }
  if(op==='vote'||op==='review'){role(a,'student');if(!['yes','no'].includes(b.answer)||!w.graph?.nodes.some(n=>n.id===b.topic&&n.kind!=='title'))fail('주제와 응답을 확인하세요.');
   if(op==='vote'){if(!canLive(w,a.email)||b.topic!==w.active||b.revision!==w.revision)fail('입장 권한 또는 현재 주제가 변경되었습니다.',403);(w.votes[b.topic]??={})[a.email]={answer:b.answer,comment:b.answer==='no'?clean(b.comment,1000):'',at:now()}}
   else{if(state(w)!=='ended')fail('종료된 강의만 복습할 수 있습니다.');(w.review[a.email]??={})[b.topic]={answer:b.answer,at:now()}}
   save();return viewWeek(a,c,w)
  }
  if(op==='fileGet'){const f=w.files.find(f=>f.id===b.file);if(!f||(!isTeacher(a,c)&&state(w)!=='ended'&&!canLive(w,a.email)))fail('자료 접근 권한이 없습니다.',403);if(b.download&&!f.download&&!isTeacher(a,c))fail('다운로드가 제한된 자료입니다.',403);return f}
  if(!isTeacher(a,c))fail('담당 교수자만 사용할 수 있습니다.',403);
  if(op==='weekEdit'){if(w.phase==='ended')fail('종료된 강의 일정은 변경할 수 없습니다.');if(w.phase!=='idle')fail('출석 진행 중에는 일정을 변경할 수 없습니다.');if(!clean(b.title)||!/^\d{4}-\d{2}-\d{2}$/.test(b.date))fail('강의 제목과 날짜를 확인하세요.');w.title=clean(b.title);w.date=b.date;notify(c.members,w.title+' 일정 변경',w.date,'date:'+w.id+':'+w.date,{course:c.id,week:w.id})}
  else if(op==='weekSchedule'){if(w.phase!=='idle')fail('출석 진행 전 강의만 잠금 설정을 변경할 수 있습니다.');if(![true,false,null].includes(b.manual))fail('개방 상태를 확인하세요.');w.manual=b.manual}
  else if(op==='prepareJoin'){if(!['locked','waiting','qr'].includes(state(w)))fail('입장 인증은 이미 종료되었습니다.');if(prepJoin(w))save();return {state:state(w),code:w.joinCode,...joinImage(c,w,origin)}}
  else if(op==='qrStart'){if(state(w)!=='waiting')fail('출석 대기 상태에서 시작하세요.');prepJoin(w);w.phase='qr'}
  else if(op==='qrStop'){if(state(w)!=='qr')fail('활성 QR을 확인하세요.');w.phase='late';w.qr=null;w.joinCode=null}
  else if(op==='attendance'){if(!c.members.includes(b.email)||!['present','late','absent'].includes(b.status))fail('학생 또는 출결 값을 확인하세요.');const r=record(w,b.email);if(b.decision&&r.status!=='pending')fail('승인 대기 요청이 아닙니다.');if(b.decision&&state(w)!=='late')fail('출석 승인 가능 상태가 아닙니다.');w.attendance[b.email]={...r,status:b.status,at:r.at||now(),updated:now()};event(w,b.email,'출결 수정: '+b.status);if(b.decision)notify([b.email],b.status==='late'?'지각 승인 완료':'지각 신청 거절',w.title,'decision:'+w.id+':'+b.email,{course:c.id,week:w.id})}
  else if(op==='kick'){if(!c.members.includes(b.email))fail('수강생을 확인하세요.');w.attendance[b.email]={...record(w,b.email),kicked:true,lastSeen:0};event(w,b.email,'강제 퇴장')}
  else if(op==='select'){if(!['qr','late'].includes(state(w))||!w.graph?.nodes.some(n=>n.id===b.topic&&n.kind!=='title'))fail('강의 진행 중인 개념을 선택하세요.');if(w.active!==b.topic){w.active=b.topic;w.revision=id()}}
  else if(op==='finish'){if(!['qr','late'].includes(state(w)))fail('강의를 시작한 후 종료하세요.');w.phase='ended';w.qr=null;w.joinCode=null;for(const e of c.members){const r=record(w,e);if(!['present','late'].includes(r.status))w.attendance[e]={...r,status:'absent',at:r.at||now()};if(r.lastSeen){event(w,e,'강의 종료');r.lastSeen=0}}}
  else if(op==='graphManual'){if(w.phase!=='idle')fail('강의 시작 전에 개념을 등록하세요.');const topics=String(b.topics||'').split('\n').map(x=>clean(x,100)).filter(Boolean).slice(0,40);if(!topics.length)fail('개념을 한 줄에 하나씩 입력하세요.');const root={id:'root',kind:'title',label:w.title,content:'직접 등록한 강의 개념'};w.graph={method:'manual',nodes:[root,...topics.map((label,i)=>({id:'t'+i,kind:'topic',label,content:label,details:[]}))],edges:topics.map((_,i)=>({source:'root',target:'t'+i}))}}
  else if(op==='fileAdd'){const name=clean(b.name,160), ext=name.split('.').pop().toLowerCase();if(!['pdf','ppt','pptx'].includes(ext)||!name||!/^([A-Za-z0-9+/]+={0,2})$/.test(b.data||'')||b.data.length>7000000)fail('PDF/PPT/PPTX, 최대 5MB 파일을 사용하세요.');const bytes=Buffer.from(b.data,'base64');if(ext==='pdf'&&!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))fail('PDF 파일 형식을 확인하세요.');if(ext==='pptx'&&!bytes.subarray(0,2).equals(Buffer.from('PK')))fail('PPTX 파일 형식을 확인하세요.');w.files.push({id:id(),name,ext,size:bytes.length,download:!!b.download,data:b.data});}
  else if(op==='filePermission'){const f=w.files.find(f=>f.id===b.file);if(!f)fail('자료가 없습니다.');f.download=!!b.download}
  else if(op==='qrImage'){if(state(w)!=='qr')fail('QR이 활성화되지 않았습니다.');return joinImage(c,w,origin)}
  else fail('지원하지 않는 요청입니다.',404);
  save();return viewWeek(a,c,w)
 }
 return {dispatch,snapshot};
}
module.exports={createLms,createLmsFromSnapshot};
// XRay-entry-server-v1
