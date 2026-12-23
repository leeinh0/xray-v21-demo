'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {createHandler}=require('../api/handler.js');
const HOST='xray-test.vercel.app';
const ENV={VERCEL_URL:HOST,XRAY_DEMO_UNTIL:'2099-01-01T00:00:00Z'};
const pass='DemoXR2026!';
function fakeStore(){
 let state=null,etag=0,writes=0,conflicts=0;
 return {
  async load(){return state?{etag:String(etag),value:JSON.parse(state)}:null;},
  async save(expected,json){if(expected!==(state?String(etag):null)){conflicts++;return false;}state=json;etag++;writes++;return true;},
  get writes(){return writes;},
  get conflicts(){return conflicts;},
 };
}
function invoke(handler,body,token='',overrides={}){
 const req={
  method:'POST',body,
  headers:{host:HOST,origin:'https://'+HOST,'content-type':'application/json',authorization:token?'Bearer '+token:''},
  ...overrides
 };
 return new Promise(resolve=>{
  const res={statusCode:0,headers:{},setHeader(name,value){this.headers[name]=value;},end(value){resolve({status:this.statusCode,body:JSON.parse(value),headers:this.headers});}};
  handler(req,res);
 });
}
const login=(handler,local,role)=>invoke(handler,{op:'login',email:'demo-'+local+'@yeonsung.ac.kr',password:pass,role});
test('HTTP boundary excludes other origins, unexpected requests, and expired demos',async()=>{
 const store=fakeStore(),handler=createHandler({env:ENV,store});
 assert.equal((await invoke(handler,{op:'departments'},'',{method:'GET'})).status,405);
 assert.equal((await invoke(handler,{op:'departments'},'',{headers:{host:'attacker.example',origin:'https://attacker.example','content-type':'application/json'}})).status,403);
 assert.equal((await invoke(handler,{op:'departments'},'',{headers:{host:HOST,origin:'https://evil.example','content-type':'application/json'}})).status,403);
 assert.equal((await invoke(handler,{op:'departments'},'',{headers:{host:HOST,'content-type':'text/plain'}})).status,415);
 assert.equal((await invoke(handler,{op:'unknown'})).status,400);
 assert.equal((await invoke(handler,{op:'fileAdd',data:'abc'})).status,403);
 assert.equal((await invoke(handler,{op:'departments',extra:'x'.repeat(70000)})).status,413);
 assert.equal((await invoke(createHandler({env:{...ENV,XRAY_DEMO_UNTIL:'2000-01-01T00:00:00Z'},store}),{op:'departments'})).status,410);
 assert.equal((await invoke(createHandler({env:{...ENV,XRAY_DEMO_UNTIL:''},store}),{op:'departments'})).status,503);
 assert.equal(store.writes,0);
});
test('optimistic initial create and concurrent login preserve both sessions',async()=>{
 const store=fakeStore(),handler1=createHandler({env:ENV,store}),handler2=createHandler({env:ENV,store});
 const [teacher,student]=await Promise.all([login(handler1,'teacher','teacher'),login(handler2,'student','student')]);
 assert.equal(teacher.status,200);assert.equal(student.status,200);
 assert.ok(store.conflicts>=1);
 const t=teacher.body.data.token,s=student.body.data.token;
 assert.equal((await invoke(handler2,{op:'status'},t)).body.data.role,'teacher');
 assert.equal((await invoke(handler1,{op:'status'},s)).body.data.role,'student');
 const writes=store.writes;
 assert.equal((await invoke(handler1,{op:'dashboard'},s)).status,200);
 assert.equal(store.writes,writes);
 assert.equal((await invoke(handler1,{op:'dashboard'})).status,401);
});
test('teacher/student state, QR URL, votes, reconnection throttle, and failed attempts persist',async()=>{
 const store=fakeStore(),teacherHandler=createHandler({env:ENV,store}),studentHandler=createHandler({env:ENV,store});
 const t=(await login(teacherHandler,'teacher','teacher')).body.data.token;
 const s=(await login(studentHandler,'student','student')).body.data.token;
 const dash=(await invoke(teacherHandler,{op:'dashboard'},t)).body.data;
 const course=dash.courses.find(c=>c.id==='architecture-parking');
 const week=course.weeks.find(w=>w.number===3).id;
 const ids={course:course.id,week};
 let r=await invoke(teacherHandler,{op:'prepareJoin',...ids},t);
 assert.equal(r.status,200);
 assert.ok(r.body.data.href.startsWith('https://'+HOST+'/lms.html?'));
 const code=r.body.data.code;
 assert.equal((await invoke(teacherHandler,{op:'qrStart',...ids},t)).status,200);
 assert.equal((await invoke(studentHandler,{op:'joinCode',code:'invalid'},s)).status,400);
 assert.equal((await store.load()).value.joinAttempts.length,1);
 assert.equal((await invoke(studentHandler,{op:'joinCode',code},s)).status,200);
 assert.equal((await store.load()).value.joinAttempts.length,0);
 const joined=await invoke(studentHandler,{op:'heartbeat',...ids},s);
 assert.equal(joined.status,200);
 const writes=store.writes;
 assert.equal((await invoke(studentHandler,{op:'heartbeat',...ids},s)).status,200);
 assert.equal(store.writes,writes);
 r=await invoke(teacherHandler,{op:'week',...ids},t);
 assert.equal(r.status,200);assert.equal(r.body.data.roster.find(x=>x.email==='demo-student@yeonsung.ac.kr').connected,true);
 const topic=r.body.data.graph.nodes.find(n=>n.kind!=='title').id;
 r=await invoke(teacherHandler,{op:'select',...ids,topic},t);
 assert.equal(r.status,200);
 const revision=r.body.data.revision;
 r=await invoke(studentHandler,{op:'vote',...ids,topic,revision,answer:'no',comment:'시연 질문'},s);
 assert.equal(r.status,200);
 assert.equal(r.body.data.stats,undefined);assert.equal(r.body.data.roster,undefined);
 r=await invoke(teacherHandler,{op:'week',...ids},t);
 assert.equal(r.body.data.stats.find(x=>x.topic===topic).no,1);
 assert.equal((await invoke(teacherHandler,{op:'finish',...ids},t)).status,200);
 assert.equal((await invoke(studentHandler,{op:'week',...ids},s)).body.data.state,'ended');
});

