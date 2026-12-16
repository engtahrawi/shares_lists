'use strict';
// Calls the chosen AI service (Claude, Gemini, DeepSeek or Grok) with the user's own key and
// validates the structured answer.
// Mirrors savemind/src/main/java/com/abdallah/savemind/ClaudeClient.java.

const SYSTEM = require('./prompt');

const PROMPT_VERSION = 'savemind-analysis-v4';
const API = 'https://api.anthropic.com/v1/messages';
const MODELS_API = 'https://api.anthropic.com/v1/models/';
const VERSION = '2023-06-01';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const CONTENT_TYPES = ['article', 'video', 'tool', 'code_repository', 'course', 'opportunity', 'event',
  'social_post', 'document', 'product', 'news', 'podcast', 'other'];
const ACTIONS = ['Read Later', 'Watch Later', 'Listen Later', 'Try Tool', 'Apply', 'Register', 'Buy', 'Review', 'Reference', 'Follow Up'];

const PROVIDERS = ['claude', 'gemini', 'deepseek', 'grok'];
const NAMES = { claude: 'Claude', gemini: 'Gemini', deepseek: 'DeepSeek', grok: 'Grok' };
const DEFAULT_MODELS = { claude: 'claude-opus-5-5', gemini: 'gemini-2.5-flash', deepseek: 'deepseek-chat', grok: 'grok-4' };
const isProvider = (p) => PROVIDERS.includes(p) || p === 'agent';
const providerName = (p) => NAMES[p] || 'Claude';
const defaultModel = (p) => DEFAULT_MODELS[p] || DEFAULT_MODELS.claude;

/** For providers that only guarantee JSON, not a schema: the exact shape to return. */
const JSON_FORMAT = '\n\nReply with one JSON object only, no prose and no code fences, with exactly these keys: '
  + 'title (string), summary (string), content_type (one of: ' + CONTENT_TYPES.join(', ') + '), '
  + 'topic (string), tags (array of strings), suggested_existing_collection_id (integer, 0 when none), '
  + 'suggested_new_collection_name (string), recommended_action (one of: ' + ACTIONS.join(', ') + '), '
  + 'confidence (number from 0 to 1), content_sufficient (boolean), deadline (string), '
  + 'effort_days (integer), countries (array of strings), prep_steps (array of strings).';

class ClaudeError extends Error {
  constructor(code, message, retryable) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

function supportsFallbacks(model) {
  return model === 'claude-opus-5-5' || model === 'claude-sonnet-5-5';
}

function schema() {
  const props = {
    title: { type: 'string' },
    summary: { type: 'string' },
    content_type: { type: 'string', enum: CONTENT_TYPES },
    topic: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    suggested_existing_collection_id: { type: 'integer' },
    suggested_new_collection_name: { type: 'string' },
    recommended_action: { type: 'string', enum: ACTIONS },
    confidence: { type: 'number' },
    content_sufficient: { type: 'boolean' },
    deadline: { type: 'string' },
    effort_days: { type: 'integer' },
    countries: { type: 'array', items: { type: 'string' } },
    prep_steps: { type: 'array', items: { type: 'string' } }
  };
  return { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false };
}

function request(model, userContent, languageRule, withFallbacks) {
  const body = {
    model,
    max_tokens: 8000,
    system: SYSTEM + '\n\nLanguage: ' + languageRule,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: schema() } },
    messages: [{ role: 'user', content: userContent }]
  };
  if (withFallbacks && supportsFallbacks(model)) body.fallbacks = 'default';
  return body;
}

