// X-Ray V2.1 hosted demo transport. State remains private; the original LMS owns
// authorization, attendance and learning policies. No real student data or files.
'use strict';

const { createLmsFromSnapshot } = require('../lms.cjs');
const PATH = 'xray-demo/state-v1.json';
const MAX_BODY = 65536;
const MAX_STATE = 1024 * 1024;
const HEARTBEAT_INTERVAL = 10000;
const OPS = new Set('departments sendOtp verifyOtp register login logout status dashboard noticeRead notificationRead noticeSave noticeDelete adminList chairGrant approveTeacher preapprove enroll courseCreate joinCode course weekCreate courseEdit week joinQr late heartbeat leave vote review fileGet weekEdit weekSchedule prepareJoin qrStart qrStop attendance kick select finish graphManual fileAdd filePermission qrImage'.split(' '));
const problem = (status, message) => Object.assign(new Error(message), {status});
const size = value => Buffer.byteLength(value, 'utf8');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function approvedOrigin(req, env) {
  const host = String(req.headers.host || '').toLowerCase();
  const valid = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+vercel\.app$/;
  const supplied = [env.VERCEL_URL,env.VERCEL_PROJECT_PRODUCTION_URL,env.VERCEL_BRANCH_URL,env.XRAY_PUBLIC_ORIGIN].filter(Boolean);
  const allowed = supplied.flatMap(value => {
    try {
      const url = new URL(value.startsWith('https://') ? value : 'https://'+value);
      return url.protocol === 'https:' && !url.port && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? [url.hostname] : [];
    } catch { return []; }
  });
  // Our demo uses Vercel-provided HTTPS addresses; never trust forwarded host/proto.
  if (!valid.test(host) || (allowed.length && !allowed.includes(host))) {
    throw problem(403,'올바른 시연 주소에서 접속해 주세요.');
  }
  const origin = 'https://' + host;
  if (req.headers.origin && req.headers.origin !== origin) throw problem(403,'다른 출처의 요청을 허용하지 않습니다.');
  return origin;
}

async function parseBody(req) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(req.headers['content-type'] || '')) throw problem(415,'JSON 요청만 허용합니다.');
  const length = Number(req.headers['content-length'] || 0);
  if (!Number.isSafeInteger(length) || length < 0 || length > MAX_BODY) throw problem(413,'시연 요청 크기 제한을 초과했습니다.');
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.from(chunk);bytes += buf.length;
      if (bytes > MAX_BODY) throw problem(413,'시연 요청 크기 제한을 초과했습니다.');
      chunks.push(buf);
    }
    raw = Buffer.concat(chunks);
  }
  try {
    if (Buffer.isBuffer(raw) || typeof raw === 'string') {
      if (Buffer.byteLength(raw) > MAX_BODY) throw problem(413,'시연 요청 크기 제한을 초과했습니다.');
      raw = JSON.parse(raw.toString());
    } else if (size(JSON.stringify(raw)) > MAX_BODY) throw problem(413,'시연 요청 크기 제한을 초과했습니다.');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Object.hasOwn(raw,'op') || !OPS.has(raw.op)) throw problem(400,'지원하지 않는 요청입니다.');
    return raw;
  } catch (err) {
    if (err.status) throw err;
    throw problem(400,'잘못된 JSON 요청입니다.');
  }
}

function throttleHeartbeat(before, after, body, token) {
  const session = before.sessions.find(([key])=>key === token)?.[1];
  if (!session) return;
  const getWeek = snapshot => snapshot.db.courses.find(c=>c.id===body.course)?.weeks.find(w=>w.id===body.week);
  const previousWeek = getWeek(before), currentWeek = getWeek(after);
  const previous = previousWeek?.attendance[session.email];
  const current = currentWeek?.attendance[session.email];
  // Preserve first arrival, reconnect/timeout and leave events. Skip only routine
  // heartbeat timestamp churn, staying well within the original 20s online window.
  if (previous?.lastSeen && current?.lastSeen &&
      current.lastSeen >= previous.lastSeen &&
      current.lastSeen - previous.lastSeen < HEARTBEAT_INTERVAL &&
      JSON.stringify(previousWeek.events) === JSON.stringify(currentWeek.events)) {
    current.lastSeen = previous.lastSeen;
  }
}

async function transact(store, body, token, origin, maxRetries) {
  for (let i=0; i<maxRetries; i++) {
    const record=await store.load();
    const engine=createLmsFromSnapshot(record?.value ?? null);
    const before=engine.snapshot();
    let output, actionError;
    try { output=engine.dispatch(body.op,body,token,origin); }
    catch(err) {
      // Expected policy errors can legitimately update attempt throttles.
      if (!Number.isInteger(err.status) || err.status<400 || err.status>599) throw err;
      actionError=err;
    }
    const after=engine.snapshot();
    if (body.op==='heartbeat' && !actionError) throttleHeartbeat(before,after,body,token);
    const json=JSON.stringify(after);
    // Compare to the loaded state (not just post-pruning state), so expired session
    // and attempt metadata can be cleaned up lazily during normal traffic.
    if (record && JSON.stringify(record.value)===json) {
      if (actionError) throw actionError;
      return output;
    }
    if (size(json)>MAX_STATE ||
        after.sessions.length>200 || after.challenges.length>100 ||
        after.db.accounts.length>60 || after.db.courses.length>30) {
      throw problem(507,'시연 저장 한도를 초과했습니다. 운영자에게 문의하세요.');
    }
    if (await store.save(record?.etag ?? null, json, record)) {
      if (actionError) throw actionError;
      return output;
    }
    if (i+1<maxRetries) await delay(15+Math.random()*35*(i+1));
  }
  throw problem(409,'동시에 변경된 내용이 있습니다. 잠시 후 다시 시도해 주세요.');
}

