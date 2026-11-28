#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR/Docker"

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] Docker 未安装，请先安装 Docker Engine。"
  exit 1
fi

if docker compose version >/dev/null 2>&1; then
  COMPOSE_CMD="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE_CMD="docker-compose"
else
  echo "[ERROR] 未找到 docker compose 或 docker-compose。"
  exit 1
fi

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "[INFO] 已生成 Docker/.env，请按需修改数据库密码和端口（修改后重新运行脚本）。"
fi

mkdir -p ../config ../videos ../videos2 docker-mysql/mysql/data docker-mysql/mysql/conf docker-mysql/mysql/logs ../libs/customAutoLoad /dev/shm/shinobiStreams || true

if [[ ! -f ../config/super.json && -f ../super.sample.json ]]; then
  cp ../super.sample.json ../config/super.json
fi

echo "[INFO] 在 Docker/ 中启动 MySQL + Shinobi（首次会构建镜像，耗时较长）..."
$COMPOSE_CMD up -d --build

echo "[INFO] 当前容器状态："
$COMPOSE_CMD ps

echo "[DONE] 部署完成。浏览器访问：http://<服务器IP>:${SHINOBI_PORT:-8080}"
echo "[TIP] 超级管理员入口：http://<服务器IP>:${SHINOBI_PORT:-8080}/super"
