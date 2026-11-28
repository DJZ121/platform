// ==================== 后端插件修改版====================

const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const config = require('./conf.json');
const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const Canvas = require('canvas');

const logPortsConfPath = '/home/datadisk/djz/Shinobi/plugins/log_ports.conf.json';
const savingStatusPath = path.join(__dirname, 'plugin_saving_flags.json');

// ========== 启动前检测并释放端口 8101（如果被占用）==========
const { execSync } = require('child_process');
const HTTP_PORT = 8101;

function killPort(port) {
    try {
        const stdout = execSync(`lsof -i :${port} -t`);
        const pids = stdout.toString().split('\n').filter(Boolean);
        pids.forEach(pid => {
            try {
                process.kill(pid, 'SIGKILL');
                console.log(`已杀死占用端口 ${port} 的进程 PID: ${pid}`);
            } catch (err) {
                console.error(`无法杀死进程 PID: ${pid}`, err.message);
            }
        });
    } catch (err) {
        console.log(`端口 ${port} 未被占用`);
    }
}

killPort(HTTP_PORT);

// 读取日志端口配置
let logPortsConf = {};
try {
    logPortsConf = require(logPortsConfPath);
} catch (e) {
    console.error(`读取日志端口配置文件失败: ${e.message}`);
}

// 启动 WebSocket 服务
const port = logPortsConf[config.plug];
if (!port) throw new Error(`插件 [${config.plug}] 未在 log_ports.conf.json 中配置端口`);

const wsServer = new WebSocket.Server({ port });
let clients = [];

wsServer.on('connection', function(ws) {
    clients.push(ws);
    ws.on('close', () => {
        clients = clients.filter(client => client !== ws);
    });
});

console.log(`WebSocket 服务已启动，监听端口 ${port}`);

// 启动 HTTP 服务
const app = express();
app.use(cors());
app.use(express.json());

// 读取 log_ports 接口
app.get('/api/log_ports', async (req, res) => {
    try {
        const data = await fs.readFile(logPortsConfPath, 'utf-8');
        res.json(JSON.parse(data));
    } catch (err) {
        res.status(500).json({ error: '读取配置文件失败', detail: err.message });
    }
});

// 控制保存图像开关接口
app.post('/toggle-save-image', async (req, res) => {
    const { plug, enabled } = req.body;
    if (!plug) return res.status(400).json({ error: '缺少 plug 参数' });

    let savingStatus = {};
    try {
        savingStatus = fsSync.existsSync(savingStatusPath)
            ? JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'))
            : {};
    } catch (e) {
        savingStatus = {};
    }

    savingStatus[plug] = enabled === true;
    fsSync.writeFileSync(savingStatusPath, JSON.stringify(savingStatus, null, 2));
    console.log(`插件 ${plug} 保存状态已更新: ${enabled}`);
    res.json({ status: 'ok' });
});

app.listen(HTTP_PORT, () => {
    console.log(`Express HTTP 服务启动，监听端口 ${HTTP_PORT}`);
});

// 判断是否开启保存功能
function isSavingEnabledForPlugin(pluginName) {
    try {
        const status = JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'));
        return status[pluginName] === true;
    } catch {
        return false;
    }
}

// 加载插件框架
const { workerData } = require('worker_threads');
let s;
try {
    s = require(workerData && workerData.ok === true ? '../pluginWorkerBase.js' : '../pluginBase.js')(__dirname, config);
} catch (err1) {
    try {
        s = require(workerData && workerData.ok === true ? './pluginWorkerBase.js' : './pluginBase.js')(__dirname, config);
    } catch (err2) {
        console.log(err2);
        return console.log(config.plug, 'Plugin start has failed. pluginBase.js was not found.');
    }
}

// 加载模型逻辑
const {
    drawDetections,
    loadClassNames,
    loadNet,
    detect
} = require('./libs/addon.js');

// 保存检测图像
function saveDetectionImage(buffer, matrices, d) {
    if (!matrices || matrices.length === 0) return;
    try {
        const monitorDir = path.join('/home/datadisk/djz/Shinobi/photos', d.ke, d.id);
        if (!fsSync.existsSync(monitorDir)) fsSync.mkdirSync(monitorDir, { recursive: true });

        const img = new Canvas.Image();
        img.onload = function() {
            const canvas = Canvas.createCanvas(img.width, img.height);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);

            ctx.strokeStyle = 'red';
            ctx.lineWidth = 2;
            ctx.font = '16px Arial';
            ctx.fillStyle = 'red';

            matrices.forEach(matrix => {
                ctx.strokeRect(matrix.x, matrix.y, matrix.width, matrix.height);
                if (matrix.tag) {
                    const label = `${matrix.tag} ${(matrix.confidence * 100).toFixed(1)}%`;
                    ctx.fillText(label, matrix.x, matrix.y - 5);
                }
            });

            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const filename = `detection_${timestamp}.jpg`;
            const filepath = path.join(monitorDir, filename);
            const imageBuffer = canvas.toBuffer('image/jpeg');
            fsSync.writeFileSync(filepath, imageBuffer);
            console.log(`检测图片已保存: ${filepath}`);
        };
        img.src = buffer;
    } catch (error) {
        console.error('保存检测图片失败:', error);
    }
}

// 主检测逻辑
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

            if (matrices.length > 0 && isSavingEnabledForPlugin(config.plug)) {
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

            // 推送检测日志给 WebSocket 前端
            if (clients.length > 0 && matrices.length > 0) {
                const time = new Date().toLocaleTimeString();
                const resultList = matrices.map(m => ({
                    class: m.tag,
                    confidence: (m.confidence * 100).toFixed(1) + '%',
                    time: time
                }));
                const payload = JSON.stringify({ detections: resultList });
                clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) {
                        try {
                            client.send(payload);
                        } catch (e) {
                            console.error(`WebSocket 日志推送失败: ${e.message}`);
                        }
                    }
                });
            }

        } catch (error) {
            console.error(`await detect`, error);
        }
        callback();
    };
}

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

main();