async function post(apiKey, body, fallbackBeta) {
  const headers = { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': VERSION };
  if (fallbackBeta) headers['anthropic-beta'] = FALLBACK_BETA;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch(API, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    return { code: res.status, body: await res.text() };
  } catch (e) {
    throw new ClaudeError('network', 'Could not reach Claude. Will retry when online.', true);
  } finally {
    clearTimeout(timer);
  }
}

function errorMessage(text) {
  try {
    const o = JSON.parse(text);
    if (o.error && o.error.message) return o.error.message;
  } catch (e) { /* not JSON */ }
  return (text || '').slice(0, 200);
}

function checkStatus(r, name = 'Claude') {
  if (r.code === 200) return;
  const msg = errorMessage(r.body);
  const code = r.code === 400 && msg.toLowerCase().includes('api key') ? 401 : r.code; // Gemini reports a bad key as 400
  switch (code) {
    case 401: throw new ClaudeError('auth', name + ' API key was rejected. Update it in Settings.', false);
    case 402: throw new ClaudeError('billing', 'Your ' + name + ' account has no balance left: ' + msg, false);
    case 403: throw new ClaudeError('permission', 'This API key is not allowed to use the model: ' + msg, false);
    case 404: throw new ClaudeError('model', 'Model not available for this API key. Choose another in Settings.', false);
    case 413: throw new ClaudeError('too_large', 'The page was too large to analyze.', false);
    case 429: throw new ClaudeError('rate_limit', name + ' is rate limiting requests. Will retry.', true);
    case 400:
      if (/credit|balance/i.test(msg)) throw new ClaudeError('billing', 'Your ' + name + ' account has no credit left: ' + msg, false);
      throw new ClaudeError('bad_request', name + ' could not process this link: ' + msg, false);
    default:
      if (code >= 500) throw new ClaudeError('server', name + ' is temporarily unavailable. Will retry.', true);
      throw new ClaudeError('http_' + code, name + ' answered HTTP ' + code + ': ' + msg, false);
  }
}

function clip(s, max) {
  const t = (s == null ? '' : String(s)).trim();
  return t.length > max ? t.slice(0, max - 1).trim() + '…' : t;
}

function oneOf(value, allowed, fallback) {
  const v = String(value || '').toLowerCase();
  return allowed.find((a) => a.toLowerCase() === v) || fallback;
}

let REGIONS = null;
function isRegion(code) {
  try {
    if (!REGIONS) REGIONS = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    return !!REGIONS.of(code);
  } catch (e) {
    return /^[A-Z]{2}$/.test(code);
  }
}

/** Upper-case ISO 3166 codes or ONLINE, without duplicates, at most 8. */
function validCountries(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    if (out.length >= 8) break;
    const code = String(c || '').trim().toUpperCase();
    if ((code === 'ONLINE' || (/^[A-Z]{2}$/.test(code) && isRegion(code))) && !out.includes(code)) out.push(code);
  }
  return out;
}

function parse(raw, collections, parseDeadline) {
  let resp;
  try { resp = JSON.parse(raw); } catch (e) { throw new ClaudeError('schema', "Claude's answer could not be read. Retry to try again.", true); }
  if (resp.stop_reason === 'refusal') throw new ClaudeError('refusal', 'Claude declined to analyze this link.', false);
  if (resp.stop_reason === 'max_tokens') throw new ClaudeError('max_tokens', 'The analysis was cut off. Retry to try again.', false);
  const block = (resp.content || []).find((b) => b.type === 'text');
  if (!block) throw new ClaudeError('empty', 'Claude returned no analysis.', true);
  const a = parseAnalysis(block.text, collections, parseDeadline, 'Claude');
  const u = resp.usage || {};
  a.inputTokens = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  a.outputTokens = u.output_tokens || 0;
  return a;
}

/** Some models wrap JSON in a code fence even when asked not to. */
function stripFences(t) {
  let s = String(t || '').trim();
  if (s.startsWith('```')) {
    const nl = s.indexOf('\n');
    if (nl > 0) s = s.slice(nl + 1);
    if (s.endsWith('```')) s = s.slice(0, -3);
  }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  return a >= 0 && b > a ? s.slice(a, b + 1) : s;
}

