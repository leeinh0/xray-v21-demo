// Reproducible contract test for the supplied XRayDemo module. Browser localStorage
// and cross-window storage notifications are emulated; no real browser or API is used.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const modulePath = process.argv[2] || path.resolve(__dirname, '../public/xray-demo.js');
const src = fs.readFileSync(modulePath, 'utf8');
const window = {};
vm.runInNewContext(src, {window, structuredClone}, {filename: modulePath, timeout: 1000});
const X = window.XRayDemo;
const storage = new Map();
const hosts = [];
const locks = new Map();

function createHost(name) {
  const callbacks = new Set();
  const host = {
    name,
    crypto: {randomUUID: crypto.randomUUID},
    navigator: {locks: {request(key, fn) {
      const next = (locks.get(key) || Promise.resolve()).catch(() => {}).then(fn);
      locks.set(key, next);
      return next;
    }}},
    addEventListener(type, fn) { assert.equal(type, 'storage'); callbacks.add(fn); },
    removeEventListener(type, fn) { assert.equal(type, 'storage'); callbacks.delete(fn); },
    localStorage: {
      getItem(key) { return storage.get(key) ?? null; },
      setItem(key, value) {
        storage.set(key, String(value));
        for (const other of hosts) if (other !== host) other._emit(key);
      },
      removeItem(key) {
        storage.delete(key);
        for (const other of hosts) if (other !== host) other._emit(key);
      },
    },
    _emit(key) { for (const cb of callbacks) cb({key}); },
    _count: () => callbacks.size,
  };
  hosts.push(host);
  return host;
}

const ht = createHost('teacher'), hs = createHost('student1'), hr = createHost('student2');
const t = X.connect({name: 'teacher1', roomId: 'verify', host: ht});
const s = X.connect({name: 'student1', roomId: 'verify', host: hs});
const r = X.connect({name: 'student2', roomId: 'verify', host: hr});
const json = x => JSON.parse(JSON.stringify(x));
const count = (snap, topic) => { const q = snap.stats.find(x => x.topic === topic); return [q.yes, q.no, q.unanswered, q.comments.length]; };

