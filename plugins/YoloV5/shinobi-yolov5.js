const config = require('./conf.json');
const { workerData } = require('worker_threads');
let s;

try {
    s = require(workerData && workerData.ok === true ? '../pluginWorkerBase.js' : '../pluginBase.js')(__dirname, config);
} catch (err1) {
    try {
        s = require(workerData && workerData.ok === true ? './pluginWorkerBase.js' : './pluginBase.js')(__dirname, config);
    } catch (err2) {
        return console.log(`${config.plug} Plugin start failed.`);
    }
}

const {
    drawDetections,
    loadClassNames,
    loadNet,
    detect
} = require('./libs/addon.js');

const { setupDetection } = require('../utils/extendedDetect');

setupDetection(s, config, { loadNet, loadClassNames, detect })();

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

