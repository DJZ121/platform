# DJZ Vision · 实时目标检测与智能分析平台

DJZ Vision 是杜荐之（DJZ121）搭建的实时视觉工程项目，将 RTSP 视频、目标检测插件、结果推送与浏览器可视化接在同一条处理链路上。

## 我负责的开发

- **视频接入**：用 FFmpeg 接入视频流，支持通过 MediaMTX 中转；采集脚本位于 `camera_get/`。
- **检测接入**：在 `plugins/` 中接入 YOLO 检测组件，统一组织检测框、类别与置信度。
- **可视化与日志**：在监控界面展示实时视频与检测框，通过 WebSocket 接收检测日志；支持抓拍和回看。
- **部署与评测**：维护 Docker 部署入口，整理模型登记、评测及结果模块；相关代码位于 `Docker/` 和 `modelsend/`。

## 从源码搭建

1. 准备能运行 Linux 容器的 Docker 和 Docker Compose，拉取代码。

   ```bash
   git clone https://github.com/DJZ121/platform.git djz-vision
   cd djz-vision
   cp Docker/.env.example Docker/.env
   ```

   PowerShell 可使用 `Copy-Item Docker/.env.example Docker/.env`。

2. 在 `Docker/.env` 中设置数据库密码，按需调整 `PLATFORM_PORT`。验证配置并启动核心服务。

   ```bash
   docker compose -f Docker/docker-compose.yml config --quiet
   docker compose -f Docker/docker-compose.yml up -d --build
   docker compose -f Docker/docker-compose.yml ps
   ```

3. 浏览器访问 `http://localhost:8080/super`，端口以配置为准。首次启动会将 `super.sample.json` 复制到 `config/super.json`。按样例设置管理员、修改初始口令并创建操作账号。
4. 进入平台添加一条有权限使用的 RTSP 流，先验证视频预览，再配置检测插件及权重，查看检测框和日志。权重由部署方提供。

双路 RTSP 中转、配置和数据位置、日志检查见 [Docker 部署说明](README_DOCKER.md)。界面支持简体中文和 English，部署默认语言由 `config/conf.json` 的 `language` 字段控制。

## English

DJZ Vision is Du Jianzhi's integration of live video ingestion, detection plugins, and browser-based result visualization.

1. Clone the repository and copy `Docker/.env.example` to `Docker/.env`.
2. Set the database passwords and optional `PLATFORM_PORT`, then run `docker compose -f Docker/docker-compose.yml up -d --build`.
3. Open `http://localhost:8080/super` using your configured port. Configure the administrator and create an operator account.
4. Add an authorized RTSP feed, verify the preview, and configure a compatible detection plugin and its weights. See the [deployment guide](README_DOCKER.md) for the optional RTSP relay.

## 组件来源与许可 · Component credits

视频监控核心来自上游项目。检测接入、结果可视化、评测和部署集成为本项目的开发工作。原始版权和许可保存在仓库内。[上游视频监控组件](https://gitlab.com/Shinobi-Systems/Shinobi) · [LICENSE.md](LICENSE.md) · [COPYING.md](COPYING.md)

The video-monitoring core comes from the upstream project linked above. This project's contributions cover detection integration, result visualization, evaluation, and deployment.
