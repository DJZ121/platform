# 平台一键启动

此目录仅用于一键启动，不修改原有业务文件。

## 使用方法

在任意位置执行：

bash /mnt/datadisk/djz/Shinobi/one_click_start/start_platform.sh

## 脚本行为

1. 启动前会清理相关旧进程（camera_get、yolov8_serve、modelsend、start_all_plugins）。
2. 启动前会清理常见占用端口：8080、9001、9100、9200、5000、5005、5010、5011、5015、8066。
3. 严格按以下顺序启动：
   - pm2 start camera.js
   - camera_get/run_forever.sh
   - plugins/yolov8_serve/python serve.py
   - modelsend/node model-registry.js
   - modelsend/node model_eval.js
   - plugins/node start_all_plugins.js
4. 除 pm2 的 camera.js 外，其余通过 nohup 后台运行，日志输出到 logs 目录。
