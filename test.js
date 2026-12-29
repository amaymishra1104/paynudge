// Comprehensive PayNudge test suite — zero dependencies, preserves all prior checks.
const { spawn } = require('child_process');
const assert = require('assert');
const fs = require('fs');
const http = require('http');

const {
  todayInTz,
  addDays,
  reminderStage,
  resolveReminder,
  statusKey,
  computeMetrics
} = require('./lib/domain');
const { createStore } = require('./lib/store');

const startServer = (port, dataFile, extraEnv = {}) => new Promise((ok, no) => {
  const s = spawn('node', ['server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: port,
      DATA_FILE: dataFile,
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
      ...extraEnv
    }
  });
  let stderr = '';
  s.stderr.on('data', d => { stderr += d; });
  s.once('error', no);
  s.once('exit', code => {
    if (code !== null && code !== 0) no(new Error(`Server exited ${code}: ${stderr}`));
  });
  s.stdout.once('data', () => ok(s));
});

const stopServer = s => new Promise(ok => {
  if (!s || s.exitCode !== null) return ok();
  s.once('exit', ok);
  s.kill();
});

const postRawSplit = (port, path, buf, splitAt) => new Promise((ok, no) => {
  const req = http.request({
    hostname: '127.0.0.1',
    port,
    path,
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': buf.length }
  }, res => {
    let d = '';
    res.on('data', c => d += c);
    res.on('end', () => ok({ status: res.statusCode, body: d }));
  });
  req.on('error', no);
  req.write(buf.subarray(0, splitAt));
  setTimeout(() => { req.write(buf.subarray(splitAt)); req.end(); }, 20);
});

async function runUnitTests() {
  const today = todayInTz('Asia/Kolkata');

  // 5-stage reminder engine aligned strictly with actual due date
  const baseInv = {
    id: 'test1',
    number: 'PN-0001',
    client: 'Unit Co',
    work: 'Audit',
    amount: 10000,
    upi_id: 'unit@upi',
    friendly: 'Friendly overdue reminder',
    firm: 'Firm overdue reminder',
    final: 'Final overdue reminder'
  };

  assert.equal(reminderStage({ ...baseInv, due_date: addDays(today, 5) }, 'Asia/Kolkata'), 'upcoming');
  assert.equal(reminderStage({ ...baseInv, due_date: today }, 'Asia/Kolkata'), 'due_today');
  assert.equal(reminderStage({ ...baseInv, due_date: addDays(today, -1) }, 'Asia/Kolkata'), 'first_overdue');
  assert.equal(reminderStage({ ...baseInv, due_date: addDays(today, -7) }, 'Asia/Kolkata'), 'first_overdue');
  assert.equal(reminderStage({ ...baseInv, due_date: addDays(today, -8) }, 'Asia/Kolkata'), 'firm');
  assert.equal(reminderStage({ ...baseInv, due_date: addDays(today, -14) }, 'Asia/Kolkata'), 'firm');
  assert.equal(reminderStage({ ...baseInv, due_date: addDays(today, -15) }, 'Asia/Kolkata'), 'final');

  // Contradiction protection: future invoice NEVER shows overdue wording
  const futureRem = resolveReminder({
    ...baseInv,
    due_date: addDays(today, 10),
    upcoming: 'This invoice is already overdue — pay now!'
  }, 'Asia/Kolkata');
  assert.equal(futureRem.stageKey, 'upcoming');
  assert(futureRem.warning, 'expected contradiction warning');
  assert(!/overdue/i.test(futureRem.message), 'future message must not say overdue');

  // Neutral default for future due date
  const cleanFuture = resolveReminder({ ...baseInv, due_date: addDays(today, 10) }, 'Asia/Kolkata');
  assert(!/overdue/i.test(cleanFuture.message));
  assert(cleanFuture.message.includes('due on'));

  // Active promise overrides reminder text
  const promised = resolveReminder({
    ...baseInv,
    due_date: addDays(today, -20),
    promise: addDays(today, 3)
  }, 'Asia/Kolkata');
  assert.equal(promised.hasActivePromise, true);
  assert(/confirming you will pay/i.test(promised.message));

  // Status keys & metrics exclude drafts
  const metrics = computeMetrics([
    { ...baseInv, due_date: addDays(today, -5), amount: 1000 },
    { ...baseInv, due_date: addDays(today, -2), amount: 2000, paid: true },
    { ...baseInv, due_date: addDays(today, 5), amount: 9000, draft: true }
  ], 'Asia/Kolkata');
  assert.equal(metrics.totalOutstanding, 1000);
  assert.equal(metrics.totalCollected, 2000);
  assert.equal(metrics.draftCount, 1);
  assert.equal(metrics.collectionRate, 67);
  assert.equal(statusKey({ ...baseInv, due_date: addDays(today, 5), draft: true }), 'draft');

  // Store production guard
  assert.throws(() => createStore({ NODE_ENV: 'production' }), /UPSTASH_REDIS_REST_URL/);
  assert.throws(() => createStore({ UPSTASH_REDIS_REST_URL: 'https://x.upstash.io' }), /both|together/i);

  // Store rollback when mutate callback throws
  const tmpFile = 'test-rollback.json';
  const st = createStore({ DATA_FILE: tmpFile });
  await st.load();
  await st.mutate(db => { db.spaces.ok = { createdAt: today }; });
  await assert.rejects(() => st.mutate(db => {
    db.spaces.bad = { createdAt: today };
    throw new Error('boom');
  }), /boom/);
  assert(!st.db.spaces.bad, 'rollback must restore in-memory db');
  fs.rmSync(tmpFile, { force: true });
}

