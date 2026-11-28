# 平台说明（当前项目定制版）

本仓库包含杜荐之搭建的实时目标检测与智能分析平台，涵盖视频接入、检测插件、前端展示和部署配置。本文档重点提供两套可落地的部署路径：

- 宿主机部署（Node.js + PM2）
- Docker 一键部署（推荐）

按文档步骤执行后，可以完成安装、部署并启动项目。

---

## 目录

1. [部署前准备](#1-部署前准备)
2. [方式一：宿主机部署](#2-方式一宿主机部署)
3. [方式二：Docker 一键部署（推荐）](#3-方式二docker-一键部署推荐)
4. [部署后初始化与验证](#4-部署后初始化与验证)
5. [常见问题排查](#5-常见问题排查)

---

## 1. 部署前准备

### 1.1 推荐系统与资源

- 操作系统：Ubuntu 20.04 / 22.04（x86_64）
- CPU：4 核及以上
- 内存：8GB 及以上（建议 16GB）
- 磁盘：至少 50GB（视频存储会持续增长）

### 1.2 代码目录

```bash
git clone https://gitee.com/defectinpsect/dujianzhi.git
cd dujianzhi
```

---

**项目目录结构**

下面给出仓库中重要目录与文件的示意结构（仅列出与部署/维护相关的关键项）：

```
dujianzhi/                     # 项目根
├─ Docker/                     # 所有与 Docker 部署相关的文件（compose、deploy 脚本、env 样例）
│  ├─ docker-compose.yml
│  ├─ deploy.sh
│  └─ .env.example
├─ Dockerfile                   # 构建镜像的 Dockerfile（保留在项目根，用于构建镜像）
├─ config/                      # 宿主机挂载的配置目录（运行时生成/存放 conf.json/super.json）
├─ plugins/                     # 插件目录（可挂载到容器）
├─ videos/                      # 录像存放（请勿将大文件提交到仓库）
├─ libs/customAutoLoad/         # 用户自定义模块
├─ docker-mysql/                # MySQL 数据卷与配置（供 docker-compose 使用）
├─ conf.sample.json             # 应用配置示例，请复制为 `conf.json` 并按需修改
├─ super.sample.json            # 超级管理员示例配置
└─ README.md                    # 本说明文档（包含部署方法与目录结构说明）
```

说明：
- **只提交 `Docker/`、`Dockerfile`、`README.md`、`.gitignore` 等与部署或版本控制相关的文件，避免把 `videos/`、`models/`、图片等大文件推送到远端。**
- `Docker/deploy.sh`：一键部署脚本，执行后会在宿主机创建必要目录并启动服务。
- `docker-mysql/`：包含数据库数据目录和配置，实际运行时为宿主机路径映射到容器内。


## 2. 方式一：宿主机部署

> 适用于需要直接调试 Node.js、插件源码的场景。

### 2.1 安装基础依赖

```bash
sudo apt update
sudo apt install -y curl ca-certificates gnupg lsb-release ffmpeg mariadb-server
```

安装 Node.js 18（与当前 Dockerfile 的基础版本保持一致）：

```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

安装 PM2：

```bash
sudo npm install -g pm2
pm2 -v
```

### 2.2 准备数据库

启动并设置 MariaDB：

```bash
sudo systemctl enable mariadb
sudo systemctl start mariadb
```

创建数据库与账号（示例）：

```bash
sudo mysql -e "CREATE DATABASE IF NOT EXISTS ccio;"
sudo mysql -e "CREATE USER IF NOT EXISTS 'majesticflame'@'127.0.0.1' IDENTIFIED BY 'change_me_user';"
sudo mysql -e "GRANT ALL PRIVILEGES ON ccio.* TO 'majesticflame'@'127.0.0.1'; FLUSH PRIVILEGES;"
```

### 2.3 安装项目依赖

在仓库根目录执行：

```bash
npm install
```

### 2.4 配置项目

```bash
cp conf.sample.json conf.json
cp super.sample.json super.json
```

编辑 `conf.json` 的数据库配置，至少确认如下字段：

```json
"db": {
  "host": "127.0.0.1",
  "user": "majesticflame",
  "password": "change_me_user",
  "database": "ccio",
  "port": 3306
}
```

### 2.5 启动平台

```bash
pm2 start camera.js --name djz-vision
pm2 save
pm2 logs djz-vision
```

访问：

- 用户端：`http://<服务器IP>:8080`
- 超级管理员入口：`http://<服务器IP>:8080/super`

---

## 3. 方式二：Docker 一键部署（推荐）

> 本项目已补充可直接使用的 `docker-compose.yml` 和 `docker-deploy.sh`。
> 此方案会同时启动 MySQL 与平台服务。

### 3.1 安装 Docker / Compose

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-plugin
sudo systemctl enable docker
sudo systemctl start docker
docker --version
docker compose version
```

### 3.2 复制环境变量模板

```bash
cp Docker/.env.example Docker/.env
```

编辑 `Docker/.env`，至少修改这两个密码：

- `MYSQL_ROOT_PASSWORD`
- `MYSQL_PASSWORD`

### 3.3 一键部署

```bash
bash Docker/deploy.sh
```

脚本会自动完成：

1. 检查 Docker / Compose 是否可用。
2. 自动创建部署目录（`config`、`videos`、`videos2`、`docker-mysql/mysql/*` 等）。
3. 生成 `.env`（若不存在）。
4. 执行 `docker compose up -d --build` 启动服务。

### 3.4 手工部署命令（不使用脚本）

```bash
mkdir -p config videos videos2 docker-mysql/mysql/data docker-mysql/mysql/conf docker-mysql/mysql/logs libs/customAutoLoad
docker compose up -d --build
```

### 3.5 Docker 运维常用命令

```bash
docker compose ps
docker compose -f Docker/docker-compose.yml logs -f vision
docker compose logs -f mysql
docker compose logs -f mediamtx
docker compose -f Docker/docker-compose.yml restart vision
docker compose down
```

### 3.6 mediamtx RTSP 服务说明

本项目同时部署了 mediamtx RTSP 服务，用于相机流媒体中转。Docker 部署包含两个 mediamtx 实例：

- **实例 1**：RTSP 端口 `8554`（UDP RTP: 8010, RTCP: 8011）
- **实例 2**：RTSP 端口 `9554`（UDP RTP: 9010, RTCP: 9011）

配置文件位于 `Docker/mediamtx_8554.yml` 和 `Docker/mediamtx_8555.yml`，可按需修改后重启容器：

```bash
docker compose restart mediamtx
```

查看 mediamtx 日志：

```bash
docker compose logs -f mediamtx
```

在平台中添加相机流时，可以使用 mediamtx 的 RTSP 地址：
- `rtsp://<服务器IP>:8554/<stream_path>`
- `rtsp://<服务器IP>:9554/<stream_path>`

---

## 4. 部署后初始化与验证

### 4.1 首次登录

访问：`http://<服务器IP>:8080/super`

默认超级管理员配置位于 `super.sample.json` / `config/super.json`，如有安全要求请在首次登录后立即修改。

### 4.2 功能验证清单

1. 页面可访问且登录成功。
2. 添加一个 RTSP 摄像头后可看到预览画面。
3. 录像目录有数据写入（宿主机目录 `videos`）。
4. 检测插件启用后有日志输出。

---

## 5. 常见问题排查

### 5.1 端口冲突（8080 或 3306）

- 修改 `.env` 中 `PLATFORM_PORT` 或 `MYSQL_PORT`。
- 重新执行：

```bash
docker compose up -d
```

### 5.2 MySQL 启动失败

- 查看日志：`docker compose logs -f mysql`
- 检查 `docker-mysql/mysql/data` 是否存在权限问题。

### 5.3 页面空白或视频不出流

- 查看应用日志：`docker compose -f Docker/docker-compose.yml logs -f vision`
- 确认摄像头 RTSP 地址、网络连通性、FFmpeg 可用性。
- 平台容器使用 `/dev/shm/streams` 临时文件系统优化流处理。

### 5.4 配置修改未生效

- Docker 模式下优先检查 `config/conf.json` 与 `config/super.json`。
- 修改后重启容器：`docker compose -f Docker/docker-compose.yml restart vision`

---

## 说明

本 README 已根据当前仓库的实际结构和你修改后的代码路径进行更新，部署步骤以本仓库内文件为准（`Dockerfile`、`docker-compose.yml`、`docker-deploy.sh`）。

视频监控核心的组件来源及原版权见 [上游项目](https://gitlab.com/Shinobi-Systems/Shinobi)、[LICENSE.md](LICENSE.md) 和 [COPYING.md](COPYING.md)。
