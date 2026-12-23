'use strict';
const assert=require('node:assert/strict');
const {createLmsFromSnapshot}=require('../lms.cjs');
let state=null,n=0;
const run=(op,b={},token)=>{
 const engine=createLmsFromSnapshot(state);
 try{return engine.dispatch(op,b,token,'https://demo.example')}
 finally{state=JSON.parse(JSON.stringify(engine.snapshot()))}
};
const check=(name,fn)=>{fn();console.log('PASS',++n,name)};
const login=(role,local)=>run('login',{role,email:local+'@yeonsung.ac.kr',password:'DemoXR2026!'}).token;
const teacher=login('teacher','demo-teacher'),student=login('student','demo-student'),student2=login('student','demo-student2');
const course=run('dashboard',{},teacher).courses[0].id,week=run('course',{course},teacher).weeks[2].id,b={course,week};
const w=t=>run('week',b,t);
check('initial JSON snapshot restores accounts and sessions',()=>{
 assert.equal(state.version,1);
 assert.equal(state.sessions.length,3);
 assert.equal(w(student).access,false);
 assert.equal(w(teacher).title,w(student).title);
});
let invite,topic,revision;
check('prepare QR and start, same shared IDs and code across engine instances',()=>{
 invite=run('prepareJoin',b,teacher);
 assert.match(invite.href,/^https:\/\/demo\.example\/lms\.html\?/);
 assert.match(invite.code,/^\d{6}$/);
 const nonce=new URL(invite.href).searchParams.get('qr');
 run('qrStart',b,teacher);
 assert.equal(w(teacher).qr,nonce);
 assert.deepEqual(run('prepareJoin',b,teacher),{...invite,state:'qr'});
 assert.equal(run('joinCode',{code:invite.code},student).access,true);
 assert.equal(run('joinQr',{...b,nonce},student2).access,true);
 assert.equal(w(teacher).roster.filter(r=>r.status==='present').length,2);
});
check('topic selection and vote are visible across instances with role-based response data',()=>{
 topic=w(teacher).graph.nodes.find(n=>n.kind==='topic').id;
 run('select',{...b,topic},teacher);
 revision=w(student).revision;
 assert.equal(w(student2).active,topic);
 run('vote',{...b,topic,revision,answer:'no',comment:'경로 질문'},student);
 assert.equal(w(teacher).stats[0].no,1);
 assert.equal(w(teacher).stats[0].unanswered,1);
 assert.equal(w(student2).stats,undefined);
 assert.equal(w(student2).myVotes[topic],undefined);
 run('vote',{...b,topic,revision,answer:'yes'},student);
 assert.equal(w(teacher).stats[0].yes,1);
 assert.equal(w(teacher).stats[0].no,0);
});
check('failed join attempts persist across instances and expire',()=>{
 for(let i=0;i<8;i++)assert.throws(()=>run('joinCode',{code:'invalid'},student2),{status:400});
 assert.throws(()=>run('joinCode',{code:invite.code},student2),{status:429});
 assert.equal(state.joinAttempts[0][1].length,8);
 state.joinAttempts[0][1]=state.joinAttempts[0][1].map(()=>Date.now()-61000);
 assert.equal(run('joinCode',{code:invite.code},student2).access,true);
 assert.equal(state.joinAttempts.length,0);
});
check('registration verification state survives separate requests',()=>{
 const email='demo-snapshot@yeonsung.ac.kr',challenge=run('sendOtp',{email}).challenge;
 assert.throws(()=>run('verifyOtp',{email,challenge,code:'111111'}));
 const {verificationId}=run('verifyOtp',{email,challenge,code:'246810'});
 const {account,token}=run('register',{role:'student',email,name:'시연 신규',password:'DemoXR2026!',department:'architecture',departmentCode:'XRAY-ARCH',verificationId});
 assert.equal(account.email,email);
 assert(run('dashboard',{},token).courses.some(c=>c.id===course));
 assert.equal(state.challenges.length,0);
});
check('logout and expiry prune session/challenge data',()=>{
 run('logout',{},student2);
 assert.throws(()=>run('dashboard',{},student2),{status:401});
 const challenge=run('sendOtp',{email:'demo-expire@yeonsung.ac.kr'}).challenge;
 state.challenges.find(([key])=>key===challenge)[1].expires=Date.now()-1;
 state.sessions.find(([key])=>key===student)[1].expires=Date.now()-1;
 state.joinAttempts.push(['demo-student@yeonsung.ac.kr',[Date.now()-61000]]);
 const engine=createLmsFromSnapshot(state),snapshot=engine.snapshot();
 assert(!snapshot.challenges.some(([key])=>key===challenge));
 assert(!snapshot.sessions.some(([key])=>key===student));
 assert.equal(snapshot.joinAttempts.length,0);
 assert.throws(()=>engine.dispatch('dashboard',{},student),{status:401});
});
check('snapshot data has no aliasing and incompatible versions fail closed',()=>{
 const engine=createLmsFromSnapshot(state);
 state.db.accounts.length=0;
 const output=engine.snapshot();
 assert(output.db.accounts.length>0);
 output.db.accounts.length=0;
 assert(engine.snapshot().db.accounts.length>0);
 assert.throws(()=>createLmsFromSnapshot({...engine.snapshot(),version:999}),/Unsupported LMS snapshot version/);
});
console.log(n+' LMS snapshot scenario groups passed.');
