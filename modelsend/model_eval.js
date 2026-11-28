const express = require('express');
const cors = require('cors');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
// ✅ 让前端可以通过 http://127.0.0.1:9200/runs/... 访问推理结果图片

const PORT = 9200;

/* ===== conda 配置 ===== */
const CONDA_ENV = '/mnt/datadisk/djz/envs/resnet';

const PUBLIC_DATA_DIR = '/mnt/datadisk/djz/public_data';
const LOCAL_CASE_DIR  = '/mnt/datadisk/djz/Shinobi/cases';
const RUNS_DIR = '/mnt/datadisk/djz/yolo_runs';

app.use('/runs', express.static(RUNS_DIR));
/* ===== 工具 ===== */
function ensureExists(p, name) {
  if (!fs.existsSync(p)) {
    throw new Error(`${name} 不存在：${p}`);
  }
}

function findLocalCaseDirByDate(dateFolder) {
  // cases 下的所有插件目录
  const plugins = fs.readdirSync(LOCAL_CASE_DIR)
    .map(f => path.join(LOCAL_CASE_DIR, f))
    .filter(p => fs.statSync(p).isDirectory());

  for (const pluginDir of plugins) {
    const candidate = path.join(pluginDir, dateFolder);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function makeImageListRecursive(dir, options = {}) {
  const exts = ['.jpg', '.jpeg', '.png', '.bmp'];
  let files = [];

  function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      const stat = fs.statSync(p);

      if (stat.isDirectory()) {
        walk(p);
      } else if (exts.includes(path.extname(p).toLowerCase())) {
        // ⭐ 本地案例：只要 raw
        if (options.onlyRaw && !f.startsWith('raw_')) {
          continue;   // ⭐ 只跳过当前文件
        }
        files.push(p);
      }
    }
  }

  walk(dir);
  if (!files.length) return null;

  const validFiles = [];
  for (const img of files) {
    try {
      const size = fs.statSync(img).size;
      if (size > 1024) validFiles.push(img);
    } catch {}
  }

  if (!validFiles.length) return null;

  const listPath = path.join(dir, `.img_list_${Date.now()}.txt`);
  fs.writeFileSync(listPath, validFiles.join('\n'));
  return listPath;
}

function computePseudoMetrics(runDir, imageCount) {
  const labelsDir = path.join(runDir, 'labels');
  let totalBoxes = 0;
  let confSum = 0;
  let lowConfCount = 0;
  let zeroDetImages = 0;

  if (!fs.existsSync(labelsDir)) {
    return null;
  }

  const labelFiles = fs.readdirSync(labelsDir);

  for (const file of labelFiles) {
    const content = fs.readFileSync(path.join(labelsDir, file), 'utf-8').trim();

    if (!content) {
      zeroDetImages++;
      continue;
    }

    const lines = content.split('\n');
    totalBoxes += lines.length;

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      const conf = parseFloat(parts[5]);
      if (!isNaN(conf)) {
        confSum += conf;
        if (conf < 0.3) lowConfCount++;
      }
    }
  }

  return {
    mean_conf: totalBoxes ? confSum / totalBoxes : 0,
    low_conf_rate: totalBoxes ? lowConfCount / totalBoxes : 0,
    avg_boxes_per_image: imageCount ? totalBoxes / imageCount : 0,
    zero_det_rate: imageCount ? zeroDetImages / imageCount : 0
  };
}

function computeScore(metrics, imageCount) {
  if (!metrics || !imageCount) return null;

  const {
    mean_conf,
    low_conf_rate,
    zero_det_rate
  } = metrics;

  // ===== 核心指标加权 =====
  const scoreRaw =
    0.45 * mean_conf +
    0.25 * (1 - low_conf_rate) +
    0.30 * (1 - zero_det_rate);

  // ===== 数据量惩罚（小数据集不吃香）=====
  const dataFactor =
    Math.min(1, Math.log10(imageCount + 1) / Math.log10(200 + 1));

  // 100 分制，保留 1 位小数
  return Math.round(scoreRaw * dataFactor * 1000) / 10;
}

