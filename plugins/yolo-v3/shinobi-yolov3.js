//  
// Shinobi - YOLOv3 Plugin  
// Copyright (C) 2024  
//  
  
process.on('uncaughtException', function (err) {  
    console.error('uncaughtException', err);  
});  
  
const fs = require('fs');  
const cv = require('opencv4nodejs');  
const moment = require('moment');  
const Canvas = require('canvas');  
const config = require('./conf.json');  
  
// 插件基础设置  
if (!config.port) { config.port = 8080; }  
if (!config.hostPort) { config.hostPort = 8083; }  
if (config.systemLog === undefined) { config.systemLog = true; }  
  
const s = {  
    group: {},  
    isWin: (process.platform === 'win32'),  
    classNames: [],  
    net: null  
};  
  
// 系统日志函数  
s.systemLog = function(q, w, e) {  
    if (!w) { w = ''; }  
    if (!e) { e = ''; }  
    if (config.systemLog === true) {  
        return console.log(moment().format(), q, w, e);  
    }  
};  
  
// 加载YOLO类别名称  
s.loadClassNames = function() {  
    try {  
        const data = fs.readFileSync(config.classesPath, 'utf8');  
        s.classNames = data.split('\n').filter(line => line.trim() !== '');  
        s.systemLog('Loaded', s.classNames.length, 'class names');  
    } catch (err) {  
        s.systemLog('Error loading class names:', err);  
    }  
};  
  
// 初始化YOLO网络  
s.initYOLO = function() {  
    try {  
        s.net = cv.readNetFromDarknet(config.configPath, config.modelPath);  
        if (config.gpu && cv.cuda && cv.cuda.getCudaEnabledDeviceCount() > 0) {  
            s.net.setPreferableBackend(cv.dnn.DNN_BACKEND_CUDA);  
            s.net.setPreferableTarget(cv.dnn.DNN_TARGET_CUDA);  
            s.systemLog('Using GPU acceleration');  
        } else {  
            s.net.setPreferableBackend(cv.dnn.DNN_BACKEND_OPENCV);  
            s.net.setPreferableTarget(cv.dnn.DNN_TARGET_CPU);  
            s.systemLog('Using CPU');  
        }  
        s.systemLog('YOLOv3 network initialized');  
    } catch (err) {  
        s.systemLog('Error initializing YOLO:', err);  
    }  
};  
  
// YOLOv3检测函数  
s.detectObject = function(buffer, d, tx) {  
    if (!s.net || !buffer) return;  
      
    try {  
        cv.imdecodeAsync(buffer, (err, image) => {  
            if (err) {  
                s.systemLog('Image decode error:', err);  
                return;  
            }  
              
            const inputSize = new cv.Size(416, 416);  
            const blob = cv.blobFromImage(image, 1/255.0, inputSize, new cv.Vec3(0, 0, 0), true, false);  
              
            s.net.setInput(blob);  
            const outputs = s.net.forward();  
              
            const matrices = s.processDetections(outputs, image.rows, image.cols);  
              
            if (matrices.length > 0) {  
                s.systemLog('Detected', matrices.length, 'objects');  
                  
                // 发送检测结果到Shinobi主系统  
                s.cx({  
                    f: 'trigger',  
                    id: d.id,  
                    ke: d.ke,  
                    details: {  
                        plug: config.plug,  
                        name: 'yolov3',  
                        reason: 'object',  
                        matrices: matrices,  
                        confidence: matrices[0].confidence,  
                        imgHeight: d.mon.detector_scale_y,  
                        imgWidth: d.mon.detector_scale_x  
                    }  
                });  
            }  
        });  
    } catch (err) {  
        s.systemLog('Detection error:', err);  
    }  
};  
  
