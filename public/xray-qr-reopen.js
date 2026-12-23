/* X-Ray: QR 재표시와 출석 인증 종료는 별개. 서버 출결 상태를 변경하지 않음. */
(function(root){
'use strict';
let view=null,observer=null,serial=0;
const active=w=>w?.teacher===true&&['qr','late'].includes(w.state);
const storageKey=(cid,wid)=>'xray-reopen-origin-v1:'+JSON.stringify([cid,wid]);
const canonical=(href,cid,wid)=>{
 const u=new URL(href);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/lms.html'||u.searchParams.get('course')!==cid||u.searchParams.get('week')!==wid||!u.searchParams.get('qr'))throw Error('출석 QR 주소가 올바르지 않습니다.');
 return u.origin;
};
function rememberOrigin(href,cid,wid,storage=root.sessionStorage){
 try{storage.setItem(storageKey(cid,wid),canonical(href,cid,wid))}catch{}
}
function linkFor(origin,cid,wid,storage=root.sessionStorage){
 if(typeof cid!=='string'||typeof wid!=='string'||!cid||!wid)throw Error('강의 정보를 확인하세요.');
 let saved;try{saved=storage.getItem(storageKey(cid,wid))}catch{}
 let base=new URL(origin);
 // LAN 시연에서 활성 QR 주소를 기억한 경우에만 재사용. 주소 자체만 저장하고 인증 토큰은 저장하지 않는다.
 if(saved)try{const u=new URL(saved);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&u.href===u.origin+'/')base=u}catch{}
 if(!['http:','https:'].includes(base.protocol))throw Error('지원하지 않는 강의실 주소입니다.');
 const u=new URL('/lms.html',base.origin);u.searchParams.set('course',cid);u.searchParams.set('week',wid);u.searchParams.set('entry','1');
 return u.href;
}
function controls(w){
 if(!active(w))return '';
 return '<button type="button" data-xqr-show class="secondary">QR코드 생성</button><button type="button" data-xqr-hide class="secondary" hidden>QR코드 닫기</button>'+(w.state==='qr'?'<span class="xqr-state-note">QR을 닫아도 출석 인증은 유지됩니다.</span>':'');
}
function latePanel(w){
 if(!active(w)||w.state!=='late')return '';
 return '<section class="xqr-reopen" data-xqr-late hidden><div class="xqr-info"><h3>강의실 입장 QR코드</h3><span class="xqr-status">출석 인증 종료</span></div><p>기존 출석자는 바로 입장할 수 있습니다. 미출석 학생은 교수자의 지각 승인이 필요합니다.</p><div class="qrbox xqr-content"><canvas data-xqr-canvas aria-label="강의실 입장 QR코드"></canvas><div><a data-xqr-link target="_blank" rel="noopener noreferrer">강의실 입장 링크</a><p class="muted" data-xqr-note></p></div></div><p class="err" role="status" data-xqr-error hidden></p></section>';
}
function matrixFor(href){
 const qr=new root.XRayReopenQRCode(-1,1);qr.addData(href);qr.make();
 return qr.modules;
}
function draw(canvas,mat){
 if(!canvas||!Array.isArray(mat)||mat.length<21||mat.some(row=>!Array.isArray(row)||row.length!==mat.length))throw Error('QR코드를 표시할 수 없습니다.');
 const scale=6,size=(mat.length+8)*scale;canvas.width=canvas.height=size;
 const g=canvas.getContext('2d');if(!g)throw Error('QR코드 표시를 지원하지 않는 브라우저입니다.');
 g.fillStyle='#fff';g.fillRect(0,0,size,size);g.fillStyle='#111';
 mat.forEach((row,y)=>row.forEach((cell,x)=>{if(cell)g.fillRect((x+4)*scale,(y+4)*scale,scale,scale)}));canvas.hidden=false;
}
function phaseView(cid,wid,phase){
 const key=JSON.stringify([cid,wid]);
 if(!view||view.key!==key||view.phase!==phase){view={key,phase,open:phase==='qr'};serial++}
 return view;
}
function mount({w,cid,wid,api,toast,doc=root.document}){
 observer?.disconnect();observer=null;
 if(!active(w)){view=null;serial++;return}
 const state=phaseView(cid,wid,w.state),show=doc.querySelector('[data-xqr-show]'),hide=doc.querySelector('[data-xqr-hide]');
 if(!show||!hide)return;
 const activeCanvas=doc.getElementById('qr')||doc.querySelector('[data-xjt-qr]');
 const activeLink=doc.getElementById('qrurl')||doc.querySelector('[data-xjt-url]');
 const activeBox=doc.getElementById('qrbox')||activeCanvas?.closest('.xjt-option');
 const activeNote=doc.getElementById('qrnote')||doc.querySelector('[data-xjt-qr-note]');
 const late=doc.querySelector('[data-xqr-late]'),box=w.state==='qr'?activeBox:late;
 if(!box)return;
 const sync=()=>{box.hidden=!state.open;hide.hidden=!state.open;show.setAttribute('aria-expanded',String(state.open))};
 const markOrigin=()=>{if(activeLink?.getAttribute('href'))rememberOrigin(activeLink.href,cid,wid)};
 if(w.state==='qr'&&activeLink){
   markOrigin();
   if(typeof root.MutationObserver==='function'){observer=new root.MutationObserver(markOrigin);observer.observe(activeLink,{attributes:true,attributeFilter:['href']})}
 }
 function paintLate(){
   const error=late.querySelector('[data-xqr-error]'),canvas=late.querySelector('[data-xqr-canvas]'),link=late.querySelector('[data-xqr-link]'),note=late.querySelector('[data-xqr-note]');
   try{
    const href=linkFor(root.location.origin,cid,wid);draw(canvas,matrixFor(href));link.href=href;link.hidden=false;error.hidden=true;
    const u=new URL(href);note.textContent=['localhost','127.0.0.1','[::1]'].includes(u.hostname)?'현재 PC 전용 주소입니다. 휴대폰 시연은 접근 가능한 LAN 주소로 강의실을 열어야 합니다.':'휴대폰 카메라로 스캔하세요. 자동 출석은 처리되지 않습니다.';
   }catch(e){canvas.hidden=true;link.hidden=true;error.hidden=false;error.textContent=String(e.message||e)}
 }
 hide.onclick=()=>{state.open=false;serial++;show.disabled=false;sync()};
 show.onclick=async()=>{
   state.open=true;sync();
   if(w.state==='late'){paintLate();return}
   const request=++serial;show.disabled=true;
   try{
    const result=await api('qrImage',{course:cid,week:wid});
    if(request!==serial||view!==state||!state.open||!box.isConnected)return;
    canonical(result.href,cid,wid);draw(activeCanvas,result.matrix);
    if(activeLink){activeLink.href=result.href;activeLink.hidden=false;activeLink.textContent='QR 참여 링크 열기'}
    if(activeNote)activeNote.textContent=['localhost','127.0.0.1','[::1]'].includes(new URL(result.href).hostname)?'현재 PC에서만 연결됩니다. 휴대폰은 LAN 접속 가능한 주소가 필요합니다.':'QR 표시를 닫아도 출석 인증 상태는 유지됩니다.';
    const loading=box.querySelector('[data-xjt-qr-loading]');if(loading)loading.hidden=true;
    rememberOrigin(result.href,cid,wid)
   }catch(e){if(request===serial&&view===state&&box.isConnected)toast(String(e.message||e))}
   finally{if(box.isConnected)show.disabled=false}
 };
 sync();if(w.state==='late'&&state.open)paintLate();
}
root.XRayQrReopen=Object.freeze({controls,latePanel,mount,linkFor,matrixFor,rememberOrigin,phaseView,canonical});
})(typeof window!=='undefined'?window:globalThis);
