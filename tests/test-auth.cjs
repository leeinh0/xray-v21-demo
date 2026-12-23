const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','public','auth-preview.html'),'utf8');
const model=html.match(/<script id="auth-model">([\s\S]*?)<\/script>/)[1];
const ui=html.match(/<script id="auth-ui">([\s\S]*?)<\/script>/)[1];
new vm.Script(model);new vm.Script(ui);
const scope={};vm.createContext(scope);vm.runInContext(model,scope);
const M=scope.XRayAuthModel,storage=new Map();
const backing={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
const a=M.createDemoAdapter(backing),pass=M.DEMO_PASS,domain=M.DOMAIN;
let count=0;
async function test(name,fn){await fn();console.log('PASS',name);count++}
async function reg(adapter,local,role='teacher',dept='architecture',code='XRAY-ARCH'){
  const email=local+domain;await adapter.sendOtp({email});const verification=await adapter.verifyOtp({email,code:M.DEMO_OTP});
  return adapter.register({role,email,name:'Demo account',department:dept,departmentCode:code,password:pass,verificationId:verification.verificationId});
}
(async()=>{
  await test('school domain validation',()=>{assert.equal(M.emailFromPrefix('DEMO-test'),'demo-test'+domain);assert.throws(()=>M.emailFromPrefix('a@gmail.com'));assert.throws(()=>M.emailFromPrefix('a@yeonsung.ac.kr.evil.example'))});
  await test('demo cannot use real-looking school accounts',()=>assert.rejects(a.sendOtp({email:'actualuser'+domain})));
  await test('OTP rejects wrong code and wrong address',async()=>{await a.sendOtp({email:'demo-test'+domain});await assert.rejects(a.verifyOtp({email:'demo-test'+domain,code:'000000'}));await assert.rejects(a.verifyOtp({email:'demo-other'+domain,code:M.DEMO_OTP}))});
  await test('registration requires verified email',()=>assert.rejects(a.register({role:'student',email:'demo-unverified'+domain,verificationId:'demo-verified'})));
  await test('student registration is approved',async()=>{const r=await reg(a,'demo-newstudent','student');assert.equal(r.status,'approved');assert.equal(r.role,'student')});
  await test('preapproved professor registers approved',async()=>{const r=await reg(a,'demo-preapproved');assert.equal(r.status,'approved')});
  await test('unlisted professor registers pending',async()=>{const r=await reg(a,'demo-newteacher');assert.equal(r.status,'pending');assert.equal((await a.status()).status,'pending')});
  await test('preapproval requires matching department',async()=>{const b=M.createDemoAdapter();const r=await reg(b,'demo-preapproved','teacher','interior','XRAY-INTERIOR');assert.equal(r.status,'pending')});
  await test('invalid department code rejected',()=>assert.rejects(reg(a,'demo-invalid','student','architecture','WRONG')));
  await test('duplicates rejected',()=>assert.rejects(reg(a,'demo-newstudent','student')));
  await test('wrong role rejected',()=>assert.rejects(a.login({role:'teacher',email:'demo-student'+domain,password:pass})));
  await test('wrong password rejected',()=>assert.rejects(a.login({role:'student',email:'demo-student'+domain,password:'wrong'})));
  await test('approved teacher and student login',async()=>{assert.equal((await a.login({role:'teacher',email:'demo-teacher'+domain,password:pass})).status,'approved');assert.equal((await a.login({role:'student',email:'demo-student'+domain,password:pass})).status,'approved')});
  await test('pending and rejected status preserved',async()=>{assert.equal((await a.login({role:'teacher',email:'demo-pending'+domain,password:pass})).status,'pending');assert.equal((await a.login({role:'teacher',email:'demo-rejected'+domain,password:pass})).status,'rejected')});
  await test('session demo data persists without password',async()=>{const b=M.createDemoAdapter(backing);assert.equal((await b.login({role:'student',email:'demo-newstudent'+domain,password:pass})).status,'approved');assert.ok(![...storage.values()].join('').includes(pass));await b.logout();await assert.rejects(b.status())});
  console.log(`${count} tests passed. Model logic + JavaScript syntax only; not real authentication or browser UI verification.`);
})().catch(err=>{console.error(err);process.exitCode=1});
