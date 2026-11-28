const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

module.exports = function(app) {
    const base = '/mnt/datadisk/djz/Shinobi/cases';
    const PUBLIC_DATA_DIR = '/mnt/datadisk/djz/public_data';

    // 静态访问
    app.use('/cases', express.static(base));
    app.use('/public_data', express.static(PUBLIC_DATA_DIR));

    // -----------------------------------------------------------------------
    // ✅ 获取所有插件目录下的日期文件夹 (无需前端传 plugin)
    // -----------------------------------------------------------------------
    app.get('/api/list-folders', (req, res) => {
        try {
            if (!fs.existsSync(base)) return res.json([]);

            const plugins = fs.readdirSync(base)
                .filter(f => fs.lstatSync(path.join(base, f)).isDirectory());

            let allFolders = new Set();

            plugins.forEach(plugin => {
                const plugDir = path.join(base, plugin);
                const folders = fs.readdirSync(plugDir)
                    .filter(f => fs.lstatSync(path.join(plugDir, f)).isDirectory());
                folders.forEach(f => allFolders.add(f)); 
            });

            const sorted = Array.from(allFolders).sort((a, b) => b.localeCompare(a));
            res.json(sorted);

        } catch (err) {
            console.error('❌ 获取文件夹失败:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // ✅ 获取所有插件目录里某日期文件夹中的图片
    // -----------------------------------------------------------------------
    app.get('/api/list-files', (req, res) => {
        try {
            const { folder, type } = req.query;
            if (!folder) return res.status(400).json({ error: '缺少 folder 参数' });

            const keyword = type === 'detection' ? 'detection_' : 'raw_';

            const plugins = fs.readdirSync(base)
                .filter(f => fs.lstatSync(path.join(base, f)).isDirectory());

            let files = [];

            plugins.forEach(plugin => {
                const plugDir = path.join(base, plugin);
                const targetDir = path.join(plugDir, folder);

                if (fs.existsSync(targetDir)) {
                    const imgs = fs.readdirSync(targetDir)
                        .filter(f => f.startsWith(keyword) && /\.(jpg|png|bmp)$/i.test(f))
                        .map(f => path.join(plugin, folder, f));
                    files.push(...imgs);
                }
            });

            files.sort();
            res.json(files);

        } catch (err) {
            console.error('❌ 获取文件失败:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // ✅ 自动判断该日期属于哪个插件 → 在对应插件目录里生成视频
    // -----------------------------------------------------------------------
    app.post('/api/make-video', (req, res) => {
        const { folder, type, fps } = req.body;
        if (!folder) return res.status(400).json({ error: '缺少 folder 参数' });

        try {
            const keyword = type === 'detection' ? 'detection_' : 'raw_';

            const plugins = fs.readdirSync(base)
                .filter(f => fs.lstatSync(path.join(base, f)).isDirectory());

            let targetDir = null;

            // 自动找到该 folder belong to 哪个 plugin
            plugins.forEach(plugin => {
                const plugDir = path.join(base, plugin);
                const testDir = path.join(plugDir, folder);
                if (fs.existsSync(testDir)) {
                    targetDir = testDir;
                }
            });

            if (!targetDir)
                return res.status(404).json({ error: '未找到该日期文件夹' });

            const images = fs.readdirSync(targetDir)
                .filter(f => f.startsWith(keyword) && /\.(jpg|png|bmp)$/i.test(f))
                .sort();

            if (images.length === 0)
                return res.status(400).json({ error: '该文件夹内无图片' });

            const safeFps = Number.isFinite(Number(fps)) && Number(fps) > 0
                ? Math.min(Math.floor(Number(fps)), 120)
                : 10;

            const outputPath = path.join(targetDir, `${keyword}video_${Date.now()}.mp4`);

            // 生成 concat 列表文件，避免使用 shell 花括号导致 ffmpeg 找不到图片
            const listPath = path.join(targetDir, `.ffmpeg_list_${Date.now()}.txt`);
            const listContent = images
                .map(name => {
                    const fullPath = path.join(targetDir, name);
                    return `file '${fullPath.replace(/'/g, "'\\''")}'`;
                })
                .join('\n');
            fs.writeFileSync(listPath, listContent);

            const ffmpegArgs = [
                '-y',
                '-f', 'concat',
                '-safe', '0',
                '-r', String(safeFps),
                '-i', listPath,
                '-c:v', 'libx264',
                '-pix_fmt', 'yuv420p',
                outputPath,
            ];

            const ffmpeg = spawn('ffmpeg', ffmpegArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
            let stderr = '';

            ffmpeg.stderr.on('data', (chunk) => {
                stderr += chunk.toString();
            });

            ffmpeg.on('close', (code) => {
                try { fs.unlinkSync(listPath); } catch (e) {}

                if (code !== 0) {
                    console.error('❌ ffmpeg 生成视频失败:', stderr);
                    return res.status(500).json({
                        error: 'ffmpeg 执行失败',
                        detail: stderr.slice(-1000),
                    });
                }

                const relPath = path.relative(base, outputPath).replace(/\\/g, '/');
                console.log(`✅ 视频已生成: ${outputPath}`);

                res.json({ status: 'success', videoPath: relPath });
            });

            ffmpeg.on('error', (err) => {
                try { fs.unlinkSync(listPath); } catch (e) {}
                console.error('❌ ffmpeg 启动失败:', err);
                res.status(500).json({ error: 'ffmpeg 启动失败', detail: err.message });
            });

        } catch (err) {
            console.error('❌ make-video 出错:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // ✅ 获取公开数据集列表（public_data 下的子文件夹）
    // -----------------------------------------------------------------------
    app.get('/api/public-datasets', (req, res) => {
        try {
            if (!fs.existsSync(PUBLIC_DATA_DIR)) {
                return res.json([]);
            }

            const datasets = fs.readdirSync(PUBLIC_DATA_DIR)
                .filter(f => fs.lstatSync(path.join(PUBLIC_DATA_DIR, f)).isDirectory())
                .sort();

            res.json(datasets);

        } catch (err) {
            console.error('❌ 获取公开数据集失败:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // ✅ 获取公开数据集中的图片
    // -----------------------------------------------------------------------
    app.get('/api/public-files', (req, res) => {
        try {
            const { dataset } = req.query;
            if (!dataset) {
                return res.status(400).json({ error: '缺少 dataset 参数' });
            }

            const targetDir = path.join(PUBLIC_DATA_DIR, dataset);
            if (!fs.existsSync(targetDir)) {
                return res.status(404).json({ error: '数据集不存在' });
            }

            const files = fs.readdirSync(targetDir)
                .filter(f => /\.(jpg|jpeg|png|bmp)$/i.test(f))
                .map(f => path.join(dataset, f))
                .sort();

            res.json(files);

        } catch (err) {
            console.error('❌ 获取公开数据集图片失败:', err);
            res.status(500).json({ error: err.message });
        }
    });
};
