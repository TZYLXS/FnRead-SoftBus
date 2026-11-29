'use strict';
/**
 * FnRead-SoftBus：软总线调度核心
 *
 * - remote：设备注册 / 心跳 / 任务队列 / 长轮询领取 / 结果幂等 / 统计
 * - weights：任务分类、设备隐藏性能分、可领类别、在途上限、优先级
 *
 * 纯 Node 实现，无 HTTP/DB 依赖；examples/http-server.js 提供参考适配。
 */
const bus = require('./remote');
const weights = require('./busweights');

module.exports = {
  ...bus,
  weights,
  // 常用权重常量/函数再导出，方便调用方少写一层
  HIGH_SCORE: weights.HIGH_SCORE,
  classOf: weights.classOf,
  scoreOf: weights.score,
  eligibleClasses: weights.eligibleClasses,
  slotsByClass: weights.slotsByClass,
  summarize: weights.summarize,
};
