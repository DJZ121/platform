const config = require('./conf.json');
const { workerData } = require('worker_threads');

let s;
s = require(
  workerData && workerData.ok === true
    ? '../pluginWorkerBase.js'
    : '../pluginBase.js'
)(__dirname, config);

const { loadNet, loadClassNames, detect } = require('./libs/addon');
const { setupDetection } = require('../utils/extendedDetect');

setupDetection(s, config, { loadNet, loadClassNames, detect })();