(async () => {
  await runUnitTests();

  const dataFile = 'test.json';
  fs.rmSync(dataFile, { force: true });

  const envMain = {
    BASE_URL: 'https://paynudge.example///',
    CORS_ORIGINS: 'https://allowed.example'
  };

  let s = await startServer(3999, dataFile, envMain);
  const B = 'http://localhost:3999';
  let key, inv, key2;

  try {
    // Health check
    const hz = await fetch(B + '/healthz');
    assert.equal(hz.status, 200);
    const hzJson = await hz.json();
    assert.equal(hzJson.ok, true);
    assert.equal(hzJson.storage, 'file');

    // Landing page & security headers
    const home = await fetch(B + '/');
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert((home.headers.get('content-security-policy') || '').includes("nonce-"));
    const homeHtml = await home.text();
    assert(homeHtml.includes('Claude creates the invoice'));

    // Create two workspaces for isolation checks
    key = (await fetch(B + '/new', { method: 'POST', redirect: 'manual' })).headers.get('location').split('/')[2];
    key2 = (await fetch(B + '/new', { method: 'POST', redirect: 'manual' })).headers.get('location').split('/')[2];
    assert(key && key2 && key !== key2);

    // Dashboard honestly says not yet connected before any MCP request
    const dashBefore = await (await fetch(`${B}/d/${key}`)).text();
    assert(dashBefore.includes('No MCP requests received yet'));

    // CORS preflight on MCP
    const optAllowed = await fetch(`${B}/mcp/${key}`, {
      method: 'OPTIONS',
      headers: { origin: 'https://allowed.example' }
    });
    assert.equal(optAllowed.status, 204);
    assert.equal(optAllowed.headers.get('access-control-allow-origin'), 'https://allowed.example');

    const optDenied = await fetch(`${B}/mcp/${key}`, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example' }
    });
    assert.equal(optDenied.headers.get('access-control-allow-origin'), null);

    // GET on MCP returns 405
    assert.equal((await fetch(`${B}/mcp/${key}`)).status, 405);

    const rpc = async body => ({
      res: await fetch(`${B}/mcp/${key}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body)
      })
    });
    const call = async (name, args) =>
      (await (await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).res.json()).result;
    const post = (u, body, headers = {}) =>
      fetch(u, { method: 'POST', body: body && new URLSearchParams(body), redirect: 'manual', headers });

    // MCP initialize, notification, ping, tools/list
    const init = await (await rpc({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', clientInfo: { name: 'ClaudeTest' } }
    })).res.json();
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert(init.result.instructions.includes(`https://paynudge.example/d/${key}`));

    const notif = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(notif.res.status, 202);

    const ping = await (await rpc({ jsonrpc: '2.0', id: 99, method: 'ping' })).res.json();
    assert.deepEqual(ping.result, {});

    const toolList = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).res.json();
    assert.deepEqual(toolList.result.tools.map(t => t.name), ['create_invoice', 'list_invoices', 'update_invoice']);

    // Unknown method returns -32601
    const unk = await (await rpc({ jsonrpc: '2.0', id: 3, method: 'unknown/method' })).res.json();
    assert.equal(unk.error.code, -32601);

    // Invalid JSON returns 400 / -32700
    const badJson = await rpc('{broken');
    assert.equal(badJson.res.status, 400);
    assert.equal((await badJson.res.json()).error.code, -32700);

    // Malformed tools/call returns JSON-RPC error (-32602), not 500
    for (const bad of [
      { jsonrpc: '2.0', id: 10, method: 'tools/call' },
      { jsonrpc: '2.0', id: 11, method: 'tools/call', params: {} },
      { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 42 } },
      { jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'list_invoices', arguments: 'bad' } },
      { jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'list_invoices', arguments: [] } }
    ]) {
      const { res } = await rpc(bad);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).error?.code, -32602);
    }

    // 1. Create invoice via MCP, BASE_URL trailing slash stripped
    inv = JSON.parse((await call('create_invoice', {
      client: '<Acme>',
      work: 'Logo',
      amount: 15000,
      due_date: '2026-01-01',
      upi_id: 'a@upi',
      friendly: 'f1',
      firm: 'f2',
      final: 'f3',
      idempotency_key: 'idem-001'
    })).content[0].text);
    assert.equal(inv.client_link, `https://paynudge.example/i/${inv.id}`);
    assert.equal(inv.number, 'PN-0001');

    // Duplicate prevention (idempotency_key & fingerprint)
    const dup1 = JSON.parse((await call('create_invoice', {
      client: '<Acme>', work: 'Logo', amount: 15000, due_date: '2026-01-01',
      upi_id: 'a@upi', friendly: 'f1', firm: 'f2', final: 'f3', idempotency_key: 'idem-001'
    })).content[0].text);
    assert.equal(dup1.id, inv.id);
    assert.equal(dup1.duplicate_prevented, true);

    const dup2 = JSON.parse((await call('create_invoice', {
      client: '<Acme>', work: 'Logo', amount: 15000, due_date: '2026-01-01',
      upi_id: 'a@upi', friendly: 'f1', firm: 'f2', final: 'f3'
    })).content[0].text);
    assert.equal(dup2.id, inv.id);
    assert.equal(dup2.duplicate_prevented, true);

    // Dashboard shows clean MCP URL, real telemetry, escaped client name
    const dashAfter = await (await fetch(`${B}/d/${key}`)).text();
    assert(dashAfter.includes(`https://paynudge.example/mcp/${key}`) && !dashAfter.includes('//mcp/'));
    assert(dashAfter.includes('MCP active'));
    assert(dashAfter.includes('ClaudeTest'));
    assert(!dashAfter.includes('<Acme>'));

    // Client portal: HEAD doesn't increment views; GET does; secret key NOT exposed
    const localLink = `${B}/i/${inv.id}`;
    assert.equal((await fetch(localLink, { method: 'HEAD' })).status, 200);
    const html = await (await fetch(localLink)).text();
    assert(html.includes('f3') && !html.includes('<Acme>'));
    assert(!html.includes(key), 'client portal must never expose workspace key');

    // Bot UA does not increment views
    await fetch(localLink, { headers: { 'user-agent': 'WhatsApp/2.23' } });
    const listAfterView = JSON.parse((await call('list_invoices', { status: 'overdue' })).content[0].text);
    assert.equal(listAfterView.length, 1);
    assert.equal(listAfterView[0].views, 1);

    // Validation checks
    assert((await call('update_invoice', { id: inv.id, amount: -1 })).isError);
    assert((await call('update_invoice', { id: inv.id, upi_id: 'bad' })).isError);
    await post(localLink + '/promise', { date: '2999-99-99' });
    assert(!(await (await fetch(localLink + '?preview')).text()).includes('2999-99'));

    // 2. UTF-8 multi-byte character split across chunks in readBody
    const utf8Payload = Buffer.from(JSON.stringify({
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: { name: 'update_invoice', arguments: { id: inv.id, work: 'Design ₹500 ✅' } }
    }), 'utf8');
    const rupeeByte = utf8Payload.indexOf(Buffer.from('₹', 'utf8'));
    const splitRes = await postRawSplit(3999, `/mcp/${key}`, utf8Payload, rupeeByte + 1);
    assert.equal(splitRes.status, 200);
    assert.equal(JSON.parse(JSON.parse(splitRes.body).result.content[0].text).work, 'Design ₹500 ✅');

    // 3. Infinite amounts rejected (both MCP and form)
    assert((await call('update_invoice', { id: inv.id, amount: 'Infinity' })).isError);
    assert.equal((await post(`${B}/d/${key}/${inv.id}/edit`, { amount: 'Infinity' })).status, 400);
    assert((await (await rpc(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"update_invoice","arguments":{"id":"${inv.id}","amount":1e309}}}`)).res.json()).result.isError);

    // 4. Non-digit phone rejected; phone can be set and cleared
    assert((await call('update_invoice', { id: inv.id, phone: 'abc' })).isError);
    assert.equal((await post(`${B}/d/${key}/${inv.id}/edit`, { phone: 'abc' })).status, 400);
    await post(`${B}/d/${key}/${inv.id}/edit`, { phone: '9876543210' });
    assert((await (await fetch(`${B}/d/${key}/invoices/${inv.id}`)).text()).includes('919876543210'));
    await post(`${B}/d/${key}/${inv.id}/edit`, { phone: '' });
    assert(!(await (await fetch(`${B}/d/${key}/invoices/${inv.id}`)).text()).includes('919876543210'));
    assert((await call('update_invoice', { id: inv.id, phone: '9876543210' })).content[0].text.includes('919876543210'));
    assert(!JSON.parse((await call('update_invoice', { id: inv.id, phone: '' })).content[0].text).phone);

    // Future due date invoice never shows overdue message on portal
    const futureDate = addDays(todayInTz('Asia/Kolkata'), 15);
    const futInv = JSON.parse((await call('create_invoice', {
      client: 'Future Client',
      work: 'Retainer',
      amount: 20000,
      due_date: futureDate,
      upi_id: 'a@upi',
      friendly: 'This is overdue!',
      firm: 'Very overdue!',
      final: 'Final notice!'
    })).content[0].text);
    const futHtml = await (await fetch(`${B}/i/${futInv.id}?preview`)).text();
    assert(futHtml.includes('Upcoming payment reminder'));
    assert(!futHtml.includes('This is overdue!'));

    // Cross-workspace isolation
    assert.equal((await fetch(`${B}/d/${key2}/invoices/${inv.id}`)).status, 404);
    assert((await (await fetch(`${B}/mcp/${key2}`, {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'update_invoice', arguments: { id: inv.id, paid: true } } })
    })).json()).result.isError);

    // CSRF cross-origin POST blocked
    const csrfRes = await post(`${B}/d/${key}/${inv.id}/paid`, {}, { origin: 'https://evil.example' });
    assert.equal(csrfRes.status, 403);

    // 5. Claim with UTR -> waiting for confirmation, hides pay buttons; duplicate claim prevented; reject restores
    await post(localLink + '/claim', { utr: '435289104218' });
    const dupClaim = await post(localLink + '/claim', { utr: '999999' });
    assert((dupClaim.headers.get('location') || '').includes('already_claimed'));
    assert((await (await fetch(`${B}/d/${key}`)).text()).includes('Client says paid'));
    const claimedHtml = await (await fetch(localLink + '?preview')).text();
    assert(/waiting for confirmation/i.test(claimedHtml));
    assert(claimedHtml.includes('435289104218'));
    assert(!claimedHtml.includes('Pay ₹'));
    assert(!claimedHtml.includes('I have paid'));
    assert(!claimedHtml.includes('Share this date'));

    // Reject claim restores pay buttons
    await post(`${B}/d/${key}/${inv.id}/reject`);
    const rejectedHtml = await (await fetch(localLink + '?preview')).text();
    assert(rejectedHtml.includes('I have paid'));

    // Valid future promise
    const promiseDate = addDays(todayInTz('Asia/Kolkata'), 4);
    await post(localLink + '/promise', { date: promiseDate });
    const promHtml = await (await fetch(localLink + '?preview')).text();
    assert(promHtml.includes('Payment commitment noted'));

    // Export JSON omits workspace secret key
    const expRes = await fetch(`${B}/d/${key}/export`);
    assert.equal(expRes.status, 200);
    const expText = await expRes.text();
    assert(!expText.includes(key));
    assert(JSON.parse(expText).invoices.length === 2);

    // Workspace settings
    await post(`${B}/d/${key}/settings`, { business_name: 'Amay Studio', default_upi: 'amay@okaxis', timezone: 'Asia/Kolkata' });
    assert((await (await fetch(`${B}/d/${key}`)).text()).includes('Amay Studio'));

    // Mark paid via MCP
    assert.equal(JSON.parse((await call('update_invoice', { id: inv.id, paid: true })).content[0].text).status, 'Paid');

    // Draft workflow
    const draftInv = JSON.parse((await call('create_invoice', {
      client: 'Draft Co', work: 'Proposal', amount: 5000, due_date: futureDate,
      upi_id: 'a@upi', friendly: 'f1', firm: 'f2', final: 'f3', draft: true
    })).content[0].text);
    const draftHtml = await (await fetch(`${B}/i/${draftInv.id}`)).text();
    assert(/not ready for payment/i.test(draftHtml));
    await post(`${B}/d/${key}/${draftInv.id}/publish`);
    assert((await (await fetch(`${B}/i/${draftInv.id}?preview`)).text()).includes('I have paid'));

    // Sample data loader adds 7 fictional invoices
    await post(`${B}/d/${key2}/sample`);
    const dash2 = await (await fetch(`${B}/d/${key2}`)).text();
    assert(dash2.includes('Kaveri Design Labs (Sample)'));
    assert(dash2.includes('Deccan Logistics Pvt Ltd (Sample)'));

    // Delete invoice removes it permanently
    await post(`${B}/d/${key}/${draftInv.id}/delete`);
    assert.equal((await fetch(`${B}/i/${draftInv.id}`)).status, 404);

    // Payload too large returns 413
    const huge = 'x'.repeat(110_000);
    const bigRes = await fetch(`${B}/mcp/${key}`, { method: 'POST', body: huge });
    assert.equal(bigRes.status, 413);

    // Rate limit signup (10 allowed, 11th -> 429)
    let hit429 = false;
    for (let i = 0; i < 12; i++) {
      const r = await fetch(B + '/new', { method: 'POST', redirect: 'manual' });
      if (r.status === 429) { hit429 = true; break; }
    }
    assert(hit429, 'expected 429 rate limit on repeated /new requests');

    // Persistence across full server restart
    await stopServer(s);
    s = await startServer(3999, dataFile, envMain);
    const reloadedDash = await (await fetch(`${B}/d/${key}`)).text();
    assert(reloadedDash.includes('Amay Studio'));
    assert(reloadedDash.includes('Future Client'));
    assert(reloadedDash.includes('MCP active'));
    assert.equal((await fetch(`${B}/i/${draftInv.id}`)).status, 404);

    console.log('All tests passed');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await stopServer(s);
    fs.rmSync(dataFile, { force: true });
  }
})();