(async () => {
  let ts, ss, rs;
  const stopT = t.subscribe(v => ts = v), stopS = s.subscribe(v => ss = v), stopR = r.subscribe(v => rs = v);
  const [a, b, c] = t.topics;
  assert.equal(ts.topic, null);
  assert.equal(ss.topic, null);
  assert.equal(s.snapshot().role, 'student');
  assert.equal(s.snapshot().stats, undefined);
  assert.equal(s.snapshot().roster, undefined);
  const graph = t.graph(3);
  assert.equal(graph.nodes.length, 50);
  assert.equal(graph.edges.length, 49);
  assert.equal(graph.nodes.filter(n => n.kind === 'section').length, 5);
  assert.equal(graph.nodes.filter(n => n.kind === 'topic').length, 44);
  assert.equal(graph.nodes.reduce((sum, n) => sum + (n.details?.length || 0), 0), 180);
  assert.equal(t.graph(4), null);
  assert.equal(t.graph(1).nodes.length, 3);
  assert.equal(t.graph(2).nodes.length, 3);
  assert.deepEqual(json(ts.attendance), {connected: 30, away: 0, removed: 0, total: 30});
  console.log('initial graph and role isolation PASS');

  await t.select(a, 0);
  assert.deepEqual(count(ts, a), [0, 0, 30, 0]);
  const rev = ss.revision;
  await t.select(a, 1);
  assert.equal(ss.revision, rev);
  assert.deepEqual(count(ts, a), [7, 4, 19, 0]);
  await t.select(a, 2);
  assert.equal(ss.revision, rev);
  assert.deepEqual(count(ts, a), [15, 9, 6, 1]);
  console.log('first final', count(ts, a), 'student1', json(ss.myVote));
  await s.submit(rev, 'yes');
  assert.deepEqual(count(ts, a), [16, 8, 6, 0]);
  assert.deepEqual(json(ss.myVote), {answer: 'yes'});
  console.log('first edited', count(ts, a));

  await s.submit(rev, 'yes');
  assert.deepEqual(count(ts, a), [16, 8, 6, 0]);
  await s.submit(rev, 'no', '  optional  ');
  assert.deepEqual(count(ts, a), [15, 9, 6, 1]);
  assert.equal(ss.myVote.comment, 'optional');
  await s.submit(rev, 'yes');
  assert.deepEqual(count(ts, a), [16, 8, 6, 0]);
  console.log('same vote replacement and comment clearance PASS');

  await t.select(b, 2);
  await assert.rejects(s.submit(rev, 'no', 'old'), /topic_changed/);
  assert.equal(ss.topic, b);
  assert.notEqual(ss.revision, rev);
  await t.select(a, 0);
  assert.equal(ts.index, 2);
  assert.deepEqual(count(ts, a), [16, 8, 6, 0]);
  assert.equal(ss.myVote.answer, 'yes');
  console.log('topic revision guard and saved progress PASS');

  await t.select(b, 2);
  await t.select(c, 2);
  assert.deepEqual(count(ts, b), [9, 18, 3, 1]);
  assert.deepEqual(count(ts, c), [15, 12, 3, 1]);
  assert.deepEqual(json(ts.ranking), [b, c, a]);
  await t.finish();
  console.log('result', json(ts.result));
  assert.equal(ts.result.total, 30);
  assert.equal(ts.result.topicCount, 3);
  assert.equal(ts.result.commentCount, 2);
  assert.ok(Math.abs(ts.result.yesPercent - 44.44444444444) < 1e-7);
  assert.ok(Math.abs(ts.result.noPercent - 42.22222222222) < 1e-7);
  assert.ok(Math.abs(ts.result.unansweredPercent - 13.33333333333) < 1e-7);
  assert.deepEqual(json(ts.result.top3.map(item => item.topic)), [b, c, a]);
  assert.equal(ss.status, 'ended');
  assert.equal(ss.topic, undefined);
  assert.equal(t.weeks[2].status, 'completed');
  await assert.rejects(s.submit('x', 'yes'), /topic_changed|lecture_ended/);
  await assert.rejects(t.select(a, 2), /lecture_ended/);
  console.log('finish and terminated response state PASS');

  await t.reset();
  assert.equal(ts.topic, null);
  assert.equal(ts.result, null);
  assert.equal(ss.status, 'connected');
  assert.equal(t.weeks[2].status, 'active');
  await t.select(a, 2);
  await r.disconnect();
  assert.equal(rs.status, 'away');
  assert.equal(ts.attendance.away, 1);
  assert.equal(ts.attendance.total, 30);
  await assert.rejects(r.submit(ts.revision, 'yes'), /away/);
  await r.reconnect();
  assert.equal(rs.status, 'connected');
  assert.equal(ts.attendance.away, 0);
  console.log('away/reconnect PASS');
  await t.kick('demo-student2');
  assert.equal(rs.status, 'removed');
  assert.equal(ts.attendance.removed, 1);
  assert.equal(ts.attendance.total, 29);
  await assert.rejects(r.reconnect(), /removed/);
  await assert.rejects(r.submit(ts.revision, 'yes'), /removed/);
  console.log('kick and blocked reconnect PASS');

  const isolated = X.connect({name: 'teacher1', roomId: 'isolated', host: createHost('isolate')});
  assert.equal(isolated.snapshot().topic, null);
  isolated.close();
  console.log('room isolation PASS');
  await t.reset();
  assert.equal(rs.status, 'connected');
  assert.equal(ts.attendance.total, 30);
  stopT(); stopS(); stopR();
  t.close(); s.close(); r.close();
  assert.equal(ht._count(), 0);
  assert.equal(hs._count(), 0);
  assert.equal(hr._count(), 0);
  console.log('ALL MODULE CONTRACT TESTS PASS (emulated storage; not a real browser)');
})().catch(error => { console.error(error); process.exitCode = 1; });

