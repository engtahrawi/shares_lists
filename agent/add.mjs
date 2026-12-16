// SaveMind agent: save a new link to the user's account from a Claude session.
// Run: NODE_USE_ENV_PROXY=1 node agent/add.mjs <url> ["optional context"]
// The user's devices pick it up on their next sync, read the page and hand it to the scheduled task.
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = require(path.join(root, 'desktop', 'sync-config.js'));
const base = process.env.SAVEMIND_SUPABASE_URL || cfg.url;
const headers = { apikey: process.env.SAVEMIND_ANON_KEY || cfg.anonKey, 'content-type': 'application/json' };
if (process.env.SAVEMIND_AGENT_KEY) headers['x-agent-token'] = process.env.SAVEMIND_AGENT_KEY;

const [url, context] = process.argv.slice(2);
if (!/^https?:\/\/\S+$/i.test(url || '')) { console.error('Usage: node agent/add.mjs <http(s) url> ["context"]'); process.exit(1); }
const res = await fetch(base + '/rest/v1/rpc/agent_add_link', { method: 'POST', headers, body: JSON.stringify({ url, shared_text: context || null }) });
const text = await res.text();
if (res.status !== 200) {
  console.error('agent_add_link failed: HTTP ' + res.status + ' ' + text.slice(0, 300));
  if (res.status === 404) console.error('Run supabase/agent.sql again in Supabase: this function is new.');
  process.exit(1);
}
console.log('Saved. It appears in SaveMind on the next sync and is analyzed on the next run.');
