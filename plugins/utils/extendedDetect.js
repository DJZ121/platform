const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const Canvas = require('canvas');
const casesAPI = require('./cases_api');

function setupDetection(s, config, { loadNet, loadClassNames, detect }) {
    const logPortsConfPath = '/mnt/datadisk/djz/Shinobi/plugins/log_ports.conf.json';
    const savingStatusPath = path.resolve(__dirname, '..', config.plug, 'monitor_saving_flags.json');
    const HTTP_PORT = config.httpPort || 8100;

    let clients = [];

    // ====================== 初始化 WebSocket ======================
    let logPortsConf = {};
    try { logPortsConf = require(logPortsConfPath); } catch (e) {}
    const port = logPortsConf[config.plug];
    if (!port) throw new Error(`插件 [${config.plug}] 未配置端口`);
    const wsServer = new WebSocket.Server({ port });
    wsServer.on('connection', ws => {
        clients.push(ws);
        ws.on('close', () => {
            clients = clients.filter(c => c !== ws);
        });
    });
    console.log(`${new Date().toISOString()} ${config.plug} WebSocket 服务已启动，监听端口 ${port}`);

    // ====================== 初始化 Express ======================
    const app = express();
    app.use(cors());
    app.use(express.json());
    casesAPI(app);

    // ✅ 保存图片逻辑（原样保留）
    app.post('/api/save-image', async (req, res) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type');
        res.header('Content-Type', 'application/json; charset=utf-8');

        const { monitor_id, enabled } = req.body;
        if (!monitor_id)
            return res.status(400).end(JSON.stringify({ error: '缺少 monitor_id 参数' }));

        try {
            let savingStatus = {};
            try {
                savingStatus = fsSync.existsSync(savingStatusPath)
                    ? JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'))
                    : {};
            } catch {
                savingStatus = {};
            }

            if (enabled === true) {
                // ✅ 创建新的日期时间文件夹
                const stamp = new Date().toISOString().replace(/[:]/g, '-').replace('T', '_').slice(0, 19);
                const saveDir = path.join('/mnt/datadisk/djz/Shinobi/cases', config.plug, stamp);
                fsSync.mkdirSync(saveDir, { recursive: true });

                savingStatus[monitor_id] = { enabled: true, dir: saveDir };
                fsSync.writeFileSync(savingStatusPath, JSON.stringify(savingStatus, null, 2));

                console.log(`${new Date().toISOString()} ${config.plug} 开始保存到目录: ${saveDir}`);
                return res.end(JSON.stringify({ status: 'started', dir: saveDir }));
            } else {
                delete savingStatus[monitor_id];
                fsSync.writeFileSync(savingStatusPath, JSON.stringify(savingStatus, null, 2));
                console.log(`${new Date().toISOString()} ${config.plug} 停止保存`);
                return res.end(JSON.stringify({ status: 'stopped' }));
            }
        } catch (err) {
            console.error(`${new Date().toISOString()} ${config.plug} 保存状态更新失败:`, err);
            return res
                .status(500)
                .end(JSON.stringify({ error: '保存状态更新失败', detail: err.message }));
        }
    });

    // 日志端口配置接口（原样保留）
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

    // ====================== 辅助函数（原样保留） ======================
    function isSavingEnabledForMonitor(monitor_id) {
        try {
            const status = JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'));
            return status[monitor_id]?.enabled === true;
        } catch {
            return false;
        }
    }

    function getSaveDirForMonitor(monitor_id) {
        try {
            const status = JSON.parse(fsSync.readFileSync(savingStatusPath, 'utf8'));
            return status[monitor_id]?.dir || null;
        } catch {
            return null;
        }
    }

    // ✅ 保存检测图像（原样保留）
    function saveDetectionImage(buffer, matrices, d) {
        if (!matrices || matrices.length === 0) return;
        try {
            const saveDir = getSaveDirForMonitor(d.id);
            if (!saveDir) return;

            const ts = new Date().toISOString().replace(/[:.]/g, '-');
            const rawPath = path.join(saveDir, `raw_${ts}.jpg`);
            const detPath = path.join(saveDir, `detection_${ts}.jpg`);

            fsSync.writeFileSync(rawPath, buffer);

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
                    const x = Number(m.x) || 0;
                    const y = Number(m.y) || 0;
                    const w = Number(m.width) || 0;
                    const h = Number(m.height) || 0;
                    if (w > 0 && h > 0) {
                        ctx.strokeRect(x, y, w, h);
                        const label = `${m.tag} ${((Number(m.confidence) || 0) * 100).toFixed(1)}%`;
                        ctx.fillText(label, x + 5, Math.max(y - 8, 15));
                    }
                });

                fsSync.writeFileSync(detPath, canvas.toBuffer('image/jpeg'));
                console.log(`${new Date().toISOString()} ${config.plug} 保存图像:\n  原图: ${rawPath}\n  带框: ${detPath}`);
            };
            img.onerror = err => console.error('Canvas 绘制失败:', err);
            img.src = buffer;
        } catch (error) {
            console.error(`${new Date().toISOString()} ${config.plug} 保存检测图片失败:`, error);
        }
    }

    // 占位符（原样保留）
    s.detectObject = async function(buffer, d, tx, frameLocation, callback) {
        console.warn(`${new Date().toISOString()} ${config.plug} detectObject handler not ready`);
        callback();
    };

    // ====================== 主检测逻辑（只在这里做修改） ======================
    return async function runDetection() {
        const detectorName = config.detectorType || config.plug;

        const isCuda = config.gpu || false;

        const pathToOnnxModel = path.resolve(__dirname, '..', config.plug, config.pathToOnnxModel || 'config_files/yolov5s.onnx');
        const pathToClassesFile = path.resolve(__dirname, '..', config.plug, config.pathToClassesFile || 'config_files/classes.txt');

        const classNames = await loadClassNames(pathToClassesFile);
        await loadNet(isCuda, pathToOnnxModel);

        let detectionCount = 0;

        // 统计“目标1 / 目标2”的置信度（每 10 帧一轮）
        let slotStats = { 1: [], 2: [] };
        // 最近一次每个槽位的类别名（用于未检测时显示 & 平均统计）
        let lastSlotTag = { 1: null, 2: null };
        // 上一帧的槽位信息，用于位置追踪
        let prevSlots = { 1: null, 2: null };

        // 计算目标中心点
        const getCenter = (m) => {
            const cx = (Number(m.x) || 0) + (Number(m.width) || 0) / 2;
            const cy = (Number(m.y) || 0) + (Number(m.height) || 0) / 2;
            return [cx, cy];
        };

        // 根据上一帧位置，把当前检测结果分配到 slot1/slot2，保持尽量稳定
        const assignSlots = (matrices) => {
            const remaining = matrices.slice(); // 不改原数组
            const slots = { 1: null, 2: null };

            const pickClosestForSlot = (prev, slotIndex) => {
                if (!prev || remaining.length === 0) return;
                const [pcx, pcy] = getCenter(prev);
                let bestIdx = -1;
                let bestDist = Infinity;

                remaining.forEach((m, idx) => {
                    const [cx, cy] = getCenter(m);
                    const dx = cx - pcx;
                    const dy = cy - pcy;
                    const dist = dx * dx + dy * dy;
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestIdx = idx;
                    }
                });

                if (bestIdx >= 0) {
                    slots[slotIndex] = remaining[bestIdx];
                    remaining.splice(bestIdx, 1);
                }
            };

            // 1）优先根据上一帧的位置进行匹配
            pickClosestForSlot(prevSlots[1], 1);
            pickClosestForSlot(prevSlots[2], 2);

            // 2）剩余目标按 x 坐标从左到右，填充空槽位
            if (remaining.length > 0) {
                remaining.sort((a, b) => {
                    const [ax] = getCenter(a);
                    const [bx] = getCenter(b);
                    return ax - bx;
                });
            }

            [1, 2].forEach(slotIndex => {
                if (!slots[slotIndex] && remaining.length > 0) {
                    slots[slotIndex] = remaining.shift();
                }
            });

            return slots;
        };

        s.detectObject = async function (buffer, d, tx, frameLocation, callback) {
            const timeStart = new Date();
            try {
                const detections = await detect(buffer, {
                    inputWidth: 640.0,
                    inputHeight: 640.0,
                    scoreThreshold: 0.2,
                    nmsThreshold: 0.4,
                    confidenceThreshold: 0.45,
                });

                let matrices = detections
                    .map(v => ({
                        x: v.box.x,
                        y: v.box.y,
                        width: v.box.width,
                        height: v.box.height,
                        tag: (
                            v.tag ??                          // YOLOv8（Python 已给）
                            (classNames && v.class_id != null
                                ? classNames[v.class_id]      // YOLOv5
                                : 'unknown')
                        ),
                        confidence: v.confidence,
                    }))
                    // ✅ 只保留 “飞机 / 汽车 / plane / car”（保持你原来的过滤逻辑）
                    .filter(m => ['飞机', '汽车', 'plane', 'car'].includes(m.tag));

                // =================== 向 Shinobi 回传触发（原样保留） ===================
                tx({
                    f: 'trigger',
                    id: d.id,
                    ke: d.ke,
                    details: {
                        plug: config.plug,
                        name: detectorName,
                        reason: 'object',
                        matrices,
                        imgHeight: parseFloat(d.mon.detector_scale_y),
                        imgWidth: parseFloat(d.mon.detector_scale_x),
                        time: (new Date()) - timeStart
                    },
                    frame: buffer
                });

                // ✅ 有需要保存就保存图像（原样保留）
                if (matrices.length > 0 && isSavingEnabledForMonitor(d.id)) {
                    saveDetectionImage(buffer, matrices, d);
                }

                // =================== 槽位分配（保持目标1/2稳定） ===================
                const { 1: slot1, 2: slot2 } = assignSlots(matrices);

                // 更新上一帧槽位（只在有检测时更新，没检测时沿用旧位置）
                if (slot1) prevSlots[1] = slot1;
                if (slot2) prevSlots[2] = slot2;

                const now = new Date().toLocaleTimeString();
                const resultList = [];

                // 先根据当前槽位更新 lastSlotTag（未检测时要显示上一帧类别）
                if (slot1 && slot1.tag) lastSlotTag[1] = slot1.tag;
                if (slot2 && slot2.tag) lastSlotTag[2] = slot2.tag;

                // 1）总体信息：本张检测到 N 个目标
                resultList.push({
                    class: `本张检测到 ${matrices.length} 个目标`,
                    confidence: '',
                    time: now
                });

                // 小工具：生成“目标X”的日志行（未检测也沿用上一帧类别名）
                const makeSlotLine = (slotIndex, m) => {
                    if (m) {
                        return {
                            class: `目标${slotIndex}（${m.tag}）`,
                            confidence: (m.confidence * 100).toFixed(1) + '%',
                            time: now
                        };
                    } else {
                        const tag = lastSlotTag[slotIndex];
                        if (tag) {
                            return {
                                class: `目标${slotIndex}（${tag}）`,
                                confidence: '未检测到',
                                time: now
                            };
                        } else {
                            return {
                                class: `目标${slotIndex}`,
                                confidence: '未检测到',
                                time: now
                            };
                        }
                    }
                };

                // 2）目标1、目标2 日志行
                resultList.push(makeSlotLine(1, slot1));
                resultList.push(makeSlotLine(2, slot2));

                // 分隔线
                resultList.push({
                    class: '------------------------------',
                    confidence: '',
                    time: ''
                });

                // 发送本帧日志
                const payload = JSON.stringify({ detections: resultList });
                clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) client.send(payload);
                });

                // =================== 统计槽位平均置信度 ===================
                // 规则：
                //  - 槽位有检测：push 实际置信度
                //  - 槽位无检测 且 之前有类别：push 0（按 0 计入平均）
                //  - 从未出现过的槽位（lastSlotTag 为 null）：不计入本轮统计
                [1, 2].forEach(slotIndex => {
                    const slot = slotIndex === 1 ? slot1 : slot2;
                    if (slot) {
                        slotStats[slotIndex].push(slot.confidence);
                    } else if (lastSlotTag[slotIndex]) {
                        // 有历史目标，但本帧未检测，用 0 参与平均
                        slotStats[slotIndex].push(0.0);
                    }
                });

                detectionCount++;

                // 每 10 帧输出一次平均置信度
                if (detectionCount % 10 === 0) {
                    const avgLines = [];

                    const makeAvgLine = (slotIndex) => {
                        const list = slotStats[slotIndex];
                        const tag = lastSlotTag[slotIndex];

                        // 没有任何历史类别且本轮完全没统计，不输出
                        if ((!list || list.length === 0) && !tag) return null;

                        // 如果 list 为空但 tag 存在（极端情况），强行按 0 处理
                        const values = (list && list.length > 0) ? list : [0.0];
                        const sum = values.reduce((sum, v) => sum + v, 0);
                        const avg = sum / values.length;

                        const labelTag = tag || '未知类别';
                        return {
                            class: `类别 目标${slotIndex}（${labelTag}） 平均置信度`,
                            confidence: (avg * 100).toFixed(1) + '%',
                            time: now
                        };
                    };

                    const line1 = makeAvgLine(1);
                    const line2 = makeAvgLine(2);
                    if (line1) avgLines.push(line1);
                    if (line2) avgLines.push(line2);

                    avgLines.push({
                        class: '========= 平均统计结束 =========',
                        confidence: '',
                        time: ''
                    });

                    // 至少有一条有效平均信息才发
                    if (avgLines.length > 1) {
                        const avgPayload = JSON.stringify({ detections: avgLines });
                        clients.forEach(client => {
                            if (client.readyState === WebSocket.OPEN) client.send(avgPayload);
                        });
                    }

                    // 清空统计，开始下一个 10 帧周期（lastSlotTag 不清空，继续沿用类别）
                    slotStats = { 1: [], 2: [] };
                }

            } catch (error) {
                console.error(`${new Date().toISOString()} ${config.plug} detect 错误:`, error);
            }
            callback();
        };
    };
}

module.exports = { setupDetection };