function generateReportHTML({ model, dataset, metrics, score, run, imageCount }) {
  return `
<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="UTF-8">
<title>对抗攻击检测报告</title>
<style>
body{
  font-family: Arial;
  background:#f5f6f7;
  padding:20px;
}
.card{
  background:#fff;
  padding:20px;
  margin-bottom:20px;
  border-radius:10px;
  box-shadow:0 2px 8px rgba(0,0,0,.1);
}
h1{ color:#d32f2f; text-align:center;}
.label{ color:#666;}
.value{ float:right; color:#1976d2;}
</style>
</head>

<body>

<h1>对抗攻击检测报告</h1>
<div style="text-align:center;margin-bottom:20px;">
生成时间：${new Date().toLocaleString()}
</div>

<div class="card">
<h3>📌 基础信息</h3>
<p><span class="label">模型路径：</span>${model.path}</p>
<p><span class="label">数据集：</span>${dataset.name}</p>
<p><span class="label">运行ID：</span>${run}</p>
<p><span class="label">图像数量：</span>${imageCount}</p>
</div>

<div class="card">
<h3>📊 攻击效果评估</h3>
<p>平均置信度：<span class="value">${metrics.mean_conf.toFixed(4)}</span></p>
<p>低置信率：<span class="value">${(metrics.low_conf_rate*100).toFixed(2)}%</span></p>
<p>漏检率：<span class="value">${(metrics.zero_det_rate*100).toFixed(2)}%</span></p>
<p>平均耗时：<span class="value">${(metrics.duration_ms/1000).toFixed(3)} 秒</span></p>
</div>

<div class="card">
<h3>💡 综合评分</h3>
<h2 style="text-align:center;color:#0d6efd">${score}</h2>
</div>

</body>
</html>
`;
}

