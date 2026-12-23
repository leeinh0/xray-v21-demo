'use strict';
const $=id=>document.getElementById(id),app=$('app'),q=new URLSearchParams(location.search);
const cid=q.get('course'),wid=q.get('week'),page=q.get('page')||'home';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={locked:'개방 예정',waiting:'출석 대기',qr:'QR 출석 중',late:'강의 진행 중',ended:'복습 가능',none:'미출석',pending:'승인 대기',present:'출석',absent:'결석',approved:'승인 완료',rejected:'거절',student:'수강생',teacher:'교수자',chair:'학과장',admin:'관리자',all:'전체',department:'학과',course:'과목'};
const dept={architecture:'건축과',interior:'실내건축과'};
const statusText=x=>labels[x]??x, attendanceText=x=>x==='late'?'지각':statusText(x);
const tag=(x,t=statusText(x))=>'<span class="tag '+(['present','ended','approved'].includes(x)?'good':['absent','rejected'].includes(x)?'bad':['locked','none'].includes(x)?'dim':'')+'">'+esc(t)+'</span>';
const url=(c,w,p)=>'/lms.html?'+new URLSearchParams({...c&&{course:c},...w&&{week:w},...p&&{page:p}});
const btn=(label,op,cls='',extra={})=>'<button type="button" class="'+cls+'" data-op="'+op+'" '+Object.entries(extra).map(([k,v])=>'data-'+k+'="'+esc(v)+'"').join(' ')+'>'+esc(label)+'</button>';
const heading=(title,desc='',extra='')=>'<div class="heading"><div><h1>'+esc(title)+'</h1><p class="muted">'+esc(desc)+'</p></div>'+extra+'</div>';
const empty=t=>'<div class="empty">'+esc(t)+'</div>';
const field=(name,label,type='text',value='',attrs='')=>'<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+' required></label>';
const select=(name,label,options,sel)=>'<label>'+esc(label)+'<select name="'+name+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'" '+(String(v)===String(sel)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const form=(op,content,submit)=>'<form data-form="'+op+'">'+content+'<button type="submit">'+submit+'</button></form>';
const detail=(summary,body)=>'<details class="details"><summary>'+summary+'</summary><div style="margin-top:12px">'+body+'</div></details>';
let me,dash,c,w,qrImage=null,selected=null,expanded=null,zoom=1,signature='',working=false,poll=null,editNotice=null;
const isTeacher=()=>me?.role==='teacher';
function toast(t){$('toast').textContent=t;$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',3500)}
function linkTo(l={}){return url(l.course,l.week,l.page)}
function nav(){const items=[['home','내 과목'],['notices','공지사항'],['notifications','알림']];if(['chair','admin'].includes(me.role))items.push(['admin','계정 관리']);if(me.role==='student')items.push(['records','내 학습 기록']);$('nav').innerHTML=items.map(([p,t])=>'<a class="'+((!cid&&page===p)||(cid&&p==='home')?'active':'')+'" href="'+url(null,null,p)+'">'+t+'</a>').join('')+'<a href="/legacy.html">기존 시연 화면</a>';$('who').textContent=me.name+' · '+statusText(me.role);$('bell').textContent='알림 '+dash.notifications.filter(n=>!n.read).length}
function home(){
 const controls=isTeacher()?detail('과목 생성',form('courseCreate',field('title','과목명')+'<div class="formgrid">'+select('grade','학년',[[1,'1학년'],[2,'2학년'],[3,'3학년'],[4,'4학년']],2)+select('section','분반',[['A','A반'],['B','B반'],['C','C반'],['D','D반']],'A')+'</div><label><input style="width:auto" type="checkbox" name="auto" checked> 자동 배정</label>','과목 생성')):me.role==='student'?detail('과목 코드로 추가 등록',form('enroll',field('code','수강 코드'),'등록')):'';
 return heading(isTeacher()?'담당 과목':'내 수강 과목',dept[me.department]+' · '+(isTeacher()?'교수자':me.grade+'학년 '+me.section+'반'))+(dash.notices.find(n=>n.pinned)?'<div class="notice"><b>중요 공지</b> · '+esc(dash.notices.find(n=>n.pinned).title)+' <a href="'+url(null,null,'notices')+'">확인</a></div>':'')+(me.role==='student'?window.XRayJoinStudent.card():'')+'<div class="cards">'+dash.courses.map(c=>'<a class="course-card" href="'+url(c.id)+'"><div class="course-cover"><i></i>'+esc(c.title)+'</div><div class="course-body"><b>'+esc(c.teacher)+'</b><p class="muted">'+esc(dept[c.department])+' · '+c.grade+'학년 '+esc(c.section)+'반</p><div class="row"><span>'+c.weeks.length+'개 강의</span><span style="color:var(--primary)">열기 →</span></div></div></a>').join('')+'</div>'+(dash.courses.length?'':empty('등록된 과목이 없습니다.'))+'<div class="panel" style="margin-top:15px">'+(controls||'시연 관리 메뉴에서 공지 및 계정 관리가 가능합니다.')+'</div>'
}
function coursePage(){
 const teacher=isTeacher(), rows=c.weeks.map(x=>'<div class="row listrow"><div><small>'+x.number+'주차 · '+esc(x.date)+'</small><h3>'+esc(x.title)+'</h3></div><div class="actions">'+tag(x.state)+(teacher?'':tag(x.attendance,attendanceText(x.attendance)))+'<a class="button secondary" href="'+url(c.id,x.id)+'">열기 →</a></div></div>').join('');
 return '<a href="/lms.html">← 내 과목</a>'+heading(c.title,c.teacher+' · '+dept[c.department]+' '+c.grade+'학년 '+c.section+'반')+(teacher?'<div class="panel"><div class="row"><b>수강 코드: '+esc(c.code)+'</b><span class="muted">수강생 '+c.members.length+'명</span></div>'+detail('과목명 수정',form('courseEdit',field('title','과목명','text',c.title),'수정'))+detail('주차별 강의 추가',form('weekCreate','<div class="formgrid">'+field('number','주차','number',c.weeks.length+1,'min="1" max="52"')+field('date','예정일','date',new Date().toISOString().slice(0,10))+'</div>'+field('title','강의 제목'),'강의 추가'))+'<div class="actions">'+btn('학기 출결·통계 CSV','export')+'</div></div>':'')+'<section class="panel"><h2>주차별 강의</h2>'+rows+(rows?'':empty('등록된 강의가 없습니다.'))+'</section>'+(teacher?'<section class="panel"><h2>수강생</h2>'+c.members.map(m=>'<div class="row listrow"><b>'+esc(m.name)+'</b><small>'+esc(m.email)+'</small></div>').join('')+'</section>':'')
}
function notices(){
 const editor=['teacher','chair','admin'].includes(me.role)?'<section class="panel"><h2>'+ (editNotice?'공지 수정':'공지 작성')+'</h2>'+form('noticeSave',(editNotice?'<input type="hidden" name="id" value="'+esc(editNotice.id)+'">':'')+(isTeacher()?select('course','과목',dash.courses.map(c=>[c.id,c.title]),editNotice?.course):'')+field('title','제목','text',editNotice?.title||'')+'<label>내용<textarea name="body" required>'+esc(editNotice?.body||'')+'</textarea></label><label><input type="checkbox" style="width:auto" name="pinned" '+(editNotice?.pinned?'checked':'')+'> 중요 공지 상단 고정</label>','저장')+'</section>':'';
 return heading('공지사항','전체 · 학과 · 과목')+editor+'<section class="panel">'+dash.notices.map(n=>'<div class="listrow"><div class="row"><div class="actions">'+tag(n.scope,statusText(n.scope))+(n.pinned?tag('','중요'):'')+(!n.read?tag('','새 공지'):'')+'</div><small>'+esc(n.at.slice(0,10))+'</small></div><h3>'+esc(n.title)+'</h3><small>'+esc(n.authorName)+' '+esc(n.courseTitle||'')+'</small><p class="concept-body">'+esc(n.body)+'</p><div class="actions">'+(!n.read?btn('읽음 표시','noticeRead','secondary',{id:n.id}):'')+(n.editable?btn('수정','noticeEdit','secondary',{id:n.id})+btn('삭제','noticeDelete','danger',{id:n.id}):'')+'</div></div>').join('')+(dash.notices.length?'':empty('등록된 공지사항이 없습니다.'))+'</section>'
}
function notifications(){return heading('알림','개인별 공지 및 강의 관련 알림')+'<section class="panel">'+dash.notifications.map(n=>'<div class="row listrow"><div><h3>'+esc(n.title)+' '+(!n.read?tag('','새 알림'):'')+'</h3><small>'+esc(n.detail)+' · '+esc(n.at.slice(0,16).replace('T',' '))+'</small></div><div class="actions"><a class="button secondary" href="'+linkTo(n.link)+'">열기</a>'+(!n.read?btn('읽음','notificationRead','secondary',{id:n.id}):'')+'</div></div>').join('')+(dash.notifications.length?'':empty('알림이 없습니다.'))+'</section>'}
async function adminPage(){const d=await api('adminList');return heading('계정 관리','가상 학과 승인 및 사전 등록')+(me.role==='chair'?'<section class="panel"><h2>교수자 사전 승인 이메일</h2>'+form('preapprove',field('email','가상 이메일','email'),'사전 등록')+d.preapproved.map(x=>'<p>'+esc(x.email)+'</p>').join('')+'</section>':'')+'<section class="panel"><h2>계정 목록</h2>'+d.accounts.map(a=>'<div class="row listrow"><div><b>'+esc(a.name)+'</b><br><small>'+esc(a.email)+' · '+statusText(a.role)+'</small></div><div class="actions">'+tag(a.status)+(a.role==='teacher'&&a.status==='pending'&&me.role==='chair'?btn('승인','approveTeacher','good',{email:a.email,status:'approved'})+btn('거절','approveTeacher','danger',{email:a.email,status:'rejected'}):'')+(me.role==='admin'&&a.role==='teacher'&&a.status==='approved'&&!d.accounts.some(x=>x.role==='chair'&&x.department===a.department)?btn('학과장 지정','chairGrant','secondary',{email:a.email}):'')+'</div></div>').join('')+'</section>'}
async function records(){let html=heading('내 학습 기록','출결 및 종료된 강의의 개인 복습');for(const course of dash.courses){html+='<section class="panel"><h2>'+esc(course.title)+'</h2>'+course.weeks.map(x=>'<div class="row listrow"><span>'+x.number+'주차 · '+esc(x.title)+'</span><div class="actions">'+tag(x.attendance,attendanceText(x.attendance))+(x.state==='ended'?'<a href="'+url(course.id,x.id)+'">복습</a>':'')+'</div></div>').join('')+'</section>'}return html}
function files(){return '<section class="panel filetable"><h2>강의 자료</h2>'+w.files.map(f=>'<div class="row"><div><b>'+esc(f.name)+'</b><br><small>'+Math.round(f.size/1024)+' KB</small></div><div class="actions">'+(f.ext==='pdf'?btn('열람','fileView','secondary',{file:f.id}):'<small>PowerPoint 원본</small>')+(f.download||w.teacher?btn('다운로드','fileDownload','secondary',{file:f.id}):tag('locked','다운로드 제한'))+(w.teacher?btn(f.download?'다운로드 제한':'다운로드 허용','filePermission','secondary',{file:f.id,download:!f.download}):'')+'</div></div>').join('')+(w.files.length?'':empty('등록된 원본 자료가 없습니다. 기존 분석 개념은 열람할 수 있습니다.'))+(w.teacher?detail('자료 등록',form('fileAdd','<label>PDF / PPT / PPTX (최대 5MB)<input type="file" name="file" accept=".pdf,.ppt,.pptx" required></label><label><input style="width:auto" type="checkbox" name="download" checked> 다운로드 허용</label>','등록'))+'<small>실제 AI 자동 분석은 미연결입니다. 기존 분석 지도 또는 수동 개념 입력을 사용합니다.</small>':'')+'</section>'}
function teacherWeek(){
 let controls='';
 if(w.state==='locked'||w.state==='waiting'){controls=btn('수업 시작 · 출석 인증','qrStart')+btn('지정일 자동','weekSchedule','secondary',{manual:'null'})+btn('지금 개방','weekSchedule','secondary',{manual:'true'})+btn('잠금','weekSchedule','secondary',{manual:'false'})}
 if(w.state==='qr')controls=btn('출석 인증 종료','qrStop')+btn('강의 종료','finish','danger');
 if(w.state==='late')controls=btn('강의 종료','finish','danger');
 return '<section class="panel"><h2>강의 및 출석 관리</h2><div class="actions">'+controls+(window.XRayQrReopen?.controls(w)||'')+'</div>'+ (window.XRayQrReopen?.latePanel(w)||'')+window.XRayJoinTeacher.panel(w)+(['locked','waiting'].includes(w.state)?detail('일정 변경',form('weekEdit',field('title','제목','text',w.title)+field('date','개방 날짜','date',w.date),'저장'))+detail('개념 직접 등록',form('graphManual','<label>개념을 한 줄에 하나씩 입력<textarea name="topics" required placeholder="노상주차장&#10;노외주차장"></textarea></label>','개념 저장')):'')+'</section>'
}
function attendance(){const r=w.roster||[],count=s=>r.filter(a=>a.status===s).length;return '<section class="panel"><h2>수강생 출결</h2><div class="stats"><div class="stat good"><b>'+count('present')+'</b>출석</div><div class="stat"><b>'+count('late')+'</b>지각</div><div class="stat bad"><b>'+count('absent')+'</b>결석</div></div><p class="muted">승인 대기 '+count('pending')+'명 · 미확인 '+count('none')+'명</p>'+r.map(a=>'<div class="listrow"><div class="row"><div><b>'+esc(a.name)+'</b><small> · '+esc(a.email)+'</small></div><div class="actions">'+tag(a.status,attendanceText(a.status))+tag(a.connected?'present':'none',a.kicked?'퇴장됨':a.connected?'접속 중':'미접속')+'</div></div><div class="actions" style="margin-top:8px">'+(a.status==='pending'?btn('지각 승인','attendance','good',{email:a.email,status:'late',decision:'true'})+btn('거절','attendance','danger',{email:a.email,status:'absent',decision:'true'}):btn('출석','attendance','secondary',{email:a.email,status:'present'})+btn('지각','attendance','secondary',{email:a.email,status:'late'})+btn('결석','attendance','secondary',{email:a.email,status:'absent'}))+(!a.kicked&&['qr','late'].includes(w.state)?btn('강제 퇴장','kick','danger',{email:a.email}):'')+'</div></div>').join('')+detail('퇴장·재접속 이력',w.events.map(e=>'<p class="muted">'+esc(e.at.slice(0,19).replace('T',' '))+' · '+esc(e.email)+' · '+esc(e.type)+'</p>').join('')||empty('접속 이력 없음'))+'</section>'}
function graphArea(){
 if(!w.graph)return '<section class="panel">'+empty('개념 지도가 아직 등록되지 않았습니다.')+'</section>';
 return '<div class="livegrid"><section class="panel"><div class="row"><h2>강의 개념 지도</h2><div class="actions">'+btn('−','zoomOut','secondary')+'<span id="zoom">'+Math.round(zoom*100)+'%</span>'+btn('+','zoomIn','secondary')+btn('전체','zoomReset','secondary')+'</div></div><div id="graphWrap" class="graph-wrap"></div><div id="concept" style="margin-top:12px"></div></section><div id="graphside"></div></div>'
}
function graphRender(){
 if(!$('graphWrap')||!w.graph)return;
 const graph=w.graph;
 if(!selected)selected=w.active||graph.nodes[0]?.id;
 if(!w.teacher&&w.state!=='ended'&&w.active&&lastActive!==w.active){selected=w.active;expanded=XRayMap.path(graph,selected).find(n=>n.kind==='section')?.id}
 lastActive=w.active;
 XRayMap.render($('graphWrap'),{graph,mode:w.teacher?'teacher':'student',activeId:w.active,selectedId:selected,expandedId:expanded,stats:w.stats||[],topics:graph.nodes.filter(n=>n.kind!=='title').map(n=>n.id),onPick:async nodeId=>{
   selected=nodeId;expanded=XRayMap.path(graph,nodeId).find(n=>n.kind==='section')?.id??null;
   if(w.teacher&&['qr','late'].includes(w.state)&&graph.nodes.find(n=>n.id===nodeId)?.kind==='topic'){await act('select',{topic:nodeId});return}graphRender()
 }});
 XRayMap.setZoom($('graphWrap'),zoom);
 const n=XRayMap.node(graph,selected);$('concept').innerHTML='<h3>'+esc(n?.label)+'</h3><p class="concept-body">'+esc(n?.content)+'</p><div id="details"></div>';XRayMap.details($('details'),n);
 if(w.teacher){const st=w.stats.find(s=>s.topic===w.active);const p=x=>Math.round(x||0)+'%';$('graphside').innerHTML='<section class="panel"><small>현재 강의 주제</small><h2>'+esc(XRayMap.node(graph,w.active)?.label||'주제 선택 대기')+'</h2><div class="stats"><div class="stat good"><b>'+p(st?.yesPercent)+'</b>이해</div><div class="stat bad"><b>'+p(st?.noPercent)+'</b>이해 안 됨</div><div class="stat"><b>'+(st?.unanswered??c.members.length)+'</b>미응답</div></div><p class="muted">등록 수강생 '+c.members.length+'명 기준 · 학생 직접 선택</p></section><section class="panel"><h2>미이해 주제 순위</h2>'+w.stats.map((s,i)=>'<div class="row listrow"><span>'+(i+1)+'. '+esc(XRayMap.node(graph,s.topic)?.label)+'</span><b style="color:var(--bad)">'+p(s.noPercent)+'</b></div>').join('')+(w.stats.length?'':empty('응답을 기다립니다.'))+'</section><section class="panel"><h2>현재 주제 의견</h2>'+(st?.comments.map(x=>'<p class="notice">'+esc(x)+'</p>').join('')||empty('추가 의견 없음'))+'</section>'
 }else if(w.state==='ended'){
  const can=n&&n.kind!=='title',before=w.myVotes?.[selected]?.answer,after=w.review?.[selected]?.answer;
  $('graphside').innerHTML='<section class="panel"><h2>복습 모드</h2><p class="muted">강의 응답과 별도로 저장됩니다.</p><h3>'+esc(n?.label)+'</h3><p>강의 당시: '+esc(before==='yes'?'이해':before==='no'?'이해 안 됨':'기록 없음')+'</p><p>복습: '+esc(after==='yes'?'이해':after==='no'?'이해 안 됨':'미응답')+'</p>'+(can?'<div class="actions">'+btn('이해','review','good',{answer:'yes'})+btn('이해 안 됨','review','danger',{answer:'no'})+'</div>':'<p class="muted">세부 개념을 선택하세요.</p>')+'</section>'
 }else{
  const allowed=selected===w.active&&!!selected;const vote=w.myVotes?.[selected];$('graphside').innerHTML='<section class="panel"><small>현재 강의 주제</small><h2>'+esc(XRayMap.node(graph,w.active)?.label||'교수자 주제 선택 대기')+'</h2>'+(allowed?'<form id="voteform"><label>의견 (선택)<textarea id="comment" placeholder="이해되지 않은 내용을 적어 주세요.">'+esc(vote?.comment||'')+'</textarea></label><div class="actions">'+btn('이해','vote','good',{answer:'yes'})+btn('이해 안 됨','vote','danger',{answer:'no'})+'</div></form><p class="muted">내 응답: '+esc(vote?.answer==='yes'?'이해':vote?.answer==='no'?'이해 안 됨':'미응답')+'</p>':'<p class="muted">현재 설명 중인 개념을 선택하면 응답할 수 있습니다.</p>'+btn('현재 강의 주제로','current','secondary'))+'</section>'
 }
}
let lastActive=null;
function weekPage(){
 let body='<a href="'+url(c.id)+'">← '+esc(c.title)+' 주차 목록</a>'+heading(w.number+'주차 · '+w.title,w.date+' · '+(w.teacher?'교수자 강의실':'수강생 강의실'),tag(w.state));
 if(w.teacher)return body+teacherWeek()+graphArea()+attendance()+files();
 if(!w.access&&w.state==='qr'&&!w.kicked)return body+window.XRayJoinStudent.card({course:cid,week:wid});
 if(!w.access){let t=w.kicked?'교수자가 강제 퇴장시킨 상태입니다.':w.state==='locked'?'개방 예정일을 기다려 주세요.':w.state==='waiting'?'교수자의 출석 인증 시작을 기다려 주세요.':w.state==='qr'?'교수자가 표시한 출석 QR을 휴대폰 카메라로 인증하세요.':w.attendance==='pending'?'교수자의 지각 신청 승인을 기다리고 있습니다.':w.attendance==='absent'?'지각 신청이 거절되었거나 결석 처리되었습니다.':'QR·코드 인증이 종료되었습니다. 교수자에게 지각 입장을 신청할 수 있습니다.';
  return body+'<section class="panel"><h2>'+ (w.state==='locked'?'강의 잠금':'입장 안내')+'</h2><p>'+esc(t)+'</p>'+(w.state==='late'&&w.attendance==='none'&&!w.kicked?btn('지각 입장 신청','late'):'')+' '+btn('새로고침','refresh','secondary')+'</section>'
 }
 return body+graphArea()+files()
}
async function render(){nav();if(wid){app.innerHTML=weekPage();graphRender();if(w.teacher)window.XRayQrReopen?.mount({w,cid,wid,api,toast});if(w.teacher)await window.XRayJoinTeacher.hydrate({w,cid,wid,api})}
 else if(cid)app.innerHTML=coursePage();else if(page==='notices')app.innerHTML=notices();else if(page==='notifications')app.innerHTML=notifications();else if(page==='admin')app.innerHTML=await adminPage();else if(page==='records')app.innerHTML=await records();else app.innerHTML=home()
}
async function refresh(force=false){
 if(working)return;
 dash=await api('dashboard');me=dash.account;
 if(cid)c=await api('course',{course:cid});
 const previous=w;if(wid)w=await api('week',{course:cid,week:wid});
 if(previous&&w&&(previous.revision!==w.revision||previous.access!==w.access||previous.state!==w.state))force=true;
 let next=JSON.stringify([dash,c,w]);if(force||next!==signature){const focus=document.activeElement;const editing=focus&&['INPUT','TEXTAREA','SELECT'].includes(focus.tagName);if(force||!editing){signature=next;await render()}}else nav()
}
async function act(op,b={}){if(working)return;working=true;try{const r=await api(op,{course:cid,week:wid,...b});working=false;await refresh(true);return r}catch(e){toast(e.message);working=false}}
function downloadBlob(name,blob,open=false){const link=URL.createObjectURL(blob);if(open){const x=window.open(link,'_blank','noopener');if(!x)toast('PDF는 새 탭에서 열립니다.');setTimeout(()=>URL.revokeObjectURL(link),60000)}else{const a=document.createElement('a');a.href=link;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(link),10000)}}
function csvCell(v){const q=String(v??'');return '"'+(/^[=+\-@]/.test(q)?"'":"")+q.replace(/"/g,'""')+'"'}
app.addEventListener('click',async e=>{
 const b=e.target.closest('[data-op]');if(!b)return;const op=b.dataset.op;
 if(op==='refresh')return refresh(true);
 if(op==='current'){selected=w.active;expanded=XRayMap.path(w.graph,selected).find(n=>n.kind==='section')?.id;graphRender();return}
 if(op.startsWith('zoom')){zoom=op==='zoomReset'?1:Math.min(1.6,Math.max(.7,zoom+(op==='zoomIn'?.1:-.1)));$('zoom').textContent=Math.round(zoom*100)+'%';XRayMap.setZoom($('graphWrap'),zoom);if(op==='zoomReset')XRayMap.resetPan($('graphWrap'));return}
 if(op==='noticeEdit'){editNotice=dash.notices.find(n=>n.id===b.dataset.id);render();return}
 if(op==='export'){try{const lines=[['주차','종류','학생/주제','출결/이해','미이해','미응답']];for(const x of c.weeks){const d=await api('week',{course:cid,week:x.id});for(const r of d.roster||[])lines.push([x.number,'출결',r.name,attendanceText(r.status)]);for(const s of d.stats||[])lines.push([x.number,'통계',d.graph?.nodes.find(n=>n.id===s.topic)?.label,s.yes,s.no,s.unanswered])}downloadBlob(c.title+'.csv',new Blob(['\ufeff'+lines.map(l=>l.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))}catch(e){toast(e.message)}return}
 if(op==='fileDownload'||op==='fileView'){const viewer=op==='fileView'?window.open('about:blank','_blank'):null;if(viewer)viewer.opener=null;try{const f=await api('fileGet',{course:cid,week:wid,file:b.dataset.file,download:op==='fileDownload'});const bytes=Uint8Array.from(atob(f.data),x=>x.charCodeAt(0));const blob=new Blob([bytes],{type:f.ext==='pdf'?'application/pdf':'application/octet-stream'});if(viewer){const link=URL.createObjectURL(blob);viewer.location.href=link;setTimeout(()=>URL.revokeObjectURL(link),60000)}else if(op==='fileView')toast('브라우저의 팝업 허용 후 다시 열어 주세요.');else downloadBlob(f.name,blob)}catch(e){viewer?.close();toast(e.message)}return}
 if(['finish','kick','noticeDelete'].includes(op)&&!confirm('이 작업을 진행하시겠습니까?'))return;
 const payload={...b.dataset};delete payload.op;
 if('manual'in payload)payload.manual=JSON.parse(payload.manual);if('download'in payload)payload.download=payload.download==='true';if('decision'in payload)payload.decision=payload.decision==='true';
 if(op==='vote'||op==='review'){payload.topic=selected;payload.revision=w.revision;payload.comment=$('comment')?.value||''}
 await act(op,payload)
});
window.XRayJoinStudent.bind(app,{api,navigate:(course,week)=>{location.href=url(course,week)}});
app.addEventListener('submit',async e=>{const f=e.target.closest('[data-form]');if(!f)return;e.preventDefault();const op=f.dataset.form,b=Object.fromEntries(new FormData(f));for(const input of f.querySelectorAll('[type=checkbox]'))b[input.name]=input.checked;
 try{if(op==='fileAdd'){const file=b.file;if(file.size>5*1024*1024)throw Error('최대 5MB 파일만 등록하세요.');b.name=file.name;b.data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file)});delete b.file}
 const r=await act(op,b);if(r!==undefined){editNotice=null;if(op==='courseCreate'||op==='enroll')location.href=url(r);else if(op==='weekCreate')location.href=url(cid,r);else{await refresh(true);toast('저장했습니다.')}}}catch(err){toast(err.message)}});
$('logout').onclick=async()=>{clearInterval(poll);if(wid&&me?.role==='student'&&w?.access&&w.state!=='ended')try{await api('leave',{course:cid,week:wid})}catch{}await XRayServerDemoAdapter.logout();location.href='/'};
window.addEventListener('pagehide',()=>{if(wid&&me?.role==='student'&&w?.access&&w.state!=='ended')fetch('/api',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem(KEY)},body:JSON.stringify({op:'leave',course:cid,week:wid})}).catch(()=>{})});
(async()=>{
 try{
  await refresh(true);
  if(q.get('qr')&&wid&&me.role==='student'){try{await api('joinQr',{course:cid,week:wid,nonce:q.get('qr')});history.replaceState(null,'',url(cid,wid));await refresh(true);toast('정상 출석했습니다.')}catch(e){toast(e.message)}}
  poll=setInterval(async()=>{if(working)return;try{if(wid&&me.role==='student'&&w?.access&&w.state!=='ended')await api('heartbeat',{course:cid,week:wid});await refresh()}catch(e){if(e.status===401)location.href='/';else if(e.status===403&&wid){try{await refresh(true)}catch{}}}},2500);
 }catch(e){if(e.status===401||e.status===403&&!me){if(wid&&(q.get('qr')||q.get('entry')==='1')){sessionStorage.setItem('xray-v21-next',location.pathname+location.search);location.href='/auth.html?role=student&demo=1'}else{sessionStorage.removeItem('xray-v21-next');location.href='/auth.html?demo=1'}}else app.innerHTML='<p class="err">'+esc(e.message)+'</p><a href="/lms.html">내 과목으로 돌아가기</a>'}
})();
// XRay-entry-teacher-v1
// XRay-entry-student-v1

// XRay-QR-Reopen-A-v1
