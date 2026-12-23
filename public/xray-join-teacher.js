/* X-Ray V2.1 C안 · 교수자 입장 인증 패널. 서버 연동 없이는 코드를 가짜로 생성하지 않음. */
(function(root){
'use strict';
const visible = w=>w?.teacher&&['locked','waiting','qr'].includes(w.state);
function panel(w){
 if(!visible(w))return '';
 const active=w.state==='qr', locked=w.state==='locked';
 const total=w.roster?.length??0,present=w.roster?.filter(x=>x.status==='present').length??0;
 return `<section class="xray-join-teacher" data-xray-join-teacher>
  <div class="xjt-head"><div><h3>강의 참여 방법</h3><p>${active?'QR 또는 6자리 코드로 출석 인증을 진행하세요.':'코드는 수업 시작 전에 준비됩니다. 아직 출석할 수 없습니다.'}</p></div><span class="xjt-state ${active?'xjt-active':''}">${active?'인증 진행 중':locked?'강의 개방 대기':'인증 준비 완료 대기'}</span></div>
  <div class="xjt-grid"><div class="xjt-option"><h4>QR코드 입장</h4><div class="xjt-qr-frame"><canvas data-xjt-qr aria-label="강의 참여 QR코드" hidden></canvas><p data-xjt-qr-loading>QR 준비 중</p></div><a data-xjt-url hidden target="_blank" rel="noopener noreferrer">참여 링크 열기</a><p class="xjt-note" data-xjt-qr-note>${active?'휴대폰 카메라로 QR을 스캔하세요.':'수업 시작 전에는 스캔해도 인증되지 않습니다.'}</p></div>
  <div class="xjt-option"><h4>6자리 참여 코드</h4><div class="xjt-number" data-xjt-code aria-label="6자리 강의 참여 코드">··· ···</div><button class="secondary xjt-copy" data-xjt-copy type="button" disabled>코드 복사</button><p class="xjt-note">수강생이 내 과목 화면에서 입력할 수 있습니다.</p></div></div>
  <div class="xjt-summary"><span><strong>${present}</strong> / ${total}명 출석</span><span>${total-present}명 출석 외</span></div>
  <p class="xjt-error" data-xjt-error role="status" aria-live="polite"></p>
 </section>`;
}
function paint(el,result,active){
 const h=el.querySelector('[data-xjt-qr]'), mat=result.matrix;
 if(!Array.isArray(mat)||mat.length<21||mat.some(r=>!Array.isArray(r)||r.length!==mat.length))throw Error('서버 QR 데이터가 올바르지 않습니다.');
 const scale=6,size=(mat.length+8)*scale;h.width=h.height=size;
 const g=h.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,size,size);g.fillStyle='#111';
 mat.forEach((row,y)=>row.forEach((v,x)=>{if(v)g.fillRect((x+4)*scale,(y+4)*scale,scale,scale)}));
 h.hidden=false;el.querySelector('[data-xjt-qr-loading]').hidden=true;
 const link=el.querySelector('[data-xjt-url]'),note=el.querySelector('[data-xjt-qr-note]');
 if(active&&result.href){const u=new URL(result.href,location.origin);if(!['http:','https:'].includes(u.protocol))throw Error('참여 링크 형식 오류');link.href=u.href;link.hidden=false;note.textContent=u.hostname==='127.0.0.1'||u.hostname==='localhost'?'현재 PC에서만 연결됩니다. 휴대폰은 LAN 접속 가능한 주소가 필요합니다.':'휴대폰 카메라로 스캔하세요.'}
 if(/^[0-9]{6}$/.test(result.code||'')){
   const code=result.code,output=el.querySelector('[data-xjt-code]');
   output.textContent=code.slice(0,3)+' '+code.slice(3);output.setAttribute('aria-label','강의 참여 코드 '+code);
   const b=el.querySelector('[data-xjt-copy]');b.disabled=false;b.onclick=async()=>{try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(code);b.textContent='복사 완료'}catch{b.textContent='코드를 직접 입력하세요.'}};
 }
}
async function hydrate({w,cid,wid,api}){
 const el=document.querySelector('[data-xray-join-teacher]');if(!el||!visible(w))return;
 const err=el.querySelector('[data-xjt-error]');
 try{
   const r=await api('prepareJoin',{course:cid,week:wid});if(!el.isConnected)return;
   if(r.state!==w.state)return; // poll 갱신 도중 종료된 이전 응답은 표시하지 않음
   paint(el,r,w.state==='qr');
 }catch(e){
   if(!el.isConnected)return;
   el.querySelector('[data-xjt-code]').textContent='··· ···';el.querySelector('[data-xjt-copy]').disabled=true;
   // 기존 서버 미병합 상태에서도 활성 QR의 원래 경로를 보존한다.
   if(w.state==='qr')try{const r=await api('qrImage',{course:cid,week:wid});if(el.isConnected)paint(el,r,true)}catch{}
   if(el.isConnected){err.textContent='6자리 코드 연동 대기 또는 준비 실패: '+String(e.message||e);if(w.state!=='qr')el.querySelector('[data-xjt-qr-loading]').textContent='아직 준비되지 않았습니다.'}
 }
}
root.XRayJoinTeacher=Object.freeze({panel,hydrate,visible});
})(typeof window!=='undefined'?window:globalThis);
