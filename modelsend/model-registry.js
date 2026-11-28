/**
 * Model Registry Service
 * ----------------------
 * 实时监听模型权重目录
 * 并向前端提供最新模型列表
 */
const multer = require('multer');

const cors = require('cors');

const express = require('express');
const chokidar = require('chokidar');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());

/** ================== 配置 ================== */
const WEIGHT_DIR = '/mnt/datadisk/djz/weight';
const PUBLIC_MODEL_DIR = '/mnt/datadisk/djz/public_model';
const PORT = 9100;

/** ================== 内存态 ================== */
let modelCache = [];

/** ================== 工具函数 ================== */
function scanModels() {
    if (!fs.existsSync(WEIGHT_DIR)) {
        console.warn(`⚠️ 权重目录不存在：${WEIGHT_DIR}`);
        modelCache = [];
        return;
    }

    modelCache = fs.readdirSync(WEIGHT_DIR)
        .filter(f => f.endsWith('.pt'))
        .map(f => {
            const fullPath = path.join(WEIGHT_DIR, f);
            const stat = fs.statSync(fullPath);

            const metaPath = fullPath.replace(/\.pt$/i, '.json');
            const evalPath = fullPath.replace(/\.pt$/i, '.eval.json');
            let evalInfo = null;

            if (fs.existsSync(evalPath)) {
              try {
                evalInfo = JSON.parse(fs.readFileSync(evalPath, 'utf-8'));
              } catch (e) {
                console.warn('⚠️ 评测信息读取失败:', evalPath);
              }
            }
            let meta = null;

            if (fs.existsSync(metaPath)) {
                try {
                    meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
                } catch (e) {
                    console.warn('⚠️ 元信息读取失败:', metaPath, e.message);
                }
            }

            return {
                name: f,
                path: fullPath,
                sizeMB: (stat.size / 1024 / 1024).toFixed(2),
                mtime: stat.mtime,
                meta, // ⭐ 新增：返回元信息
                eval: evalInfo // ⭐ 新增：返回评测信息
            };
        })
        .sort((a, b) => {
          if (a.eval && b.eval) return b.eval.score - a.eval.score;
          if (a.eval) return -1;
          if (b.eval) return 1;
          return b.mtime - a.mtime;
        });

}

function scanPublicModels() {
    if (!fs.existsSync(PUBLIC_MODEL_DIR)) {
        console.warn(`⚠️ 公共模型目录不存在：${PUBLIC_MODEL_DIR}`);
        return [];
    }

    return fs.readdirSync(PUBLIC_MODEL_DIR)
        .filter(f => f.endsWith('.pt'))
        .map(f => {
            const fullPath = path.join(PUBLIC_MODEL_DIR, f);
            const stat = fs.statSync(fullPath);

            return {
                name: f,
                path: fullPath,
                sizeMB: (stat.size / 1024 / 1024).toFixed(2),
                mtime: stat.mtime
            };
        })
        .sort((a, b) => b.mtime - a.mtime);
}

/** ================== 初始扫描 ================== */
scanModels();
console.log(`📦 初始模型数量：${modelCache.length}`);

/** ================== 实时监听 ================== */
const watcher = chokidar.watch(WEIGHT_DIR, {
    persistent: true,
    ignoreInitial: true,
    depth: 0,
});

watcher
    .on('add', file => {
        if (file.endsWith('.pt')) {
            console.log(`➕ 新模型：${file}`);
            scanModels();
        }
    })
    .on('unlink', file => {
        if (file.endsWith('.pt')) {
            console.log(`➖ 删除模型：${file}`);
            scanModels();
        }
    })
    .on('change', file => {
      if (file.endsWith('.pt') || file.endsWith('.eval.json')) {
        console.log(`♻️ 模型或评测更新：${file}`);
        scanModels();
      }
    });

/** ================== API ================== */
app.get('/api/models', (req, res) => {
    res.json({
        root: WEIGHT_DIR,
        count: modelCache.length,
        models: modelCache
    });
});

app.get('/api/public-models', (req, res) => {
    const models = scanPublicModels();
    res.json({
        root: PUBLIC_MODEL_DIR,
        count: models.length,
        models
    });
});

/** ================== 下载模型 ================== */
app.get('/api/models/download', (req, res) => {
    const filePath = req.query.path;

    if (!filePath) {
        return res.status(400).send('Missing path');
    }

    // 安全校验：必须在 WEIGHT_DIR 下
    if (
      !filePath.startsWith(WEIGHT_DIR) &&
      !filePath.startsWith(PUBLIC_MODEL_DIR)
    ) {
        return res.status(403).send('Forbidden');
    }

    if (!fs.existsSync(filePath)) {
        return res.status(404).send('File not found');
    }

    res.download(filePath);
});

/** ================== 上传模型到本地仓库（WEIGHT_DIR） ================== */
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, WEIGHT_DIR),
  filename: (req, file, cb) => {
    const ts = Date.now();

    // uploader / task 从 req.body 来
    const uploader = (req.body.uploader || '').trim().replace(/\s+/g, '_');
    const task     = (req.body.task || '').trim().replace(/\s+/g, '_');

    // 原始文件名安全化（可选）
    const rawName = file.originalname.replace(/\s+/g, '_');

    // 你也可以只用 ts + rawName；这里为了可读性加上 task/uploader
    cb(null, `${ts}_${task}_${uploader}_${rawName}`);
  }
});

const uploadToWeight = multer({
  storage: uploadStorage,
  limits: { fileSize: 10 * 1024 * 1024 * 1024 }, // 10GB
  fileFilter: (req, file, cb) => {
    if (!file.originalname.endsWith('.pt')) {
      return cb(new Error('Only .pt files allowed'));
    }
    cb(null, true);
  }
});

/** ================== 上传接口 ================== */
app.post('/api/models/upload', uploadToWeight.single('model'), (req, res) => {
  try {
    const uploader = (req.body.uploader || '').trim();
    const task     = (req.body.task || '').trim();
    const note     = (req.body.note || '').trim();

    if (!uploader || !task) {
      // 如果没填，删掉刚上传的文件，避免垃圾
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(400).json({ error: '必须填写 uploader 和 task' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // 写同名 json 元信息
    const ptPath = req.file.path;
    const metaPath = ptPath.replace(/\.pt$/i, '.json');

    const meta = {
      uploader,
      task,
      note,
      upload_time: new Date().toISOString()
    };

    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf-8');

    // 刷新缓存，让前端立即看到
    scanModels();

    res.json({
      message: 'Upload success',
      name: req.file.filename,
      path: ptPath,
      sizeMB: (req.file.size / 1024 / 1024).toFixed(2),
      mtime: new Date(),
      meta
    });
  } catch (e) {
    res.status(500).json({ error: 'upload failed', detail: e.message });
  }
});

/** ================== 启动 ================== */
app.listen(PORT, () => {
    console.log(`🚀 Model Registry running at http://127.0.0.1:${PORT}`);
});