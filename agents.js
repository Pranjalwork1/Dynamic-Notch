// Allow or Deny from the notch. A tiny server on 127.0.0.1 that coding agents (Claude Code, Codex, Copilot CLI, Antigravity, Cursor)
// reach through their "hooks": the hook posts the request here and waits; the notch asks you; the answer goes back to the agent.
//   - Only the loopback address, a random port and a secret token (kept in userData/agent.json, readable only by you).
//   - If nobody answers in time, or the notch isn't running, the agent just falls back to its own prompt: nothing is ever auto-allowed.
const http = require('http'), crypto = require('crypto');

const NAMES = { claude: 'Claude Code', codex: 'Codex', copilot: 'Copilot CLI', antigravity: 'Antigravity', cursor: 'Cursor' };
const str = (v, n) => String(v == null ? '' : v).slice(0, n);

// Turns whatever a hook sends into something safe to show: who, what, and the full text of the request (long ones scroll).
function cleanRequest(b) {
  if (!b || typeof b !== 'object') return null;
  const tc = b.toolCall && typeof b.toolCall === 'object' ? b.toolCall : null;
  const agent = Object.keys(NAMES).includes(String(b.agent).toLowerCase()) ? String(b.agent).toLowerCase() : 'agent';
  const tool = str(b.tool || b.tool_name || (tc && tc.name) || 'a tool', 60).trim() || 'a tool';
  const input = b.input !== undefined ? b.input : b.tool_input !== undefined ? b.tool_input : (tc && tc.args);
  let detail = '';
  if (typeof input === 'string') detail = input;
  else if (input && typeof input === 'object') {
    const cmd = input.command ?? input.CommandLine ?? input.cmd;
    const file = input.file_path ?? input.TargetFile ?? input.Path ?? input.path;
    const text = input.content ?? input.Content ?? input.Replacement;
    detail = typeof cmd === 'string' ? cmd : typeof file === 'string' ? file + (typeof text === 'string' ? '\n\n' + text : '') : JSON.stringify(input, null, 2);
  }
  if (!detail && b.message) detail = b.message;
  return { agent, name: NAMES[agent] || 'An agent', tool, title: `${NAMES[agent] || 'An agent'} wants to use ${tool}`, detail: str(detail, 8000), cwd: str(b.cwd, 200) };
}

function create({ onRequest, onCancel = () => {}, onDone = () => {}, timeoutMs = 5 * 60e3 } = {}) {
  const token = crypto.randomBytes(18).toString('hex'), pending = new Map();
  let server = null, port = 0;
  const finish = (id, decision) => {
    const p = pending.get(id); if (!p) return false;
    pending.delete(id);
    clearTimeout(p.timer);
    try {
      p.res.writeHead(200, { 'content-type': 'application/json' });
      p.res.end(JSON.stringify({ decision }));
    } catch {}
    if (decision === 'allow' && onDone) {
      setTimeout(() => onDone(p.req && p.req.name ? p.req.name : 'Coding assistant'), 800);
    }
    return true;
  };
  const handler = (req, res) => {
    const bad = c => { res.writeHead(c); res.end(); };
    if (req.method === 'POST' && req.url === '/done') {
      let body = '';
      req.on('data', d => { body += d; });
      req.on('end', () => {
        let b; try { b = JSON.parse(body); } catch {}
        const agent = b && b.agent ? NAMES[b.agent] || b.agent : 'Coding assistant';
        if (onDone) onDone(agent);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    if (req.method !== 'POST' || req.url !== '/permission') return bad(404);
    if (req.headers['x-ledge-token'] !== token || req.headers.origin || !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return bad(403);   // wrong secret, a web page, or DNS rebinding
    let body = '', size = 0;
    req.on('data', d => { size += d.length; if (size > 256e3) { req.destroy(); } else body += d; });
    req.on('end', () => {
      let r; try { r = cleanRequest(JSON.parse(body)); } catch {} if (!r) return bad(400);
      const id = crypto.randomBytes(6).toString('hex');
      const timer = setTimeout(() => { if (finish(id, 'ask')) onCancel(id); }, timeoutMs);   // unanswered: hand back to the agent's own prompt
      pending.set(id, { res, timer, req: r });
      res.on('close', () => { if (pending.has(id)) { pending.delete(id); clearTimeout(timer); onCancel(id); } });   // the agent gave up or answered locally
      onRequest({ id, ...r });
    });
  };
  return {
    start: () => new Promise((ok, no) => { server = http.createServer(handler); server.once('error', no); server.listen(0, '127.0.0.1', () => { port = server.address().port; ok({ port, token }); }); }),
    decide: (id, allow) => finish(String(id), allow ? 'allow' : 'deny'),
    stop: () => { for (const id of [...pending.keys()]) finish(id, 'ask'); if (server) server.close(); },
    get pending() { return pending.size; }
  };
}
module.exports = { create, cleanRequest, NAMES };
