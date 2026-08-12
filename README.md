# Zhigu CE Admin Suite

An unofficial community-maintained administration and operations suite for
[Overleaf Community Edition](https://github.com/overleaf/overleaf).

> This project is not affiliated with, sponsored by, endorsed by, or supported
> by Overleaf. Overleaf and related names and logos belong to their respective
> owners.

This repository preserves the upstream Overleaf source history and adds a
community administration layer for self-hosted Community Edition deployments.
The goal is practical site administration, governance, security, maintenance,
and operational visibility for trusted self-hosted environments.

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

## Build The CE Image

Production images must use the CE Dockerfile and the pinned Community Edition
base image:

```bash
docker build \
  --build-arg OVERLEAF_BASE_TAG=sharelatex/sharelatex-base:6.1.0 \
  --file server-ce/Dockerfile \
  --tag overleaf-ce-admin-suite:local .
```

Do not use `services/web/Dockerfile` as the production image. Its development
and web-only stages do not package the complete CE module set.

## Deployment Notes

The `deploy/` directory contains the CE backup and system runner scripts.
Create a deployment-specific environment file from a local, untracked template
and generate fresh secrets for every installation. Never commit production
environment files, database dumps, Redis dumps, user uploads, API tokens, or
credentials.

For a new installation:

1. Start MongoDB and Redis on the `overleaf` Docker network.
2. Start the CE application with persistent volumes for application data.
3. Open `/login`; a clean database redirects to `/launchpad`.
4. Create the first administrator in the browser. No default password is
   shipped by this project.
5. Configure HTTPS, a domain, firewall policy, SMTP, and scheduled backups for
   the target environment.

The production deployment tested for this release uses Node 22, Yarn 4, MongoDB
8, Redis 6, and `sharelatex` as the Mongo database name. Adapt these details to
the supported upstream deployment method when installing elsewhere.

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
