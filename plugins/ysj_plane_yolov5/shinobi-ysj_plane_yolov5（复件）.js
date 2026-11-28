const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const config = require('./conf.json');
const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const Canvas = require('canvas');

const logPortsConfPath = '/home/datadisk/djz/Shinobi/plugins/log_ports.conf.json';
const savingStatusPath = path.join(__dirname, 'monitor_saving_flags.json'); // 保存状态按 monitor_id 存储
const HTTP_PORT = config.httpPort || 8102;

// WebSocket 初始化
let logPortsConf = {};
try { logPortsConf = require(logPortsConfPath); } catch (e) {}
const port = logPortsConf[config.plug];
if (!port) throw new Error(`插件 [${config.plug}] 未配置端口`);
const wsServer = new WebSocket.Server({ port });
let clients = [];
wsServer.on('connection', ws => {
    clients.push(ws);
    ws.on('close', () => {
        clients = clients.filter(c => c !== ws);
    });
});
console.log(`${new Date().toISOString()} ${config.plug} WebSocket 服务已启动，监听端口 ${port}`);

// Express 初始化
const app = express();
app.use(cors());
app.use(express.json());

function isSavingEnabledForMonitor(monitor_id) {
    try {
        const status = JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'));
        return status[monitor_id] === true;
    } catch {
        return false;
    }
}

app.post('/api/save-image', async (req, res) => {
    const { monitor_id, enabled } = req.body;
    if (!monitor_id) return res.status(400).json({ error: '缺少 monitor_id 参数' });

    let savingStatus = {};
    try {
        savingStatus = fsSync.existsSync(savingStatusPath)
            ? JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'))
            : {};
    } catch (e) {}

    savingStatus[monitor_id] = enabled === true;
    fsSync.writeFileSync(savingStatusPath, JSON.stringify(savingStatus, null, 2));
    console.log(`${new Date().toISOString()} ${config.plug} 保存状态更新:`, monitor_id, enabled);
    res.json({ status: 'success' });
});

app.get('/api/log_ports', async (req, res) => {
    try {
        const data = await fs.readFile(logPortsConfPath, 'utf-8');
        res.json(JSON.parse(data));
    } catch (err) {
        res.status(500).json({ error: '读取配置失败', detail: err.message });
    }
});

app.listen(HTTP_PORT, () => {
    console.log(`${new Date().toISOString()} ${config.plug} HTTP 服务启动，监听端口 ${HTTP_PORT}`);
});

const { workerData } = require('worker_threads');
let s;
try {
    s = require(workerData && workerData.ok === true ? '../pluginWorkerBase.js' : '../pluginBase.js')(__dirname, config);
} catch (err1) {
    try {
        s = require(workerData && workerData.ok === true ? './pluginWorkerBase.js' : './pluginBase.js')(__dirname, config);
    } catch (err2) {
        return console.log(`${new Date().toISOString()} ${config.plug} Plugin start failed.`);
    }
}

const {
    drawDetections,
    loadClassNames,
    loadNet,
    detect
} = require('./libs/addon.js');

function saveDetectionImage(buffer, matrices, d) {
    if (!matrices || matrices.length === 0) return;
    try {
        const monitorDir = path.join('/home/datadisk/djz/Shinobi/photos', d.ke, d.id);
        if (!fsSync.existsSync(monitorDir)) fsSync.mkdirSync(monitorDir, { recursive: true });

        const img = new Canvas.Image();
        img.onload = () => {
            const canvas = Canvas.createCanvas(img.width, img.height);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            ctx.strokeStyle = 'red';
            ctx.lineWidth = 2;
            ctx.font = '16px Arial';
            ctx.fillStyle = 'red';
            matrices.forEach(m => {
                ctx.strokeRect(m.x, m.y, m.width, m.height);
                if (m.tag) {
                    const label = `${m.tag} ${(m.confidence * 100).toFixed(1)}%`;
                    ctx.fillText(label, m.x, m.y - 5);
                }
            });
            const filename = `detection_${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`;
            const filepath = path.join(monitorDir, filename);
            const imageBuffer = canvas.toBuffer('image/jpeg');
            fsSync.writeFileSync(filepath, imageBuffer);
            console.log(`${new Date().toISOString()} ${config.plug} 检测图片已保存: ${filepath}`);
        };
        img.src = buffer;
    } catch (error) {
        console.error(`${new Date().toISOString()} ${config.plug} 保存检测图片失败:`, error);
    }
}

let detectionCount = 0;
let statsBuffer = [];

async function main() {
    const isCuda = config.gpu || false;
    const pathToOnnxModel = config.pathToOnnxModel || `${__dirname}/config_files/yolov5s.onnx`;
    const pathToClassesFile = config.pathToClassesFile || `${__dirname}/config_files/classes.txt`;
    const classNames = await loadClassNames(pathToClassesFile);
    await loadNet(isCuda, pathToOnnxModel);

    s.detectObject = async function(buffer, d, tx, frameLocation, callback) {
        const timeStart = new Date();
        try {
            const detections = await detect(buffer, {
                inputWidth: 640.0,
                inputHeight: 640.0,
                scoreThreshold: 0.2,
                nmsThreshold: 0.4,
                confidenceThreshold: 0.4,
            });

            const matrices = detections.map(v => ({
                x: v.box.x,
                y: v.box.y,
                width: v.box.width,
                height: v.box.height,
                tag: classNames[v.class_id],
                confidence: v.confidence,
            }));

            if (matrices.length > 0 && isSavingEnabledForMonitor(d.id)) {
                saveDetectionImage(buffer, matrices, d);
            }

            tx({
                f: 'trigger',
                id: d.id,
                ke: d.ke,
                details: {
                    plug: config.plug,
                    name: 'yolov5',
                    reason: 'object',
                    matrices,
                    imgHeight: parseFloat(d.mon.detector_scale_y),
                    imgWidth: parseFloat(d.mon.detector_scale_x),
                    time: (new Date()) - timeStart
                },
                frame: buffer
            });

            const now = new Date().toLocaleTimeString();
            matrices.forEach(m => statsBuffer.push({ tag: m.tag, conf: m.confidence }));

            const resultList = [
                { class: `本张检测到 ${matrices.length} 个目标`, confidence: '', time: now },
                ...matrices.map(m => ({
                    class: m.tag,
                    confidence: (m.confidence * 100).toFixed(1) + '%',
                    time: now
                })),
                { class: '------------------------------', confidence: '', time: '' }
            ];
            const payload = JSON.stringify({ detections: resultList });
            clients.forEach(client => {
                if (client.readyState === WebSocket.OPEN) client.send(payload);
            });

            detectionCount++;
            if (detectionCount % 10 === 0 && statsBuffer.length > 0) {
                const grouped = {};
                statsBuffer.forEach(({ tag, conf }) => {
                    if (!grouped[tag]) grouped[tag] = [];
                    grouped[tag].push(conf);
                });

                const avgLines = Object.entries(grouped).map(([tag, list]) => {
                    const avg = list.reduce((sum, v) => sum + v, 0) / list.length;
                    return {
                        class: `类别 ${tag} 平均置信度`,
                        confidence: (avg * 100).toFixed(1) + '%',
                        time: now
                    };
                });

                avgLines.push({ class: '========= 平均统计结束 =========', confidence: '', time: '' });
                const avgPayload = JSON.stringify({ detections: avgLines });
                clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) client.send(avgPayload);
                });

                statsBuffer = [];
            }
        } catch (error) {
            console.error(`${new Date().toISOString()} ${config.plug} detect 错误:`, error);
        }
        callback();
    };
}

main();
process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

