// SaveMind agent, step 2: check agent/work/answers.json and send each analysis back.
// answers.json is a JSON array: [{ "id": "<link id from pending.json>", "analysis": { ...the object... } }]
// Run: node agent/submit.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = require(path.join(root, 'desktop', 'sync-config.js'));
const claude = require(path.join(root, 'desktop', 'backend', 'claude.js'));
const { parseDeadline } = require(path.join(root, 'desktop', 'backend', 'store.js'));
const base = process.env.SAVEMIND_SUPABASE_URL || cfg.url;

const headers = { apikey: process.env.SAVEMIND_ANON_KEY || cfg.anonKey, 'content-type': 'application/json' };
if (process.env.SAVEMIND_AGENT_KEY) headers['x-agent-token'] = process.env.SAVEMIND_AGENT_KEY;

const file = path.join(root, 'agent', 'work', 'answers.json');
const answers = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!Array.isArray(answers)) { console.error('answers.json must be a JSON array'); process.exit(1); }

let sent = 0, failed = 0;
for (const a of answers) {
  if (!a || typeof a.id !== 'string' || !a.analysis || typeof a.analysis !== 'object') {
    console.error('Skipped an entry without id and analysis object.'); failed++; continue;
  }
  // The same validation the apps apply; the apps check it again before storing.
  try {
    claude.parseAnalysis(JSON.stringify(a.analysis), [], (t) => parseDeadline(t), 'Claude');
    for (const k of ['title', 'summary', 'content_type', 'recommended_action']) {
      if (typeof a.analysis[k] !== 'string' || !a.analysis[k].trim()) throw new Error('missing ' + k);
    }
  } catch (e) {
    console.error(a.id + ': not valid (' + e.message + '). Fix it and run again.'); failed++; continue;
  }
  const res = await fetch(base + '/rest/v1/rpc/agent_submit', { method: 'POST', headers, body: JSON.stringify({ item_id: a.id, analysis: a.analysis }) });
  const text = await res.text();
  if (res.status !== 200) { console.error(a.id + ': HTTP ' + res.status + ' ' + text.slice(0, 200)); failed++; continue; }
  if (text.trim() === 'false') console.log(a.id + ': no longer waiting (deleted or changed), skipped.');
  else sent++;
}
console.log('Sent ' + sent + ', failed ' + failed + '.');
process.exit(failed ? 1 : 0);
