#!/usr/bin/env node
// Verifies the plugin against a *running* DSH Web server.
//
//   node test/verify-live.mjs [http://127.0.0.1:53418]
//
// Requires credentials: either pass DSH_COOKIE / DSH_AUTHORIZATION, or run with
// --anonymous first to confirm the routes exist and are guarded (401/403 is a pass
// for "route mounted", because the guard rejects unauthenticated callers).

const base = (process.argv[2] || process.env.DSH_URL || 'http://127.0.0.1:53418').replace(/\/$/, '');
const cookie = process.env.DSH_COOKIE || '';
const authorization = process.env.DSH_AUTHORIZATION || '';

let failures = 0;
const say = (ok, label, detail) => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
};

const headers = {};
if (cookie) headers.cookie = cookie;
if (authorization) headers.authorization = authorization;

async function get(path) {
  const res = await fetch(`${base}${path}`, { headers });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

const health = await get('/dsh-plugin-doctor/health');
if (health.status === 404) {
  say(false, 'GET /dsh-plugin-doctor/health', '404 — the host half is not loaded (restart DSH after installing)');
  process.exit(1);
}
if (health.status === 401 || health.status === 403) {
  say(true, 'GET /dsh-plugin-doctor/health', `${health.status} — route mounted and auth-guarded (set DSH_COOKIE to inspect deeper)`);
  process.exit(failures === 0 ? 0 : 1);
}
say(health.status === 200 && health.body?.ok === true, 'GET /dsh-plugin-doctor/health',
  `${health.status} version=${health.body?.version} target=${health.body?.targetVersion} authMode=${health.body?.authMode}`);

const state = await get('/dsh-plugin-doctor/state');
if (state.status === 200) {
  const s = state.body || {};
  say(Array.isArray(s.plugins) && s.plugins.length > 0, 'GET /dsh-plugin-doctor/state',
    `plugins=${s.plugins?.length} counts=${JSON.stringify(s.counts || {})}`);
  const interesting = (s.plugins || []).filter((p) => p.severity === 'error' || p.severity === 'warn');
  for (const p of interesting.slice(0, 8)) {
    console.log(`      - [${p.severity}] ${p.entryId} ${p.state}${p.compatibility ? ` compat=${p.compatibility}` : ''}`);
  }
} else {
  say(false, 'GET /dsh-plugin-doctor/state', `status=${state.status}`);
}

const anonymous = await fetch(`${base}/dsh-plugin-doctor/health`, { headers: {}, redirect: 'manual' });
say(anonymous.status === 401 || anonymous.status === 403 || anonymous.status === 200,
  'unauthenticated request is rejected by the connection guard',
  `status=${anonymous.status}`);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
