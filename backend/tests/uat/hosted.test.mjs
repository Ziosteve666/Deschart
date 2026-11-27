import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const sha = 'ee6c6f19b2b81182a9d3f06dc6a4e3f9ff6b8702';
const runner = fileURLToPath(new URL('./hosted.mjs', import.meta.url));

function run({ publicOnly = false, networkBlocked = false, healthStatus = 200 } = {}) {
  const fixtures = `
    globalThis.fetch = async (url, options) => {
      if (${networkBlocked}) throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
      const path = new URL(url).pathname;
      console.log(options.method + ' ' + path);
      if (path === '/healthz') return new Response('ok', { status: ${healthStatus} });
      if (['/', '/login', '/signup', '/forgot-password', '/reset-password'].includes(path)) {
        return new Response('<!doctype html><html></html>');
      }
      if (path === '/api/version') return Response.json({ application_release: 'B7', git_sha: '${sha}' });
      if (path === '/api/b3/eod/trigger' || path === '/api/b7/payments/midtrans/notification') {
        return new Response(null, { status: 404 });
      }
      return new Response(null, { status: 401 });
    };
  `;
  const env = { DESCHART_HOSTED_SHA: sha };
  return spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(fixtures),
    runner, ...(publicOnly ? ['--public-only'] : [])], { env, encoding: 'utf8' });
}

test('public-only runs anonymous checks without accounts or Playwright', () => {
  const result = run({ publicOnly: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^GET \/$/m);
  assert.match(result.stdout, /^GET \/reset-password$/m);
  assert.match(result.stdout, /^GET \/api\/b4\/session$/m);
  assert.match(result.stdout, /^GET \/api\/b7\/admin\/overview$/m);
  assert.match(result.stdout, /^POST \/api\/b3\/eod\/trigger$/m);
  assert.match(result.stdout, /^POST \/api\/b7\/payments\/midtrans\/notification$/m);
});

test('a full run reports blocked account checks after completing public checks', () => {
  const result = run();
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /PASS deployed SHA and anonymous authorization/);
  assert.match(result.stderr, /BLOCKED.*owner and UAT member/);
});

test('a failed connection is reported as blocked without a hosted PASS', () => {
  const result = run({ publicOnly: true, networkBlocked: true });
  assert.equal(result.status, 2, result.stderr);
  assert.doesNotMatch(result.stdout, /PASS/);
  assert.match(result.stderr, /BLOCKED.*ENOTFOUND/);
});

test('an unexpected HTTP status fails the check', () => {
  const result = run({ publicOnly: true, healthStatus: 503 });
  assert.equal(result.status, 1, result.stderr);
  assert.doesNotMatch(result.stdout, /PASS/);
  assert.doesNotMatch(result.stderr, /BLOCKED/);
  assert.match(result.stderr, /503/);
});
