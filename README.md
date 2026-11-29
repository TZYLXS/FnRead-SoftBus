# FnRead-SoftBus：把「手机端解析能力」接成一条软总线

> 交流群：778213624 / 339426057 / 1063542188

**摘要**　[FnReader](https://github.com/TZYLXS/FnReader) 把 Legado 书源生态移植到飞牛 fnOS：服务端用 Node.js 重写规则引擎，网页端是零构建的单页应用。但有一类书源服务端跑不了——它们依赖 Android WebView、加密接口或设备本地登录态。SoftBus 就是为此抽出的**软总线调度核心**：让 NAS 上的服务端把「搜索 / 目录 / 正文 / 封面」等解析任务派给在线手机，手机解析完回传，服务端像调用本地函数一样拿到结果。

本仓库是从 FnReader 主程序临时抽出的独立模块，包含设备注册与心跳、隐藏性能分、按任务类路由、在途额度、长轮询领取、任务锁定与超时、结果幂等、调试设备隔离与统计。**纯 Node 实现、零外部依赖**，既不绑定 HTTP 框架也不绑定存储，可以直接嵌进任何 Node 服务。

**关键词**　软总线；任务调度；设备路由；长轮询；Legado；FnReader；fnOS

---

## 为什么需要软总线

```
Web / 阅读页 ──► 服务端任务队列 ──► 在线手机（长轮询领取）
     ▲                                   │
     └────────── 解析结果回传 ◄──────────┘
```

- 书源规则里 `@js:`、`java.ajax`、需要登录态的接口，Node 侧无法等价执行；
- 手机 App 有 WebView、有用户登录态，天然适合执行这类规则；
- 软总线负责「派给谁、派多少、超时怎么办、重复回传怎么办」，让业务代码不关心设备。

## 功能

- **设备注册与心跳**：`hello` 上报 `id/name/model/version/cores/memMb/maxInflight/supports`，60 秒内有心跳算在线。
- **隐藏性能分**：根据能力上报给初值，结合成功/失败与耗时动态调整（0–100，`HIGH_SCORE=55`）。
- **按任务类路由**：
  - `book`：search / toc / rank / ebook-parse
  - `content`：content / ebook-chapter
  - `media`：bookinfo / cover / intro
- **在途额度**：高分设备 3 路、低分设备 2 路；按类分配槽位，避免单机吃满。
- **长轮询领取**：`pending(limit, deviceId)` 挂起等待，最多 20 秒；领到即锁定 30 秒。
- **超时与重派**：任务按类型建模超时（book 20s / content 25s / media 8s / ebook 30s），超时后可被其它设备重新领取。
- **结果幂等**：完成记录保留 5 分钟，重复回传返回 `duplicate`，不重复 resolve。
- **调试设备隔离**：ID/名称含 `bus-debug`、`monitor`、`mock`、`调试` 等标记的设备只用于联调，不参与真实派发，回传也直接丢弃。
- **统计**：设备数、在线数、各类型计数（toc/search/content/other）、最近回传样本。

## 快速开始

```bash
git clone https://github.com/TZYLXS/FnRead-SoftBus.git
cd FnRead-SoftBus
npm test        # 6 个用例
npm run demo    # 启动参考 HTTP 适配器，默认 :18081
```

作为库使用：

```js
const bus = require('fnread-softbus');

// 1) App 报到 / 心跳
bus.hello({ id: 'phone-1', name: 'Pixel', cores: 8, memMb: 4096, maxInflight: 6 });

// 2) 服务端建任务并等待结果（20 秒超时）
const result = await bus.request('search', { key: '三体' });

// 3) App 侧长轮询领取 + 回传
const jobs = await bus.pending(5, 'phone-1');
bus.complete(jobs[0].id, true, { books: [] }, null, 'phone-1');
```

## HTTP 协议（参考适配器）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/bus/hello` | App 报到/心跳，body 为设备信息 |
| GET | `/api/bus` | 设备列表、队列统计、权重摘要（不暴露隐藏分） |
| GET | `/api/m/remote/pending?deviceId=&limit=` | App 长轮询领任务 |
| POST | `/api/m/remote/result` | App 回传 `{id, ok, data, error, deviceId}` |
| POST | `/api/remote/job` | 网页建任务 `{type, payload, waitMs}` 并等待结果 |

生产环境请在适配器里加令牌校验、HTTPS、限流；本仓库只提供协议与调度核心。

## 路由与评分

```
score ≥ 55          高分设备
高分设备            book 2 路 / content 1 路，在途 3
低分设备            book/content 各 1 路，在途 2
成功 +4，失败 -8，耗时 > 8s 额外 -2（0–100）
调试设备 / 离线 / 停用  不参与派发
```

具体数值与超时模型见 `src/busweights.js`，任何权重计算异常都会降级为安全默认值，不会把异常抛回任务主流程。

## 目录结构

```
src/remote.js       设备注册、任务队列、长轮询、锁定/超时/幂等、统计
src/busweights.js   任务分类、隐藏性能分、可领类别、在途额度、超时建模
src/index.js        对外导出
examples/http-server.js  零依赖参考 HTTP 适配器
test/softbus.test.js     6 个用例
```

## 与 FnReader 的关系

本仓库代码从 FnReader 主程序 `app/server/src/remote.js`、`busweights.js` 临时抽出，行为与主程序一致；主程序仍保留原模块。后续若稳定，可改成主程序直接依赖此包，或再合并回主仓。

## 已知限制

- 只做调度，不做网络传输与鉴权；长轮询依赖调用方持有 HTTP 连接；
- 任务/设备状态在内存中，进程重启后队列清空（主程序通过客户端重试兜底）；
- 单进程内使用；多实例部署需要外置队列与设备注册中心。

## License

MIT，见 [LICENSE](LICENSE)。
