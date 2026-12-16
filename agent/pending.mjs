// SaveMind agent, step 1: fetch the links waiting for analysis and write them, with the analysis
// instructions, to agent/work/pending.json. Run: node agent/pending.mjs
//
// The agent key is never in this repository. In the scheduled Claude session it is added to every
// request to the Supabase host as the x-agent-token header by the environment (a network secret).
// For a local test you can set SAVEMIND_AGENT_KEY instead.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = require(path.join(root, 'desktop', 'sync-config.js'));
const SYSTEM = require(path.join(root, 'desktop', 'backend', 'prompt.js'));
const claude = require(path.join(root, 'desktop', 'backend', 'claude.js'));
const base = process.env.SAVEMIND_SUPABASE_URL || cfg.url;

const headers = { apikey: process.env.SAVEMIND_ANON_KEY || cfg.anonKey, 'content-type': 'application/json' };
if (process.env.SAVEMIND_AGENT_KEY) headers['x-agent-token'] = process.env.SAVEMIND_AGENT_KEY;

const res = await fetch(base + '/rest/v1/rpc/agent_pending', { method: 'POST', headers, body: '{}' });
const text = await res.text();
if (res.status !== 200) {
  console.error('agent_pending failed: HTTP ' + res.status + ' ' + text.slice(0, 300));
  if (/invalid agent key|28000/.test(text)) console.error('The agent key is missing or wrong. Create a new one in SaveMind Settings and save it in this environment.');
  process.exit(1);
}
const items = JSON.parse(text);
const work = path.join(root, 'agent', 'work');
fs.mkdirSync(work, { recursive: true });
const shape = 'Reply for each link with one JSON object with exactly these keys: title (string), summary (string), '
  + 'content_type (one of: ' + claude.CONTENT_TYPES.join(', ') + '), topic (string), tags (array of strings), '
  + 'suggested_existing_collection_id (integer, 0 when none), suggested_new_collection_name (string), '
  + 'recommended_action (one of: ' + claude.ACTIONS.join(', ') + '), confidence (number from 0 to 1), '
  + 'content_sufficient (boolean), deadline (string), effort_days (integer), countries (array of strings), '
  + 'prep_steps (array of strings).';
fs.writeFileSync(path.join(work, 'pending.json'), JSON.stringify({
  instructions: SYSTEM,
  answer_format: shape,
  language: 'Each input starts with <language_rule>: write title, summary, topic and prep_steps as it says.',
  items
}, null, 2));
console.log(items.length + ' link(s) waiting. Wrote agent/work/pending.json');
