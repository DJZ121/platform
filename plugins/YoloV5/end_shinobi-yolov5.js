//
// Shinobi - Yolo V5 Plugin
//

const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const config = require('./conf.json');
const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');

// --- 读取日志端口配置文件路径 ---
const logPortsConfPath = '/home/datadisk/djz/Shinobi/plugins/log_ports.conf.json';

// --- 载入日志端口配置 ---
let logPortsConf;
try {
    logPortsConf = require(logPortsConfPath);
} catch (e) {
    console.error(`读取日志端口配置文件失败: ${e.message}`);
    logPortsConf = {};
}

// --- 根据当前插件名称获取 WebSocket 端口 ---
const port = logPortsConf[config.plug];
if (!port) {
    throw new Error(`当前插件 [${config.plug}] 未在 log_ports.conf.json 中配置端口`);
}

// --- 启动 WebSocket 服务 ---
const wsServer = new WebSocket.Server({ port });
let clients = [];

wsServer.on('connection', function(ws) {
    clients.push(ws);
    ws.on('close', () => {
        clients = clients.filter(client => client !== ws);
    });
});

console.log(`WebSocket 服务已启动，监听端口 ${port}`);

// --- 启动 Express HTTP 服务，提供 log_ports 配置接口，允许跨域访问 ---
const app = express();
const HTTP_PORT = 8044;

app.use(cors());

app.get('/api/log_ports', async (req, res) => {
    try {
        const data = await fs.readFile(logPortsConfPath, 'utf-8');
        const jsonData = JSON.parse(data);
        res.json(jsonData);
    } catch (err) {
        res.status(500).json({ error: '读取配置文件失败', detail: err.message });
    }
});

app.listen(HTTP_PORT, () => {
    console.log(`Express HTTP 服务启动，监听端口 ${HTTP_PORT}，提供 /api/log_ports 接口`);
});

// --- 插件基类加载 ---
let s;
const { workerData } = require('worker_threads');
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

// --- 检测逻辑 ---
const {
    drawDetections,
    loadClassNames,
    loadNet,
    detect
} = require('./libs/addon.js');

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

            const matrices = [];
            detections.forEach(v => {
                matrices.push({
                    x: v.box.x,
                    y: v.box.y,
                    width: v.box.width,
                    height: v.box.height,
                    tag: classNames[v.class_id],
                    confidence: v.confidence,
                });
            });

            // 将检测结果推送给前端日志模块
            const resultList = detections.map(v => ({
                class: classNames[v.class_id],
                confidence: v.confidence.toFixed(2),
                time: new Date().toLocaleTimeString()
            }));
            const payload = JSON.stringify({ detections: resultList });
            clients.forEach(ws => {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send(payload);
                }
            });

            if (matrices.length > 0) {
                const isObjectDetectionSeparate = d.mon.detector_use_detect_object === '1';
                const width = parseFloat(isObjectDetectionSeparate && d.mon.detector_scale_y_object ? d.mon.detector_scale_y_object : d.mon.detector_scale_y);
                const height = parseFloat(isObjectDetectionSeparate && d.mon.detector_scale_x_object ? d.mon.detector_scale_x_object : d.mon.detector_scale_x);
                tx({
                    f: 'trigger',
                    id: d.id,
                    ke: d.ke,
                    details: {
                        plug: config.plug,
                        name: 'yolov5',
                        reason: 'object',
                        matrices: matrices,
                        imgHeight: width,
                        imgWidth: height,
                        time: (new Date()) - timeStart
                    },
                    frame: buffer
                });
            }
        } catch (error) {
            console.error(`await detect`, error);
        }
        callback();
    };
}

main();

