// @ts-nocheck
// SaveMind connector for Claude: a remote MCP server (Streamable HTTP, JSON responses) that lets any
// Claude chat save a link to your SaveMind account. Deploy as a Supabase Edge Function named
// "savemind-mcp" with JWT verification turned off, then add this URL as a custom connector in Claude:
//   https://<project>.supabase.co/functions/v1/savemind-mcp?key=<your agent key from SaveMind Settings>
// The agent key can only add links and answer links waiting for analysis (see supabase/agent.sql).
// Plain JavaScript inside a .ts file, so the same code runs in Deno (Supabase) and in Node tests.

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [{
  name: 'save_link',
  title: 'Save link to SaveMind',
  description: 'Save a web link (an opportunity, job, scholarship, course, article or video) to the user\'s SaveMind app. '
    + 'It appears on their phone and Mac and is analyzed within the hour. Use when the user asks to save, add or keep a link in SaveMind.',
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'The full link, starting with http:// or https://' },
      note: { type: 'string', description: 'Optional context: why it matters, or text shared with the link.' }
    },
    required: ['url'],
    additionalProperties: false
  },
  annotations: { title: 'Save link to SaveMind', readOnlyHint: false, destructiveHint: false, openWorldHint: false }
}];

function env(name) {
  // deno-lint-ignore no-explicit-any
  const g = globalThis;
  return g.Deno ? g.Deno.env.get(name) : g.process.env[name];
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function rpcResult(id, result) { return { jsonrpc: '2.0', id, result }; }
function rpcError(id, code, message) { return { jsonrpc: '2.0', id, error: { code, message } }; }

async function saveLink(key, args) {
  const url = String((args && args.url) || '').trim();
  const note = args && args.note ? String(args.note).slice(0, 4000) : null;
  if (!/^https?:\/\/\S+$/i.test(url)) {
    return { isError: true, content: [{ type: 'text', text: 'That is not a web link. Give a link that starts with http:// or https://.' }] };
  }
  const res = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/agent_add_link', {
    method: 'POST',
    headers: { apikey: env('SUPABASE_ANON_KEY'), 'content-type': 'application/json', 'x-agent-token': key },
    body: JSON.stringify({ url, shared_text: note })
  });
  const text = await res.text();
  if (res.status === 200) {
    return { content: [{ type: 'text', text: 'Saved to SaveMind: ' + url + '. It appears in the app on the next sync and is analyzed within the hour.' }] };
  }
  const msg = /invalid agent key/i.test(text) ? 'The SaveMind agent key in this connector\'s link is wrong or was replaced. Create a new key in SaveMind Settings and update the connector link.'
    : 'SaveMind could not save it (HTTP ' + res.status + ').';
  return { isError: true, content: [{ type: 'text', text: msg }] };
}

async function handleMessage(msg, key) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return rpcError(msg && msg.id !== undefined ? msg.id : null, -32600, 'Invalid request');
  }
  const isNotification = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params && msg.params.protocolVersion;
      return rpcResult(msg.id, {
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'savemind', title: 'SaveMind', version: '1.0.0' },
        instructions: 'Use save_link to save links the user wants to keep in their SaveMind app.'
      });
    }
    case 'ping': return isNotification ? null : rpcResult(msg.id, {});
    case 'tools/list': return rpcResult(msg.id, { tools: TOOLS });
    case 'tools/call': {
      const name = msg.params && msg.params.name;
      if (name !== 'save_link') return rpcError(msg.id, -32602, 'Unknown tool: ' + name);
      return rpcResult(msg.id, await saveLink(key, msg.params.arguments || {}));
    }
    default:
      if (isNotification) return null; // notifications/initialized and others need no answer
      return rpcError(msg.id, -32601, 'Method not found: ' + msg.method);
  }
}

export async function handler(req) {
  const u = new URL(req.url);
  const key = u.searchParams.get('key') || req.headers.get('x-agent-token') || '';
  if (req.method === 'GET') return new Response('SaveMind connector. Add this URL to Claude as a custom connector.', { status: 405, headers: { allow: 'POST' } });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
  if (!/^smk_[0-9a-f]{48}$/.test(key)) return json(rpcError(null, -32001, 'Missing or malformed SaveMind agent key in the connector link (?key=...).'), 401);
  let body;
  try { body = await req.json(); } catch (e) { return json(rpcError(null, -32700, 'Parse error'), 400); }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleMessage(m, key)))).filter((r) => r);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handleMessage(body, key);
  return out ? json(out) : new Response(null, { status: 202 });
}

// deno-lint-ignore no-explicit-any
if (globalThis.Deno) globalThis.Deno.serve(handler);
