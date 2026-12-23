'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-entry-http-'));const root=path.resolve(process.argv[2]||'.');
process.env.PORT='0';process.env.XRAY_DATA_FILE=path.join(temp,'test.json');
const server=require(path.join(root,'serve.cjs'));
server.on('listening',async()=>{try{
 const base='http://127.0.0.1:'+server.address().port;
 const get=async file=>{const r=await fetch(base+file);assert.equal(r.status,200);return r.text()};
 const post=async(b,token,status=200)=>{const r=await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json',...token&&{Authorization:'Bearer '+token}},body:JSON.stringify(b)});assert.equal(r.status,status,JSON.stringify(b));return (await r.json()).data};
 const html=await get('/lms.html');for(const role of ['teacher','student']){assert(html.includes('xray-join-'+role+'.js'));await get('/xray-join-'+role+'.css');await get('/xray-join-'+role+'.js')}
 const t=await post({op:'login',role:'teacher',email:'demo-teacher@yeonsung.ac.kr',password:'DemoXR2026!'}),s=await post({op:'login',role:'student',email:'demo-student@yeonsung.ac.kr',password:'DemoXR2026!'}),z=await post({op:'login',role:'student',email:'demo-student2@yeonsung.ac.kr',password:'DemoXR2026!'});
 const d=await post({op:'dashboard'},t.token),b={course:d.courses[0].id,week:d.courses[0].weeks[2].id};
 const p=await post({op:'prepareJoin',...b},t.token),nonce=new URL(p.href).searchParams.get('qr');
 assert.match(p.code,/^\d{6}$/);assert.equal(p.state,'waiting');
 await post({op:'joinCode',code:p.code},s.token,400);
 await post({op:'joinQr',...b,nonce},s.token,400);
 await post({op:'qrStart',...b},t.token);
 const active=await post({op:'prepareJoin',...b},t.token);assert.equal(active.code,p.code);assert.equal(active.href,p.href);
 assert((await post({op:'joinCode',code:p.code},s.token)).access);
 assert((await post({op:'joinQr',...b,nonce},z.token)).access);
 assert.equal((await post({op:'week',...b},t.token)).roster.filter(x=>x.status==='present').length,2);
 await post({op:'qrStop',...b},t.token);
 await post({op:'joinCode',code:p.code},s.token,400);
 await post({op:'joinQr',...b,nonce},z.token,400);
 console.log('PASS new role assets + actual HTTP login, prepare, start, QR/code, shared attendance, close.');
 }catch(e){console.error(e);process.exitCode=1}finally{server.close();fs.rmSync(temp,{recursive:true,force:true})}});
