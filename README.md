# VIDNIMATOR — Motion Studio

**Developed by RTBRT.** A premium 2D/3D animation and motion-graphics web app:
real Three.js scenes, a frame-accurate keyframe timeline, audio-reactive
animation, an AI scene assistant, and true FFmpeg video export..

## Pages

| Route | What it is |
| --- | --- |
| `#/` | Cinematic start page — hero preview, showcase, features, workflow, popularity ranking, studio notes. The small **Developed by RTBRT** watermark opens the admin console. |
| `#/projects` | **PROJECTS** — the editable template library. Every card shows a rendered preview thumbnail, `by: <owner>`, views/likes, and **Demo / Popular / New** badges. Sorted by opens by default. |
| `#/studio` | The full studio: asset library, layers, 3D viewport, inspector, timeline (keyframes + sound FX lane), audio workshop, AI panel, export. |

## Quick start

```bash
npm install
npm run build      # production client into ./dist
npm run server     # API + static site on http://localhost:5174
```

Development (hot reload): `npm run dev` (API on 5174, Vite on 5173).

Requirements: Node ≥ 22.5 (uses `node:sqlite`). FFmpeg is bundled via
`ffmpeg-static` — no separate install needed.

## Administrator account

- Default username **`admin`**, default password **`admin2001`**.
- Credentials are stored **only as a scrypt hash** in **`data/admin.json`**
  (no plaintext). The file is created automatically on first server start
  and is the source of truth for administrator sign-in.
- First login forces a password change before the admin console unlocks.
- Clicking **Developed by RTBRT** on the start page (or Projects footer)
  opens the admin login gate.
- Admins can: approve/reject community submissions, pin/feature projects,
  edit the homepage layout, **create posts** shown on PROJECTS, manage
  users, reset passwords, and review audit logs / render jobs.

## Publishing flow

1. Any signed-in user builds in the studio and clicks **Publish**
   (a preview thumbnail is captured and required).
2. The project enters the admin review queue as `pending`.
3. An admin approves it → it appears publicly in **PROJECTS** with the
   owner's name. Rejections include a reason shown to the author.

## Export

Frame-by-frame capture of the real scene, mixed music + timeline sound
effects, encoded by FFmpeg with a live progress bar and cancel:

- **Resolutions:** 480p, 720p, 1080p, 1440p, 4K, vertical, square, social, custom
- **Encoders/containers:** MP4 H.264 / H.265 / AV1, MOV H.264 / ProRes 422 HQ,
  MKV, WebM VP9 / VP8, AVI MPEG-4, animated GIF, PNG/JPEG/transparent-PNG
  sequences (ZIP), GLB scene
- **Frame rates:** 24 / 25 / 30 / 48 / 50 / 60 / 120 fps
- **Preview quality:** Low / Medium / High / Maximum (top bar)

If an exotic encoder is missing from an FFmpeg build, the job automatically
retries once with the safe default codec for that container.

## Timeline sound effects

Open **Audio** (top bar) → *Sound effects*: add built-in hits (whoosh,
impact, riser, click, chime, sweep) or upload WAV/MP3/OGG/M4A. Clips appear
on the **Sound FX lane** at the bottom of the timeline — drag them to retime
(frame-snapped), double-click to edit trim/volume/loop/mute. They preview in
sync and are mixed into every export.

Regenerate the built-in SFX with `npm run gen-sfx`.

## Camera navigation (viewport)

- **Hold the middle mouse button (scroll wheel) + drag** — orbit the 3D view
- Right-drag — pan · Wheel — zoom
- This moves only the editor view camera, never the project's animated camera.

## Settings & keyboard shortcuts

**Settings → Keyboard** lists every remappable action (playback, editing,
viewport gizmos, project actions). Click *Assign*, press any key combo
(e.g. `Ctrl+Shift+S`), done — or reset one shortcut / all of them to defaults.
Bindings persist in the browser (`localStorage`) and apply immediately.

## Smoke test

```bash
npm run server     # in one terminal
npm run smoke      # in another — home feed, admin JSON, publish→approve, real exports
```

## Deployment (Docker / Wasmer)

Vidnimator is a **full-stack** app: the Express server hosts the API
(SQLite, auth, FFmpeg export) and serves the built client from `dist/`.
A static-only deploy will load the shell but every `/api/*` call will fail,
so deploy it as a server/container, not as a static site.

The included `Dockerfile` builds the client and runs the server:

```bash
docker build -t vidnimator .
docker run -p 8080:8080 -v vidnimator-data:/app/data vidnimator
# http://localhost:8080  (admin / admin2001 on first run)
```

- On **Wasmer (Git deploy)**, point it at the repo's `Dockerfile`
  (container/server deployment). `npm run build` writes to `dist/`, which
  is what Wasmer's Vite detection expects, and the container serves the
  app on `$PORT` (8080 in the image).
- Mount a writable volume at `/app/data` so `vidnimator.db`,
  `admin.json` and uploaded media survive redeploys.
- Works the same on Fly.io, Render, Railway or any Docker host.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5174` | Server port |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` | SQLite DB, media, exports, `admin.json` |
| `AI_PROVIDER` / `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` | local planner | Optional cloud AI; without keys the built-in offline planner is used |
| `MAX_CONCURRENT_EXPORTS` | `2` | Parallel FFmpeg jobs |

## Project layout

```
client/src/   React studio (components, three/ runtime, lib/)
server/       Express API, SQLite (node:sqlite), auth, admin JSON store,
              seed library, FFmpeg export pipeline
scripts/      gen-assets.js, gen-sfx.js, smoke.js
data/         vidnimator.db, admin.json, media/, exports/   (created at runtime)
dist/         production build output (npm run build)
```

## Notes

- `data/admin.json` and the SQLite database are excluded from git (see
  `.gitignore`); a fresh clone recreates both on first start, and the seeded
  library of demos/samples/presets is re-created automatically.
- Everything works offline except optional cloud AI and user uploads.
