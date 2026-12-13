# Peachy Timer

A live timing light for Toastmasters meetings. The timekeeper runs the clock on one device; the speaker sees a
full-screen green, amber or red light on any other (a phone, a laptop, a projector).

- **Rooms.** The timekeeper starts a room and gets a 5-character code (no look-alike characters). Anyone can open
  `/room/CODE` to show the light; only the timekeeper's device, or someone given the control link, can run it.
- **Automatic light.** Choose a meeting timing (Table Topics 1–2 min, Evaluation 2–3, Ice Breaker 4–6, speech
  5–7, 8–10, General Evaluation 5–7), a speech contest, or custom times. Green shows at the minimum, red at the
  maximum, amber halfway. The light names its colour, and flashes "Over time" 30 seconds past the maximum.
- **Manual override.** Force any light (or off) at any time, as the old app's four buttons did.
- **Agenda.** Queue the speakers with their timings; each Stop & reset loads the next one.
- **Speech log.** Each Stop & reset records the speaker, time, how far under or over, and whether they qualified
  (30 seconds either side of the minimum and maximum). Entries can be corrected or deleted, and the whole log
  copied as a report.
- **Contests.** Contest timings (International, Humorous, Evaluation, Table Topics) mark a speech outside the
  limits as disqualified. A second timer gets their own link and stopwatch, recorded next to the timekeeper's
  time; the log flags any speech the two times judge differently.
- **Clean view.** `/room/CODE?view=clean` shows the light and clock with no buttons, for Zoom or a second screen.

This replaces the original Laravel 7 + Pusher version.

## Layout

| Folder | Stack | Modelled on |
|---|---|---|
| [`api/`](api) | Bun, Express 5, TypeScript, zod, `ws`, winston; Biome, knip, Jest | tm-scrapper |
| [`web/`](web) | Next.js 15, React 19, Tailwind 4; ESLint, Vitest, Playwright | tm-dashboard-js |

The API keeps rooms in memory (a timing session lasts one meeting) and removes rooms that nobody has sent a
command to for `ROOM_TTL_HOURS`, including a timer left running. Set `DATA_FILE` to keep rooms across a restart
or deploy: the API saves them there (half a second after a change, and on shutdown) and loads them when it
starts, so screens reconnect to the same rooms and running clocks carry on. The file holds control tokens and is
written readable by its owner only. Without `DATA_FILE`, restarting the API ends every room. The Docker image
sets `DATA_FILE=/app/data/rooms.json`; mount a volume at `/app/data` (as `docker-compose.yml` does) so it
survives the container being replaced.

To keep that memory bounded, the API holds at most `MAX_ROOMS` rooms (starting another answers 503) and lets one
IP address start `ROOMS_PER_IP_PER_HOUR` rooms an hour (default 120, since everyone on a venue's wifi usually
shares one address; more answer 429). Behind a reverse proxy, set `TRUST_PROXY=1` (one hop) so the limit
counts each client rather than the proxy.

### API

| Method | Path | |
|---|---|---|
| `GET` | `/api/health/live`, `/api/health/ready` | Health checks |
| `GET` | `/api/presets` | Built-in timings |
| `POST` | `/api/rooms` | Create a room: `{ presetId? }` → `{ room, controlToken, serverTime }`; 429 past the per-IP limit, 503 when full |
| `GET` | `/api/rooms/:code` | Current state |
| `POST` | `/api/rooms/:code/commands` | `Authorization: Bearer <controlToken>`; body is one of `start`, `pause`, `reset`, `set-preset`, `set-thresholds`, `set-light`, `set-speaker`, `set-agenda`, `load-slot`, `edit-history`, `delete-history`, `second-start`, `second-stop`, `second-clear` (see `api/src/domain/timer.ts`). The second timer's token may only send the `second-*` commands |
| `GET` | `/api/rooms/:code/second-timer` | `Authorization: Bearer <controlToken>` → `{ token }` for the second timer's link |
| WS | `/ws?room=CODE` | Read-only feed: a `snapshot` on connect and after every change; closes with 4404 for an unknown or expired room |

Snapshots carry the start time rather than ticking every second, so every screen computes the same clock from
the server's time.

## Running it

With Docker:

```bash
docker compose up --build
```

Then open http://localhost:3000.

For development, run each app in its own terminal:

```bash
cd api && bun install && bun run dev
```

```bash
cd web && npm install && npm run dev
```

Copy `api/example.env` to `api/.env` and `web/example.env` to `web/.env.local` to change ports or origins.

## Checks

```bash
cd api && NODE_ENV=test bun run verify
```

```bash
cd web && npm run verify
```

The web end-to-end tests start the real API from `../api`, so install both apps first.
