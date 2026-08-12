# Deployment Notes

This directory contains the community backup and system-operation runners plus
the reference Docker Compose file used during production validation.

The committed `docker-compose.yml` is intentionally a template, not a portable
one-click installer. Before using it on another VPS:

1. Create an untracked `overleaf.env` beside this file.
2. Replace `/opt/overleaf-data` with the target host's persistent data root.
3. Set the `sharelatex` image to a locally built or registry-pulled tag.
4. Generate fresh application, session, database, Redis, and cookie secrets.
5. Configure the domain, HTTPS termination, firewall, SMTP, and backup policy.
6. Initialize MongoDB's replica set and verify the `sharelatex` database name.
7. Start the stack and open `/login`; an empty database redirects to
   `/launchpad` for first-administrator creation.

Do not commit `overleaf.env`, database dumps, Redis data, user uploads, API
tokens, backups, or any production credentials.

For the upstream installation and environment-generation workflow, see the
[Overleaf Toolkit](https://github.com/overleaf/toolkit/).