# Docker 部署检查清单

**目的**：本清单用于指导在目标主机（如 `10.10.13.102`）上进行完整的 Docker 部署。请逐项检查并执行。

**相关文档**：请结合 [`README_DOCKER.md`](README_DOCKER.md) 阅读，该文件包含原理与背景说明。

---

## 第一阶段：环境与连接验证

### 1.1 VPN 连接（若部署到远程主机）

- [ ] **连接 VPN**
  - 远程网关地址：`210.12.4.146`
  - 端口：`2443`
  - 账号：`hkg02`
  - 密码：`ST@123456`
  - 使用 OpenVPN / OpenConnect / 内部 VPN 工具连接（根据您的环境选择）
  - 建议命令示例（若使用 OpenVPN）：
    ```bash
    sudo openvpn --config /path/to/vpn_config.ovpn --auth-user-pass
    # 或使用内部工具连接
    ```

- [ ] **验证 VPN 连接**
  - 运行：`ping 10.10.13.102`
  - 预期：收到响应，RTT 在合理范围内（通常 < 100ms）

### 1.2 网络与 SSH 访问

- [ ] **测试 SSH 连接到目标主机**
  - 运行：`ssh user@10.10.13.102`（用实际用户名替换 `user`）
  - 若需要密钥认证，请确保私钥已配置
  - 预期：成功登录到远程 shell

### 1.3 主机基本信息

在目标主机上执行以下命令，记录结果：

- [ ] **操作系统与内核**
  ```bash
  uname -a
  cat /etc/os-release
  ```
  - 记录操作系统类型与版本（如 Ubuntu 20.04, CentOS 8）

- [ ] **磁盘空间**
  ```bash
  df -h
  ```
  - 检查 `/` 和 `/var` 等关键分区可用空间（建议至少 50GB 用于 Docker 镜像和数据）
  - 若空间不足，可能需要清理或扩容

- [ ] **内存**
  ```bash
  free -h
  ```
  - 检查可用内存（建议至少 8GB；若需 GPU 推理则建议 16GB+）

---

## 第二阶段：Docker 与依赖安装

### 2.1 Docker 安装验证

在目标主机上执行：

- [ ] **检查 Docker 是否已安装**
  ```bash
  docker --version
  docker-compose --version
  ```
  - 预期：Docker >= 20.10 且 docker-compose >= 1.29（或 Docker Compose v2+）
  - 若未安装，请按以下步骤安装

#### 若需安装 Docker（Ubuntu/Debian）：

