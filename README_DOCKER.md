# Docker 部署说明（示例）

目的：提供对 `Shinobi` 项目的最小可行 Docker 部署说明与示例配置，确保后续人员能按说明部署并启用平台功能。

前提
- 主机已安装 Docker 与 docker-compose（建议 Docker Engine >= 20.10，docker-compose v1.29+ 或 Compose v2）。
- 若需要 GPU 推理：已安装 `nvidia-container-toolkit` 并能使用 `docker run --gpus`。
- 请不要将 `node_modules/`、模型权重（`.pt` 等）、数据库文件等提交到仓库；这些由下述步骤处理。

重要目录
- `docker-mysql/mysql/`：MySQL 数据与配置挂载点（已在 repo 中作为示例）。
- `plugins/yolov8_serve/`：yolov8 推理服务源码与 `Dockerfile.yolov8`（示例）。
- `models/`：用于在宿主机保存模型权重并通过卷挂载进容器（**需手动提供**）。

主要注意事项（被忽略但必需的文件）
- `node_modules/`: 不需要推送到 Gitee。生产部署请使用镜像构建时 `npm ci` 在镜像内安装依赖。若在开发中以卷挂载整个工程到容器，请使用匿名卷保护容器内 `node_modules`（示例见下）。
- 模型权重（`*.pt` / `*.onnx` 等）: 不存入仓库。部署前由运维人员将权重放到宿主机 `./models/` 目录，或在容器启动阶段从受信源下载（请勿把私有权重直接推送到公开仓库）。
- 数据库/日志/私钥：应作为卷挂载，并加入 `.gitignore`。

示例部署步骤（最小可行）
1. 克隆仓库到目标主机：

```bash
git clone https://gitee.com/du-jianzhi-666/platform.git
cd platform
```

2. 在仓库根目录创建 `.env`（可选）并覆盖默认密码：

```ini
MYSQL_ROOT_PASSWORD=yourRootPass
MYSQL_DATABASE=ccio
MYSQL_USER=majesticflame
MYSQL_PASSWORD=yourUserPass
TZ=Asia/Shanghai
```

3. 将模型权重放到 `./models/`（或通过内部脚本下载）：

```bash
mkdir -p models
# 把需要的 .pt/.onnx 文件放到 models/
```

4. 构建并启动：

```bash
docker-compose build --no-cache
docker-compose up -d
```

5. 验证：
- 访问 `http://<host>:8080` 查看 web 前端是否启动。
- `docker-compose ps` 查看各服务状态。

GPU 与设备访问说明
- 若需要 GPU 支持（yolov8 等）：请在带 GPU 的主机上安装 `nvidia-container-toolkit`，并启动 yolov8 容器时使用 `--gpus`：

```bash
docker run --gpus all ...
# 或使用 docker-compose 的等价方式（Compose v2+ 支持 `deploy.resources.reservations.devices` 或 `--gpus` CLI）
```

- 摄像头设备（/dev/videoX、Basler 等）通常需要设备映射或 host 网络模式。如果决定容器化摄像头采集，示例运行命令：

```bash
docker run --device=/dev/video0:/dev/video0 --network host ...
```

如何处理 `node_modules` 与开发挂载
- 生产：不要挂载宿主代码，使用镜像内的依赖（示例 `Dockerfile.web` 已在构建阶段运行 `npm ci`）。
- 开发：若想在宿主挂载源码并保留容器内 `node_modules`，在 `docker-compose.yml` 中使用：

```yaml
volumes:
  - ./:/usr/src/app
  - /usr/src/app/node_modules
```

安全与清理
- 我们已将库中暴露的二进制/数据库文件从索引取消跟踪，但历史中仍存在大对象。如需彻底清理历史，请联系管理员使用 BFG 或 git filter-repo（此操作会重写历史并需要强推）。
- 请不要把敏感凭证写入仓库（使用 `.env` 和仓库外部的 secret 存储）。

建议的后续工作（我可以代劳）
1. 根据本仓库具体启动脚本，为主服务、yolov8、modelsend 编写并测试完整 `Dockerfile`（我已放置示例）。
2. 运行一次在干净机器上的端到端部署并修复发现的问题（例如权限、缺少依赖、本地设备访问）。
3. 根据是否需要 GPU，生成带 GPU 支持的镜像与运行示例。

如需我继续：请选择要我先做的任务（生成并测试完整 `docker-compose`，或仅完善 README 并生成下载权重脚本）。