/** Validates the JSON analysis any provider returned. */
function parseAnalysis(text, collections, parseDeadline, name) {
  let o;
  try { o = JSON.parse(String(text).trim()); } catch (e) { throw new ClaudeError('schema', name + "'s answer could not be read. Retry to try again.", true); }
  if (!o || typeof o !== 'object') throw new ClaudeError('schema', name + "'s answer could not be read. Retry to try again.", true);
  const a = {};
  a.title = clip(o.title, 140);
  a.summary = clip(o.summary, 600);
  a.contentType = oneOf(o.content_type, CONTENT_TYPES, 'other');
  a.topic = clip(o.topic, 40);
  const seen = [];
  for (const t of Array.isArray(o.tags) ? o.tags : []) {
    if (seen.length >= 6) break;
    const tag = String(t || '').trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-');
    if (tag && tag.length <= 32 && !seen.includes(tag)) seen.push(tag);
  }
  a.tags = seen;
  const cid = Number(o.suggested_existing_collection_id) || 0;
  a.suggestedCollectionId = cid > 0 && collections.some((c) => c.id === cid) ? cid : 0;
  const newName = clip(o.suggested_new_collection_name, 40);
  const dup = collections.some((c) => String(c.name).trim().toLowerCase() === newName.toLowerCase());
  a.suggestedNewName = a.suggestedCollectionId > 0 || !newName || dup ? null : newName;
  a.action = oneOf(o.recommended_action, ACTIONS, 'Read Later');
  const conf = Number(o.confidence);
  a.confidence = Number.isFinite(conf) ? Math.max(0, Math.min(1, conf)) : 0.5;
  a.contentSufficient = o.content_sufficient !== false;
  const dl = String(o.deadline || '').trim();
  a.deadline = parseDeadline(dl) ? dl : null;
  const effort = Number(o.effort_days) || 0;
  a.effortDays = a.deadline ? Math.max(0, Math.min(30, Math.round(effort))) : 0;
  a.steps = [];
  if (a.deadline && Array.isArray(o.prep_steps)) {
    for (const st of o.prep_steps) {
      if (a.steps.length >= 6) break;
      const t = clip(st, 90);
      if (t) a.steps.push(t);
    }
  }
  a.countries = validCountries(o.countries);
  a.inputTokens = 0;
  a.outputTokens = 0;
  return a;
}

/** Endpoint and headers for Gemini, DeepSeek and Grok. */
function otherEndpoint(provider, apiKey, model) {
  if (provider === 'gemini') {
    return { url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', headers: { 'x-goog-api-key': apiKey } };
  }
  const url = provider === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : 'https://api.x.ai/v1/chat/completions';
  return { url, headers: { authorization: 'Bearer ' + apiKey } };
}

function otherRequest(provider, model, userContent, languageRule) {
  const system = SYSTEM + '\n\nLanguage: ' + languageRule + JSON_FORMAT;
  if (provider === 'gemini') {
    return {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: userContent }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8000 }
    };
  }
  return { model, max_tokens: 8000, response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }] };
}

function parseOther(provider, raw, collections, parseDeadline) {
  const name = providerName(provider);
  let resp;
  try { resp = JSON.parse(raw); } catch (e) { throw new ClaudeError('schema', name + "'s answer could not be read. Retry to try again.", true); }
  let text = '', inTok = 0, outTok = 0;
  if (provider === 'gemini') {
    const cand = (resp.candidates || [])[0];
    if (!cand) {
      if (resp.promptFeedback && resp.promptFeedback.blockReason) throw new ClaudeError('refusal', name + ' declined to analyze this link.', false);
      throw new ClaudeError('empty', name + ' returned no analysis.', true);
    }
    if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw new ClaudeError('refusal', name + ' declined to analyze this link.', false);
    if (cand.finishReason === 'MAX_TOKENS') throw new ClaudeError('max_tokens', 'The analysis was cut off. Retry to try again.', false);
    text = ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
    const u = resp.usageMetadata || {};
    inTok = u.promptTokenCount || 0;
    outTok = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
  } else {
    const choice = (resp.choices || [])[0];
    if (!choice) throw new ClaudeError('empty', name + ' returned no analysis.', true);
    if (choice.finish_reason === 'length') throw new ClaudeError('max_tokens', 'The analysis was cut off. Retry to try again.', false);
    if (choice.finish_reason === 'content_filter') throw new ClaudeError('refusal', name + ' declined to analyze this link.', false);
    text = (choice.message && choice.message.content) || '';
    const u = resp.usage || {};
    inTok = u.prompt_tokens || 0;
    outTok = u.completion_tokens || 0;
  }
  if (!String(text).trim()) throw new ClaudeError('empty', name + ' returned no analysis.', true);
  const a = parseAnalysis(stripFences(text), collections, parseDeadline, name);
  a.inputTokens = inTok;
  a.outputTokens = outTok;
  return a;
}

