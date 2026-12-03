import assert from 'node:assert/strict';
import { randomUUID, createHmac, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const base = 'http://127.0.0.1:55440';
const mirror = 'https://deschart-uat.supabase.co';
const auth = 'http://127.0.0.1:55437';
const rest = 'http://127.0.0.1:55438';
const mail = 'http://127.0.0.1:55439';
const pw = process.env.UAT_PLAYWRIGHT;
const jwtSecret = process.env.UAT_JWT_SECRET;
const email = process.env.UAT_OWNER_EMAIL;
const password = process.env.UAT_OWNER_PASSWORD;
const adminDsn = process.env.DESCHART_B6_TEST_ADMIN_DSN;
assert(pw && jwtSecret && email && password && adminDsn, 'Local UAT environment is incomplete');
assert.match(adminDsn, /^host=localhost port=55436 user=postgres dbname=deschart_e2e\b/);
const { chromium, devices } = await import(pathToFileURL(pw).href);
const browser = await chromium.launch({ executablePath: process.env.UAT_CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox', '--disable-dev-shm-usage'] });

async function step(name, run) {
  await run();
  console.log('PASS', name);
}

async function until(callback, label, timeout = 12000) {
  const expires = Date.now() + timeout;
  while (Date.now() < expires) {
    const value = await callback();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(label);
}

function jwt(claims) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${header}.${body}.${createHmac('sha256', jwtSecret).update(`${header}.${body}`).digest('base64url')}`;
}

async function context(options = {}) {
  const ctx = await browser.newContext(options);
  await ctx.route(`${mirror}/**`, async route => {
    const req = route.request();
    const parts = new URL(req.url()).pathname.split('/');
    const upstream = parts[1] === 'auth' ? auth : rest;
    const target = new URL(req.url());
    target.host = new URL(upstream).host;
    target.protocol = 'http:';
    target.pathname = '/' + parts.slice(3).join('/');
    const sent = await req.allHeaders();
    const headers = Object.fromEntries(Object.entries(sent).filter(([name]) => [
      'authorization', 'content-type', 'prefer', 'accept', 'accept-profile', 'content-profile', 'range',
    ].includes(name)));
    if (headers.authorization?.startsWith('Bearer sb_publishable_')) {
      delete headers.authorization;
    }
    const cors = {
      'access-control-allow-origin': base,
      'access-control-allow-headers': sent['access-control-request-headers'] || '*',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const upstreamResponse = await fetch(target, { method: req.method(), headers,
      body: req.postDataBuffer() ?? undefined });
    await route.fulfill({ status: upstreamResponse.status, headers: {
      ...cors, 'content-type': upstreamResponse.headers.get('content-type') || 'application/json',
    }, body: Buffer.from(await upstreamResponse.arrayBuffer()) });
  });
  return ctx;
}

async function api(path, token, method = 'GET', body) {
  return fetch(`${base}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {},
    body });
}

async function credentials(page) {
  return until(() => page.evaluate(() => {
    const value = localStorage.getItem('deschart-b4-auth');
    return value ? JSON.parse(value) : null;
  }), 'No local verified browser session');
}

async function findMail(address, subject) {
  const item = await until(async () => {
    const body = await (await fetch(`${mail}/api/v1/messages`)).json();
    return body.messages?.find(message =>
      message.To?.some(recipient => recipient.Address === address) && subject.test(message.Subject));
  }, `SMTP message was not received for ${subject}`);
  const message = await (await fetch(`${mail}/api/v1/message/${item.ID}`)).json();
  const link = message.HTML?.match(/href="([^"]+\/verify\?[^"]+)"/)?.[1]
    ?? message.Text?.match(/https?:\/\/[^\s]+\/verify\?[^\s\])]+/)?.[0];
  assert(link, 'Missing verification link');
  const url = new URL(link.replaceAll('&amp;', '&'));
  assert.equal(url.origin, auth);
  return url.toString();
}

async function login(page, address, secret, success = true) {
  await page.goto(`${base}/login`);
  await page.locator('input[type=email]').fill(address);
  await page.locator('input[type=password]').fill(secret);
  await page.locator('form button[type=submit]').click();
  if (success) await page.waitForURL(/\/(home|headquarter)$/);
}

async function restRequest(path, access, method = 'GET', body) {
  return fetch(`${rest}${path}`, { method, headers: { Authorization: `Bearer ${access}`,
    'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
}

const ownerContext = await context({ viewport: { width: 1440, height: 1000 } });
const memberContext = await context();
const owner = await ownerContext.newPage();
const member = await memberContext.newPage();
ownerContext.setDefaultTimeout(8500);
memberContext.setDefaultTimeout(8500);
const memberEmail = `member-${randomUUID()}@example.com`;
const memberPwd = `initial-${randomUUID()}`;
const nextPwd = `reset-${randomUUID()}`;
let ownerAuth, memberAuth, job, profilePath;
const pageErrors = [];
owner.on('pageerror', error => pageErrors.push(error.message));
member.on('pageerror', error => pageErrors.push(error.message));

try {
  await step('landing, navigation, anonymous access and health', async () => {
    await owner.goto(base);
    await owner.getByRole('link', { name: 'Masuk', exact: true }).first().click();
    await owner.waitForURL(/\/login$/);
    assert.equal((await api('/healthz')).status, 200);
    assert.equal((await api('/api/b3/status')).status, 401);
    assert.equal((await api('/api/b4/session')).status, 401);
    await owner.goto(`${base}/headquarter`);
    await owner.waitForURL(/\/login/);
  });

  await step('signup and actual SMTP email confirmation', async () => {
    await member.goto(`${base}/signup`);
    await member.getByLabel('Nama Lengkap').fill('Peserta UAT');
    await member.getByLabel('Email', { exact: true }).fill(memberEmail);
    await member.getByLabel('Kata Sandi', { exact: true }).fill(memberPwd);
    await member.getByRole('button', { name: 'Buat Akun', exact: true }).click();
    await member.getByText(/Periksa email untuk mengonfirmasi/).waitFor();
    await login(member, memberEmail, memberPwd, false);
    await member.getByText(/Konfirmasi alamat email sebelum masuk/).waitFor();
    await member.goto(await findMail(memberEmail, /confirm/i));
    await member.waitForURL(/\/home$/);
    memberAuth = await credentials(member);
    assert(memberAuth.user.email_confirmed_at);
  });

  await step('Supabase password reset using the original PKCE browser', async () => {
    await memberContext.clearCookies();
    await member.evaluate(() => localStorage.removeItem('deschart-b4-auth'));
    await member.goto(`${base}/forgot-password`);
    await member.locator('input[type=email]').fill(memberEmail);
    await member.getByRole('button', { name: 'Kirim Tautan Reset' }).click();
    await member.getByText(/tautan reset akan dikirim/i).waitFor();
    await member.goto(await findMail(memberEmail, /reset/i));
    await member.getByLabel('Kata Sandi Baru', { exact: true }).fill(nextPwd);
    await member.getByLabel('Ulangi Kata Sandi Baru').fill(nextPwd);
    await member.getByRole('button', { name: 'Simpan Kata Sandi' }).click();
    await member.waitForURL(/\/account$/);
    await member.evaluate(() => localStorage.removeItem('deschart-b4-auth'));
    await login(member, memberEmail, memberPwd, false);
    await member.getByText('Email atau kata sandi tidak cocok.').waitFor();
    await login(member, memberEmail, nextPwd);
    memberAuth = await credentials(member);
  });

  await step('owner role, Free/Trial, ordinary Headquarter denial and empty catalog', async () => {
    await login(owner, email, password);
    ownerAuth = await credentials(owner);
    const owns = await (await api('/api/b4/membership', ownerAuth.access_token)).json();
    assert.equal(owns.state, 'OWNER_ACTIVE');
    assert.equal(owns.is_admin, true);
    assert.equal((await api('/api/b3/status', memberAuth.access_token)).status, 403);
    await member.goto(`${base}/membership`);
    await member.getByRole('button', { name: 'Mulai Trial 72 Jam' }).click();
    await member.getByText('Free Trial 72 Jam Aktif', { exact: true }).waitFor();
    const trial = await (await api('/api/b4/membership', memberAuth.access_token)).json();
    assert.equal(Date.parse(trial.trial_ends_at) - Date.parse(trial.trial_started_at), 72 * 3600 * 1000);
    assert.equal((await api('/api/b4/trial', memberAuth.access_token, 'POST')).status, 204);
    const unchanged = await (await api('/api/b4/membership', memberAuth.access_token)).json();
    assert.equal(unchanged.trial_ends_at, trial.trial_ends_at);
    assert.equal((await restRequest('/rpc/b4_rsi_history', memberAuth.access_token, 'POST', {})).status, 403);
    await member.goto(`${base}/headquarter`);
    assert.equal(await member.getByRole('heading', { name: 'Developer Headquarter' }).count(), 0);
    await owner.goto(`${base}/membership/checkout`);
    await owner.getByText('Pilih paket aktif dari halaman Keanggotaan.').waitFor();
    assert.equal((await api('/api/b7/admin/overview', memberAuth.access_token)).status, 403);
  });

  await step('home search and observable empty/loading/rate limit/retry states', async () => {
    await owner.goto(`${base}/home`);
    await owner.getByRole('searchbox', { name: 'Cari kode saham' }).or(owner.getByLabel('Cari kode saham')).fill('uAtA.JK');
    await owner.getByText('UATA', { exact: true }).first().waitFor();
    await ownerContext.route('**/api/b3/status', async route => {
      await new Promise(resolve => setTimeout(resolve, 400));
      await route.fulfill({ status: 429, headers: { 'Retry-After': '60' },
        json: { detail: 'Penyedia sedang membatasi permintaan. Coba lagi nanti.' } });
    }, { times: 1 });
    await owner.goto(`${base}/screener?tab=stochastic`);
    await owner.getByText('Memuat hasil pemindaian…', { exact: true }).waitFor();
    await owner.getByRole('alert').getByText(/membatasi permintaan/).waitFor();
    await owner.getByRole('button', { name: 'Muat ulang' }).click();
    await owner.getByText('Belum ada hasil pemindaian yang dapat ditampilkan.').waitFor();
  });

  await step('Manual Scan, partial outcome, Auto EOD off and per-symbol provenance', async () => {
    await owner.goto(`${base}/screener?tab=manual`);
    await owner.getByText('Auto EOD nonaktif.').waitFor();
    assert.equal((await api('/api/b3/eod/trigger', ownerAuth.access_token, 'POST')).status, 404);
    const started = performance.now();
    await owner.getByRole('button', { name: 'Pindai sekarang' }).click();
    await owner.getByText(/Berhasil 3 · Gagal 0 · Dilewati 1 · Data belum tersedia 1/).waitFor();
    job = await (await api('/api/b3/scans/latest', ownerAuth.access_token)).json();
    assert.equal(job.session, '2026-11-26');
    assert.equal(job.status, 'partial');
    assert.equal(job.rsi_period, 10);
    assert.equal(job.processed, 5);
    assert(await owner.getByRole('button', { name: 'Ulangi bagian yang belum selesai' }).isDisabled());
    const result = await (await api('/api/b3/screener', ownerAuth.access_token)).json();
    const row = ticker => result.rows.find(item => item.ticker === ticker);
    assert.equal(result.mode, 'fixture');
    assert.equal(row('UATA').stochastic.confirmed[0].title, 'Golden Cross');
    assert.equal(row('UATB').stochastic.early_watch[0].title, 'Early Watch');
    assert.equal(row('UATC').stochastic.risk_warnings[0].title, 'Death Cross');
    assert.equal(row('UATA').provenance.session, job.session);
    assert.equal(row('UATA').provenance.revision, job.universe_revision);
    assert.equal(row('UATA').provenance.published_at, '2026-11-26T17:00:00+07:00');
    profilePath = `/stocks/UATA?analisis=${row('UATA').analysis_id}`;
    console.log(JSON.stringify({ session: job.session, counts: job.counts, rsiPeriod: job.rsi_period,
      sourceAt: row('UATA').provenance.published_at, observedBrowserMs: Math.round(performance.now() - started) }));
    await owner.getByRole('link', { name: 'Buka hasil pemindaian' }).click();
    await owner.getByText(/Golden Cross ·/).first().waitFor();
    await owner.goto(`${base}/screener?tab=rsi&pemindaian=${job.id}`);
    await owner.getByText(/Arsip pemindaian.*RSI 10/).waitFor();
  });

  await step('published EOD Screener pages, global ticker search and revision pinning with fixture responses', async () => {
    const market = await (await api('/api/b3/status', ownerAuth.access_token)).json();
    const saved = await (await api('/api/b3/screener', ownerAuth.access_token)).json();
    const sample = saved.rows.find(row => row.stochastic?.confirmed?.length);
    const publication = {
      release: '1'.repeat(64), session: job.session, published_at: job.published_at, freshness: 'current',
      validated: 51, suspended: 0, unavailable: 0, missing_turnover: 0, short_history: 0,
    };
    const source = 'Sumber fixture untuk uji paginasi';
    const statusPattern = '**/api/b3/status';
    const screenerPattern = '**/api/b3/screener?*';
    const queries = [];
    let changed = false;
    await ownerContext.route(statusPattern, route => route.fulfill({
      json: { ...market, source, mode: 'licensed', fixture_tickers: [], eod_snapshot: publication },
    }));
    await ownerContext.route(screenerPattern, route => {
      const query = new URL(route.request().url()).searchParams;
      const offset = Number(query.get('offset'));
      const ticker = query.get('ticker');
      queries.push({ offset, ticker, release: query.get('release') });
      if (changed && offset) {
        return route.fulfill({ status: 409, json: { detail: 'Data EOD telah diperbarui.' } });
      }
      return route.fulfill({ json: {
        source, mode: 'licensed', current: true, eod_snapshot: publication, job: null,
        rows: [{ ...sample, ticker: ticker || (offset ? 'A051' : 'A001'), analysis_id: null }],
        pagination: { offset, next_offset: ticker || offset ? null : 50 },
      } });
    });
    try {
      await owner.goto(`${base}/screener?tab=stochastic`);
      await owner.getByText('Halaman 1', { exact: true }).waitFor();
      await owner.getByRole('button', { name: 'Berikutnya' }).click();
      await owner.getByText('Halaman 2', { exact: true }).waitFor();
      assert.deepEqual(queries.at(-1), { offset: 50, ticker: '', release: publication.release });
      await owner.getByLabel('Cari kode saham').fill('a051.jk');
      await until(() => queries.at(-1)?.ticker === 'A051', 'Server ticker search did not run');
      assert.deepEqual(queries.at(-1), { offset: 0, ticker: 'A051', release: null });
      await owner.getByLabel('Cari kode saham').fill('');
      await owner.getByText('Halaman 1', { exact: true }).waitFor();
      changed = true;
      await owner.getByRole('button', { name: 'Berikutnya' }).click();
      await owner.getByRole('alert').getByText('Data EOD telah diperbarui.').waitFor();
      await owner.getByRole('button', { name: 'Muat ulang' }).click();
      await owner.getByText('Halaman 1', { exact: true }).waitFor();
      assert.deepEqual(queries.at(-1), { offset: 0, ticker: '', release: null });
    } finally {
      await ownerContext.unroute(statusPattern);
      await ownerContext.unroute(screenerPattern);
    }
  });

  await step('KLineChart, Planner, Watchlist, notes and drawings survive reload', async () => {
    await owner.goto(base + profilePath);
    await owner.getByText('Riwayat pemindaian').waitFor();
    await owner.locator('canvas').first().waitFor();
    await owner.getByRole('button', { name: 'Tambah ke Watchlist' }).click();
    await owner.getByRole('button', { name: 'Tersimpan di Watchlist' }).waitFor();
    await owner.getByRole('button', { name: 'Trade Planner' }).click();
    await owner.getByRole('button', { name: /Buy on Weakness|BOW/i }).first().waitFor();
    await owner.getByRole('button', { name: /Buy on Breakout|BOB/i }).first().waitFor();
    await owner.getByRole('button', { name: /Catatan|Notes/i }).click();
    await owner.getByLabel('Catatan analisis untuk UATA').fill('Catatan pribadi B6');
    await owner.getByRole('button', { name: 'Simpan Catatan' }).click();
    await owner.getByText('Catatan tersimpan di akun.').waitFor();
    await owner.getByRole('button', { name: 'Chart', exact: true }).click();
    await owner.getByRole('button', { name: 'Garis Horizontal' }).click();
    const box = await owner.locator('canvas').first().boundingBox();
    assert(box?.width > 100 && box.height > 100);
    await owner.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45);
    await owner.getByText(/Gambar baru dibuat/).waitFor();
    await owner.getByRole('button', { name: 'Simpan Gambar' }).click();
    await owner.getByText('Gambar tersimpan di akun.', { exact: true }).waitFor();
    await owner.getByRole('button', { name: 'Simpan Foto Grafik' }).click();
    await owner.getByText('Foto grafik tersimpan di Catatan.', { exact: true }).waitFor();
    await owner.reload();
    await owner.getByText('1 gambar tersimpan di akun').waitFor();
    await owner.getByRole('button', { name: /Catatan|Notes/i }).click();
    await owner.getByRole('img', { name: 'Foto grafik tersimpan untuk UATA' }).waitFor();
    await until(() => owner.getByRole('img', { name: 'Foto grafik tersimpan untuk UATA' }).evaluate(img => img.complete && img.naturalWidth > 0),
      'PNG received from storage is not readable');
    await until(async () => await owner.getByLabel('Catatan analisis untuk UATA').inputValue() === 'Catatan pribadi B6',
      'Saved note did not reappear');
    await owner.goto(`${base}/watchlist`);
    await owner.getByText('UATA', { exact: true }).first().waitFor();
  });

  await step('cross-account data isolation, archived analysis and RSI revision', async () => {
    assert.equal((await api(`/api/b3/scans/${job.id}`, memberAuth.access_token)).status, 404);
    assert.equal((await api(`/api/b3/screener?job_id=${job.id}`, memberAuth.access_token)).status, 404);
    const archive = profilePath.split('=')[1];
    assert.equal((await api(`/api/b3/stocks/UATA?analysis_id=${archive}`, memberAuth.access_token)).status, 404);
    const cross = await restRequest(`/b4_research?user_id=eq.${ownerAuth.user.id}`, memberAuth.access_token);
    assert.equal(cross.status, 200);
    assert.deepEqual(await cross.json(), []);
    const images = await restRequest(`/b7_chart_images?user_id=eq.${ownerAuth.user.id}`, memberAuth.access_token);
    assert.equal(images.status, 200);
    assert.deepEqual(await images.json(), []);
    await owner.goto(`${base}/headquarter`);
    await owner.getByRole('heading', { name: 'Developer Headquarter' }).waitFor();
    await owner.getByRole('button', { name: 'Pengaturan RSI', exact: true }).click();
    await owner.getByLabel('Periode RSI', { exact: true }).fill('14');
    await owner.getByRole('button', { name: 'Simpan Periode' }).click();
    await owner.getByText(/Periode RSI 14 tersimpan/).waitFor();
    const archived = await (await api(`/api/b3/stocks/UATA?analysis_id=${archive}`, ownerAuth.access_token)).json();
    const current = await (await api('/api/b3/stocks/UATA', ownerAuth.access_token)).json();
    assert.equal(archived.rsi_period, 10);
    assert.equal(current.rsi_period, 14);
    assert.notEqual(archived.settings.rsi_owner_revision, current.settings.rsi_owner_revision);
    await owner.goto(`${base}/corporate-actions`);
    await owner.getByText(/Agenda resmi emiten belum tersedia|Agenda Corporate Actions belum tersedia/i).first().waitFor();
  });

  await step('Headquarter tabs, persistent pricing and administrative audit', async () => {
    await owner.goto(`${base}/headquarter`);
    const nav = owner.getByRole('navigation', { name: 'Navigasi Headquarter' });
    await nav.getByRole('button', { name: 'Harga VIP', exact: true }).click();
    await owner.getByRole('button', { name: 'Tambah paket VIP' }).click();
    await owner.getByLabel('Nama paket').fill('VIP UAT Browser');
    await owner.getByLabel('Harga dalam IDR').fill('55000');
    await owner.getByLabel('Tersedia untuk dibeli').check();
    await owner.getByRole('button', { name: 'Simpan paket' }).click();
    await owner.getByText('Paket VIP tersimpan.').waitFor();
    await owner.reload();
    await nav.getByRole('button', { name: 'Harga VIP', exact: true }).click();
    await owner.getByText('VIP UAT Browser', { exact: true }).waitFor();
    await nav.getByRole('button', { name: 'Voucher Diskon', exact: true }).click();
    await owner.getByRole('button', { name: 'Tambah voucher' }).click();
    await owner.getByLabel('Kode voucher', { exact: true }).fill('BROWSER20');
    await owner.getByLabel('Diskon (%)', { exact: true }).fill('20');
    await owner.getByLabel('Kedaluwarsa (WIB)').fill('2027-12-30T12:00');
    await owner.getByLabel('Voucher aktif').check();
    await owner.getByRole('button', { name: 'Simpan voucher' }).click();
    await owner.getByText('Voucher tersimpan.').waitFor();
    for (const [tab, heading] of [
      ['Pengguna & Keanggotaan', 'Pengguna & Keanggotaan'], ['Voucher VIP Gratis', 'Voucher VIP Gratis'],
      ['Pembayaran', 'Catatan Pembayaran'], ['Log Audit', 'Log Audit'], ['Scan & Data', 'Sumber data dan Manual Scan'],
    ]) {
      await nav.getByRole('button', { name: tab, exact: true }).click();
      await owner.getByRole('heading', { name: heading, exact: true }).waitFor();
      if (tab === 'Log Audit') {
        await owner.getByText(/voucher.save/).waitFor();
        await owner.getByText(/rsi.revised/).waitFor();
      }
      if (tab === 'Scan & Data') await owner.getByText(/Auto EOD nonaktif/).waitFor();
    }
  });

  await step('mobile menu, results, chart, and page widths', async () => {
    const mobileContext = await context(devices['Pixel 7']);
    const mobile = await mobileContext.newPage();
    mobile.on('pageerror', error => pageErrors.push(error.message));
    try {
      await login(mobile, email, password);
      await mobile.getByRole('button', { name: 'Buka menu navigasi' }).click();
      await mobile.getByRole('navigation', { name: 'Navigasi seluler' }).waitFor();
      await mobile.goto(`${base}/screener?tab=stochastic&pemindaian=${job.id}`);
      await mobile.getByText(/Golden Cross ·/).last().waitFor();
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      await mobile.goto(base + profilePath);
      await mobile.locator('canvas').first().waitFor();
      await mobile.goto(`${base}/headquarter`);
      await mobile.getByRole('navigation', { name: 'Navigasi Headquarter' }).getByRole('button', { name: 'Harga VIP' }).click();
      await mobile.getByText('VIP UAT Browser', { exact: true }).waitFor();
      await mobile.goto(`${base}/membership`);
      await mobile.getByText('VIP UAT Browser', { exact: true }).waitFor();
      assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
    } finally {
      await mobileContext.close();
    }
  });

  if (process.env.DESCHART_IDX_DATABASE) {
    await step('real historical market scan, pagination and stock chart (private ODbL archive)', async () => {
      assert.equal((await api('/api/idx/scans', undefined, 'POST')).status, 401);
      assert.equal((await api('/api/idx/scans', memberAuth.access_token, 'POST')).status, 403);
      await owner.goto(`${base}/screener?tab=market`);
      await owner.getByRole('button', { name: 'Pindai seluruh pasar' }).click();
      await owner.getByText('921 / 921 ticker dipindai', { exact: false }).waitFor({ timeout: 60000 });
      const id = new URL(owner.url()).searchParams.get('scan');
      for (const suffix of ['/coverage.csv', '/stocks/BBCA']) {
        assert.equal((await api(`/api/idx/scans/${id}${suffix}`)).status, 401);
        assert.equal((await api(`/api/idx/scans/${id}${suffix}`, memberAuth.access_token)).status, 403);
      }
      const coverage = await (await api(`/api/idx/scans/${id}/coverage.csv`, ownerAuth.access_token)).text();
      assert.equal(coverage.trim().split(/\r?\n/).length, 922);
      const download = owner.waitForEvent('download');
      await owner.getByRole('button', { name: 'Unduh cakupan CSV' }).click();
      assert.equal((await download).suggestedFilename(), `idx-coverage-${id}.csv`);
      const unique = new Set();
      for (let offset = 0; offset < 921; offset += 50) {
        const { rows, total } = await (await api(`/api/idx/scans/${id}?offset=${offset}`, ownerAuth.access_token)).json();
        assert.equal(total, 921);
        rows.forEach(row => { assert.notEqual(row.freshness, 'current'); unique.add(row.ticker); });
      }
      assert.equal(unique.size, 921);
      await owner.getByRole('button', { name: 'Berikutnya' }).click();
      await owner.getByText('51–100 dari 921').waitFor();
      await owner.route(url => url.pathname === `/api/idx/scans/${id}`, route => route.abort(), { times: 1 });
      await owner.getByLabel('Urutkan hasil').selectOption('latest');
      await owner.getByRole('button', { name: 'Muat ulang hasil' }).click();
      await owner.getByText('1–50 dari 921').waitFor();
      const first = owner.locator('tbody tr').first();
      await first.getByText('2026-05-29', { exact: true }).waitFor();
      await owner.getByLabel('Status data').selectOption('unavailable');
      await owner.getByText('1–50 dari 151').waitFor();
      await owner.getByLabel('Status data').selectOption('all');
      await owner.getByLabel('Cari ticker pasar').fill('BBCA');
      await owner.getByRole('link', { name: 'BBCA', exact: true }).click();
      await owner.getByRole('heading', { name: 'Profil teknikal BBCA' }).waitFor();
      await owner.getByText('92 candle', { exact: false }).waitFor();
      await owner.locator('[aria-label="Grafik harga interaktif BBCA"] canvas').first().waitFor();
      await owner.reload();
      await owner.getByText('92 candle', { exact: false }).waitFor();
      const desktopSize = owner.viewportSize();
      await owner.setViewportSize({ width: 393, height: 851 });
      try {
        for (const ticker of ['BBCA', 'BBRI', 'BMRI', 'TLKM', 'ASII']) {
          await owner.goto(`${base}/stocks/${ticker}?idx_scan=${id}`);
          await owner.locator(`[aria-label="Grafik harga interaktif ${ticker}"] canvas`).first().waitFor();
          assert(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
        }
      } finally {
        await owner.setViewportSize(desktopSize);
      }
    });
  }

  await step('trial expiry, expired bearer, and logout', async () => {
    execFileSync(process.env.UAT_PYTHON || 'backend/.venv/bin/python', ['-c', `
import os, sys, psycopg
with psycopg.connect(os.environ["DESCHART_B6_TEST_ADMIN_DSN"]) as conn:
    conn.execute("""update public.b4_memberships
        set trial_started_at=now()-interval '73 hours', trial_ends_at=now()-interval '1 hour'
        where user_id=%s""", (sys.argv[1],))
`, memberAuth.user.id]);
    assert.equal((await api('/api/b3/status', memberAuth.access_token)).status, 403);
    assert.equal((await (await api('/api/b4/membership', memberAuth.access_token)).json()).state, 'TRIAL_EXPIRED');
    const expired = jwt({ sub: memberAuth.user.id, aud: 'authenticated', role: 'authenticated', exp: 1 });
    assert.equal((await api('/api/b4/session', expired)).status, 401);
    await owner.goto(`${base}/account`);
    await owner.getByRole('button', { name: 'Account', exact: true }).click();
    await owner.getByRole('menuitem', { name: 'Logout', exact: true }).click();
    await until(() => owner.evaluate(() => !localStorage.getItem('deschart-b4-auth')), 'Session survived logout');
    const refresh = await fetch(`${auth}/token?grant_type=refresh_token`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: ownerAuth.refresh_token }) });
    assert(!refresh.ok, 'Refresh token survived logout');
    await owner.goto(`${base}/home`);
    await owner.waitForURL(/\/login/);
    assert.deepEqual(pageErrors, []);
  });
  await step('checkout with mocked Midtrans, verified VIP and payment history', async () => {
    await member.goto(`${base}/membership`);
    await member.getByRole('link', { name: 'Pilih paket' }).click();
    await member.getByLabel('Voucher diskon', { exact: true }).fill('BROWSER20');
    await member.getByRole('button', { name: 'Terapkan voucher' }).click();
    await member.getByText('Voucher BROWSER20 diterapkan.').waitFor();
    await member.getByRole('button', { name: 'Buat pesanan Sandbox' }).click();
    await member.getByRole('link', { name: 'Buka Midtrans Sandbox' }).waitFor();
    assert.match(await member.getByRole('link', { name: 'Buka Midtrans Sandbox' }).getAttribute('href'), /local-uat$/);
    const order = new URL(member.url()).searchParams.get('order');
    const data = await (await api(`/api/b7/orders/${order}`, memberAuth.access_token)).json();
    assert.equal(data.gross, 44000);
    assert.equal(data.status, 'pending');
    const merchant = 'dc-' + order.replaceAll('-', '');
    const gross = '44000.00';
    const signature = createHash('sha512').update(merchant + '200' + gross + process.env.DESCHART_B7_MIDTRANS_SERVER_KEY).digest('hex');
    const started = performance.now();
    const response = await fetch(`${base}/api/b7/payments/midtrans/notification`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: merchant, status_code: '200', gross_amount: gross, signature_key: signature }),
    });
    assert.equal(response.status, 204);
    console.log(JSON.stringify({ mockWebhookMs: Math.round(performance.now() - started) }));
    await member.getByRole('button', { name: 'Periksa status pembayaran' }).click();
    await member.getByText('Lunas · Midtrans Sandbox').waitFor();
    await member.goto(`${base}/membership`);
    await member.getByText('VIP Aktif', { exact: true }).waitFor();
    await member.getByRole('link', { name: 'Lihat transaksi' }).waitFor();
    assert.deepEqual(pageErrors, []);
  });
} finally {
  await browser.close();
}