/* ===== YOLOv8 快跑接口 ===== */
app.post('/api/quick-run', (req, res) => {
  console.log('\n================ QUICK RUN =================');
  console.log('📥 请求体:', JSON.stringify(req.body, null, 2));

  let responded = false;
  const safeRespond = (code, obj) => {
    if (!responded) {
      responded = true;
      res.status(code).json(obj);
    }
  };

  try {
    const { model, dataset, version } = req.body;

    const SUPPORTED_VERSIONS = ['YOLOv8', 'YOLOv11'];

    if (!SUPPORTED_VERSIONS.includes(version)) {
      return safeRespond(400, { error: `不支持的模型版本: ${version}` });
    }
    if (!model?.path) {
      return safeRespond(400, { error: '缺少 model.path' });
    }
    if (!dataset?.source || !dataset?.name) {
      return safeRespond(400, { error: '缺少 dataset.source / dataset.name' });
    }

    console.log('🔎 检查路径...');
    ensureExists(CONDA_ENV, 'CONDA_ENV');
    ensureExists(path.join(CONDA_ENV, 'bin', 'python'), 'python');
    ensureExists(model.path, '模型文件');
    
    let datasetPath;

    if (dataset.source === 'public') {
      datasetPath = path.join(PUBLIC_DATA_DIR, dataset.name);
      ensureExists(datasetPath, '公开数据集目录');
    } else {
      // ⭐ 本地案例：需要在 cases/<plugin>/<date> 中查找
      const found = findLocalCaseDirByDate(dataset.name);
      if (!found) {
        throw new Error(
          `本地案例未找到：${dataset.name}（未匹配任何插件目录）`
        );
      }
      datasetPath = found;
    }

    console.log('✔ 实际使用数据集路径:', datasetPath);

    console.log('✔ 路径检查通过');

    console.log('🖼 生成图片列表...');
    const sourceList = makeImageListRecursive(
      datasetPath,
      dataset.source === 'local'
        ? { onlyRaw: true }
        : {}
    );

    if (!sourceList) {
      return safeRespond(400, { error: '数据集中未找到图片' });
    }
    console.log('✔ 图片列表:', sourceList);

    if (!fs.existsSync(RUNS_DIR)) {
      fs.mkdirSync(RUNS_DIR, { recursive: true });
    }

    const runName = `run_${Date.now()}`;

    function buildYoloCommand({ version, modelPath, sourceList, runName }) {
      // 通用参数（v8 / v11 都支持）
      const baseArgs = `
    yolo detect predict \
      model="${modelPath}" \
      source="${sourceList}" \
      imgsz=640 conf=0.4 iou=0.45 \
      save=True save_txt=True save_conf=True \
      project="${RUNS_DIR}" name="${runName}"
    `;

      // 目前 YOLOv11 CLI 和 v8 是兼容的
      // 👉 如果未来 v11 有差异，只在这里改
      switch (version) {
        case 'YOLOv8':
          return baseArgs;
        case 'YOLOv11':
          return baseArgs;
        default:
          throw new Error(`Unsupported version: ${version}`);
      }
    }

    /* ===== 正确的 YOLOv8 CLI ===== */
    const yoloCmd = buildYoloCommand({
      version,
      modelPath: model.path,
      sourceList,
      runName
    });

    const bashScript = `
    export PATH="${CONDA_ENV}/bin:$PATH"
    export LD_LIBRARY_PATH="${CONDA_ENV}/lib:$LD_LIBRARY_PATH"

    echo "Using python:"
    which python
    python --version

    echo "Using yolo:"
    which yolo

    echo "===== START YOLO (${version}) ====="
    ${yoloCmd}
    `;

    console.log('🚀 执行 bash:\n', bashScript);

    const startTime = Date.now();

    const proc = spawn('bash', ['-lc', bashScript], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', d => stdout += d.toString());
    proc.stderr.on('data', d => stderr += d.toString());

    proc.on('error', err => {
      console.error('❌ spawn error:', err);
      return safeRespond(500, {
        error: 'bash 启动失败',
        detail: err.message
      });
    });
    
    proc.on('close', code => {
      console.log('🧨 进程结束 code =', code);
      console.log('----- STDOUT -----\n', stdout);
      console.log('----- STDERR -----\n', stderr);

      if (code !== 0) {
        return safeRespond(500, {
          error: 'YOLOv8 推理失败',
          exitCode: code,
          stdout,
          stderr
        });
      }

      const runDir = path.join(RUNS_DIR, runName);

      const durationMs = Date.now() - startTime;

      // 统计图片数量（用 sourceList）
      const imageCount = fs
        .readFileSync(sourceList, 'utf-8')
        .split('\n')
        .filter(Boolean).length;

      const metrics = computePseudoMetrics(runDir, imageCount);
      const score = computeScore(metrics, imageCount);

      // ===== 写入模型评测结果（持久化）=====
      const evalInfo = {
        score,                     // 0–100
        metrics,                   // 原始指标
        image_count: imageCount,   // 数据规模
        evaluated_at: new Date().toISOString(),
        run: runName
      };

      const evalPath = model.path.replace(/\.pt$/i, '.eval.json');
      fs.writeFileSync(evalPath, JSON.stringify(evalInfo, null, 2));

      // ===== 生成报告 =====
      const reportHTML = generateReportHTML({
        model,
        dataset,
        metrics: { ...metrics, duration_ms: durationMs },
        score,
        run: runName,
        imageCount
      });

      const reportPath = path.join(RUNS_DIR, runName, 'report.html');
      fs.writeFileSync(reportPath, reportHTML);

      safeRespond(200, {
        status: 'success',
        run: runName,
        metrics: {
          ...metrics,
          duration_ms: durationMs
        },
        score: {
          value: score,
          image_count: imageCount
        },
        log: stdout
      });
    });

  } catch (e) {
    console.error('🔥 后端异常:', e);
    safeRespond(500, {
      error: '后端异常',
      detail: e.stack || e.message
    });
  }
});

// ✅ 列出某个 run 下的结果图片（只返回文件名数组）
app.get('/api/list-run-images', (req, res) => {
  try {
    const run = req.query.run;
    if (!run) return res.json([]);

    const runDir = path.join(RUNS_DIR, run);
    if (!fs.existsSync(runDir)) return res.json([]);

    const files = fs.readdirSync(runDir)
      .filter(f => /\.(jpg|jpeg|png|bmp)$/i.test(f))
      // 可选：排除一些非结果图（一般不需要）
      .filter(f => !f.startsWith('.'))
      .sort();

    res.json(files);
  } catch (e) {
    res.status(500).json({ error: 'list-run-images failed', detail: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 YOLOv8 Eval running at http://10.147.30.78:${PORT}`);
});

app.get('/api/download-report', (req, res) => {
  try {
    const run = req.query.run;
    if (!run) return res.status(400).send('missing run');

    const reportPath = path.join(RUNS_DIR, run, 'report.html');

    if (!fs.existsSync(reportPath)) {
      return res.status(404).send('report not found');
    }

    res.download(reportPath, `report_${run}.html`);
  } catch (e) {
    res.status(500).send(e.message);
  }
});