async function postTo(url, headers, body, name) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180000);
  try {
    const res = await fetch(url, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, headers), body: JSON.stringify(body), signal: ctrl.signal });
    return { code: res.status, body: await res.text() };
  } catch (e) {
    throw new ClaudeError('network', 'Could not reach ' + name + '. Will retry when online.', true);
  } finally {
    clearTimeout(timer);
  }
}

async function analyze(provider, apiKey, model, userContent, languageRule, collections, parseDeadline) {
  if (provider && provider !== 'claude') {
    const name = providerName(provider);
    const ep = otherEndpoint(provider, apiKey, model);
    const r = await postTo(ep.url, ep.headers, otherRequest(provider, model, userContent, languageRule), name);
    checkStatus(r, name);
    return parseOther(provider, r.body, collections, parseDeadline);
  }
  const body = request(model, userContent, languageRule, true);
  const fallbacks = supportsFallbacks(model);
  let r = await post(apiKey, body, fallbacks);
  if (fallbacks && r.code === 400 && r.body.includes('fallback')) {
    delete body.fallbacks;
    r = await post(apiKey, body, false);
  }
  checkStatus(r);
  return parse(r.body, collections, parseDeadline);
}

async function testKey(apiKey, model) {
  try {
    const res = await fetch(MODELS_API + model, { headers: { 'x-api-key': apiKey, 'anthropic-version': VERSION } });
    const text = await res.text();
    if (res.status === 200) return 'ok';
    if (res.status === 401) return 'The API key was rejected. Check that it was copied completely.';
    if (res.status === 403) return 'This key does not have permission to use the API.';
    if (res.status === 404) return 'This key cannot access ' + model + '. Choose another model.';
    return 'Claude answered HTTP ' + res.status + ': ' + errorMessage(text);
  } catch (e) {
    return 'Could not reach Claude. Check your internet connection.';
  }
}

/** Checks the key and lists the models it can use: { ok, models } or { ok: false, error }. Costs nothing. */
async function listModels(provider, apiKey) {
  const name = providerName(provider);
  let url, headers;
  if (provider === 'gemini') { url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200'; headers = { 'x-goog-api-key': apiKey }; }
  else if (provider === 'deepseek') { url = 'https://api.deepseek.com/models'; headers = { authorization: 'Bearer ' + apiKey }; }
  else if (provider === 'grok') { url = 'https://api.x.ai/v1/models'; headers = { authorization: 'Bearer ' + apiKey }; }
  else { url = 'https://api.anthropic.com/v1/models?limit=100'; headers = { 'x-api-key': apiKey, 'anthropic-version': VERSION }; }
  try {
    const res = await fetch(url, { headers });
    const text = await res.text();
    if (res.status === 401 || res.status === 403 || (res.status === 400 && /api key/i.test(text))) {
      return { ok: false, error: name + ' rejected the API key. Check that it was copied completely.' };
    }
    if (res.status !== 200) return { ok: false, error: name + ' answered HTTP ' + res.status + ': ' + errorMessage(text) };
    const o = JSON.parse(text);
    let models;
    if (provider === 'gemini') {
      models = (o.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, '')).filter((id) => id.startsWith('gemini'));
    } else {
      models = (o.data || []).map((m) => String(m.id || '')).filter((id) => id && !/image|embed/.test(id));
    }
    return { ok: true, models };
  } catch (e) {
    return { ok: false, error: 'Could not reach ' + name + '. Check your internet connection.' };
  }
}

/** A new Claude chat asking the SaveMind connector to analyze one saved link right away. */
function chatUrl(uid, url) {
  const q = 'Using the SaveMind connector, analyze the link I just saved: call analyze_link with id "' + uid + '" and url "' + url + '".';
  return 'https://claude.ai/new?q=' + encodeURIComponent(q);
}

module.exports = { chatUrl, analyze, testKey, listModels, ClaudeError, PROMPT_VERSION, CONTENT_TYPES, ACTIONS, parse, parseOther,
  parseAnalysis, request, otherRequest, validCountries, PROVIDERS, isProvider, providerName, defaultModel, stripFences };