```bash
# 更新包管理
sudo apt-get update

# 安装 Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# 将当前用户加入 docker 组（避免每次都用 sudo）
sudo usermod -aG docker $USER
newgrp docker

# 安装 docker-compose（若系统包不是最新）
sudo curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

#### 若需安装 Docker（CentOS/RHEL）：

```bash
sudo yum install -y docker
sudo systemctl start docker
sudo systemctl enable docker
sudo usermod -aG docker $USER
```

- [ ] **启动 Docker 服务**
  ```bash
  sudo systemctl start docker
  sudo systemctl enable docker
  sudo systemctl status docker
  ```
  - 预期：Docker 服务状态为 `active (running)`

- [ ] **测试 Docker**
  ```bash
  docker run --rm hello-world
  ```
  - 预期：拉取并运行 hello-world 镜像成功

### 2.2 GPU 支持（若需要）

仅当计划使用 GPU 进行 yolov8 推理时需要：

- [ ] **检查 GPU**
  ```bash
  nvidia-smi
  ```
  - 预期：显示 GPU 型号、驱动版本、CUDA 版本等
  - 若无输出或报错，可能未配置 GPU 驱动

- [ ] **安装 nvidia-container-toolkit**（若未安装）
  ```bash
  distribution=$(. /etc/os-release;echo $ID$VERSION_ID)
  curl -s -L https://nvidia.github.io/nvidia-docker/gpgkey | sudo apt-key add -
  curl -s -L https://nvidia.github.io/nvidia-docker/$distribution/nvidia-docker.list | sudo tee /etc/apt/sources.list.d/nvidia-docker.list
  
  sudo apt-get update
  sudo apt-get install -y nvidia-container-toolkit
  sudo systemctl restart docker
  ```

- [ ] **验证 GPU 访问**
  ```bash
  docker run --rm --gpus all nvidia/cuda:11.0-base nvidia-smi
  ```
  - 预期：在容器内看到 GPU 信息

---

## 第三阶段：仓库克隆与配置

### 3.1 克隆仓库

在目标主机的工作目录（如 `/home/user/deploy` 或 `/opt/platform`）中执行：

- [ ] **克隆仓库**
  ```bash
  git clone https://gitee.com/du-jianzhi-666/platform.git
  cd platform
  ```
  - 预期：仓库成功克隆到本地

- [ ] **验证仓库内容**
  ```bash
  ls -la | grep -E 'docker-compose|Dockerfile|README_DOCKER'
  ```
  - 预期：看到 `docker-compose.yml`、`Dockerfile.web`、`README_DOCKER.md` 等文件

### 3.2 创建必要的目录与文件

- [ ] **创建 `models` 目录（用于存放模型权重）**
  ```bash
  mkdir -p models
  ```

- [ ] **创建 `.env` 文件（环境变量配置）**
  ```bash
  cat > .env << 'EOF'
  # MySQL 配置
  MYSQL_ROOT_PASSWORD=your_root_password
  MYSQL_DATABASE=ccio
  MYSQL_USER=majesticflame
  MYSQL_PASSWORD=your_user_password
  TZ=Asia/Shanghai
  EOF
  ```
  - **重要**：请根据实际需求修改密码，不要使用默认密码
  - 确保 `.env` 文件权限为 `600`（仅所有者可读）：`chmod 600 .env`

- [ ] **验证 `.env` 文件**
  ```bash
  cat .env
  ```
  - 确保所有必要变量已设置

### 3.3 模型权重准备

- [ ] **检查 `models/` 目录**
  ```bash
  ls -la models/
  ```

- [ ] **获取模型权重**
  
  **选项 A：手动上传**
  - 将必要的模型文件（如 `yolov8s.pt`、`yolov8m.pt` 等）上传到 `models/` 目录
  - 可使用 `scp`、`sftp` 或其他文件传输工具
  
  **选项 B：从内部服务器下载**（若有内部模型存储）
  ```bash
  # 示例（根据实际 URL 修改）
  cd models
  wget http://internal-model-server/yolov8s.pt
  cd ..
  ```
  
  **选项 C：使用下载脚本**（如果项目提供）
  ```bash
  bash scripts/download_weights.sh
  ```

- [ ] **验证模型文件**
  ```bash
  ls -lh models/
  # 应看到 .pt 或 .onnx 文件，大小通常为 10MB ~ 200MB
  ```

---

## 第四阶段：Docker 镜像构建

### 4.1 构建镜像

在仓库根目录执行：

- [ ] **构建所有镜像（无缓存，确保最新）**
  ```bash
  docker-compose build --no-cache
  ```
  - 预期：看到 "Building web", "Building yolov8", "Building modelsend" 等输出
  - 首次构建可能需要 5-15 分钟（取决于网络与主机性能）
  - 若出错，请查看错误信息并对照 README_DOCKER.md 故障排查部分

- [ ] **检查构建结果**
  ```bash
  docker images | grep platform
  ```
  - 预期：看到 `platform-web`, `platform-yolov8`, `platform-modelsend` 等镜像

### 4.2 构建完成后的验证

- [ ] **检查镜像大小**
  ```bash
  docker images --format "table {{.Repository}}\t{{.Size}}"
  ```
  - 预期：web 镜像通常 200-500MB；yolov8 镜像（含 PyTorch）通常 2-4GB；modelsend 通常 150-300MB

---

## 第五阶段：容器启动

### 5.1 前置检查

- [ ] **检查端口可用性**
  ```bash
  sudo netstat -tlnp | grep -E ':(8080|3306|9001)'
  # 或使用
  sudo ss -tlnp | grep -E ':(8080|3306|9001)'
  ```
  - 预期：这些端口应该是空闲的（无输出或不显示 LISTEN）
  - 若被占用，需要修改 `docker-compose.yml` 中的端口映射或杀死占用进程

### 5.2 启动容器

- [ ] **启动所有服务**
  ```bash
  docker-compose up -d
  ```
  - 预期：看到 "Creating platform_mysql_1", "Creating platform_web_1" 等信息，最后显示 "done"

- [ ] **验证容器状态**
  ```bash
  docker-compose ps
  ```
  - 预期：所有容器状态为 `Up` 或 `healthy`
  - 若某容器显示 `Exited` 或 `Restarting`，执行 `docker-compose logs <service_name>` 查看错误日志

### 5.3 检查日志

- [ ] **查看 web 容器日志**
  ```bash
  docker-compose logs web
  ```
  - 预期：看到应用启动消息，如 "Server started on port 8080" 或类似信息

- [ ] **查看 MySQL 容器日志**
  ```bash
  docker-compose logs mysql
  ```
  - 预期：看到 "ready for connections" 或类似初始化完成消息

- [ ] **查看 yolov8 容器日志**（若启用）
  ```bash
  docker-compose logs yolov8
  ```
  - 预期：见到模型加载、服务启动等信息

---

## 第六阶段：功能验证

### 6.1 网络连通性

- [ ] **检查容器网络**
  ```bash
  docker network ls
  docker network inspect platform_default
  ```
  - 预期：容器应该互相连接在 `platform_default` 网络上

### 6.2 数据库连接

- [ ] **从 web 容器连接到 MySQL**
  ```bash
  docker-compose exec web mysql -h mysql -u majesticflame -p -e "SELECT 1;"
  ```
  - 提示输入密码时，输入 `.env` 中设置的 `MYSQL_PASSWORD`
  - 预期：返回 "1"，表示连接成功

- [ ] **检查数据库与表**
  ```bash
  docker-compose exec web mysql -h mysql -u majesticflame -p ccio -e "SHOW TABLES;"
  ```
  - 预期：显示各数据表（如 `Monitors`, `Videos`, `Users` 等）

### 6.3 Web 前端访问

- [ ] **访问 Web UI**
  - 在浏览器中打开：`http://<target_host_ip>:8080`
  - 例如：`http://10.10.13.102:8080`
  - 预期：看到平台登录页面或仪表板

