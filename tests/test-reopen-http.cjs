'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'.'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-reopen-'));
process.env.PORT='0';process.env.XRAY_DATA_FILE=path.join(tmp,'db.json');
const server=require(path.join(root,'serve.cjs'));
require(path.join(root,'public/xray-qr-reopen-vendor.js'));require(path.join(root,'public/xray-qr-reopen.js'));
const m=globalThis.XRayQrReopen;
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)}};
function mockClient(base,entry,session){
 const loc=new URL(entry,base),location={href:loc.href,origin:loc.origin,search:loc.search,pathname:loc.pathname};
 const make=()=>({innerHTML:'',textContent:'',style:{},dataset:{},addEventListener(){}}),elements=Object.fromEntries(['app','nav','who','bell','logout','toast'].map(k=>[k,make()]));
 const requests=[];
 const ctx={URL,URLSearchParams,location,sessionStorage:session,document:{getElementById:id=>elements[id]??null,activeElement:null,querySelector:()=>null},setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){},addEventListener(){},fetch:(p,o)=>{requests.push(JSON.parse(o.body));return fetch(new URL(p,base),o)}};
 ctx.window=ctx;vm.createContext(ctx);
 for(const file of ['lms-api.js','xray-join-teacher.js','xray-join-student.js','xray-qr-reopen-vendor.js','xray-qr-reopen.js','lms-ui.js'].filter(f=>fs.existsSync(path.join(root,'public',f))))vm.runInContext(fs.readFileSync(path.join(root,'public',file),'utf8'),ctx,{filename:file});
 return {location,session,elements,requests};
}
async function until(f){for(let i=0;i<150;i++){if(f())return;await new Promise(r=>setTimeout(r,15))}assert.fail('client transition timeout')}
server.on('listening',async()=>{try{
 const base='http://127.0.0.1:'+server.address().port;
 const post=async(b,t,status=200)=>{const r=await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',...t&&{Authorization:'Bearer '+t}},body:JSON.stringify(b)});assert.equal(r.status,status,JSON.stringify(b));return (await r.json()).data};
 const login=async(role,email)=>(await post({op:'login',role,email,password:'DemoXR2026!'})).token;
 const t=await login('teacher','demo-teacher@yeonsung.ac.kr'),s=await login('student','demo-student@yeonsung.ac.kr'),z=await login('student','demo-student2@yeonsung.ac.kr');
 const course=(await post({op:'dashboard'},t)).courses[0],b={course:course.id,week:course.weeks[2].id};
 const r=await post({op:'qrStart',...b},t),original=await post({op:'qrImage',...b},t);
 await post({op:'joinQr',...b,nonce:r.qr},s);
 await post({op:'qrStop',...b},t);
 const href=m.linkFor(base,b.course,b.week,storage()),url=new URL(href);
 assert.equal(url.searchParams.get('qr'),null);assert.equal(url.searchParams.get('entry'),'1');
 for(const name of [url.pathname+url.search,'/xray-qr-reopen.js','/xray-qr-reopen-vendor.js','/xray-qr-reopen.css'])assert.equal((await fetch(base+name)).status,200);
 const anon=mockClient(base,href,storage());await until(()=>anon.location.href==='/auth.html?role=student&demo=1');assert.equal(anon.session.getItem('xray-v21-next'),url.pathname+url.search);
 const present=await post({op:'week',...b},s);assert.equal(present.attendance,'present');assert.equal(present.access,true);
 const second=storage();second.setItem('xray-v21-server-demo-token',z);
 const newStudent=mockClient(base,href,second);await until(()=>newStudent.elements.app.innerHTML.includes('지각 입장 신청'));assert(!newStudent.requests.some(r=>r.op==='joinQr'||r.op==='joinCode'));
 const before=await post({op:'week',...b},z);assert.equal(before.attendance,'none');assert.equal(before.access,false);
 assert.equal(new URL(original.href).searchParams.get('qr'),r.qr);await post({op:'joinQr',...b,nonce:r.qr},z,400);
 await post({op:'late',...b},z);const pending=await post({op:'week',...b},z);assert.equal(pending.access,false);assert.equal(pending.attendance,'pending');
 await post({op:'attendance',...b,email:'demo-student2@yeonsung.ac.kr',status:'late',decision:true},t);
 const approved=await post({op:'week',...b},z);assert.equal(approved.attendance,'late');assert.equal(approved.access,true);
 console.log('PASS: actual HTTP entry URL, anonymous return-to-student-login, expired original QR, present re-entry, new student denied until late approval');
}catch(e){console.error(e);process.exitCode=1}finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}});
