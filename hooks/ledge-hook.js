#!/usr/bin/env node
// Hook for coding agents: asks Dynamic Notch whether to allow a tool call.
//   node ledge-hook.js claude     (Claude Code: PermissionRequest or PreToolUse hook)
//   node ledge-hook.js cursor     (Cursor: beforeShellExecution / beforeMCPExecution hook)
//   node ledge-hook.js <name>     (Codex, Copilot CLI, Antigravity or anything else: prints {"decision":"allow|deny"})
// If the notch isn't running or nobody answers, it prints nothing and exits 0, so the agent shows its own prompt as usual.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const agent = (process.argv[2] || 'agent').toLowerCase();
const baseDir = process.env.APPDATA || path.join(os.homedir(), '.config');
const candidates = process.env.LEDGE_DATA
  ? [path.join(process.env.LEDGE_DATA, 'agent.json')]
  : [path.join(os.homedir(), '.dynamic-notch', 'agent.json'), ...['Dynamic Notch', 'WINOTCH', 'WinIsland'].map(n => path.join(baseDir, n, 'agent.json'))];

const cfgPaths = candidates
  .filter(p => fs.existsSync(p))
  .sort((a, b) => { try { return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs; } catch { return 0; } });

let raw = '';
process.stdin.on('data', d => { raw += d; }).on('end', () => {
  if (!cfgPaths.length) return process.exit(0);
  let ev = {}; try { ev = JSON.parse(raw || '{}'); } catch {}
  const tc = ev.toolCall && typeof ev.toolCall === 'object' ? ev.toolCall : null;
  const tool = ev.tool_name || ev.tool || (tc && tc.name) || ev.command_type || ev.action || (ev.command ? 'a shell command' : '');
  const input = ev.tool_input !== undefined ? ev.tool_input : ev.input !== undefined ? ev.input : (tc && tc.args !== undefined) ? tc.args : ev.arguments !== undefined ? ev.arguments : ev.command;
  const body = JSON.stringify({ agent, tool, input, cwd: ev.cwd });

  const tryNext = idx => {
    if (idx >= cfgPaths.length) return process.exit(0);
    let cfg;
    try { cfg = JSON.parse(fs.readFileSync(cfgPaths[idx], 'utf8')); } catch { return tryNext(idx + 1); }
    if (!cfg || !cfg.port || !cfg.token) return tryNext(idx + 1);
    const req = http.request({
      host: '127.0.0.1', port: cfg.port, path: '/permission', method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ledge-token': cfg.token, 'content-length': Buffer.byteLength(body) }
    }, res => {
      let out = '';
      res.on('error', () => process.exit(0));
      res.on('data', d => { out += d; }).on('end', () => {
        let d = 'ask'; try { d = JSON.parse(out).decision; } catch {}
        if (d !== 'allow' && d !== 'deny') return process.exit(0);
        const ev2 = ev.hook_event_name;
        const reply = agent === 'claude'
          ? (ev2 === 'PermissionRequest'
            ? { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: d === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: 'Denied from the notch' } } }
            : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d, permissionDecisionReason: d === 'allow' ? 'Allowed from the notch' : 'Denied from the notch' } })
          : agent === 'cursor'
            ? { permission: d, ...(d === 'deny' ? { userMessage: 'Denied from the notch' } : {}) }
            : agent === 'antigravity'
              ? { decision: d, ...(d === 'deny' ? { reason: 'Denied from the notch' } : {}) }
              : { decision: d };
        process.stdout.write(JSON.stringify(reply));
        process.exit(0);
      });
    });
    req.on('error', () => tryNext(idx + 1));
    req.end(body);
  };
  tryNext(0);
});
