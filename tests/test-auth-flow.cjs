'use strict';
// Client scripts + real HTTP API, with a minimal DOM mock. No real browser.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
const authHTML=read('auth.html');
const script=id=>authHTML.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'))[1];
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-client-'));
process.env.PORT='0';
process.env.XRAY_DATA_FILE=path.join(temp,'state.json');
const server=require('../serve.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
async function until(fn,label,ctx){
 for(let i=0;i<250;i++){if(fn())return;await sleep(20)}
 assert.fail(label+' / '+(ctx?.elements.message?.textContent||ctx?.elements.app.innerHTML||'').slice(0,350));
}
function makeDOM(base,page,session){
 const elements={},listeners={};
 const element=()=>({innerHTML:'',value:'',textContent:'',disabled:false,dataset:{},style:{},isConnected:true,options:[],append(x){this.options.push(x)},querySelectorAll(){return []},addEventListener(type,fn){listeners[type]=fn}});
 for(const id of ['app','modeLabel','brand','message','nav','who','bell','logout','toast','email','password','otp','name','department','departmentCode','newPassword','confirmPassword','grade','section'])elements[id]=element();
 const app=elements.app;
 const loc=new URL(page,base);
 const location={search:loc.search,pathname:loc.pathname,href:loc.href};
 const context={document:{getElementById:id=>elements[id]??null,createElement:()=>element(),activeElement:null},location,URL,URLSearchParams,sessionStorage:session,fetch:(url,opts)=>fetch(new URL(url,base),opts),scrollTo(){},addEventListener(){},setInterval(){return 1},clearInterval(){},setTimeout(){return 1},clearTimeout(){}};
 context.window=context;
 vm.createContext(context);
 return {context,elements,app,location,session,exec:s=>vm.runInContext(s,context),
   click(action){listeners.click({target:{closest(sel){return sel==='[data-action]'?{dataset:{action},disabled:false}:null}}})},
   submit(id){listeners.submit({target:{id},preventDefault(){}})},
   fill(fields){for(const [k,v] of Object.entries(fields))elements[k].value=v}
 };
}
function auth(base,role,session){
 const ctx=makeDOM(base,'/auth.html?role='+role+'&demo=1',session);
 ctx.exec(script('auth-model'));ctx.exec(read('lms-api.js'));ctx.exec(script('auth-ui'));
 return ctx;
}
function lms(base,page,session){
 const ctx=makeDOM(base,page,session);
 for(const file of ['lms-api.js','xray-join-teacher.js','xray-join-student.js','xray-qr-reopen-vendor.js','xray-qr-reopen.js','lms-ui.js'])ctx.exec(read(file));
 return ctx;
}
async function login(base,role,prefix){
 const session=storage(),ctx=auth(base,role,session);
 assert.match(ctx.app.innerHTML,/id="loginForm"/);
 ctx.fill({email:prefix,password:'DemoXR2026!'});ctx.submit('loginForm');
 await until(()=>ctx.location.href==='/lms.html',role+' logged in',ctx);
 assert.ok(session.getItem('xray-v21-server-demo-token'));
 return session;
}
async function checkCourses(base,role,session){
 const ctx=lms(base,'/lms.html',session);
 const heading=role==='teacher'?'담당 과목':'내 수강 과목';
 await until(()=>ctx.app.innerHTML.includes(heading),role+' course list rendered',ctx);
 assert.match(ctx.app.innerHTML,/건축법규/);
 const course=ctx.app.innerHTML.match(/<a class="course-card" href="([^"]+)"/)?.[1];
 assert.ok(course,role+' actual course link');
 const selected=lms(base,course,session);
 await until(()=>selected.app.innerHTML.includes('주차별 강의'),role+' week list rendered',selected);
 assert.match(selected.app.innerHTML,/3주차/);
 assert.match(selected.app.innerHTML,/주차장법/);
 assert.equal(selected.app.innerHTML.includes('강의 추가'),role==='teacher');
}
async function signup(base,role,prefix,expected){
 const ctx=auth(base,role,storage());
 ctx.click('signup');
 assert.match(ctx.app.innerHTML,/id="emailForm"/);
 ctx.fill({email:prefix});ctx.click('send');
 await until(()=>ctx.elements.message.textContent.includes('246810'),role+' OTP issued',ctx);
 ctx.fill({email:prefix,otp:'246810'});ctx.click('verify');
 await until(()=>ctx.elements.message.textContent==='이메일 인증 완료',role+' OTP verified',ctx);
 ctx.submit('emailForm');
 assert.match(ctx.app.innerHTML,/id="registerForm"/);
 await until(()=>ctx.elements.department.options.some(x=>x.value==='architecture'),role+' departments populated',ctx);
 ctx.fill({name:'가상 QA',department:'architecture',departmentCode:'XRAY-ARCH',newPassword:'DemoXR2026!',confirmPassword:'DemoXR2026!',grade:'2',section:'A'});
 ctx.submit('registerForm');
 await until(()=>ctx.app.innerHTML.includes(expected),role+' signup status rendered',ctx);
 assert.ok(ctx.session.getItem('xray-v21-server-demo-token'));
 if(role==='student'){
   ctx.click('login');assert.match(ctx.app.innerHTML,/id="loginForm"/);
   const session=await login(base,role,prefix);
   await checkCourses(base,role,session);
 }else if(expected==='교수자 승인 완료'){
   ctx.click('enter');
   await until(()=>ctx.location.href==='/lms.html','approved teacher enters LMS',ctx);
 }else{
   assert.notEqual(ctx.location.href,'/lms.html');
   const response=await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+ctx.session.getItem('xray-v21-server-demo-token')},body:JSON.stringify({op:'dashboard'})});
   assert.equal(response.status,403,'pending teacher cannot use LMS');
 }
}
server.on('listening',async()=>{
 const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const role of ['teacher','student'])await checkCourses(base,role,await login(base,role,'demo-'+role));
  await signup(base,'student','demo-qa-student','회원가입 완료');
  await signup(base,'teacher','demo-qa-teacher','교수자 승인 대기 중');
  await signup(base,'teacher','demo-preapproved','교수자 승인 완료');
  const anonymous=storage();
  const blocked=lms(base,'/lms.html',anonymous);
  await until(()=>blocked.location.href==='/auth.html?demo=1','generic unauthenticated login role choice',blocked);
  const qr='/lms.html?course=demo&week=w1&qr=example-only';
  for(const role of ['teacher','student']){
    const session=storage(),entry=lms(base,qr,session);
    await until(()=>entry.location.href==='/auth.html?role=student&demo=1','QR prompts student login',entry);
    assert.equal(session.getItem('xray-v21-next'),qr);
    const loginView=auth(base,role,session);
    loginView.fill({email:'demo-'+role,password:'DemoXR2026!'});loginView.submit('loginForm');
    await until(()=>loginView.location.href===(role==='student'?qr:'/lms.html'),'QR next restricted to student',loginView);
    assert.equal(session.getItem('xray-v21-next'),null);
  }
  console.log('PASS actual auth/LMS client scripts + HTTP: both role logins, course and week links, OTP/signup, student auto-enrollment, teacher pending/preapproved');
 }catch(e){console.error(e);process.exitCode=1}
 finally{server.close();fs.rmSync(temp,{recursive:true,force:true})}
});
