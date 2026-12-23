'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
require(path.resolve(__dirname,'../public/xray-join-teacher.js'));
const {panel,hydrate}=globalThis.XRayJoinTeacher;
(async()=>{
 for(const state of ['locked','waiting','qr'])assert(panel({teacher:true,state}).includes('6자리 참여 코드'));
 assert.equal(panel({teacher:true,state:'late'}),'');assert.equal(panel({teacher:false,state:'qr'}),'');
 const elements=new Map(),canvas={hidden:true,getContext:()=>({fillRect(){}})},el={isConnected:true,querySelector(sel){if(!elements.has(sel))elements.set(sel,sel.includes('data-xjt-qr]')?canvas:{hidden:true,disabled:true,setAttribute(){}});return elements.get(sel)}};
 globalThis.document={querySelector:()=>el};globalThis.location=new URL('http://127.0.0.1:4173');const data={state:'waiting',code:'001234',href:'http://127.0.0.1:4173/lms.html?qr=abc',matrix:Array.from({length:21},()=>Array(21).fill(true))};
 await hydrate({w:{teacher:true,state:'waiting'},cid:'c',wid:'w',api:async(op,b)=>{assert.equal(op,'prepareJoin');assert.deepEqual(b,{course:'c',week:'w'});return data}});
 assert.equal(elements.get('[data-xjt-code]').textContent,'001 234');assert.equal(elements.get('[data-xjt-url]').hidden,true);assert.equal(canvas.hidden,false);
 await hydrate({w:{teacher:true,state:'qr'},cid:'c',wid:'w',api:async()=>({...data,state:'qr'})});
 assert.equal(elements.get('[data-xjt-url]').hidden,false);
 const ops=[];await hydrate({w:{teacher:true,state:'qr'},cid:'c',wid:'w',api:async(op)=>{ops.push(op);if(op==='prepareJoin')throw Error('not implemented');return {href:data.href,matrix:data.matrix}}});
 assert.deepEqual(ops,['prepareJoin','qrImage']);assert(elements.get('[data-xjt-error]').textContent.includes('연동 대기'));
 console.log('PASS teacher UI prepare/active/close, QR canvas, leading zero, old server QR fallback (DOM mock).');
})().catch(e=>{console.error(e);process.exitCode=1});
