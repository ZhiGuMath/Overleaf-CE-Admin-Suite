# Zhi Gu CE Admin Suite

An unofficial community-maintained administration and operations suite for
[Overleaf Community Edition](https://github.com/overleaf/overleaf).

> This project is not affiliated with, sponsored by, endorsed by, or supported
> by Overleaf. Overleaf and related names and logos belong to their respective
> owners.

This repository preserves the upstream Overleaf source history and adds a
community administration layer for self-hosted Community Edition deployments.
The goal is practical site administration, governance, security, maintenance,
and operational visibility for trusted self-hosted environments.

## Screenshots

The Admin Panel brings the community administration features into one place:
user and project management, organizations, plans and quotas, compilation,
storage, backups, system health, API tokens, branding, analytics, and audit
logs.

![Zhi Gu CE Admin Suite Admin Panel](doc/admin-panel.png)

This screenshot should represent the running community modification and should
not be presented as an official Overleaf interface.

## What Is Included

- Site administration for users, projects, audit logs, bulk operations, and
  controlled impersonation.
- CE-native organizations, institutions, groups, memberships, project access,
  plans, quotas, and policy enforcement.
- Compile, storage, backup, maintenance, health, rollback, and system-job
  administration.
- Local templates, scheduled announcements, login-failure locking, and admin
  API tokens with scoped aggregate statistics.
- Branding, a sanitized Markdown help center, privacy-preserving analytics, and
  aggregate JSON/CSV reports.
- A first-administrator bootstrap flow: on a fresh installation, `/login`
  redirects to `/launchpad` until the first administrator creates an account.

## Upstream And License

This project is based on the upstream Overleaf repository:

- Upstream: <https://github.com/overleaf/overleaf>
- Baseline commit: `28ad3b03b71cb4311decdcb55c36b33ec10d72db`
- Upstream remote: `upstream`

The covered source remains available under the GNU Affero General Public
License, version 3. See [LICENSE](LICENSE). Copyright and license notices from
the upstream project are preserved. This repository contains modifications and
should be distributed together with the corresponding source code.

## Community Edition Safety

> [!CAUTION]
> Overleaf Community Edition is intended for environments where all users are
> trusted. Community Edition is not appropriate where compile isolation is
> required because Sandbox Compiles are not available. Without Sandbox
> Compiles, users can have read and write access to the `sharelatex` container
> resources, including its filesystem, network, and environment variables,
> while LaTeX compiles run.

For isolated compile environments, see the upstream
[Sandbox Compiles documentation](https://docs.overleaf.com/on-premises/configuration/overleaf-toolkit/server-pro-only-configuration/sandboxed-compiles).

This project is not a replacement for Overleaf Server Pro and does not claim to
provide commercial SSO, TOTP, external storage, webhooks, or Git mirroring.

## Quick Start (Docker Deploy)

Pre-built Docker images are published to GitHub Container Registry on every
release. No local compilation is required.

### 1. Install Docker

```bash
curl -fsSL https://get.docker.com | sh
```

### 2. Create a deployment directory

```bash
mkdir -p ~/overleaf && cd ~/overleaf
```

### 3. Create `docker-compose.yml`

```yaml
services:
  sharelatex:
    image: ghcr.io/zhigumath/overleaf-ce-admin-suite:2026.1.1
    container_name: sharelatex
    restart: unless-stopped
    depends_on:
      - mongo
      - redis
    ports:
      - "80:80"
    volumes:
      - overleaf-data:/var/lib/overleaf
    environment:
      OVERLEAF_MONGO_URL: mongodb://mongo/sharelatex
      OVERLEAF_REDIS_HOST: redis
      OVERLEAF_APP_NAME: "My Overleaf"
      OVERLEAF_SITE_URL: "https://your-domain.com"
    env_file:
      - overleaf.env

  mongo:
    image: mongo:8.0
    container_name: mongo
    restart: unless-stopped
    volumes:
      - mongo-data:/data/db
    command: --replSet overleaf
    healthcheck:
      test: >
        mongosh --quiet --eval "
          try { rs.status().ok && quit(0) }
          catch(e) { rs.initiate().ok ? quit(0) : quit(1) }
        "
      interval: 10s
      start_period: 30s

  redis:
    image: redis:6
    container_name: redis
    restart: unless-stopped
    volumes:
      - redis-data:/data

volumes:
  overleaf-data:
  mongo-data:
  redis-data:
```

### 4. Create the environment file

```bash
curl -O https://raw.githubusercontent.com/ZhiGuMath/Overleaf-CE-Admin-Suite/zhigu-ce-v2026.1.1/deploy/overleaf.env.example
cp overleaf.env.example overleaf.env
# Edit overleaf.env and replace all placeholder secrets with real values
```

### 5. Start the services

```bash
docker compose up -d
```

### 6. Create the first administrator

Open your browser and visit `http://<your-server-ip>/login`. On a fresh
database, the page redirects to `/launchpad` where you create the first
administrator account. No default password is shipped.

### 7. Post-installation

- Configure HTTPS (e.g. with a reverse proxy such as Nginx or Caddy).
- Set up SMTP for email notifications in `overleaf.env`.
- Configure firewall rules and scheduled backups.

## Build The CE Image (Optional)

If you prefer to build the image from source instead of using the pre-built
GHCR image:

```bash
# Build the base image first
cd server-ce
cp .dockerignore ../
docker build --file Dockerfile-base --tag sharelatex/sharelatex-base:latest ../

# Build the CE image
docker build \
  --build-arg OVERLEAF_BASE_TAG=sharelatex/sharelatex-base:latest \
  --file Dockerfile \
  --tag overleaf-ce-admin-suite:local ../
```

Do not use `services/web/Dockerfile` as the production image. Its development
and web-only stages do not package the complete CE module set.

## Deployment Notes

The `deploy/` directory contains the CE backup and system runner scripts. Copy
`deploy/overleaf.env.example` to the ignored `deploy/overleaf.env` runtime file
and replace its secret placeholders with independently generated values.
Generate fresh secrets for every installation. Never commit production
environment files, database dumps, Redis dumps, user uploads, API tokens, or
credentials.

The production deployment tested for this release uses Node 22, Yarn 4, MongoDB
8, Redis 6, and `sharelatex` as the Mongo database name.

## Validation

The deployed release was validated with:

- 25 backend test files and 421 passing tests across administration,
  authorization, identity, organizations, plans, compile, templates,
  invitations, uploads, APIs, branding, and analytics.
- Isolated production-candidate startup with both CE web services running and
  restart count zero.
- Backup verification and an isolated recovery drill covering 60 MongoDB
  collections.
- Desktop and 390px mobile browser checks.
- Aggregate-only API and analytics export checks.

## Contributing

Please open an issue with reproduction details before submitting a pull request.
See [CONTRIBUTING.md](CONTRIBUTING.md) and the upstream
[developer guidelines](https://github.com/overleaf/overleaf/wiki).

## Roadmap

See [CUSTOM_CE_ROADMAP.txt](CUSTOM_CE_ROADMAP.txt) for delivered phases,
validation notes, and intentionally unimplemented integrations.

## Disclaimer

This is an independent community project. It is provided without warranty and
is not an official Overleaf distribution or support channel.

## Sponsors

Sponsored by [ForZTN](https://sponsorship.forztn.com/github.com/ZhiGuMath/Overleaf-CE-Admin-Suite)

## 中文说明

### 项目简介

**Zhi Gu CE Admin Suite** 是一个基于
[Overleaf Community Edition](https://github.com/overleaf/overleaf) 的非官方
社区修改版，重点增强自托管环境中的管理员、治理、安全、备份、维护和
运行状态管理能力。

本项目与 Overleaf 官方没有隶属、赞助、背书或支持关系。Overleaf 及相关
名称和 Logo 的权利归其各自所有者所有。

### 主要功能

- 用户、项目、审计日志、批量操作和受控 impersonation 管理。
- 组织、机构、群组、成员关系、项目访问、计划、配额和策略管理。
- 编译、存储、备份、维护、健康检查、回滚和系统任务管理。
- 本地模板、定时公告、登录失败锁定、管理员 API Token 和聚合统计。
- 品牌配置、经过安全清理的 Markdown 帮助中心和隐私保护分析报表。
- 首位管理员自助初始化：全新部署访问 `/login` 时，会自动进入
  `/launchpad` 创建第一个管理员账户。

### 快速部署（Docker 方式）

每次发布时，预构建的 Docker 镜像会自动发布到 GitHub Container Registry，
无需本地编译。

```bash
# 1. 安装 Docker
curl -fsSL https://get.docker.com | sh

# 2. 创建部署目录
mkdir -p ~/overleaf && cd ~/overleaf

# 3. 下载环境变量模板并修改
curl -O https://raw.githubusercontent.com/ZhiGuMath/Overleaf-CE-Admin-Suite/zhigu-ce-v2026.1.1/deploy/overleaf.env.example
cp overleaf.env.example overleaf.env
nano overleaf.env  # 替换所有占位符为真实密钥

# 4. 创建 docker-compose.yml（参考上方英文部分的完整示例）
# 镜像地址：ghcr.io/zhigumath/overleaf-ce-admin-suite:2026.1.1

# 5. 启动服务
docker compose up -d
```

启动后打开浏览器访问 `http://<服务器IP>/login`。全新数据库会自动跳转到
`/launchpad`，在页面上创建第一个管理员账户即可。项目不预置任何默认密码。

部署完成后建议：配置 HTTPS（如 Nginx 或 Caddy 反向代理）、设置 SMTP
邮件通知、配置防火墙规则和定时备份。

### 从源码构建（可选）

如果你希望从源码自行构建镜像，而不使用预构建的 GHCR 镜像：

```bash
# 先构建基础镜像
cd server-ce
cp .dockerignore ../
docker build --file Dockerfile-base --tag sharelatex/sharelatex-base:latest ../

# 再构建 CE 镜像
docker build \
  --build-arg OVERLEAF_BASE_TAG=sharelatex/sharelatex-base:latest \
  --file Dockerfile \
  --tag zhi-gu-ce-admin-suite:local ../
```

不要使用 `services/web/Dockerfile` 作为生产镜像，它的开发和 web-only
阶段不包含完整的 CE 模块集。

新部署时不会预置管理员密码。部署者打开 `/login`，填写自己的邮箱和
密码即可创建首位管理员。首位管理员创建成功后，该初始化流程会自动
关闭。

### 许可证和上游关系

本项目保留官方 Overleaf 的完整 Git 历史，基线 commit 为：

```text
28ad3b03b71cb4311decdcb55c36b33ec10d72db
```

相关源代码继续依据 GNU Affero General Public License version 3 发布，
请参阅 [LICENSE](LICENSE)。本项目的修改也应与对应源代码一同发布。

### 安全提醒

Overleaf Community Edition 适合所有用户彼此信任的环境。由于 Community
Edition 不提供 Sandbox Compiles，编译过程中用户可能访问 `sharelatex`
容器的文件系统、网络和环境变量。需要编译隔离时，请使用适合该场景的
官方方案。

本项目不声称提供商业版 SSO、TOTP、外部存储、Webhook 或 Git 镜像功能。
