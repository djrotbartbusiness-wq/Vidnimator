// End-to-end smoke test: home feed, admin credentials (data/admin.json),
// publish -> admin approval flow, and real FFmpeg exports (H.265 MP4 + GIF).
// Usage: start the server first (`npm run server`), then `npm run smoke`.
// Override the admin login with SMOKE_ADMIN_USER / SMOKE_ADMIN_PASSWORD.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.SMOKE_BASE || `http://localhost:${process.env.PORT || 5174}`;
const ADMIN_USER = process.env.SMOKE_ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.SMOKE_ADMIN_PASSWORD || 'admin2001';

let failures = 0;
function check(label, ok, detail = '') {
  if (ok) console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ''}`);
  else { failures += 1; console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`); }
}

async function req(method, urlPath, { body, cookie, raw } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let payload;
  if (raw) { payload = raw.body; Object.assign(headers, raw.headers || {}); }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  const res = await fetch(`${BASE}${urlPath}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* binary */ }
  return { status: res.status, json, text, headers: res.headers, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}

// Minimal valid PNG encoder for synthetic export frames.
function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function solidPng(size, [r, g, b]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function runExport({ format, encoder, width, height }) {
  const init = await req('POST', '/api/export/init', {
    body: { format, encoder, width, height, fps: 30, duration: 0.1, totalFrames: 3, quality: 'standard', includeAudio: false },
  });
  if (init.status !== 201) throw new Error(`init failed ${init.status}: ${init.text}`);
  const jobId = init.json.job.id;
  const frame = solidPng(32, [24, 120, 160]);
  for (let i = 0; i < 3; i++) {
    const up = await req('POST', `/api/export/${jobId}/frame`, {
      raw: { body: frame, headers: { 'content-type': 'image/png', 'x-frame-type': 'png', 'x-frame-index': String(i) } },
    });
    if (up.status !== 200) throw new Error(`frame ${i} failed ${up.status}: ${up.text}`);
  }
  const fin = await req('POST', `/api/export/${jobId}/finish`, { body: {} });
  const job = fin.json?.job || fin.json;
  if (!job || job.state !== 'done') throw new Error(`finish failed: ${fin.text}`);
  const dl = await fetch(`${BASE}/api/export/${jobId}/download`);
  const bytes = Buffer.from(await dl.arrayBuffer());
  return { job, bytes: bytes.length, contentType: dl.headers.get('content-type') };
}

async function main() {
  console.log(`Vidnimator smoke test against ${BASE}`);

  console.log('\n[home feed]');
  const home = await req('GET', '/api/home');
  check('GET /api/home', home.status === 200);
  const cards = home.json?.cards || [];
  check('cards present', cards.length >= 10, `${cards.length} projects`);
  check('every card has a thumbnail', cards.every((c) => typeof c.thumbnail === 'string' && c.thumbnail.length > 0));
  check('every card has an owner', cards.every((c) => typeof c.owner === 'string' && c.owner.length > 0));
  const sorted = cards.every((c, i) => i === 0 || (cards[i - 1].views ?? 0) >= (c.views ?? 0));
  check('cards sorted by opens (views desc)', sorted);
  check('visitor counter present', typeof home.json?.counts?.visitors === 'number' && home.json.counts.visitors >= 1, `${home.json?.counts?.visitors} visitors`);
  const homeText = JSON.stringify(home.json);
  check('no BluffTitler references in home feed', !/blufftitler/i.test(homeText));
  check('admin posts present', (home.json?.posts || []).length >= 1, `${home.json?.posts?.length || 0} posts`);

  console.log('\n[admin credentials]');
  const adminFilePath = path.join(ROOT, 'data', 'admin.json');
  check('data/admin.json exists', fs.existsSync(adminFilePath));
  if (fs.existsSync(adminFilePath)) {
    const adminFile = JSON.parse(fs.readFileSync(adminFilePath, 'utf8'));
    check('admin username stored', adminFile.username === ADMIN_USER, adminFile.username);
    check('only a scrypt hash is stored', typeof adminFile.passwordHash === 'string' && adminFile.passwordHash.startsWith('scrypt$'));
    check('mustChangePassword flag present', typeof adminFile.mustChangePassword === 'boolean');
    check('no plaintext password in file', !JSON.stringify(adminFile).includes('admin2001'));
  }

  const login = await req('POST', '/api/auth/login', { body: { username: ADMIN_USER, password: ADMIN_PASS } });
  check('admin login with default credentials', login.status === 200 && login.json?.user?.isAdmin === true,
    login.status === 200 ? `mustChangePassword=${login.json.user.mustChangePassword}` : `status ${login.status} (password may have been changed; set SMOKE_ADMIN_PASSWORD)`);
  const adminCookie = login.cookie;

  if (login.status === 200) {
    const stats = await req('GET', '/api/admin/stats', { cookie: adminCookie });
    check('GET /api/admin/stats', stats.status === 200);
    check('stats report the JSON credential file', stats.json?.adminFile?.exists === true);
    const homepage = await req('GET', '/api/admin/homepage', { cookie: adminCookie });
    check('GET /api/admin/homepage', homepage.status === 200 && !!homepage.json?.homepage);
  }

  console.log('\n[publish -> approval flow]');
  const stamp = Date.now().toString(36);
  const smokeUser = `smoke_${stamp}`;
  const smokePass = 'smoke-pass-12345';
  const reg = await req('POST', '/api/auth/register', { body: { username: smokeUser, password: smokePass, displayName: 'Smoke Tester' } });
  check('register smoke user', reg.status === 201 || reg.status === 200, `status ${reg.status}`);
  let smokeCookie = reg.cookie;
  let projectId = null;
  try {
    if (reg.status < 300) {
      const created = await req('POST', '/api/projects', {
        cookie: smokeCookie,
        body: {
          title: `Smoke Project ${stamp}`,
          description: 'Created by scripts/smoke.js',
          category: 'General',
          data: { name: 'smoke', width: 854, height: 480, fps: 30, duration: 2, objects: [] },
        },
      });
      check('create draft project', created.status === 201, `status ${created.status}`);
      projectId = created.json?.project?.id;
      const tinyThumb = `data:image/png;base64,${solidPng(16, [200, 160, 40]).toString('base64')}`;
      const published = await req('POST', `/api/projects/${projectId}/publish`, {
        cookie: smokeCookie,
        body: { title: `Smoke Project ${stamp}`, thumbnail: tinyThumb },
      });
      const pub = published.json?.project;
      check('publish enters admin review (pending)', published.status === 200 && pub?.status === 'pending' && published.json?.review === true, `status=${pub?.status}`);

      const approved = await req('POST', `/api/admin/projects/${projectId}/approve`, { cookie: adminCookie, body: {} });
      check('admin approves submission', approved.status === 200, `status ${approved.status}`);

      const list = await req('GET', '/api/projects?kind=community&sort=popular');
      const found = (list.json?.projects || []).find((p) => p.id === projectId);
      check('approved project appears in PROJECTS with owner + thumbnail', !!found && !!found.thumbnail && (found.owner === smokeUser || found.owner === 'Smoke Tester'),
        found ? `owner=${found.owner}` : 'not listed');
    }
  } finally {
    if (projectId && smokeCookie) {
      await req('DELETE', `/api/projects/${projectId}`, { cookie: smokeCookie });
    }
    if (adminCookie && reg.json?.user?.id) {
      await req('DELETE', `/api/admin/users/${reg.json.user.id}`, { cookie: adminCookie });
    }
  }

  console.log('\n[guest publishing + featured order]');
  let guestProjectId = null;
  try {
    const tinyThumb = `data:image/png;base64,${solidPng(16, [40, 160, 200]).toString('base64')}`;
    const guest = await req('POST', '/api/guest/publish', {
      body: {
        title: `Guest Smoke ${stamp}`,
        description: 'guest flow',
        category: 'General',
        guestName: 'SmokeGuest',
        thumbnail: tinyThumb,
        data: { name: 'guest-smoke', width: 854, height: 480, fps: 30, duration: 2, objects: [] },
      },
    });
    guestProjectId = guest.json?.project?.id;
    check('guest can publish without an account (pending review)', guest.status === 201 && guest.json?.project?.status === 'pending', `status ${guest.status}`);
    if (guestProjectId && adminCookie) {
      const approved = await req('POST', `/api/admin/projects/${guestProjectId}/approve`, { cookie: adminCookie, body: {} });
      check('admin approves guest submission', approved.status === 200);
      const list = await req('GET', '/api/projects?kind=community&sort=popular');
      const found = (list.json?.projects || []).find((p) => p.id === guestProjectId);
      check('guest project listed with by: guestName', !!found && found.owner === 'SmokeGuest', found ? `owner=${found.owner}` : 'not listed');

      const featured = await req('GET', '/api/admin/featured', { cookie: adminCookie });
      const order = (featured.json?.projects || []).map((p) => p.id);
      check('admin featured list loads', featured.status === 200 && order.length >= 1, `${order.length} featured`);
      if (order.length >= 2) {
        const reversed = [...order].reverse();
        const saved = await req('POST', '/api/admin/featured-order', { cookie: adminCookie, body: { order: reversed } });
        check('admin can save manual featured order', saved.status === 200);
        const home2 = await req('GET', '/api/home');
        const section = (home2.json?.sections || []).find((s) => s.id === 'featured');
        check('home featured section first item follows manual order', section?.items?.[0]?.id === reversed[0], section?.items?.[0]?.id);
        await req('POST', '/api/admin/featured-order', { cookie: adminCookie, body: { order } });
      }
    }
  } catch (err) {
    check('guest publishing flow', false, err.message);
  } finally {
    if (guestProjectId && adminCookie) {
      await req('DELETE', `/api/admin/projects/${guestProjectId}`, { cookie: adminCookie });
    }
  }

  console.log('\n[export pipeline]');
  try {
    const h265 = await runExport({ format: 'mp4', encoder: 'h265', width: 854, height: 480 });
    check('MP4 H.265 480p export renders + downloads', h265.bytes > 500, `${h265.bytes} bytes, encoder=${h265.job.encoder}`);
  } catch (err) { check('MP4 H.265 480p export', false, err.message); }
  try {
    const gif = await runExport({ format: 'gif', width: 320, height: 180 });
    check('animated GIF export renders + downloads', gif.bytes > 500, `${gif.bytes} bytes`);
  } catch (err) { check('animated GIF export', false, err.message); }
  try {
    const webm = await runExport({ format: 'webm', encoder: 'vp9', width: 640, height: 360 });
    check('WebM VP9 export renders + downloads', webm.bytes > 500, `${webm.bytes} bytes`);
  } catch (err) { check('WebM VP9 export', false, err.message); }
  try {
    const started = Date.now();
    const init = await req('POST', '/api/export/init', {
      body: { format: 'mp4', encoder: 'h264', width: 854, height: 480, fps: 30, duration: 0.5, totalFrames: 15, quality: 'high', includeAudio: false },
    });
    const jobId = init.json.job.id;
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const frame = solidPng(32, [24, 160, 200]);
    for (let i = 0; i < 15; i++) zip.file(`frame_${String(i + 1).padStart(6, '0')}.png`, frame);
    const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
    const up = await req('POST', `/api/export/${jobId}/frames`, {
      raw: { body: zipBuf, headers: { 'content-type': 'application/zip' } },
    });
    check('ZIP batch frame upload (15 frames, 1 request)', up.status === 200 && up.json?.job?.framesReceived === 15, `written=${up.json?.job?.written}`);
    const fin = await req('POST', `/api/export/${jobId}/finish`, { body: {} });
    const job = fin.json?.job || fin.json;
    const dl = await fetch(`${BASE}/api/export/${jobId}/download`);
    const bytes = (await dl.arrayBuffer()).byteLength;
    check('batch H.264 480p export renders + downloads fast', job?.state === 'done' && bytes > 500, `${bytes} bytes in ${Date.now() - started}ms`);
  } catch (err) { check('ZIP batch export', false, err.message); }

  console.log(`\n${failures ? `${failures} check(s) FAILED` : 'All smoke checks passed.'}`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => { console.error('Smoke test crashed:', err); process.exit(1); });