// 处理YOLO检测结果  
s.processDetections = function(outputs, imageHeight, imageWidth) {  
    const matrices = [];  
    const confidenceThreshold = config.confidenceThreshold || 0.5;  
    const nmsThreshold = config.nmsThreshold || 0.4;  
      
    const boxes = [];  
    const confidences = [];  
    const classIds = [];  
      
    outputs.forEach(output => {  
        for (let i = 0; i < output.rows; i++) {  
            const scores = output.row(i).colRange(5, output.cols);  
            const minMaxLoc = cv.minMaxLoc(scores);  
            const confidence = minMaxLoc.maxVal;  
              
            if (confidence > confidenceThreshold) {  
                const centerX = output.at(i, 0) * imageWidth;  
                const centerY = output.at(i, 1) * imageHeight;  
                const width = output.at(i, 2) * imageWidth;  
                const height = output.at(i, 3) * imageHeight;  
                  
                const x = centerX - width / 2;  
                const y = centerY - height / 2;  
                  
                boxes.push(new cv.Rect(x, y, width, height));  
                confidences.push(confidence);  
                classIds.push(minMaxLoc.maxLoc.x);  
            }  
        }  
    });  
      
    // 应用非最大抑制  
    const indices = cv.NMSBoxes(boxes, confidences, confidenceThreshold, nmsThreshold);  
      
    indices.forEach(i => {  
        const box = boxes[i];  
        const classId = classIds[i];  
        const confidence = confidences[i];  
          
        matrices.push({  
            x: Math.round(box.x),  
            y: Math.round(box.y),  
            width: Math.round(box.width),  
            height: Math.round(box.height),  
            tag: s.classNames[classId] || `class_${classId}`,  
            confidence: confidence,  
            centerX: Math.round(box.x + box.width / 2),  
            centerY: Math.round(box.y + box.height / 2),  
            centerXnoParent: Math.round(box.x + box.width / 2),  
            centerYnoParent: Math.round(box.y + box.height / 2)  
        });  
    });  
      
    return matrices;  
};  
  
// 主事件控制器  
s.MainEventController = function(d, cn, tx) {  
    switch (d.f) {  
        case 'init_plugin_as_host':  
            if (!cn) {  
                console.log('No CN', d);  
                return;  
            }  
            if (d.key !== config.key) {  
                console.log(new Date(), 'Plugin Key Mismatch', cn.request.connection.remoteAddress, d);  
                cn.emit('init', { ok: false });  
                cn.disconnect();  
            } else {  
                console.log(new Date(), 'Plugin Connected to Client', cn.request.connection.remoteAddress);  
                cn.emit('init', { ok: true, plug: config.plug, notice: config.notice, type: config.type });  
            }  
            break;  
              
        case 'init_monitor':  
            if (s.group[d.ke] && s.group[d.ke][d.id]) {  
                s.group[d.ke][d.id] = {  
                    canvas: {},  
                    canvasContext: {},  
                    lastRegionImageData: {},  
                    blendRegion: {},  
                    blendRegionContext: {},  
                };  
                delete(s.group[d.ke][d.id].buffer);  
            }  
            break;  
              
        case 'frame':  
            try {  
                if (!s.group[d.ke]) {  
                    s.group[d.ke] = {};  
                }  
                if (!s.group[d.ke][d.id]) {  
                    s.group[d.ke][d.id] = {  
                        canvas: {},  
                        canvasContext: {},  
                        lastRegionImageData: {},  
                        blendRegion: {},  
                        blendRegionContext: {},  
                    };  
                }  
                  
                if (!s.group[d.ke][d.id].buffer) {  
                    s.group[d.ke][d.id].buffer = [d.frame];  
                } else {  
                    s.group[d.ke][d.id].buffer.push(d.frame);  
                }  
                  
                // 检查JPEG结束标记  
                if (d.frame[d.frame.length - 2] === 0xFF && d.frame[d.frame.length - 1] === 0xD9) {  
                    s.group[d.ke][d.id].buffer = Buffer.concat(s.group[d.ke][d.id].buffer);  
                      
                    // 执行检测  
                    s.detectObject(s.group[d.ke][d.id].buffer, d, tx);  
                      
                    s.group[d.ke][d.id].buffer = null;  
                }  
            } catch (err) {  
                if (err) {  
                    s.systemLog(err);  
                    delete(s.group[d.ke][d.id].buffer);  
                }  
            }  
            break;  
    }  
};  
  
// 初始化  
s.loadClassNames();  
s.initYOLO();  
  
// Socket.IO客户端连接  
if (!config.host) { config.host = 'localhost'; }  
const io = require('socket.io-client')(`ws://${config.host}:${config.port}`);  
  
s.cx = function(x) {  
    x.pluginKey = config.key;  
    x.plug = config.plug;  
    return io.emit('ocv', x);  
};  
  
io.on('connect', function(d) {  
    s.systemLog('Connected to Shinobi');  
    s.cx({ f: 'init', plug: config.plug, notice: config.notice, type: config.type });  
});  
  
io.on('disconnect', function(d) {  
    s.systemLog('Disconnected from Shinobi, attempting reconnect...');  
    io.connect();  
});  
  
io.on('f', function(d) {  
    s.MainEventController(d, null, s.cx);  
});  
  
s.systemLog('YOLOv3 Plugin Started');
