'use strict';
// Tests for the desktop backend: sync between two devices through a stand-in server, the Claude
// answer validator, deadline parsing and HTML extraction. Run with: node test/run-tests.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, parseDeadline } = require('../backend/store');
const { Sync } = require('../backend/sync');
const claude = require('../backend/claude');
const extractor = require('../backend/extractor');
const urlutil = require('../backend/urlutil');
const fake = require('./fake-supabase');

const ANON = 'sb_publishable_test_0123456789abcdef';
const plain = { encrypt: (t) => Buffer.from(t).toString('base64'), decrypt: (e) => Buffer.from(e, 'base64').toString() };
let failures = 0;
async function test(name, fn) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); }
}

function device(url) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-'));
  const store = new Store(dir, plain);
  const sync = new Sync(store, { url, anonKey: ANON }, { changed() {}, linkChanged() {}, analyze() {} });
  return { store, sync };
}

(async () => {
  const srv = await fake.start(ANON);

  await test('sign up, sign in and wrong password', async () => {
    const a = device(srv.url);
    let r = await a.sync.signIn('me@example.com', 'secret123', true);
    assert.strictEqual(r.ok, true);
    const b = device(srv.url);
    r = await b.sync.signIn('me@example.com', 'wrong', false);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.error, 'Wrong email or password.');
    r = await b.sync.signIn('me@example.com', 'secret123', false);
    assert.strictEqual(r.ok, true);
    assert.ok(b.store.signedIn());
  });

  const A = device(srv.url), B = device(srv.url);
  await A.sync.signIn('me@example.com', 'secret123', false);
  await B.sync.signIn('me@example.com', 'secret123', false);

  await test('a link and collection saved on A appear on B', async () => {
    const cid = A.store.createCollection('Scholarships');
    const id = A.store.insertLink('https://daad.de/grant?utm_source=x', 'Grant post', 'WhatsApp', null);
    A.store.updateLink(id, { collection_id: cid, title: 'DAAD research grant', tags: ['phd'], steps: [{ t: 'Write proposal', d: 0 }],
      deadline_at: parseDeadline('2026-12-01').at, effort_days: 7, status: 'analyzed', reviewed: 1 });
    await A.sync.syncNow();
    await B.sync.syncNow();
    const bl = B.store.allLinks();
    assert.strictEqual(bl.length, 1);
    assert.strictEqual(bl[0].title, 'DAAD research grant');
    assert.deepStrictEqual(bl[0].tags, ['phd']);
    assert.strictEqual(bl[0].effort_days, 7);
    assert.strictEqual(B.store.collectionName(bl[0].collection_id), 'Scholarships');
    assert.strictEqual(bl[0].dirty, 0);
    assert.strictEqual(bl[0].normalized_url, 'daad.de/grant');
  });

  await test('an edit on B reaches A, and nothing is re-uploaded needlessly', async () => {
    const bid = B.store.allLinks()[0].id;
    B.store.updateLink(bid, { notes: 'Ask Prof. Modic', steps: [{ t: 'Write proposal', d: 1 }] });
    await B.sync.syncNow();
    await A.sync.syncNow();
    const al = A.store.allLinks()[0];
    assert.strictEqual(al.notes, 'Ask Prof. Modic');
    assert.strictEqual(al.steps[0].d, 1);
    assert.strictEqual(A.store.outgoing().length, 0);
    assert.strictEqual(B.store.outgoing().length, 0);
  });

  await test('the latest edit wins when both devices change the same link', async () => {
    const aid = A.store.allLinks()[0].id, bid = B.store.allLinks()[0].id;
    A.store.updateLink(aid, { title: 'Edited on A' });
    await new Promise((r) => setTimeout(r, 5));
    B.store.updateLink(bid, { title: 'Edited on B later' });
    await A.sync.syncNow();
    await B.sync.syncNow();
    await A.sync.syncNow();
    assert.strictEqual(A.store.allLinks()[0].title, 'Edited on B later');
    assert.strictEqual(B.store.allLinks()[0].title, 'Edited on B later');
  });

  await test('a renamed collection and a moved link sync', async () => {
    const cid = B.store.allCollections()[0].id;
    B.store.renameCollection(cid, 'Funding');
    const c2 = B.store.createCollection('PhD');
    B.store.updateLink(B.store.allLinks()[0].id, { collection_id: c2 });
    await B.sync.syncNow();
    await A.sync.syncNow();
    const names = A.store.allCollections().map((c) => c.name).sort();
    assert.deepStrictEqual(names, ['Funding', 'PhD']);
    assert.strictEqual(A.store.collectionName(A.store.allLinks()[0].collection_id), 'PhD');
  });

  await test('deleting a link and a collection on A removes them on B', async () => {
    A.store.deleteCollection(A.store.collectionIdByName('Funding'));
    A.store.deleteLink(A.store.allLinks()[0].id);
    await A.sync.syncNow();
    await B.sync.syncNow();
    assert.strictEqual(B.store.allLinks().length, 0);
    assert.deepStrictEqual(B.store.allCollections().map((c) => c.name), ['PhD']);
    assert.strictEqual(A.store.data.tombstones.length, 0);
  });

  await test('only the device that saved a link analyzes it', async () => {
    const id = A.store.insertLink('https://example.org/call', '', 'SaveMind', null);
    await A.sync.syncNow();
    await B.sync.syncNow();
    assert.strictEqual(B.store.allLinks().find((l) => l.url === 'https://example.org/call').status, 'queued');
    assert.strictEqual(B.store.claimNextQueued(), null);
    assert.ok(A.store.claimNextQueued());
    assert.ok(id > 0);
  });

  await test('links saved before signing in are uploaded on first sign-in', async () => {
    const C = device(srv.url);
    C.store.insertLink('https://offline.example.com/a', '', 'SaveMind', null);
    await C.sync.signIn('me@example.com', 'secret123', false);
    await C.sync.syncNow();
    await B.sync.syncNow();
    assert.ok(B.store.allLinks().some((l) => l.url === 'https://offline.example.com/a'));
    assert.ok(C.store.allLinks().length >= 2);
  });

  await test('an expired session refreshes itself', async () => {
    A.store.prefs.session.expires = Date.now() - 1000;
    const before = A.store.prefs.session.access;
    await A.sync.syncNow();
    assert.notStrictEqual(A.store.prefs.session.access, before);
    assert.strictEqual(A.store.prefs.syncError, null);
  });

  await test('Claude answers are validated', async () => {
    const cols = [{ id: 1, name: 'AI & Automation' }];
    const raw = JSON.stringify({ stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: JSON.stringify({
      title: 'T', summary: 'S', content_type: 'Opportunity', topic: 'x', tags: ['#A b', 'a-b'], suggested_existing_collection_id: 99,
      suggested_new_collection_name: 'ai & automation', recommended_action: 'apply', confidence: 3, content_sufficient: true,
      deadline: '2026-02-30', effort_days: 50, prep_steps: ['x'] }) }] });
    const a = claude.parse(raw, cols, parseDeadline);
    assert.deepStrictEqual(a.tags, ['a-b']);
    assert.strictEqual(a.suggestedCollectionId, 0);
    assert.strictEqual(a.suggestedNewName, null);
    assert.strictEqual(a.action, 'Apply');
    assert.strictEqual(a.contentType, 'opportunity');
    assert.strictEqual(a.confidence, 1);
    assert.strictEqual(a.deadline, null);
    assert.strictEqual(a.effortDays, 0);
    assert.throws(() => claude.parse(JSON.stringify({ stop_reason: 'refusal', content: [] }), cols, parseDeadline), /declined/);
  });

  await test('deadline parsing and URL normalization match Android', () => {
    assert.ok(parseDeadline('2026-12-01'));
    assert.strictEqual(parseDeadline('2026-12-01').hasTime, false);
    assert.strictEqual(new Date(parseDeadline('2026-12-01').at).getHours(), 23);
    assert.strictEqual(parseDeadline('2026-12-01T17:00').hasTime, true);
    assert.strictEqual(parseDeadline('2026-02-30'), null);
    assert.strictEqual(urlutil.normalize('https://youtu.be/abc123?si=XYZ'), urlutil.normalize('https://www.youtube.com/watch?v=abc123&feature=share'));
    assert.strictEqual(urlutil.normalize('http://www.Example.com/a/?utm_source=x&b=2&a=1#frag'), 'example.com/a?a=1&b=2');
    assert.strictEqual(urlutil.validate('github.com/n8n-io/n8n'), 'https://github.com/n8n-io/n8n');
    assert.strictEqual(urlutil.validate('javascript:alert(1)'), null);
    assert.strictEqual(urlutil.findUrl('see https://en.wikipedia.org/wiki/Foo_(bar)).'), 'https://en.wikipedia.org/wiki/Foo_(bar)');
  });

  await test('HTML extraction and private address blocking', () => {
    let para = '';
    for (let i = 0; i < 12; i++) para += '<p>Knowledge transfer depends on trust &amp; intermediaries. Sentence ' + i + '.</p>';
    const r = { title: '', description: '', siteName: '', ogType: '', author: '', published: '', image: '', text: '' };
    extractor.parseHtml('<html><head><title>KTT | J</title><meta name=author content="D. Modic"></head><body><nav>Menu</nav><article>' + para + '<aside>Ad</aside></article></body></html>', r, 'journal.org');
    assert.strictEqual(r.title, 'KTT | J');
    assert.strictEqual(r.author, 'D. Modic');
    assert.ok(r.text.includes('trust & intermediaries') && !r.text.includes('Menu') && !r.text.includes('Ad'));
    assert.ok(extractor.isPrivate('127.0.0.1') && extractor.isPrivate('192.168.1.5') && extractor.isPrivate('::1') && !extractor.isPrivate('8.8.8.8'));
  });

  await test('countries are validated and sync with reference links', async () => {
    assert.deepStrictEqual(claude.validCountries(['de', 'PS', 'online', 'XX', 'DE', 'Germany']), ['DE', 'PS', 'ONLINE']);
    const id = A.store.insertLink('https://giz.de/call', '', 'SaveMind', null);
    A.store.updateLink(id, { countries: ['DE', 'JO'], countries_locked: 1, content_type: 'opportunity',
      ref_links: [{ url: 'https://giz.de/guide', title: 'Guide', status: 'read' }] });
    await A.sync.syncNow();
    await B.sync.syncNow();
    const bl = B.store.allLinks().find((l) => l.url === 'https://giz.de/call');
    assert.deepStrictEqual(bl.countries, ['DE', 'JO']);
    assert.strictEqual(bl.countries_locked, 1);
    assert.strictEqual(bl.ref_links[0].status, 'read');
  });

  await test('old opportunities without a country are re-queued on this device', () => {
    const id = B.store.insertLink('https://example.org/old-opp', '', 'SaveMind', null);
    B.store.updateLink(id, { content_type: 'opportunity', status: 'analyzed', origin: 'another-device' });
    assert.strictEqual(B.store.requeueMissingCountries(), 1);
    const l = B.store.getLink(id);
    assert.strictEqual(l.status, 'queued');
    assert.strictEqual(l.origin, B.store.deviceId());
  });

  await test('the Where I am note syncs, and an older app that omits it does not erase it', async () => {
    const id = A.store.insertLink('https://example.org/progress', '', 'SaveMind', null);
    A.store.updateLink(id, { status: 'analyzed', title: 'Progress test' });
    A.store.updateLink(id, { progress: 'Sent emails, waiting for replies', progress_at: Date.now() });
    await A.sync.syncNow();
    await B.sync.syncNow();
    const bl = B.store.allLinks().find((l) => l.title === 'Progress test');
    assert.strictEqual(bl.progress, 'Sent emails, waiting for replies');
    // An item pushed by an older app has no progress key at all.
    const uid = bl.uid;
    const old = { id: uid, kind: 'link', deleted: false, updated_at: Date.now() + 5000,
      data: { url: 'https://example.org/progress', title: 'Progress test (edited on old phone)', status: 'analyzed' } };
    B.store.applyRemote(old);
    const after = B.store.allLinks().find((l) => l.uid === uid);
    assert.strictEqual(after.title, 'Progress test (edited on old phone)');
    assert.strictEqual(after.progress, 'Sent emails, waiting for replies');
  });

  await test('after updating from an older version, everything is downloaded once more', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-'));
    fs.writeFileSync(path.join(dir, 'savemind-data.json'), JSON.stringify({ nextLinkId: 2, nextColId: 1, collections: [], tombstones: [], runs: [],
      links: [{ id: 1, uid: 'u1', url: 'https://x.org', updated_at: 1000, dirty: 0 }, { id: 2, uid: 'u2', url: 'https://y.org', updated_at: 1000, dirty: 1 }],
      prefs: { deviceId: 'd', lastSeq: 50 } }));
    const s = new Store(dir, plain);
    assert.strictEqual(s.prefs.lastSeq, 0);
    assert.strictEqual(s.data.links[0].updated_at, 999);
    assert.strictEqual(s.data.links[1].updated_at, 1000);
    s.applyRemote({ id: 'u1', kind: 'link', deleted: false, updated_at: 1000, data: { url: 'https://x.org', progress: 'From the Mac' } });
    assert.strictEqual(s.data.links[0].progress, 'From the Mac');
  });

  await test('step dates are kept and remind the day before at 9:00', async () => {
    const { Reminders, stepFireTime } = require('../backend/reminders');
    const { createBridge } = require('../backend/bridge');
    const ymd = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const fired = [];
    const rem = new Reminders(A.store, (title, body, id) => fired.push({ title, body, id }));
    const bridge = createBridge({ store: A.store, analyzer: { kick() {} }, reminders: rem, sync: A.sync, platform: {}, version: 't' });
    const id = A.store.insertLink('https://example.org/steps', '', 'SaveMind', null);
    bridge.setSteps(id, JSON.stringify([{ t: 'Due tomorrow', d: 0, due: ymd(1) }, { t: 'Due in 10 days', d: 0, due: ymd(10) },
      { t: 'Done already', d: 1, due: ymd(1) }, { t: 'Bad date', d: 0, due: 'soon' }, { t: 'No date', d: 0 }]));
    const steps = A.store.getLink(id).steps;
    assert.strictEqual(steps[0].due, ymd(1));
    assert.strictEqual(steps[3].due, undefined);
    const at = new Date(stepFireTime(steps[1]));
    assert.strictEqual(at.getHours(), 9);
    assert.strictEqual(Math.round((new Date(steps[1].due.replace(/-/g, '/')).getTime() - at.setHours(0, 0, 0, 0)) / 86400000), 1);
    assert.strictEqual(stepFireTime(steps[2]), -1);
    rem.fireSteps(id);
    assert.strictEqual(fired.length, 1);
    assert.strictEqual(fired[0].title, 'Tomorrow: Due tomorrow');
    rem.fireSteps(id);
    assert.strictEqual(fired.length, 1, 'a step is reminded once');
    for (const t of rem.timers.values()) clearTimeout(t);
    for (const t of rem.stepTimers.values()) clearTimeout(t);
  });

  await test('application stages set and clear completion', async () => {
    const { createBridge } = require('../backend/bridge');
    const rem = { schedule() {}, scheduleSteps() {} };
    const bridge = createBridge({ store: A.store, analyzer: { kick() {} }, reminders: rem, sync: A.sync, platform: {}, version: 't' });
    const id = A.store.insertLink('https://example.org/stage', '', 'SaveMind', null);
    bridge.updateLink(id, JSON.stringify({ stage: 'preparing' }));
    assert.strictEqual(A.store.getLink(id).stage, 'preparing');
    assert.strictEqual(A.store.getLink(id).completed_at, null);
    bridge.updateLink(id, JSON.stringify({ stage: 'submitted' }));
    const at = A.store.getLink(id).completed_at;
    assert.ok(at > 0, 'submitting completes the link');
    bridge.updateLink(id, JSON.stringify({ stage: 'accepted' }));
    assert.strictEqual(A.store.getLink(id).completed_at, at, 'the result keeps the submission date');
    bridge.updateLink(id, JSON.stringify({ stage: 'bogus' }));
    assert.strictEqual(A.store.getLink(id).stage, 'accepted');
    bridge.updateLink(id, JSON.stringify({ completed: false }));
    assert.strictEqual(A.store.getLink(id).stage, null);
    assert.strictEqual(A.store.getLink(id).completed_at, null);
    bridge.updateLink(id, JSON.stringify({ stage: 'rejected' }));
    await A.sync.syncNow();
    await B.sync.syncNow();
    const other = B.store.allLinks().find((l) => l.url === 'https://example.org/stage');
    assert.strictEqual(other.stage, 'rejected');
    assert.ok(other.completed_at > 0);
  });

  await test('Gemini, DeepSeek and Grok: requests, answers and model lists', async () => {
    const pd = (t) => (parseDeadline(t) ? parseDeadline(t) : null);
    const answer = { title: 'DAAD grant', summary: 'A grant.', content_type: 'opportunity', topic: 'Research', tags: ['PhD', '#Grant'],
      suggested_existing_collection_id: 0, suggested_new_collection_name: 'Scholarships', recommended_action: 'Apply', confidence: 0.9,
      content_sufficient: true, deadline: '2027-01-15', effort_days: 5, countries: ['de'], prep_steps: ['Write proposal'] };
    // DeepSeek / Grok (OpenAI-style), with a code fence the model was told not to add
    const ds = claude.otherRequest('deepseek', 'deepseek-chat', 'USER', 'English');
    assert.strictEqual(ds.response_format.type, 'json_object');
    assert.ok(ds.messages[0].content.includes('Reply with one JSON object'));
    let a = claude.parseOther('deepseek', JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '```json\n' + JSON.stringify(answer) + '\n```' } }],
      usage: { prompt_tokens: 100, completion_tokens: 50 } }), [], pd);
    assert.strictEqual(a.title, 'DAAD grant');
    assert.deepStrictEqual(a.tags, ['phd', 'grant']);
    assert.deepStrictEqual(a.countries, ['DE']);
    assert.strictEqual(a.deadline, '2027-01-15');
    assert.strictEqual(a.inputTokens, 100);
    assert.throws(() => claude.parseOther('grok', JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{' } }] }), [], pd), /cut off/);
    // Gemini, skipping thought parts
    const gm = claude.otherRequest('gemini', 'gemini-x', 'USER', 'English');
    assert.strictEqual(gm.generationConfig.responseMimeType, 'application/json');
    a = claude.parseOther('gemini', JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking...', thought: true }, { text: JSON.stringify(answer) }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 3 } }), [], pd);
    assert.strictEqual(a.action, 'Apply');
    assert.strictEqual(a.outputTokens, 8);
    assert.throws(() => claude.parseOther('gemini', JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] }), [], pd), /declined/);
    // Model lists through a stubbed fetch
    const realFetch = global.fetch;
    global.fetch = async (url) => ({ status: 200, text: async () => JSON.stringify(String(url).includes('googleapis')
      ? { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }] }
      : { data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }) });
    try {
      assert.deepStrictEqual((await claude.listModels('gemini', 'k')).models, ['gemini-2.5-flash']);
      assert.deepStrictEqual((await claude.listModels('deepseek', 'k')).models, ['deepseek-chat', 'deepseek-reasoner']);
      global.fetch = async () => ({ status: 400, text: async () => JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }) });
      const bad = await claude.listModels('gemini', 'k');
      assert.strictEqual(bad.ok, false);
      assert.ok(/rejected/.test(bad.error));
    } finally {
      global.fetch = realFetch;
    }
  });

  await test('keys and models are kept per provider', async () => {
    const d = device(srv.url);
    d.store.setApiKey('sk-ant-claude-key-1234567890');
    d.store.setProvider('gemini');
    assert.strictEqual(d.store.hasApiKey(), false);
    assert.strictEqual(d.store.model(), 'gemini-2.5-flash');
    d.store.setApiKey('AIzaGeminiKey1234567890');
    d.store.saveSettings('A', 'gemini-pro-x', 'auto', false);
    assert.strictEqual(d.store.apiKey(), 'AIzaGeminiKey1234567890');
    d.store.setProvider('claude');
    assert.strictEqual(d.store.apiKey(), 'sk-ant-claude-key-1234567890');
    assert.strictEqual(d.store.model(), 'claude-opus-5-5');
    assert.strictEqual(d.store.modelFor('gemini'), 'gemini-pro-x');
    d.store.removeAllKeys();
    assert.strictEqual(d.store.hasApiKeyFor('gemini'), false);
  });

  await test('My Claude plan: hand-off, scheduled agent scripts and apply', async () => {
    const { Analyzer } = require('../backend/analyzer');
    const run = (script, env) => new Promise((resolve, reject) => require('child_process').execFile('node', [path.join(__dirname, '..', '..', 'agent', script)], { env, timeout: 20000 },
      (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(String(stdout)))));
    const extractorMod = require('../backend/extractor');
    const realExtract = extractorMod.extract;
    extractorMod.extract = async (url) => ({ level: 'FULL', title: 'Erasmus+ call 2027', description: 'Mobility call', text: 'Apply by 15 January 2027. Projects in Germany.',
      siteName: 'Erasmus', image: '', finalUrl: url, note: '', ogType: '', author: '', published: '', contentType: 'text/html' });
    try {
      const M = device(srv.url);
      await M.sync.signIn('agent@example.com', 'secret123', true);
      const key = await M.sync.createAgentKey();
      assert.strictEqual(key.ok, true);
      assert.ok(/^smk_/.test(key.key));
      M.store.setProvider('agent');
      assert.strictEqual(M.store.hasApiKey(), true);
      const id = M.store.insertLink('https://erasmus.example/call', '', 'SaveMind', null);
      const an = new Analyzer(M.store, () => {});
      await an.drain();
      let l = M.store.getLink(id);
      assert.strictEqual(l.status, 'agent_wait');
      assert.ok(l.agent_input.includes('<language_rule>') && l.agent_input.includes('15 January 2027'));
      await M.sync.syncNow();

      // The scheduled task: fetch, "analyze", submit.
      const env = Object.assign({}, process.env, { SAVEMIND_SUPABASE_URL: srv.url, SAVEMIND_ANON_KEY: ANON, SAVEMIND_AGENT_KEY: key.key });
      const out = await run('pending.mjs', env);
      assert.ok(/1 link/.test(out), out);
      const work = path.join(__dirname, '..', '..', 'agent', 'work');
      const pending = JSON.parse(fs.readFileSync(path.join(work, 'pending.json'), 'utf8'));
      assert.ok(pending.instructions.length > 1000 && pending.items[0].input.includes('Erasmus'));
      fs.writeFileSync(path.join(work, 'answers.json'), JSON.stringify([{ id: pending.items[0].id, analysis: {
        title: 'Erasmus+ mobility call 2027', summary: 'Funding for mobility projects.', content_type: 'opportunity', topic: 'Mobility', tags: ['erasmus'],
        suggested_existing_collection_id: 0, suggested_new_collection_name: 'Grants', recommended_action: 'Apply', confidence: 0.8, content_sufficient: true,
        deadline: '2027-01-15', effort_days: 4, countries: ['DE'], prep_steps: ['Find partners'] } }]));
      await run('submit.mjs', env);
      // A wrong key is refused.
      let refused = false;
      try { await run('pending.mjs', Object.assign({}, env, { SAVEMIND_AGENT_KEY: 'smk_wrong' })); } catch (e) { refused = /invalid agent key|missing or wrong/.test(e.stderr); }
      assert.ok(refused);
      fs.rmSync(work, { recursive: true, force: true });

      await M.sync.syncNow();
      assert.strictEqual(M.store.getLink(id).status, 'agent_done');
      await an.drain();
      l = M.store.getLink(id);
      assert.strictEqual(l.status, 'analyzed');
      assert.strictEqual(l.title, 'Erasmus+ mobility call 2027');
      assert.deepStrictEqual(l.countries, ['DE']);
      assert.strictEqual(l.agent_input, null);
      assert.strictEqual(l.ai_by, 'Claude');
      assert.ok(l.deadline_at > 0);
      // A link saved from a Claude session reaches the device and goes to the agent.
      const addRun = () => new Promise((resolve, reject) => require('child_process').execFile('node', [path.join(__dirname, '..', '..', 'agent', 'add.mjs'), 'https://example.org/from-chat', 'Seen on LinkedIn'], { env, timeout: 20000 },
        (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(String(stdout)))));
      assert.ok(/Saved/.test(await addRun()));
      await M.sync.syncNow();
      const chat = M.store.allLinks().find((x) => x.url === 'https://example.org/from-chat');
      assert.ok(chat, 'the link reached the device');
      assert.strictEqual(chat.source_app, 'Claude');
      await an.drain();
      assert.strictEqual(M.store.getLink(chat.id).status, 'agent_wait');
      assert.ok(M.store.getLink(chat.id).agent_input.includes('Seen on LinkedIn'));
      // A chat that saves a link through the connector analyzes it at once, before any device reads it.
      const head = { apikey: ANON, 'content-type': 'application/json', 'x-agent-token': key.key };
      const newId = JSON.parse(await (await fetch(srv.url + '/rest/v1/rpc/agent_add_link', { method: 'POST', headers: head, body: JSON.stringify({ url: 'https://example.org/instant' }) })).text());
      const sub = await (await fetch(srv.url + '/rest/v1/rpc/agent_submit', { method: 'POST', headers: head, body: JSON.stringify({ item_id: newId, analysis: {
        title: 'Instant analysis', summary: 'Read in the chat.', content_type: 'opportunity', topic: 'Grants', tags: ['grant'], suggested_existing_collection_id: 0,
        suggested_new_collection_name: 'Grants', recommended_action: 'Apply', confidence: 0.7, content_sufficient: true, deadline: '', effort_days: 0, countries: ['FR'], prep_steps: [] } }) })).text();
      assert.strictEqual(sub, 'true');
      await M.sync.syncNow();
      await an.drain();
      const inst = M.store.allLinks().find((x) => x.url === 'https://example.org/instant');
      assert.strictEqual(inst.status, 'analyzed');
      assert.strictEqual(inst.title, 'Instant analysis');
      assert.deepStrictEqual(inst.countries, ['FR']);
      // Switching back to an API provider returns anything still waiting to the local queue.
      const id2 = M.store.insertLink('https://erasmus.example/other', '', 'SaveMind', null);
      await an.drain();
      assert.strictEqual(M.store.getLink(id2).status, 'agent_wait');
      M.store.setProvider('claude');
      M.store.requeueAgentWaiting();
      assert.strictEqual(M.store.getLink(id2).status, 'queued');
    } finally {
      extractorMod.extract = realExtract;
    }
  });

  srv.server.close();
  console.log(failures ? '\n' + failures + ' FAILED' : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
