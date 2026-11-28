# DJZ Vision · Docker 部署说明

以下命令从仓库根目录执行，使用 `Docker/docker-compose.yml`。

## 1. 配置与启动

复制 `Docker/.env.example` 为 `Docker/.env`。修改 `MYSQL_ROOT_PASSWORD`、`MYSQL_PASSWORD`，按需调整 Web 端口 `PLATFORM_PORT` 与时区 `TZ`。旧部署中的端口变量仍可读取，新安装使用 `PLATFORM_PORT`。

```bash
docker compose -f Docker/docker-compose.yml config --quiet
docker compose -f Docker/docker-compose.yml up -d --build
docker compose -f Docker/docker-compose.yml ps
```

Linux 下也可以运行 `bash Docker/deploy.sh`。首次运行 Compose 时，MySQL 健康检查通过后启动 Web 服务，连接数据库并初始化表结构。

## 2. 登录、接入与核验

从同一台机器访问 `http://localhost:8080/super`，部署服务器使用配置的地址与端口。管理员示例见 `super.sample.json`。使用自己的配置和口令，再进入普通页面添加视频源。

1. 填写 RTSP 地址，保存后检查实时预览。
2. 配置与输入匹配的检测插件、权重和插件密钥。
3. 在监控页检查视频、检测框和结果日志，再测试抓拍或录像回看。

```bash
docker compose -f Docker/docker-compose.yml logs --tail=100 vision mysql
```

## 3. 可选的双路 RTSP 中转

```bash
docker compose -f Docker/docker-compose.yml --profile rtsp up -d
```

两个服务使用 MediaMTX 镜像。配置分别为 `Docker/mediamtx_8554.yml` 和 `Docker/mediamtx_8555.yml`，主机端口为 8554 和 9554。容器内可使用 `rtsp://rtsp-a:8554/<路径>` 或 `rtsp://rtsp-b:9554/<路径>`。替换路径并按实际部署配置流的访问权限。

## 4. 配置与数据

| 内容 | 主机路径 |
| --- | --- |
| Web 和管理员配置 | `config/conf.json`、`config/super.json` |
| 录像 | `videos/`、`videos2/` |
| MySQL 数据 | `Docker/docker-mysql/mysql/data/` |
| 本地部署变量 | `Docker/.env` |

中文用 `"language": "zh"`，英文用 `"language": "en_CA"`。修改配置后重启 `vision`。已有部署更新前先备份配置和数据库，并在替换容器前正常停止旧服务。

## English

Run Compose from the repository root with `-f Docker/docker-compose.yml`. Configure `Docker/.env`, start the core services, and verify a video feed before enabling detection. Use `--profile rtsp` to start the optional relays. Persistent configuration, video files, and MySQL data live in the host directories listed above.