test('Blob SDK adapter uses authoritative metadata ETag when download ETag differs',async()=>{
 const {makeBlobStore}=require('../api/handler.js');
 let value=null,version=0,putCount=0,heads=0,gets=0;
 class BlobPreconditionFailedError extends Error{}
 class BlobNotFoundError extends Error{}
 const sdk={
   BlobPreconditionFailedError,BlobNotFoundError,
   async get(path,opts){
    assert.equal(opts.access,'private');assert.equal(opts.useCache,false);gets++;
    return value===null?null:{statusCode:200,stream:new Response(value).body,blob:{etag:'W/"download-'+version+'"',size:Buffer.byteLength(value)}};
   },
   async head(){heads++;if(value===null)throw new BlobNotFoundError();return {etag:'"metadata-'+version+'"'};},
   async put(path,content,opts){
    assert.equal(opts.access,'private');putCount++;
    if(value!==null && opts.ifMatch!=='"metadata-'+version+'"')throw new BlobPreconditionFailedError();
    if(value===null)assert.equal(opts.allowOverwrite,false);
    value=content;version++;
   }
 };
 const store=makeBlobStore(async()=>sdk);
 const handler=createHandler({env:ENV,store});
 const teacher=await login(handler,'teacher','teacher');
 assert.equal(teacher.status,200);
 const student=await login(handler,'student','student');
 assert.equal(student.status,200);
 assert.equal((await invoke(handler,{op:'status'},teacher.body.data.token)).status,200);
 assert.equal((await invoke(handler,{op:'logout'},teacher.body.data.token)).status,200);
 assert.equal((await invoke(handler,{op:'status'},teacher.body.data.token)).status,401);
 assert.equal((await invoke(handler,{op:'status'},student.body.data.token)).status,200);
 assert.equal(putCount,3);assert.equal(heads,4);assert.ok(gets>=6);
});
test('Blob SDK never overwrites a newer snapshot merely by re-reading its metadata',async()=>{
 const {makeBlobStore}=require('../api/handler.js');
 const states=['{"counter":1}','{"counter":2}'];
 let changed=false,puts=0;
 const sdk={
   async get(){const json=states[Number(changed)];return {statusCode:200,stream:new Response(json).body,blob:{etag:'W/"download-'+Number(changed)+'"',size:Buffer.byteLength(json)}};},
   async head(){return {etag:'"metadata-'+Number(changed)+'"'};},
   async put(){puts++;}
 };
 const store=makeBlobStore(async()=>sdk);
 const original=await store.load();
 changed=true;
 assert.equal(await store.save(original.etag,'{"counter":3}',original),false);
 assert.equal(puts,0);
 const current=await store.load();
 assert.equal(await store.save(current.etag,'{"counter":3}',current),true);
 assert.equal(puts,1);
});
