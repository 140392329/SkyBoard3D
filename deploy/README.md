# 服务器部署

入口：[天空飞行棋](https://skyboard3d.deepseek5f.xyz)。服务位于服务器 `/opt/skyboard3d`，容器 `skyboard3d`，镜像 `skyboard3d:20261208`。只在主机 `127.0.0.1:7895` 发布端口，由 Cloudflare Tunnel 提供同源 HTTPS 和 WebSocket。

本机更新：在项目根目录执行 `npm.cmd ci`、`npm.cmd test`、`npm.cmd run build`，然后上传根 package.json、package-lock.json、apps/server、apps/web/package.json、apps/web/dist、packages 和 deploy。不要上传 node_modules；Linux 镜像自行安装依赖。

服务器命令：

```sh
cd /opt/skyboard3d
docker build -f deploy/Dockerfile -t skyboard3d:20261208 .
docker compose -f deploy/compose.yaml up -d --no-build
curl -fsS http://127.0.0.1:7895/health
docker logs --tail 50 skyboard3d
```

Docker Hub 不可达时，构建可加 `--build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:22-alpine`；应用包仍按锁文件安装。容器使用非 root 用户，内存上限 256MB、CPU 上限 0.5 核、日志轮转及自动重启。

域名 CNAME 路由到现有隧道 `3598210f-fb33-4f4c-aa1c-e7a0dc7cab26`。该隧道会下发云端配置，因此必须保留 Cloudflare 云端 ingress 中 `skyboard3d.deepseek5f.xyz → http://127.0.0.1:7895`，仅改 `/etc/cloudflared/config.yml` 不足以生效。修改前配置副本在服务器 `/opt/skyboard3d/tunnel-before-*.json`，不要覆盖其他站点路由。

房间仅保存在游戏进程内存；服务重启会清空对局。本机关闭不影响云端运行。页面与模型随发布文件保存，当前没有账号或永久棋局存档。
