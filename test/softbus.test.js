'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const bus = require('../src');
const weights = bus.weights;

test('hello 注册设备并出现在设备列表', () => {
  const info = bus.hello({ id: 'dev-a', name: 'A', model: 'test', version: '1.0', cores: 4, memMb: 1024, maxInflight: 4 });
  assert.equal(info.id, 'dev-a');
  const list = bus.listDevices();
  assert.ok(list.some((d) => d.id === 'dev-a' && d.online));
});

test('权重：任务分类与初始分', () => {
  assert.equal(weights.classOf('search'), 'book');
  assert.equal(weights.classOf('content'), 'content');
  assert.equal(weights.classOf('cover'), 'media');
  const d = { id: 'x', score: 60, caps: {}, inflight: 0 };
  assert.ok(weights.eligibleClasses(d, true).length > 0);
});

test('任务：create → pending → complete，结果幂等', async () => {
  bus.hello({ id: 'dev-b', name: 'B', cores: 4, memMb: 1024, maxInflight: 4 });
  const job = bus.create('search', { key: '三体' });
  assert.ok(job.id);
  const got = await bus.pending(5, 'dev-b');
  assert.equal(got[0].id, job.id);
  const r1 = bus.complete(job.id, true, { books: [] }, null, 'dev-b');
  assert.equal(r1, true);
  const r2 = bus.complete(job.id, true, { books: [] }, null, 'dev-b');
  assert.equal(r2, 'duplicate');
});

test('request 等待结果', async () => {
  bus.hello({ id: 'dev-c', name: 'C', cores: 4, memMb: 1024, maxInflight: 4 });
  const p = bus.request('toc', { url: 'https://example.com/book/1' }, 5000);
  setTimeout(async () => {
    const jobs = await bus.pending(5, 'dev-c');
    bus.complete(jobs[0].id, true, { chapters: [{ title: '第一章' }] }, null, 'dev-c');
  }, 50);
  const res = await p;
  assert.equal(res.ok, true);
  assert.equal(res.data.chapters.length, 1);
});

test('调试设备不参与真实派发', async () => {
  const info = bus.hello({ id: 'bus-debug-01', name: '调试机', cores: 1 });
  assert.equal(info.debug, true);
  const job = bus.create('content', { url: 'https://example.com/c/1' });
  const got = await bus.pending(5, 'bus-debug-01');
  assert.equal(got.filter((j) => j.id === job.id).length, 0);
  bus.complete(job.id, false, null, 'cleanup', '');
});

test('summarize 返回高/低分设备统计', () => {
  const s = weights.summarize([{ score: 80, online: true }, { score: 20, online: true }], (d) => d.online);
  assert.equal(s.highScore, 1);
  assert.equal(s.lowScore, 1);
});