- [ ] **尝试登录**
  - 使用默认凭证或已配置的用户登录
  - 预期：登录成功，进入主界面

### 6.4 摄像头/监控功能（若集成）

- [ ] **检查摄像头列表**
  - 在 Web UI 中查看"监控"或"设备"页面
  - 预期：能看到已配置的摄像头列表

- [ ] **尝试预览/录制**
  - 点击某个摄像头预览或启动录制
  - 预期：能看到实时画面或录制开始提示

### 6.5 YOLOv8 推理服务（若启用）

- [ ] **测试推理服务端口**
  ```bash
  curl -X GET http://localhost:9001/health
  # 或
  curl -X GET http://10.10.13.102:9001/health
  ```
  - 预期：返回 HTTP 200 或类似健康检查响应

- [ ] **发送测试推理请求**（需知道具体接口格式）
  ```bash
  # 示例（根据实际接口调整）
  curl -X POST http://10.10.13.102:9001/detect -F "image=@test_image.jpg"
  ```

### 6.6 数据持久化验证

- [ ] **检查 MySQL 数据卷**
  ```bash
  ls -la docker-mysql/mysql/data/
  ```
  - 预期：能看到 MySQL 数据库文件（`.ibd` 等）

- [ ] **停止并重启容器，验证数据保留**
  ```bash
  docker-compose down
  docker-compose up -d
  docker-compose exec web mysql -h mysql -u majesticflame -p -e "SELECT COUNT(*) FROM ccio.Monitors;"
  ```
  - 预期：重启后数据仍然存在

---

## 第七阶段：常见问题与故障排查

### 7.1 镜像构建失败

**症状**：`docker-compose build` 出错

**排查步骤**：
- [ ] **检查网络连接**
  ```bash
  curl -I https://github.com
  ```
  - 若无法访问，检查代理或 VPN 设置

- [ ] **查看详细构建日志**
  ```bash
  docker-compose build --no-cache --verbose
  ```

- [ ] **检查 Dockerfile 语法**
  ```bash
  docker build -f Dockerfile.web --no-cache .
  ```

- [ ] **检查依赖**
  ```bash
  # 手动测试 npm install
  cat package.json | head -20
  npm ci --dry-run
  ```

### 7.2 容器启动失败或退出

**症状**：`docker-compose ps` 显示容器 `Exited`

**排查步骤**：
- [ ] **查看容器日志**
  ```bash
  docker-compose logs <service_name>
  # 例如
  docker-compose logs web
  ```

- [ ] **进入容器 shell 调试**
  ```bash
  docker-compose run --rm web bash
  ```

- [ ] **检查文件权限**
  ```bash
  docker-compose exec web ls -la /usr/src/app/camera.js
  ```

- [ ] **检查环境变量**
  ```bash
  docker-compose exec web env | grep MYSQL
  ```

### 7.3 Web UI 无法访问

**症状**：浏览器无法连接到 `http://host:8080`

**排查步骤**：
- [ ] **检查防火墙**
  ```bash
  sudo iptables -L -n | grep 8080
  # 若无规则，可能需要开放端口
  sudo ufw allow 8080/tcp  # Ubuntu/Debian
  sudo firewall-cmd --add-port=8080/tcp --permanent  # CentOS
  ```

