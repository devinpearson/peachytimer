# Deploying Peachy Timer

Peachy Timer runs on the Hetzner server as a Docker compose stack in `~/stacks/peachytimer`, at
**https://timer.toast.li**.

| Container | Image | Port (loopback) | |
|---|---|---|---|
| `peachytimer-web` | `ghcr.io/devinpearson/peachytimer-web` | 127.0.0.1:8104 → 3000 | Next.js standalone server |
| `peachytimer-api` | `ghcr.io/devinpearson/peachytimer-api` | 127.0.0.1:8105 → 4000 | Bun API and WebSocket; rooms saved in the `peachytimer_data` volume |

nginx on the host serves the one domain: `/api/` and `/ws` go to the API, everything else to the
web app. The web image is built with an empty `NEXT_PUBLIC_API_BASE_URL`, so the browser calls the
API on the site's own origin and the image doesn't depend on the domain.

## Who does what

- **Ansible** (`ansible/hetzner`, `playbooks/configure-peachytimer.yml`) prepares the server: the
  stack folder, `app.env`, nginx with TLS for timer.toast.li (including the WebSocket upgrade and
  Cloudflare's real client IPs), monitoring and image pruning. Run it once before the first deploy,
  and again after changing a setting.
- **GitHub Actions** (`.github/workflows/deploy.yml`) releases the app. It runs once CI passes on
  `main`, or by hand (`gh workflow run deploy.yml`). It builds both images, smoke-tests them, pushes
  them to GHCR as `sha-<commit>` and `latest`, copies `deploy/compose.yml` to the server, writes
  `.env` (`IMAGE_TAG`, `WEB_PORT`, `API_PORT`) and runs `docker compose up --wait`. If the new
  release doesn't become healthy, it rolls back to the previous tag. It refuses to deploy while
  `app.env` is missing.

## app.env

Written by Ansible on every run; nothing in it is secret.

| Variable | Value | |
|---|---|---|
| `CORS_ORIGINS` | `https://timer.toast.li` | The site's origin |
| `TRUST_PROXY` | `1` | nginx is one hop in front, so the per-IP room limit counts real clients |
| `ROOM_TTL_HOURS`, `MAX_ROOMS`, `ROOMS_PER_IP_PER_HOUR` | 12, 1000, 120 | Room limits (see the main README) |

`DATA_FILE=/app/data/rooms.json` is set in `compose.yml`, next to the volume it lives in.

## Repository settings

- Secrets: `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY` (the deploy key the other stacks use).
- Variables (optional): `WEB_PORT` (default 8104) and `API_PORT` (default 8105). If you change one,
  change `PEACHYTIMER_WEB_PORT` / `PEACHYTIMER_API_PORT` in Ansible to match.

## DNS

`timer.toast.li`: an `A` record to the server in Cloudflare's toast.li zone, proxied. WebSockets
work through Cloudflare's proxy, and nginx restores the client's address from `CF-Connecting-IP`
(trusted only from Cloudflare's ranges).

## Saved rooms

Rooms are kept in the `peachytimer_data` volume so a deploy or restart doesn't end a meeting. They
expire after 12 idle hours, so the volume isn't backed up: a restored copy would be out of date.
To start afresh, stop the stack and remove the volume (`docker volume rm peachytimer_data`).
