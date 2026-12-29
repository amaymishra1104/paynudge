const { spawn } = require('child_process'), assert = require('assert'), fs = require('fs'), http = require('http');

const startServer = (port, dataFile, extraEnv = {}) => new Promise((ok, no) => {
  const s = spawn('node', ['server.js'], { env: { ...process.env, PORT: port, DATA_FILE: dataFile, UPSTASH_REDIS_REST_URL: '', ...extraEnv } });
  s.once('error', no);
  s.stdout.once('data', () => ok(s));
});
const stopServer = s => new Promise(ok => { s.once('exit', ok); s.kill(); });
const postRawSplit = (port, path, buf, splitAt) => new Promise((ok, no) => {
  const req = http.request({ hostname: '127.0.0.1', port, path, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': buf.length } }, res => {
    let d = ''; res.on('data', c => d += c); res.on('end', () => ok({ status: res.statusCode, body: d }));
  });
  req.on('error', no);
  req.write(buf.subarray(0, splitAt));
  setTimeout(() => { req.write(buf.subarray(splitAt)); req.end(); }, 20);
});

(async () => {
  const s = await startServer(3999, 'test.json', { BASE_URL: 'https://paynudge.example///' });
  const B = 'http://localhost:3999';
  try {
    const key = (await fetch(B + '/new', { method: 'POST', redirect: 'manual' })).headers.get('location').split('/')[2];
    const rpc = async body => ({
      res: await fetch(`${B}/mcp/${key}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
    });
    const call = async (name, args) => (await (await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).res.json()).result;
    const post = (u, body) => fetch(u, { method: 'POST', body: body && new URLSearchParams(body), redirect: 'manual' });

    // 1. BASE_URL trailing slash stripped
    const inv = JSON.parse((await call('create_invoice', { client: '<Acme>', work: 'Logo', amount: 15000, due_date: '2026-01-01', upi_id: 'a@upi', friendly: 'f1', firm: 'f2', final: 'f3' })).content[0].text);
    assert.equal(inv.client_link, `https://paynudge.example/i/${inv.id}`);
    const dash0 = await (await fetch(`${B}/d/${key}`)).text();
    assert(dash0.includes(`https://paynudge.example/mcp/${key}`) && !dash0.includes('//mcp/'));
    const localLink = `${B}/i/${inv.id}`;

    // Existing core assertions
    const html = await (await fetch(localLink)).text();
    assert(html.includes('f3') && !html.includes('<Acme>'));
    assert((await call('update_invoice', { id: inv.id, amount: -1 })).isError);
    assert((await call('update_invoice', { id: inv.id, upi_id: 'bad' })).isError);
    await post(localLink + '/promise', { date: '2999-99-99' });
    assert(!(await (await fetch(localLink + '?preview')).text()).includes('2999-99'));

    // 2. UTF-8 multi-byte character split across chunks in readBody
    const utf8Payload = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'update_invoice', arguments: { id: inv.id, work: 'Design ₹500 ✅' } } }), 'utf8');
    const rupeeByte = utf8Payload.indexOf(Buffer.from('₹', 'utf8'));
    assert(rupeeByte > 0);
    const splitRes = await postRawSplit(3999, `/mcp/${key}`, utf8Payload, rupeeByte + 1);
    assert.equal(splitRes.status, 200);
    const updatedWork = JSON.parse(JSON.parse(splitRes.body).result.content[0].text).work;
    assert.equal(updatedWork, 'Design ₹500 ✅');

    // 3. Infinite amounts rejected (both MCP and form)
    assert((await call('update_invoice', { id: inv.id, amount: 'Infinity' })).isError);
    assert.equal((await post(`${B}/d/${key}/${inv.id}/edit`, { amount: 'Infinity' })).status, 400);
    assert((await (await rpc(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"update_invoice","arguments":{"id":"${inv.id}","amount":1e309}}}`)).res.json()).result.isError);

    // 4. Non-digit phone rejected; phone can be set and cleared
    assert((await call('update_invoice', { id: inv.id, phone: 'abc' })).isError);
    assert.equal((await post(`${B}/d/${key}/${inv.id}/edit`, { phone: 'abc' })).status, 400);
    await post(`${B}/d/${key}/${inv.id}/edit`, { phone: '9876543210' });
    assert((await (await fetch(`${B}/d/${key}`)).text()).includes('wa.me/919876543210'));
    await post(`${B}/d/${key}/${inv.id}/edit`, { phone: '' });
    assert(!(await (await fetch(`${B}/d/${key}`)).text()).includes('919876543210'));
    assert((await call('update_invoice', { id: inv.id, phone: '9876543210' })).content[0].text.includes('919876543210'));
    assert(!JSON.parse((await call('update_invoice', { id: inv.id, phone: '' })).content[0].text).phone);

    // 5. After "I have paid", show waiting for confirmation and hide pay buttons
    await fetch(localLink + '/claim', { method: 'POST', redirect: 'manual' });
    assert((await (await fetch(`${B}/d/${key}`)).text()).includes('Client says paid'));
    const claimedHtml = await (await fetch(localLink + '?preview')).text();
    assert(/waiting for confirmation/i.test(claimedHtml));
    assert(!claimedHtml.includes('Pay with UPI app'));
    assert(!claimedHtml.includes('I have paid'));
    assert(!claimedHtml.includes('Share this date'));

    // 6. Malformed tools/call returns JSON-RPC error (-32602), not 500
    for (const bad of [
      { jsonrpc: '2.0', id: 10, method: 'tools/call' },
      { jsonrpc: '2.0', id: 11, method: 'tools/call', params: {} },
      { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 42 } },
      { jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'list_invoices', arguments: 'bad' } },
      { jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'list_invoices', arguments: [] } },
    ]) {
      const { res } = await rpc(bad);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.error?.code, -32602);
    }

    assert.equal(JSON.parse((await call('update_invoice', { id: inv.id, paid: true })).content[0].text).status, 'Paid');
    console.log('All tests passed');
  } catch (e) { console.error(e); process.exitCode = 1; }
  await stopServer(s);
  fs.rmSync('test.json', { force: true });
})();