- [ ] **检查容器是否正常运行**
  ```bash
  docker-compose ps web
  ```

- [ ] **进入容器测试 localhost**
  ```bash
  docker-compose exec web curl -I http://localhost:8080
  ```

- [ ] **检查端口映射**
  ```bash
  docker port <container_name>
  ```

### 7.4 数据库连接问题

**症状**：Web 日志中出现 "Can't connect to MySQL"

**排查步骤**：
- [ ] **检查 MySQL 容器状态**
  ```bash
  docker-compose logs mysql
  ```

- [ ] **验证网络通信**
  ```bash
  docker-compose exec web ping mysql
  ```

- [ ] **检查环境变量设置**
  ```bash
  cat .env
  ```

- [ ] **验证密码**
  ```bash
  docker-compose exec mysql mysql -u root -p -e "SELECT 1;" < .env | grep MYSQL_ROOT_PASSWORD
  ```

### 7.5 GPU 推理不可用

**症状**：YOLOv8 容器运行但不使用 GPU

**排查步骤**：
- [ ] **检查主机 GPU**
  ```bash
  nvidia-smi
  ```

- [ ] **检查容器内 GPU**
  ```bash
  docker-compose exec yolov8 nvidia-smi
  ```

- [ ] **验证 nvidia-container-toolkit 安装**
  ```bash
  docker run --rm --gpus all ubuntu nvidia-smi
  ```

- [ ] **修改 docker-compose.yml 启用 GPU**（若使用 Compose v2）
  ```yaml
  yolov8:
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
  ```

---

## 第八阶段：生产环保与优化建议

### 8.1 日志与监控

- [ ] **配置日志轮转**
  ```bash
  # 在 docker-compose.yml 中添加日志驱动
  services:
    web:
      logging:
        driver: "json-file"
        options:
          max-size: "10m"
          max-file: "3"
  ```

- [ ] **设置资源限制**
  ```yaml
  services:
    web:
      deploy:
        resources:
          limits:
            cpus: '2'
            memory: 4G
          reservations:
            cpus: '1'
            memory: 2G
  ```

### 8.2 自动重启与健康检查

- [ ] **启用健康检查**
  ```yaml
  services:
    web:
      healthcheck:
        test: ["CMD", "curl", "-f", "http://localhost:8080/health"]
        interval: 30s
        timeout: 10s
        retries: 3
        start_period: 40s
  ```

### 8.3 备份与恢复

- [ ] **定期备份 MySQL 数据**
  ```bash
  docker-compose exec mysql mysqldump -u root -p --all-databases > backup_$(date +%Y%m%d).sql
  ```

- [ ] **备份配置文件**
  ```bash
  cp -r .env docker-mysql/mysql/conf ~/backup/
  ```

---

## 第九阶段：关键文件与快速参考

### 快速命令速览

```bash
# 启动所有服务
docker-compose up -d

# 查看服务状态
docker-compose ps

# 查看日志
docker-compose logs -f <service>

# 停止所有服务
docker-compose down

# 重启特定服务
docker-compose restart web

# 进入容器
docker-compose exec web bash

# 清理未使用资源
docker system prune -a
```

### 关键文件位置

- **Docker 编排配置**：`docker-compose.yml`
- **Web 应用 Dockerfile**：`Dockerfile.web`
- **YOLOv8 服务 Dockerfile**：`plugins/yolov8_serve/Dockerfile.yolov8`
- **环境变量**：`.env`（需手动创建）
- **模型权重**：`models/` 目录
- **数据库数据**：`docker-mysql/mysql/data/`（卷挂载）
- **部署说明**：`README_DOCKER.md`
- **本清单**：`DEPLOYMENT_CHECKLIST.md`

---

## 检查清单完成确认

- [ ] **所有第一阶段检查项已完成**
- [ ] **所有第二阶段检查项已完成**
- [ ] **所有第三阶段检查项已完成**
- [ ] **所有第四阶段检查项已完成**
- [ ] **所有第五阶段检查项已完成**
- [ ] **所有第六阶段检查项已完成**
- [ ] **所有第七阶段故障排查已尝试（若有问题）**
- [ ] **第八阶段生产优化已应用**

**最终状态**：平台已成功部署并可正常使用。

---

## 联系与反馈

如在部署过程中遇到问题：
1. 查阅本清单对应阶段的故障排查部分
2. 检查 `README_DOCKER.md` 中的原理与背景
3. 收集容器日志与系统信息，联系技术支持

感谢使用本清单！祝部署顺利。
