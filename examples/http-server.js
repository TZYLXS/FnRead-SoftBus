#!/usr/bin/env node
'use strict';
/**
 * 软总线参考 HTTP 适配器（零依赖，仅用于演示/联调）
 *
 *   POST /api/bus/hello            App 报到/心跳，body: {id,name,model,version,caps,supports}
 *   GET  /api/bus                  设备列表 + 队列统计（不含 score，避免暴露隐藏分）
 *   GET  /api/m/remote/pending     设备领任务（长轮询），?deviceId=xxx&limit=5
 *   POST /api/m/remote/result      回传结果，body: {id,ok,data,error,deviceId}
 *   POST /api/remote/job           网页建任务并等待结果，body: {type,payload,waitMs}
 *
 * 生产环境请自行加上令牌校验、HTTPS 与限流；这里只演示协议。
 */
const http = require('node:http');
const bus = require('../src');

const PORT = Number(process.env.PORT || 18081);

function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'POST' && url.pathname === '/api/bus/hello') {
      const body = await readBody(req);
      return json(res, 200, bus.hello(body));
    }
    if (req.method === 'GET' && url.pathname === '/api/bus') {
      return json(res, 200, { devices: bus.listDevices(), stats: bus.stats(), summary: bus.summarize(bus.listDevices(), () => true) });
    }
    if (req.method === 'GET' && url.pathname === '/api/m/remote/pending') {
      const deviceId = url.searchParams.get('deviceId') || '';
      const limit = Number(url.searchParams.get('limit') || 5);
      return json(res, 200, { jobs: await bus.pending(limit, deviceId) });
    }
    if (req.method === 'POST' && url.pathname === '/api/m/remote/result') {
      const body = await readBody(req);
      if (!body.id) return json(res, 400, { error: '缺少 id' });
      return json(res, 200, bus.complete(body.id, body.ok !== false, body.data, body.error, body.deviceId || ''));
    }
    if (req.method === 'POST' && url.pathname === '/api/remote/job') {
      const body = await readBody(req);
      if (!body.type) return json(res, 400, { error: '缺少 type' });
      return json(res, 200, await bus.request(body.type, body.payload || {}, Number(body.waitMs) || 20000));
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    return json(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, () => {
  console.log(`softbus demo listening on http://127.0.0.1:${PORT}`);
});
