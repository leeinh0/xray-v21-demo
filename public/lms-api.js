'use strict';
const KEY='xray-v21-server-demo-token';
async function api(op,b={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(sessionStorage.getItem(KEY)||'')},body:JSON.stringify({op,...b})});
 const j=await r.json();if(!r.ok)throw Object.assign(new Error(j.error||'요청 실패'),{status:r.status});return j.data;
}
let challenge=null;
const adopt=result=>{sessionStorage.setItem(KEY,result.token);return result.account};
window.XRayServerDemoAdapter={
 departments:()=>api('departments'),
 sendOtp:async b=>{const r=await api('sendOtp',b);challenge=r.challenge;return r},
 verifyOtp:b=>api('verifyOtp',{...b,challenge}),
 register:async b=>adopt(await api('register',b)),
 login:async b=>adopt(await api('login',b)),
 status:()=>api('status'),
 logout:async()=>{await api('logout');sessionStorage.removeItem(KEY)},
 recover:()=>Promise.reject(Error('시연용 비밀번호: DemoXR2026!'))
};
window.XRayAuthOnDemoLogin=account=>{
 const next=sessionStorage.getItem('xray-v21-next');sessionStorage.removeItem('xray-v21-next');
 location.href=account?.role==='student'&&next&&next.startsWith('/lms.html?')?next:'/lms.html';
};
