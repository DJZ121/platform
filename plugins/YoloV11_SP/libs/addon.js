const axios = require('axios');
const path = require('path');

// 🔹 读取当前插件的 conf.json
const config = require('../conf.json');

async function loadNet() {
  // YOLOv8 Python 服务已常驻，这里只是占位
  console.log(`[YOLOv8] Backend ready for model: ${config.plug}`);
}

// 🔹 YOLOv8 不需要 classNames（Python 已返回 tag）
async function loadClassNames() {
  return null;
}

/**
 * 核心检测函数
 * @param {Buffer} buffer - Shinobi 传来的 JPEG 帧
 */
async function detect(buffer) {
  const modelName = config.plug; // 🔥 必须与 serve.py 的 plugin_name 一致

  const res = await axios.post(
    `http://127.0.0.1:9001/detect?model=${modelName}`,
    buffer,
    {
      headers: {
        'Content-Type': 'application/octet-stream'
      },
      timeout: 5000
    }
  );

  // 🔥 直接透传 Python 侧的检测结果
  return res.data.map(d => ({
    box: {
      x: d.x,
      y: d.y,
      width: d.width,
      height: d.height
    },
    tag: d.tag,              // ← 来自 label.txt
    confidence: d.confidence
  }));
}

module.exports = {
  loadNet,
  loadClassNames,
  detect
};
