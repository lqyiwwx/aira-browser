# aira-personal-server

Aira Browser 的单用户、自托管同步服务端镜像，支持 `linux/amd64` 与 `linux/arm64`。

## 镜像信息

| 项目 | 值 |
| --- | --- |
| 镜像 | `{{IMAGE}}` |
| 当前版本 | `{{VERSION}}`（`latest` 指向同一镜像） |
| 支持平台 | `{{ARCHS}}` |
| 上游项目 | [mason173/aira-browser](https://github.com/mason173/aira-browser) |
| 发布仓库 | [lqyiwwx/aira-browser](https://github.com/lqyiwwx/aira-browser)（自动同步 fork） |
| 镜像源提交 | `{{SOURCE_SHA}}` |
| 最近发布 | {{UPDATED_AT}} |
| 许可证 | GPL-3.0-only |

## 功能

Aira Personal Server 是 Aira Browser 的自托管同步后端，面向单用户、单实例部署，不需要注册账号或配置多用户权限：

- **书签同步**：`aira-cloud-bookmarks-v4`，基于 CAS 的增量同步。
- **历史同步**：增量同步与 bootstrap（v1）。
- **个性化同步**：v2 个性化数据。
- **Novel Bookshelf**：书籍元数据与阅读锚点（v2）。
- **Page Push**：向已配对设备按设备投递页面，带短租约与确认。
- **跨设备 Tabs**：在已配对设备之间同步标签页。

只有持有配对设备 Bearer 凭证的客户端才能访问数据；设备 token 在服务端仅保存 SHA-256 摘要。服务端不提供公开注册、多用户或计费功能。

## 快速开始

### Docker Compose（推荐，与上游仓库一致）

```bash
git clone https://github.com/mason173/aira-browser.git
cd aira-browser/services/personal-server
cp .env.example .env
# 编辑 .env，设置 AIRA_PUBLIC_URL=https://sync.example.com
docker compose up -d --build
docker compose exec aira-server cat /data/setup-code
```

### 直接使用本镜像

```bash
docker volume create aira-personal-data
docker run -d --name aira-personal-server --restart unless-stopped \
  -p 127.0.0.1:8787:8787 \
  -e AIRA_PUBLIC_URL=https://sync.example.com \
  -v aira-personal-data:/data \
  {{IMAGE}}:{{VERSION}}
docker exec aira-personal-server cat /data/setup-code
```

`/data/setup-code` 是首个配对设备的配对码：不自动失效，作用等同密码。请通过 HTTPS 或受信网络交付给 Aira Browser，不要发到公开渠道。更多设备可使用同一配对码，或在已配对设备上调用 `POST /v1/pairing/codes` 生成 10 分钟有效的一次性配对码。

## 配置

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `AIRA_PUBLIC_URL` | 空 | 服务对外地址（HTTPS 反向代理后的公网 URL），用于配对与发现信息。 |
| `AIRA_DATA_DIR` | `/data` | SQLite 数据、`setup-code` 等持久化数据目录。 |
| `AIRA_PORT` | `8787` | 容器内监听端口。 |
| `AIRA_HOST` | 未设置（容器内监听所有接口） | 监听地址；容器部署请勿设为 `127.0.0.1`，否则端口映射无法访问。 |

| 卷 | 说明 |
| --- | --- |
| `/data` | 必须持久化：数据库、配对状态与 `setup-code`。 |

上游 Compose 默认只绑定 `127.0.0.1:8787`。对公网提供服务时请放在 HTTPS 反向代理之后（例如 Caddy `reverse_proxy 127.0.0.1:8787`），请求体上限不低于 12 MiB，并保留 `Authorization` 请求头。

## 运维与安全

- 健康检查：`curl --fail --silent https://sync.example.com/health`（镜像内置 `HEALTHCHECK` 访问容器内 `/health`）。
- 泄露配对码：删除数据卷中的 `/data/setup-code` 后重启，旧配对码立即失效；随后重新配对设备。
- 切勿把设备 token 写入 shell 历史、日志、工单或 Git 仓库。
- 升级镜像前请备份 `/data` 卷；SQLite 数据与配对状态都在其中。

## 标签与自动更新

- `{{VERSION}}`：当前发布的版本标签；`latest` 始终指向最新一次成功发布的镜像。
- 版本号规则：镜像标签直接采用上游 `services/personal-server/package.json` 中开发者声明的 `version`（当前为 `{{VERSION}}`），本仓库不自行维护或递增版本号。上游源码有变化但未提升版本号时，会以同一版本标签重新构建并推送，`latest` 同步指向新镜像。
- 自动化：GitHub Actions 每天定时（北京时间约 03:17）把上游 `mason173/aira-browser` 的 `main` 合并进本 fork，仅当 `services/personal-server` 有变化时重新构建并推送；也可以在 Actions 页面手动触发 `workflow_dispatch`，勾选 `force` 可按当前源码强制重建并重推真实版本（维护用 `prune_tags` 可清理废弃标签，不会删除 `latest` 与当前版本）。
- 合并冲突时工作流会失败并停止，不会强制覆盖 fork 分支，需要人工解决后重跑。
- 本镜像由 fork 自动构建，与上游作者无关；许可证沿用上游 GPL-3.0-only。
