// Real loopback server + the real hook script: allow, deny, timeout, wrong token, cancel.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const A = require('../agents');
const hook = path.join(__dirname, '..', 'hooks', 'ledge-hook.js');
const run = (dir, agent, ev) => new Promise(res => { const p = spawn(process.execPath, [hook, agent], { env: { ...process.env, LEDGE_DATA: dir } }); let o = ''; p.stdout.on('data', d => { o += d; }); p.on('close', () => res(o)); p.stdin.end(JSON.stringify(ev)); });
const post = (port, headers, body) => new Promise(res => { const r = http.request({ host: '127.0.0.1', port, path: '/permission', method: 'POST', headers: { host: '127.0.0.1:' + port, ...headers } }, x => { x.resume(); res(x.statusCode); }); r.end(body); });
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledge-')), seen = [], cancelled = [];
  const srv = A.create({ onRequest: r => seen.push(r), onCancel: id => cancelled.push(id), timeoutMs: 400 });
  const { port, token } = await srv.start(); fs.writeFileSync(path.join(dir, 'agent.json'), JSON.stringify({ port, token }));
  const wait = async () => { for (let i = 0; i < 50 && !seen.length; i++) await new Promise(r => setTimeout(r, 20)); return seen.shift(); };

  // Claude Code PermissionRequest: allow, and the long command arrives in full
  const long = 'echo ' + 'x'.repeat(3000);
  let p = run(dir, 'claude', { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: long } }); let r = await wait();
  assert.strictEqual(r.title, 'Claude Code wants to use Bash'); assert.strictEqual(r.detail, long, 'full request text'); assert.ok(srv.decide(r.id, true));
  assert.deepStrictEqual(JSON.parse(await p), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
  // PreToolUse deny
  p = run(dir, 'claude', { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.txt', content: 'hi' } }); r = await wait(); assert.ok(/a\.txt/.test(r.detail) && /hi/.test(r.detail)); srv.decide(r.id, false);
  assert.deepStrictEqual(JSON.parse(await p).hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Denied from the notch' });
  // Cursor and a generic agent
  p = run(dir, 'cursor', { command: 'rm -rf build' }); r = await wait(); assert.strictEqual(r.agent, 'cursor'); srv.decide(r.id, true); assert.deepStrictEqual(JSON.parse(await p), { permission: 'allow' });
  p = run(dir, 'codex', { tool_name: 'shell', tool_input: { command: 'ls' } }); r = await wait(); srv.decide(r.id, false); assert.deepStrictEqual(JSON.parse(await p), { decision: 'deny' });
  p = run(dir, 'copilot', { action: 'run_shell', arguments: { command: 'pwd' } }); r = await wait(); assert.strictEqual(r.agent, 'copilot'); srv.decide(r.id, true); assert.deepStrictEqual(JSON.parse(await p), { decision: 'allow' });
  p = run(dir, 'antigravity', { tool_name: 'run_command', tool_input: { command: 'dir' } }); r = await wait(); assert.strictEqual(r.agent, 'antigravity'); srv.decide(r.id, true); assert.deepStrictEqual(JSON.parse(await p), { decision: 'allow' });
  // nobody answers: the agent gets nothing back and shows its own prompt; nothing is auto-allowed
  p = run(dir, 'claude', { hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } }); await wait(); assert.strictEqual(await p, '', 'timeout falls back to the agent prompt'); assert.strictEqual(srv.pending, 0); assert.strictEqual(cancelled.length, 1);
  // resolves agent.json from APPDATA\Dynamic Notch when LEDGE_DATA is not set
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'ledge-appdata-'));
  const dnDir = path.join(appData, 'Dynamic Notch'); fs.mkdirSync(dnDir, { recursive: true });
  fs.writeFileSync(path.join(dnDir, 'agent.json'), JSON.stringify({ port, token }));
  p = new Promise(res => {
    const env = { ...process.env, APPDATA: appData }; delete env.LEDGE_DATA;
    const child = spawn(process.execPath, [hook, 'antigravity'], { env });
    let o = ''; child.stdout.on('data', d => { o += d; }); child.on('close', () => res(o));
    child.stdin.end(JSON.stringify({ tool_name: 'run_command', tool_input: { command: 'echo ok' } }));
  });
  r = await wait(); assert.strictEqual(r.agent, 'antigravity'); srv.decide(r.id, true);
  assert.deepStrictEqual(JSON.parse(await p), { decision: 'allow' });
  // the notch isn't running: still never blocks
  fs.writeFileSync(path.join(dir, 'agent.json'), JSON.stringify({ port: 1, token })); assert.strictEqual(await run(dir, 'claude', { tool_name: 'Bash' }), '');
  // the secret and the Host/Origin checks
  assert.strictEqual(await post(port, { 'x-ledge-token': 'nope' }, '{}'), 403, 'wrong token'); assert.strictEqual(await post(port, { 'x-ledge-token': token, origin: 'https://evil.example' }, '{}'), 403, 'web pages refused');
  assert.strictEqual(await post(port, { 'x-ledge-token': token, host: 'evil.example:80' }, '{}'), 403, 'DNS rebinding refused'); assert.strictEqual(await post(port, { 'x-ledge-token': token }, 'not json'), 400);
  assert.strictEqual(srv.decide('nope', true), false); srv.stop(); console.log('agents tests passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
