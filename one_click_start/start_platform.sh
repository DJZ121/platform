#!/usr/bin/env bash
set -euo pipefail

ROOT="/mnt/datadisk/djz/Shinobi"
LOG_DIR="$ROOT/one_click_start/logs"
mkdir -p "$LOG_DIR"

echo "[INFO] ===== 平台一键启动开始 ====="

echo "[INFO] 1) 先停止旧进程与清理端口"

# 仅清理 camera.js 对应 PM2 进程，避免重复启动
if command -v pm2 >/dev/null 2>&1; then
  pm2 delete camera.js >/dev/null 2>&1 || true
fi

# 清理可能残留的相关进程（先温和，再强制）
PATTERNS=(
  "Shinobi/camera_get/run_forever.sh"
  "Shinobi/camera_get/run_forever1.sh"
  "Shinobi/camera_get/run_forever2.sh"
  "Shinobi/camera_get/run_forever3.sh"
  "Shinobi/camera_get/run_forever_stop.sh"
  "Shinobi/camera_get/run_forever_viewer.sh"
  "Shinobi/camera_get/run_forever_camget.sh"
  "Shinobi/camera_get/basler_one.py"
  "Shinobi/camera_get/basler_two.py"
  "Shinobi/camera_get/basler_three.py"
  "Shinobi/camera_get/stop.py"
  "Shinobi/camera_get/viewer.py"
  "Shinobi/camera_get/get_camera.py"
  "Shinobi/plugins/yolov8_serve/serve.py"
  "Shinobi/modelsend/model-registry.js"
  "Shinobi/modelsend/model_eval.js"
  "Shinobi/plugins/start_all_plugins.js"
)

for p in "${PATTERNS[@]}"; do
  pkill -f "$p" >/dev/null 2>&1 || true
done

sleep 1
for p in "${PATTERNS[@]}"; do
  pkill -9 -f "$p" >/dev/null 2>&1 || true
done

# 按已知服务端口做兜底清理，解决端口占用
PORTS=(
  8080
  9001
  9100
  9200
  5000
  5005
  5010
  5011
  5015
  8066
)

kill_port() {
  local port="$1"

  # 优先 lsof
  if command -v lsof >/dev/null 2>&1; then
    local pids
    pids="$(lsof -ti TCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
    if [[ -n "${pids// /}" ]]; then
      echo "[INFO] kill -9 端口 $port 占用进程: $pids"
      kill -9 $pids >/dev/null 2>&1 || true
    fi
  fi

  # fuser 兜底
  if command -v fuser >/dev/null 2>&1; then
    fuser -k -n tcp "$port" >/dev/null 2>&1 || true
  fi

  # ss 再兜底
  if command -v ss >/dev/null 2>&1; then
    local pids2
    pids2="$(ss -ltnp 2>/dev/null | awk -v p=":$port" '$4 ~ p {print $NF}' | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | sort -u)"
    if [[ -n "${pids2// /}" ]]; then
      echo "[INFO] kill -9 端口 $port 残留进程: $pids2"
      kill -9 $pids2 >/dev/null 2>&1 || true
    fi
  fi
}

for port in "${PORTS[@]}"; do
  kill_port "$port"
done

echo "[INFO] 2) 按顺序重新启动服务"

# 2. /mnt/datadisk/djz/Shinobi -> pm2 restart camera.js
cd "$ROOT"
sleep 1  # 等待 PM2 状态同步
pm2 restart camera.js || pm2 start camera.js -f

# 3. /mnt/datadisk/djz/Shinobi/camera_get -> ./run_forever.sh
cd "$ROOT/camera_get"
nohup ./run_forever.sh > "$LOG_DIR/camera_get.log" 2>&1 &

# 4. /mnt/datadisk/djz/Shinobi/plugins/yolov8_serve -> python serve.py
cd "$ROOT/plugins/yolov8_serve"
nohup python serve.py > "$LOG_DIR/yolov8_serve.log" 2>&1 &

# 5. /mnt/datadisk/djz/Shinobi/modelsend -> node model-registry.js
cd "$ROOT/modelsend"
nohup node model-registry.js > "$LOG_DIR/model_registry.log" 2>&1 &

# 6. /mnt/datadisk/djz/Shinobi/modelsend -> node model_eval.js
cd "$ROOT/modelsend"
nohup node model_eval.js > "$LOG_DIR/model_eval.log" 2>&1 &

# 7. /mnt/datadisk/djz/Shinobi/plugins -> node start_all_plugins.js
cd "$ROOT/plugins"
nohup node start_all_plugins.js > "$LOG_DIR/start_all_plugins.log" 2>&1 &

sleep 2

echo "[INFO] 3) 启动完成，端口监听检查"
if command -v ss >/dev/null 2>&1; then
  ss -ltnp | grep -E ':(8080|9001|9100|9200|5000|5005|5010|5011|5015|8066)\\b' || true
fi

echo "[INFO] 日志目录: $LOG_DIR"
echo "[INFO] ===== 平台一键启动结束 ====="
