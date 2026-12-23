'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createLms}=require('./lms.cjs');
const root=path.join(__dirname,'public');
const lms=createLms(process.env.XRAY_DATA_FILE||path.join(__dirname,'data','local-demo.json'));
const lan=process.argv.includes('--lan');
let addresses=[];try{addresses=Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==='IPv4'&&!x.internal).map(x=>x.address)}catch{if(lan)console.warn('LAN address unavailable; set XRAY_QR_ORIGIN manually.');}
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'};
const files=new Set(fs.readdirSync(root));
const send=(res,status,content)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(content))};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api'){
   if(req.method!=='POST')return send(res,405,{error:'POST required'});
   if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return send(res,403,{error:'다른 출처의 요청을 허용하지 않습니다.'});
   let size=0,chunks=[];
   for await(const chunk of req){size+=chunk.length;if(size>7400000)return send(res,413,{error:'파일 크기 제한을 초과했습니다.'});chunks.push(chunk)}
   const b=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   const token=(req.headers.authorization||'').replace(/^Bearer /,'');
   const port=server.address().port;
   const origin=process.env.XRAY_QR_ORIGIN||(lan?'http://'+(addresses[0]||'127.0.0.1')+':'+port:'http://127.0.0.1:'+port);
   return send(res,200,{data:lms.dispatch(b.op,b,token,origin)})
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{error:'GET required'});
  const file=url.pathname.slice(1)||'index.html';
  if(!files.has(file)||!mime[path.extname(file)])return send(res,404,{error:'Not found'});
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD')return res.end();
  fs.createReadStream(path.join(root,file)).pipe(res);
 }catch(e){if(!res.headersSent)send(res,e.status||400,{error:e.status?e.message:'요청을 처리하지 못했습니다.'});if(!e.status)console.error(e)}
});
const bind=lan?'0.0.0.0':'127.0.0.1';
server.once('error',e=>{if(e.code==='EADDRINUSE')server.listen(0,bind);else throw e});
server.once('listening',()=>{
 const url='http://127.0.0.1:'+server.address().port+'/';
 console.log('X-Ray V2.1 LOCAL DEMO | '+url);
 if(lan)addresses.forEach(ip=>console.log('LAN (fictional accounts only): http://'+ip+':'+server.address().port+'/'));
 if(process.argv.includes('--open')&&process.platform==='win32')require('node:child_process').spawn('explorer.exe',[url],{stdio:'ignore'});
});
server.listen(Number(process.env.PORT||4173),bind);
module.exports=server;
