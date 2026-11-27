/** UAT for the single authorized Render service. Use dedicated, verified accounts. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const base = 'https://deschart-cp1.onrender.com';
const publicOnly = process.argv.includes('--public-only');
const expectedSha = process.env.DESCHART_HOSTED_SHA;
const playwright = process.env.UAT_PLAYWRIGHT;
const ownerEmail = process.env.DESCHART_HOSTED_OWNER_EMAIL;
const ownerPassword = process.env.DESCHART_HOSTED_OWNER_PASSWORD;
const memberEmail = process.env.DESCHART_HOSTED_MEMBER_EMAIL;
const memberPassword = process.env.DESCHART_HOSTED_MEMBER_PASSWORD;
const ticker = process.env.DESCHART_HOSTED_TICKER?.trim().toUpperCase().replace(/\.JK$/, '');
const runScan = process.env.DESCHART_HOSTED_RUN_SCAN === '1';
const claimTrial = process.env.DESCHART_HOSTED_CLAIM_TRIAL === '1';
assert(/^[a-f0-9]{40}$/.test(expectedSha ?? ''), 'Set DESCHART_HOSTED_SHA to the live commit.');

async function api(path, token, { method = 'GET', json, timeout = 10_000 } = {}) {
  try {
    return await fetch(base + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(timeout),
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(json ? { 'Content-Type': 'application/json' } : {}) },
      ...(json ? { body: JSON.stringify(json) } : {}),
    });
  } catch (error) {
    console.error(`BLOCKED hosted request ${method} ${path} (${error.cause?.code || error.name}).`);
    process.exit(2);
  }
}

async function read(path, token) {
  const response = await api(path, token);
  assert.equal(response.status, 200, `${path} HTTP response`);
  return response.json();
}

const coldStarted = performance.now();
const health = await api('/healthz', undefined, { timeout: 90_000 });
assert.equal(health.status, 200);
assert.equal((await health.text()).trim(), 'ok');
console.log('PASS health request', { elapsedMs: Math.round(performance.now() - coldStarted) });

const version = await read('/api/version');
assert.equal(version.application_release, 'B7');
assert.equal(version.git_sha, expectedSha);
for (const path of ['/', '/login', '/signup', '/forgot-password', '/reset-password']) {
  const page = await api(path);
  assert.equal(page.status, 200, `${path} page HTTP response.`);
  assert.match(await page.text(), /<html[\s>]/i, `Expected an HTML document at ${path}.`);
}
for (const path of ['/api/b4/session', '/api/b4/membership', '/api/b3/status', '/api/b7/catalog',
  '/api/b7/admin/overview']) {
  assert.equal((await api(path)).status, 401, `Anonymous access to ${path}.`);
}
assert.equal((await api('/api/b4/session', 'uat-invalid-bearer')).status, 401, 'Invalid bearer handling.');
assert.equal((await api('/api/b3/eod/trigger', undefined, { method: 'POST' })).status, 404, 'Auto EOD must be off.');
const unsignedWebhook = await api('/api/b7/payments/midtrans/notification', undefined, { method: 'POST', json: {} });
assert([401, 404].includes(unsignedWebhook.status), 'The unsigned webhook must be rejected.');
console.log('PASS deployed SHA and anonymous authorization, landing page, Auto EOD off and unsigned webhook denial');

if (publicOnly) {
  console.log('Public checks complete. Authenticated checks require a separate full run.');
  process.exit(0);
}
if (!ownerEmail || !ownerPassword || !memberEmail || !memberPassword || ownerEmail === memberEmail) {
  console.error('BLOCKED authenticated UAT. Set separate verified owner and UAT member credentials through the secret manager.');
  process.exit(2);
}
if (!playwright) {
  console.error('BLOCKED browser UAT. Set UAT_PLAYWRIGHT to the absolute path to Playwright index.mjs.');
  process.exit(2);
}
assert(!ticker || /^[A-Z0-9]{2,6}$/.test(ticker), 'Invalid UAT ticker.');
assert(!runScan || ticker, 'Set DESCHART_HOSTED_TICKER before requesting a scan.');

const { chromium, devices } = await import(pathToFileURL(playwright).href);
const browser = await chromium.launch({
  ...(process.env.UAT_CHROMIUM ? { executablePath: process.env.UAT_CHROMIUM } : {}),
});
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const ordinary = await browser.newContext();
const pageErrors = [];

function watchErrors(page) {
  page.on('pageerror', error => pageErrors.push(error.message));
  return page;
}

async function login(context, email, password) {
  const page = watchErrors(await context.newPage());
  await page.goto(base + '/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(url => url.pathname !== '/login' && url.origin === base);
  const auth = await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem('deschart-b4-auth') ?? 'null');
    return session?.access_token;
  });
  assert(auth, 'Login did not establish a Supabase browser session.');
  return { page, auth };
}

async function assertHeadquarter(page) {
  await page.goto(base + '/headquarter');
  await page.getByRole('heading', { name: 'Developer Headquarter', exact: true }).waitFor();
  const nav = page.getByRole('navigation', { name: 'Navigasi Headquarter' });
  const tabs = [
    ['Ringkasan', 'Ringkasan keanggotaan'], ['Pengguna & Keanggotaan', 'Pengguna & Keanggotaan'],
    ['Harga VIP', 'Harga VIP'], ['Voucher Diskon', 'Voucher Diskon'],
    ['Voucher VIP Gratis', 'Voucher VIP Gratis'], ['Pembayaran', 'Catatan Pembayaran'],
    ['Log Audit', 'Log Audit'], ['Pengaturan RSI', 'Periode RSI'], ['Scan & Data', 'Sumber data dan Manual Scan'],
  ];
  for (const [tab, heading] of tabs) {
    await nav.getByRole('button', { name: tab, exact: true }).click();
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
}

try {
  const owner = await login(desktop, ownerEmail, ownerPassword);
  const member = await login(ordinary, memberEmail, memberPassword);
  assert.equal((await read('/api/b4/membership', owner.auth)).state, 'OWNER_ACTIVE');
  const standard = await read('/api/b4/membership', member.auth);
  assert.equal(standard.is_admin, false);
  if (claimTrial) {
    assert.equal(standard.state, 'FREE', 'Use a fresh disposable account for hosted trial UAT.');
    assert.equal((await api('/api/b4/trial', member.auth, { method: 'POST' })).status, 204);
    const trial = await read('/api/b4/membership', member.auth);
    assert.equal(trial.state, 'TRIAL_ACTIVE');
    assert.equal(Date.parse(trial.trial_ends_at) - Date.parse(trial.trial_started_at), 72 * 3600_000);
    assert.equal((await api('/api/b4/trial', member.auth, { method: 'POST' })).status, 204);
    assert.equal((await read('/api/b4/membership', member.auth)).trial_ends_at, trial.trial_ends_at);
    console.log('PASS trial starts once and has a 72-hour duration');
  }
  assert.equal((await api('/api/b7/admin/overview', member.auth)).status, 403);
  assert.equal((await api('/api/b3/admin/operations', member.auth)).status, 403);
  assert.equal((await api('/api/b7/admin/plans', member.auth, {
    method: 'POST', json: { name: 'Authorization probe', duration: 1, price: 1000 },
  })).status, 403);

  await owner.page.reload();
  await assertHeadquarter(owner.page);
  await member.page.goto(base + '/headquarter');
  await member.page.getByRole('heading', { name: /Akses Ditolak/ }).waitFor();
  console.log('PASS owner, standard user, session restoration, HQ and administrative write denial');

  const catalog = await read('/api/b7/catalog', member.auth);
  assert(['DISABLED', 'SANDBOX'].includes(catalog.mode));
  const notice = await api('/api/b7/payments/midtrans/notification', undefined, { method: 'POST', json: {} });
  assert.equal(notice.status, catalog.mode === 'DISABLED' ? 404 : 401);
  for (const route of ['/admin/overview', '/admin/plans', '/admin/vouchers?kind=discount',
    '/admin/vouchers?kind=free', '/admin/payments', '/admin/audit']) {
    await read('/api/b7' + route, owner.auth);
  }
  const operations = await read('/api/b3/admin/operations', owner.auth);
  assert.equal(operations.eod.enabled, false);
  assert.equal((await api('/api/b3/eod/trigger', undefined, { method: 'POST' })).status, 404);
  console.log('PASS Headquarter API, checkout mode, unsigned webhook rejection and Auto EOD safe-off');

  const mobileContext = await browser.newContext(devices['Pixel 7']);
  const mobile = await login(mobileContext, ownerEmail, ownerPassword);
  await assertHeadquarter(mobile.page);
  await mobile.page.goto(base + '/membership');
  await mobile.page.getByRole('heading', { name: 'Keanggotaan DESCHART' }).waitFor();
  assert(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
  console.log('PASS mobile owner navigation and membership layout');

  if (ticker) {
    const market = await read('/api/b3/status', owner.auth);
    assert(['personal_csv', 'licensed'].includes(market.mode), 'Expected an authorized real-data provider.');
    const search = await read(`/api/b3/tickers?query=${ticker}`, owner.auth);
    assert(search.symbols.includes(ticker), 'UAT ticker is outside provider coverage.');
    const stock = await read(`/api/b3/stocks/${ticker}`, owner.auth);
    assert.equal(stock.mode, market.mode);
    assert(stock.series.length && stock.provenance.source);
    await mobile.page.goto(base + '/stocks/' + ticker);
    await mobile.page.locator('canvas').first().waitFor();
    assert(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
    await owner.page.goto(base + '/stocks/' + ticker + '?tab=planner');
    await owner.page.getByText(/BOW|Buy on Weakness/).first().waitFor();
    console.log('PASS source, ticker search, stock profile, chart and Planner view', {
      ticker, mode: stock.mode, session: stock.provenance.session, historical: Boolean(stock.provenance.historical_prices),
    });
  } else {
    console.log('BLOCKED real-data browser checks. Set DESCHART_HOSTED_TICKER for a ticker you can use.');
  }

  if (runScan) {
    const response = await api('/api/b3/scans', owner.auth, { method: 'POST' });
    assert.equal(response.status, 202, 'Manual Scan must accept the bounded job.');
    let job = await response.json();
    const deadline = Date.now() + 90_000;
    while (['queued', 'running'].includes(job.status) && Date.now() < deadline) {
      await delay(3000);
      job = await read('/api/b3/scans/' + job.id, owner.auth);
    }
    assert(['complete', 'partial'].includes(job.status), `Manual Scan returned ${job.status}.`);
    assert(job.counts.success > 0, 'No ticker passed coverage and quality gates.');
    const archive = await read(`/api/b3/screener?job_id=${job.id}`, owner.auth);
    assert.equal(archive.job.id, job.id);
    assert(archive.rows.some(row => row.stochastic && row.rsi), 'Both engines must have artifacts.');
    const crossAccount = await api('/api/b3/scans/' + job.id, member.auth);
    assert([403, 404].includes(crossAccount.status), 'Another account can read the owner scan.');
    console.log('PASS Manual Scan, shared indicator snapshot, archive and isolation', { session: job.session, counts: job.counts });
  } else {
    console.log('NOT RUN Manual Scan. Enable DESCHART_HOSTED_RUN_SCAN after the pre-flight passes.');
  }
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close();
}
