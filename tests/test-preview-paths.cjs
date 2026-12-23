'use strict';
// Regression for the home card navigation and preserved legacy routes.
// DOM and script mocks are not a real browser or physical-device test.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read=page=>readFileSync(path.join(__dirname,'../public',page),'utf8');
const url=(page,query='')=>new URL('http://127.0.0.1:4173/'+page+(query?'?'+query:''));
function renderHome(page, query) {
  const html=read(page);
  const script=html.match(/<script>\s*\/\/ Two review URLs[\s\S]*?<\/script>/)?.[0].replace(/^<script>/,'').replace(/<\/script>$/,'');
  assert.ok(script,'preview script present: '+page);
  const frames=[],routes=[];
  const loc=url(page,query);
  loc.replace=to=>routes.push(['replace',to]);
  const node=()=>({style:{},className:'',clientWidth:1440,clientHeight:900,append(){},replaceChildren(){},addEventListener(type,handler){this[type]=handler}});
  const links=Array.from(html.matchAll(/<a class="role"([^>]*)>/g),m=>{
    const attrs=Object.fromEntries(Array.from(m[1].matchAll(/([\w-]+)="([^"]*)"/g),a=>[a[1],a[2].replaceAll('&amp;','&')]));
    return {href:attrs.href,target:attrs.target,dataset:{role:attrs['data-role']},getAttribute(k){return this[k]}};
  });
  const together={href:'demo.html',getAttribute(k){return this[k]}};
  const doc={body:node(),querySelectorAll(selector){return selector==='a.role, #together'?[...links,together]:selector==='a.role'?links:[]},createElement(tag){const n=node();if(tag==='iframe')frames.push(n);return n}};
  vm.runInNewContext(script,{URL,URLSearchParams,location:loc,history:{replaceState(a,b,to){routes.push(['history',to])}},document:doc,ResizeObserver:class{observe(){}},requestAnimationFrame(fn){fn()}});
  return {frames,links,routes};
}
function frame(page,query) {
  const {frames}=renderHome(page,query);
  assert.equal(frames.length,1);
  return frames[0].src;
}
function assertLoginForm(loginPath,role,preview) {
  const html=read('auth.html');
  const scripts=['auth-model','auth-ui'].map(id=>html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`))[1]);
  const app={innerHTML:'',querySelectorAll(){return []},addEventListener(){}};
  const elements={app,modeLabel:{},brand:{}};
  const context={URLSearchParams,location:new URL(loginPath,'http://127.0.0.1:4173'),document:{getElementById(id){return elements[id]}},scrollTo(){},sessionStorage:{getItem(){throw Error('Initial form must not request storage')},setItem(){throw Error('Initial form must not write storage')}},fetch(){throw Error('Initial form must not call API')}};
  context.window=context;
  vm.createContext(context);
  vm.runInContext(scripts[0],context);
  vm.runInContext(read('lms-api.js'),context);
  vm.runInContext(scripts[1],context);
  assert.ok(app.innerHTML.includes(`<h1>${role==='teacher'?'교수자':'수강생'} 로그인</h1>`),loginPath);
  assert.ok(app.innerHTML.includes('id="loginForm"'),loginPath);
  assert.ok(app.innerHTML.includes('id="password"'),loginPath);
  assert.equal(elements.brand.href,preview?`./index.html?view=${preview}`:'./index.html');
  assert.equal(elements.brand.target,'_top');
}
// Direct home buttons also work without view/preview parameters.
for(const link of renderHome('index.html','').links){
  const role=link.dataset.role;
  assert.ok(role==='teacher'||role==='student');
  assert.equal(link.href,`auth.html?role=${role}&demo=1`);
  assert.equal(link.target,'_top');
  assertLoginForm(link.href,role);
}
assert.equal(renderHome('index.html','').links.length,2);
for (const view of ['desktop','mobile']) {
  const homeFrame=frame('index.html','view='+view+'&utm_source=chatgpt.com');
  assert.equal(homeFrame,'/index.html?preview='+view);
  assert.equal(frame('legacy.html','view='+view),'/legacy.html');
  assert.equal(frame('index.html','view='+view+'&role=teacher&room=qa'),'/teacher.html?room=qa');
  assert.equal(frame('index.html','view='+view+'&role=student&student=student2&room=qa'),'/student.html?room=qa&student=student2');
  assert.equal(frame('legacy.html','view='+view+'&role=student&student=student2&room=qa'),'/student.html?room=qa&student=student2');
  assert.equal(frame('index.html','view='+view+'&screen=lms&course=qa&week=w1'),'/lms.html?course=qa&week=w1');
  const review=renderHome('index.html','view='+view+'&screen=login&role=teacher');
  const child=review.frames[0];
  child.contentWindow={location:{href:url('lms.html','course=qa&week=w1&qr=secret&token=secret').href}};
  child.load();
  assert.deepEqual(review.routes.pop(),['history','/index.html?view='+view+'&screen=lms&course=qa&week=w1']);
  child.contentWindow.location.href=url('auth.html','demo=1').href;
  child.load();
  assert.deepEqual(review.routes.pop(),['history','/index.html?view='+view+'&screen=login']);
  child.contentWindow.location.href=url('').href;
  child.load();
  assert.deepEqual(review.routes.pop(),['replace','/index.html?view='+view]);
  assert.equal(frame('index.html','view='+view+'&screen=login'),'/auth.html?demo=1&preview='+view);
  const cards=renderHome('index.html','preview='+view).links;
  assert.equal(cards.length,2);
  for(const card of cards){
    const role=card.dataset.role, dest=new URL(card.href,'http://127.0.0.1:4173');
    assert.equal(card.target,'_top');
    assert.equal(dest.pathname,'/index.html');
    assert.equal(dest.searchParams.get('view'),view);
    assert.equal(dest.searchParams.get('screen'),'login');
    assert.equal(dest.searchParams.get('role'),role);
    const loginPath=frame('index.html',dest.search.slice(1));
    assert.equal(loginPath,`/auth.html?role=${role}&demo=1&preview=${view}`);
    assertLoginForm(loginPath,role,view);
  }
}
console.log('PASS direct teacher/student login forms, 4 desktop/mobile login card flows, and original legacy preview routes (DOM mock only)');
