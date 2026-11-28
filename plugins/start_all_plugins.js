const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const pluginsDir = __dirname;
const configPath = path.join(pluginsDir, 'start_node_config.json');

// 读取启用配置
let enabledPlugins = [];
try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    enabledPlugins = config.enabled || [];
} catch (err) {
    console.error('❌ 无法读取 start_node_config.json：', err.message);
    process.exit(1);
}

// 遍历插件子目录
fs.readdirSync(pluginsDir, { withFileTypes: true }).forEach(dirent => {
    if (dirent.isDirectory()) {
        const pluginName = dirent.name;

        if (!enabledPlugins.includes(pluginName)) {
            console.log(`⏭️ 跳过插件 ${pluginName}`);
            return;
        }

        const pluginDir = path.join(pluginsDir, pluginName);
        const files = fs.readdirSync(pluginDir);
        const targetFile = files.find(f => f.startsWith('shinobi-') && f.endsWith('.js'));

        if (targetFile) {
            const fullPath = path.join(pluginDir, targetFile);
            console.log(`🚀 启动插件：${pluginName} -> ${targetFile}`);

            const child = spawn('node', [fullPath], {
                cwd: pluginDir,
                stdio: 'inherit',
            });

            child.on('exit', code => {
                console.log(`🛑 插件 ${pluginName} 已退出，退出码：${code}`);
            });
        } else {
            console.log(`⚠️ 插件 ${pluginName} 未找到 shinobi-*.js 文件`);
        }
    }
});
