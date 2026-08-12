# Deployment Notes

This directory contains the community backup and system-operation runners plus
the reference Docker Compose file used during production validation.

The committed `docker-compose.yml` is intentionally a template, not a portable
one-click installer. Before using it on another VPS:

1. Copy the public template to an untracked runtime file:

   ```bash
   cp deploy/overleaf.env.example deploy/overleaf.env
   ```

   Generate separate values for `OVERLEAF_INVITE_TOKEN_SECRET` and
   `OVERLEAF_SESSION_SECRET`:

   ```bash
   openssl rand -base64 32
   openssl rand -base64 32
   ```

   Replace the two placeholders in `deploy/overleaf.env`. Keep these values
   stable across restarts and upgrades.

2. Replace `/opt/overleaf-data` with the target host's persistent data root.
3. Set the `sharelatex` image to a locally built or registry-pulled tag.
4. Keep the generated invite-token and session secrets private and stable.
5. Configure the domain, HTTPS termination, firewall, SMTP, and backup policy.
6. Initialize MongoDB's replica set and verify the `sharelatex` database name.
7. Start the stack and open `/login`; an empty database redirects to
   `/launchpad` for first-administrator creation.

Do not commit `overleaf.env`, database dumps, Redis data, user uploads, API
tokens, backups, or any production credentials.

For the upstream installation and environment-generation workflow, see the
[Overleaf Toolkit](https://github.com/overleaf/toolkit/).