function makeBlobStore(sdk=()=>import('@vercel/blob')) {
  // At most one bounded diagnostic per minute per warm function instance.
  // Never include raw ETags, credentials, request bodies, or snapshot values.
  let lastReport=0;
  const conflict=reason=>{
    const t=Date.now();
    if(t-lastReport>=60000){console.warn('X-Ray Blob CAS retry: '+reason);lastReport=t;}
    return false;
  };
  // SDK load is injectable for local integration tests without a real token.
  async function read() {
    const {get}=await sdk();
    const result=await get(PATH,{access:'private',useCache:false});
    if (!result) return null;
    if (result.statusCode!==200 || !result.blob?.etag || !result.stream || result.blob.size>MAX_STATE) throw new Error('Invalid demo state read');
    const json=await new Response(result.stream).text();
    if (size(json)>MAX_STATE) throw new Error('Demo state too large');
    return {etag:result.blob.etag,value:JSON.parse(json),json};
  }
  return {
    load: read,
    async save(etag,json,record) {
      const {put,head,BlobPreconditionFailedError,BlobNotFoundError}=await sdk();
      try {
        if (etag!==null) {
          // The metadata API's ETag is authoritative for a conditional upload.
          // The download response's ETag can differ. Never normalize or guess a
          // write ETag, and never attach a newer ETag to an older snapshot.
          const first=await head(PATH);
          if (!first?.etag) throw new Error('Invalid demo state metadata');
          if (first.etag!==etag) {
            // Re-read strongly, bracketed by metadata reads. We can safely use
            // the metadata ETag only if both metadata reads agree AND the
            // fresh snapshot is byte-for-byte the one used for dispatch.
            const current=await read();
            if (!current || current.json!==record?.json) return conflict('snapshot-changed');
            const last=await head(PATH);
            if (last?.etag!==first.etag) return conflict('metadata-changed');
            etag=last.etag;
          }
        }
        await put(PATH,json,{
          access:'private',contentType:'application/json',ttlDays:1,
          addRandomSuffix:false,
          // ifMatch implicitly permits overwrite, per the official Vercel SDK.
          ...(etag!==null?{ifMatch:etag}:{allowOverwrite:false})
        });
        return true;
      } catch(err) {
        if (BlobPreconditionFailedError && err instanceof BlobPreconditionFailedError) return conflict('write-precondition');
        if (etag!==null && BlobNotFoundError && err instanceof BlobNotFoundError) return conflict('blob-missing');
        // Concurrent initial create: pathname collision is not a permission to
        // overwrite; re-read and retry the complete dispatch.
        if (etag===null && await this.load()) return conflict('initial-create-race');
        throw err;
      }
    }
  };
}

function createHandler({env=process.env,store=makeBlobStore(),maxRetries=6,clock=Date.now}={}) {
  return async(req,res)=>{
    const send=(status,payload)=>{
      res.statusCode=status;
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.setHeader('Cache-Control','private, no-store');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.end(JSON.stringify(payload));
    };
    try {
      if(req.method!=='POST') {
        res.setHeader('Allow','POST');
        throw problem(405,'POST required');
      }
      const origin=approvedOrigin(req,env);
      const expires=Date.parse(env.XRAY_DEMO_UNTIL || '');
      if (!Number.isFinite(expires)) throw problem(503,'시연 서비스 설정을 확인해 주세요.');
      if (clock()>=expires) throw problem(410,'시연 기간이 종료되었습니다.');
      const body=await parseBody(req);
      if (body.op==='fileAdd') throw problem(403,'온라인 시연에서는 자료 업로드가 제한됩니다. 제공된 시연 자료 또는 개념 입력을 사용해 주세요.');
      // A malformed bearer token never resolves to a real session.
      const auth=String(req.headers.authorization||'');
      const token=auth.match(/^Bearer ([0-9a-f]{32})$/)?.[1] || '';
      return send(200,{data:await transact(store,body,token,origin,maxRetries)});
    } catch(err) {
      if (Number.isInteger(err.status) && err.status>=400 && err.status<600) return send(err.status,{error:err.message});
      // Do not log authorization tokens, snapshot data or upstream exception body.
      console.error('X-Ray hosted demo transport failed');
      return send(503,{error:'시연 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'});
    }
  };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
module.exports.makeBlobStore=makeBlobStore;
