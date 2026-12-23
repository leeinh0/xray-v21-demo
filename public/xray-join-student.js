/* X-Ray V2.1 C안 · 학생 홈·주차별 참여 코드 입력 UI */
(function(root){
'use strict';
function card(context={}){
 const scoped=!!(context.course&&context.week);
 function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
 return `<section class="panel xray-join-student" data-xray-join-student>
   <div class="xjs-title"><h2>강의실 참여</h2><span class="xjs-status">${scoped?'인증 진행 중':'수강생 전용'}</span></div>
   <div class="xjs-qr"><span class="xjs-qr-icon" aria-hidden="true">▦</span><div><strong>QR코드 입장</strong><p>스마트폰 카메라로 교수자의 QR을 스캔하세요.</p></div></div>
   <div class="xjs-divider"><span>또는</span></div>
   <form data-xjs-form novalidate ${scoped?`data-course="${esc(context.course)}" data-week="${esc(context.week)}"`:''}>
      <label>6자리 강의 참여 코드<input data-xjs-code type="text" inputmode="numeric" pattern="[0-9]{6}" placeholder="000000" maxlength="6" autocomplete="off" spellcheck="false" required aria-describedby="xjs-help"></label>
      <p id="xjs-help" class="xjs-help">교수자가 보여 준 숫자 6자리를 입력하세요.</p>
      <button type="submit">강의실 입장</button>
      <p data-xjs-error class="xjs-error" role="status" aria-live="polite"></p>
   </form>
   <p class="xjs-foot">수업 시작 후에만 출석이 인정됩니다. 인증이 종료되면 해당 주차에서 지각 입장을 신청하세요.</p>
 </section>`;
}
function bind(app,{api,navigate}){
 if(app.dataset.xjsBound==='1')return;
 app.dataset.xjsBound='1';
 let pending=false;
 app.addEventListener('input',e=>{if(e.target.matches('[data-xjs-code]')){e.target.value=e.target.value.replace(/[^0-9]/g,'').slice(0,6);const err=e.target.closest('form')?.querySelector('[data-xjs-error]');if(err)err.textContent=''}});
 app.addEventListener('submit',async e=>{
  const f=e.target.closest('[data-xjs-form]');if(!f)return;
  e.preventDefault();if(pending)return;
  const input=f.querySelector('[data-xjs-code]'),error=f.querySelector('[data-xjs-error]'),button=f.querySelector('button[type="submit"]');
  const code=input.value.trim();
  if(!/^\d{6}$/.test(code)){error.textContent='숫자 6자리를 입력해 주세요.';input.focus();return}
  pending=true;button.disabled=true;button.textContent='인증 확인 중…';error.textContent='';
  try{
   const r=await api('joinCode',{code,...(f.dataset.course?{course:f.dataset.course,week:f.dataset.week}:{})});
   if(!r||typeof r.course!=='string'||typeof r.week!=='string'||!r.access)throw Error('강의실 입장 승인을 확인하지 못했습니다.');
   navigate(r.course,r.week);
  }catch(e){error.textContent=String(e.message||'입장 요청 실패');input.focus()}
  finally{pending=false;button.disabled=false;button.textContent='강의실 입장'}
 });
}
root.XRayJoinStudent=Object.freeze({card,bind});
})(typeof window!=='undefined'?window:globalThis);
