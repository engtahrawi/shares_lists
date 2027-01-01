/* SaveMind interface. Data lives natively (SQLite); this page renders it through the SM bridge. */
(function () {
  'use strict';

  var ACTIONS = ['Read Later', 'Watch Later', 'Listen Later', 'Try Tool', 'Apply', 'Register', 'Buy', 'Review', 'Reference', 'Follow Up'];
  var TYPE_LABELS = {
    article: 'Article', video: 'Video', tool: 'Tool', code_repository: 'Repository', course: 'Course',
    opportunity: 'Opportunity', event: 'Event', social_post: 'Post', document: 'Document', product: 'Product',
    news: 'News', podcast: 'Podcast', other: 'Link'
  };
  var MODELS = [
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', desc: 'Best quality briefs and collection matching. Default.', price: [4, 20] },
    { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', desc: 'Faster, about half the cost of Opus.', price: [2, 10] },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', desc: 'Fastest and lowest cost.', price: [0.1, 0.5] }
  ];
  /** AI services that can analyze links. Keys and models are kept per service on each device. */
  var PROVIDERS = [
    { id: 'claude', name: 'Claude', by: 'Anthropic', site: 'console.anthropic.com', keyUrl: 'https://console.anthropic.com/settings/keys', ph: 'sk-ant-…',
      how: '1. Open console.anthropic.com and sign up.<br>2. Add a small amount of credit under Billing.<br>3. Create a key under API Keys and paste it here.',
      cost: 'Usage is billed to your Anthropic account, usually a few cents per link. A Claude Pro subscription does not include API use.' },
    { id: 'gemini', name: 'Gemini', by: 'Google', site: 'aistudio.google.com', keyUrl: 'https://aistudio.google.com/apikey', ph: 'AIza…',
      how: '1. Open aistudio.google.com and sign in with your Google account.<br>2. Choose Get API key, then Create API key.<br>3. Paste it here.',
      cost: 'Google offers a free tier with usage limits; above it, usage is billed to your Google Cloud account.' },
    { id: 'deepseek', name: 'DeepSeek', by: 'DeepSeek', site: 'platform.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys', ph: 'sk-…',
      how: '1. Open platform.deepseek.com and sign up.<br>2. Top up a small balance.<br>3. Create an API key and paste it here.',
      cost: 'Usage is paid from your DeepSeek balance, usually a fraction of a cent per link.' },
    { id: 'grok', name: 'Grok', by: 'xAI', site: 'console.x.ai', keyUrl: 'https://console.x.ai', ph: 'xai-…',
      how: '1. Open console.x.ai and sign in.<br>2. Add credit to your team.<br>3. Create an API key and paste it here.',
      cost: 'Usage is billed to your xAI account.' }
  ];
  /** Analysis by a scheduled task on the user's own Claude plan, instead of an API key. */
  var AGENT_MODE = { id: 'agent', name: 'My Claude plan', by: 'Anthropic', site: 'claude.ai', keyUrl: 'https://github.com/engtahrawi/shares_lists/blob/claude/zealous-dijkstra-4lv3i6/agent/README.md', ph: '',
    how: '', cost: 'No API key. A scheduled Claude task on your own plan analyzes waiting links about once an hour, within your plan\'s usage limits.' };
  var AGENT_WAIT_TEXT = 'Saved and read. Your scheduled Claude task analyzes it within the hour; the brief appears here by itself.';
  /** A new Claude chat asking the SaveMind connector to analyze this link now (same text as the apps' native code). */
  function claudeChatUrl(l) {
    var q = 'Using the SaveMind connector, analyze the link I just saved: call analyze_link with id "' + l.uid + '" and url "' + l.url + '".';
    return 'https://claude.ai/new?q=' + encodeURIComponent(q);
  }
  function analyzeNowButton(l) {
    return (S.settings.provider === 'agent' && l.uid && (isAgentWait(l) || l.status === 'queued'))
      ? '<button class="btn sec" data-act="analyzeInClaude" data-id="' + l.id + '">Analyze now in Claude ↗</button>' : '';
  }
  function isAgentWait(l) { return l.status === 'agent_wait' || l.status === 'agent_done'; }
  var agentKeyShown = '';
  function providerInfo(id) { return id === 'agent' ? AGENT_MODE : PROVIDERS.filter(function (p) { return p.id === id; })[0] || PROVIDERS[0]; }
  /** The AI service in use now, and the one that analyzed a given link. */
  function AI() { return (S.settings && S.settings.providerName) || 'Claude'; }
  function aiOf(l) { return (l && l.ai_by) || 'Claude'; }
  var modelChoices = {}; // provider -> models the saved key can use, after Test

  var COLORS = [
    ['#E6EBFF', '#2446E0'], ['#FFF1DB', '#8A5300'], ['#E3F4EA', '#1D6B3F'], ['#F1E6E6', '#8A2E2E'],
    ['#EEF0F4', '#3A3F4B'], ['#F3E8FF', '#6B3FA0'], ['#E0F2F7', '#0B6E82']
  ];

  var I = {
    home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 11 12 4l9 7v9H3z"/></svg>',
    inbox: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z"/></svg>',
    folder: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h7l2 2h9v11H3z"/></svg>',
    search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
    plus: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
    more: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    heart: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    heartOn: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    check: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    grid: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    globe: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    pin: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    doc: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg>',
    lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    bookmark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 3h10a2 2 0 0 1 2 2v16l-7-3.8L5 21V5a2 2 0 0 1 2-2z"/></svg>',
    plusSm: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    planner: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M8 14h3M8 17h6"/></svg>',
    grip: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    cal: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    chevron: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    searchSm: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
    link: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>'
  };

  // ------------------------------------------------------------------ state

  var S = { links: [], collections: [], settings: {}, version: '' };
  var nav = ['#/home'];
  var dirty = false;
  var searchState = { q: '', filter: 'all' };
  var addState = { url: '', context: '', copy: false, dup: null, error: '' };
  var planOpen = {};
  var refsOpen = {};
  var collMode = 'collections';
  var welcomeStep = 1;
  var countryFilter = 'open';
  var desk = false;
  var web = false;
  var dashTable = {};
  var paneId = null;
  var showMissed = false;
  var showCompleted = false;
  var advOpen = false; // advanced settings expanded
  var briefOpen = {}; // link id -> full brief shown
  var doneOpen = {}; // collection id -> completed section expanded
  var callbacks = {};
  var callbackSeq = 1;

  function load() {
    try { S = JSON.parse(SM.getState()); } catch (e) { /* keep last state */ }
    web = S.platform === 'web';
    desk = S.platform === 'mac' || (web && window.innerWidth >= 960);
    document.body.classList.toggle('web', web);
    document.body.classList.toggle('desk', desk);
  }
  /** Adding and analyzing links happens in the phone and Mac apps; the web dashboard reads and edits. */
  function canAnalyze() { return !web; }
  function deviceWord() {
    if (web) return 'browser'; return desk ? 'Mac' : 'phone'; }

  function linkById(id) {
    for (var i = 0; i < S.links.length; i++) if (S.links[i].id === id) return S.links[i];
    return null;
  }
  function collectionById(id) {
    if (id === null || id === undefined) return null;
    for (var i = 0; i < S.collections.length; i++) if (S.collections[i].id === id) return S.collections[i];
    return null;
  }
  function countIn(cid) {
    var n = 0;
    S.links.forEach(function (l) { if (!l.archived && l.collection_id === cid) n++; });
    return n;
  }
  /** Links in a collection (or the Inbox, for null) that are not archived and not completed. */
  function openIn(cid) {
    var n = 0;
    S.links.forEach(function (l) { if (!l.archived && l.collection_id === cid && !l.completed_at) n++; });
    return n;
  }
  /** "10/40 open", or "0 links" for an empty collection. */
  function openOfTotal(cid) {
    var n = countIn(cid);
    return n ? openIn(cid) + '/' + n + ' open' : '0 links';
  }
  function inboxItems() {
    return S.links.filter(function (l) { return !l.reviewed && !l.archived; });
  }

  // ---------------------------------------------------------------- helpers

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function domainOf(url) {
    var m = /^https?:\/\/([^\/?#:]+)/i.exec(url || '');
    var h = m ? m[1].toLowerCase() : (url || '');
    return h.replace(/^www\./, '').replace(/^m\./, '');
  }
  function shortUrl(url) { return String(url || '').replace(/^https?:\/\/(www\.)?/i, ''); }
  function ago(ms) {
    var d = Date.now() - ms;
    if (d < 60000) return 'just now';
    if (d < 3600000) return Math.floor(d / 60000) + 'm ago';
    if (d < 86400000) return Math.floor(d / 3600000) + 'h ago';
    var dt = new Date(ms), now = new Date();
    var y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (dt >= y) return 'Yesterday';
    return dateShort(ms);
  }
  function dateShort(ms) {
    var dt = new Date(ms);
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][dt.getMonth()];
    var s = dt.getDate() + ' ' + m;
    if (dt.getFullYear() !== new Date().getFullYear()) s += ' ' + dt.getFullYear();
    return s;
  }
  function titleOf(l) { return l.title || l.page_title || shortUrl(l.url); }
  function siteOf(l) { return l.site_name || domainOf(l.url); }
  function colorOf(c) { return COLORS[(c && c.color ? c.color : 0) % COLORS.length]; }
  function hashColor(s) {
    var h = 0; s = String(s || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return COLORS[Math.abs(h) % COLORS.length];
  }
  function initials(name) {
    var words = String(name || '').replace(/[!-\/:-@\[-`{-~\u00B7\u2010-\u2027]/g, ' ').trim().split(/\s+/);
    if (!words[0]) return '#';
    return (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase();
  }
  function isWatch(label) { return /watch|listen/i.test(label || ''); }
  function actionText(l) { return l.action_label || 'Open'; }
  function normalizeSearch(s) {
    return String(s || '').toLowerCase()
      .replace(/[ً-ْٰـ]/g, '')
      .replace(/[آأإٱ]/g, 'ا')
      .replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  }

  // -------------------------------------------------------------- deadlines

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function hasDeadline(l) { return l.deadline_at !== null && l.deadline_at !== undefined; }
  function startOfDay(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** Countdown, tone and label for a link's deadline, or null when it has none. */
  function isDone(l) { return !!l.completed_at; }

  // Application stages: interested -> preparing -> submitted -> accepted / not accepted.
  // Submitted and the two results count as done: the link leaves the Planner and its reminders stop.
  var STAGES = [['interested', 'Interested'], ['preparing', 'Preparing'], ['submitted', 'Submitted'], ['accepted', 'Accepted'], ['rejected', 'Not accepted']];
  var DONE_STAGES = ['submitted', 'accepted', 'rejected'];
  function isApplication(l) { return l.content_type === 'opportunity' || !!l.stage; }
  function stageName(st) {
    for (var i = 0; i < STAGES.length; i++) if (STAGES[i][0] === st) return STAGES[i][1];
    return '';
  }
  function stageOf(l) {
    if (stageName(l.stage) && (DONE_STAGES.indexOf(l.stage) >= 0) === isDone(l)) return l.stage;
    if (isDone(l)) return 'submitted';
    return l.progress || stepsDone(l) ? 'preparing' : 'interested';
  }
  function stageChip(l) {
    if (!isApplication(l)) return isDone(l) ? '<span class="chip donechip">✓ Complete</span>' : '';
    var st = stageOf(l);
    return '<span class="chip stage ' + st + '">' + (st === 'submitted' ? '✓ ' : st === 'accepted' ? '★ ' : '') + esc(stageName(st)) + '</span>';
  }

  function deadlineInfo(l) {
    if (!hasDeadline(l)) return null;
    if (isDone(l)) return { passed: true, days: 0, tone: 'done', label: isApplication(l) ? stageName(stageOf(l)) : 'Completed' };
    var passed = l.deadline_at < Date.now();
    var days = Math.round((startOfDay(l.deadline_at) - startOfDay(Date.now())) / 86400000);
    var tone = passed ? 'closed' : days <= 3 ? 'urgent' : days <= 14 ? 'soon' : 'later';
    var label = passed ? 'Closed' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days <= 3 ? days + ' days left' : days + ' days';
    return { passed: passed, days: days, tone: tone, label: label };
  }

  function deadlineFull(l) {
    var d = new Date(l.deadline_at);
    var s = WEEKDAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    if (l.deadline_has_time) s += ' · ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return s;
  }

  function dateTile(l, big) {
    var d = new Date(l.deadline_at);
    var info = deadlineInfo(l);
    return '<div class="dtile ' + info.tone + (big ? ' big' : '') + '" aria-hidden="true"><span class="m">' + MONTHS[d.getMonth()].toUpperCase()
      + '</span><span class="d">' + d.getDate() + '</span></div>';
  }

  function deadlineChip(l) {
    var info = deadlineInfo(l);
    return info ? '<span class="dchip ' + info.tone + '">' + esc(info.label) + '</span>' : '';
  }

  /** Upcoming deadlines first (soonest first), then passed ones (most recent first). */
  function byDeadline(a, b) {
    var now = Date.now(), pa = a.deadline_at < now, pb = b.deadline_at < now;
    if (pa !== pb) return pa ? 1 : -1;
    return pa ? b.deadline_at - a.deadline_at : a.deadline_at - b.deadline_at;
  }

  function upcomingDeadlines() {
    var now = Date.now();
    return S.links.filter(function (l) { return !l.archived && !isDone(l) && hasDeadline(l) && l.deadline_at >= now; })
      .sort(function (a, b) { return a.deadline_at - b.deadline_at; });
  }

  function deadlineRow(l) {
    var col = collectionById(l.collection_id);
    return '<button class="drow" data-act="open" data-id="' + l.id + '">' + dateTile(l, false)
      + '<div class="col grow"><p class="t clamp2" dir="auto">' + esc(titleOf(l)) + '</p>'
      + '<span class="src" dir="auto">' + esc(col ? col.name : 'Inbox') + (l.action_label ? ' · ' + esc(l.action_label) : '') + '</span></div>'
      + deadlineChip(l) + '</button>';
  }

  function expectsDeadline(l) { return l.content_type === 'opportunity' || l.content_type === 'event' || l.content_type === 'course'; }

  function deadlineBlock(l) {
    var info = deadlineInfo(l);
    if (!info) {
      if (!expectsDeadline(l)) return '';
      return '<section class="dblock none" aria-label="Deadline"><div class="col grow"><span class="dlabel">Deadline</span>'
        + '<span class="s">' + (l.status === 'analyzed' || l.status === 'partial' ? 'No deadline found in this link.' : 'Not known yet.') + '</span></div>'
        + '<button class="btn sec" style="min-height:38px" data-act="deadline" data-id="' + l.id + '">Add deadline</button></section>';
    }
    var src = l.deadline_source === 'user' ? 'Set by you' : 'Found by ' + aiOf(l);
    if (l.remind_days && !info.passed) src += ' · Reminder ' + (l.remind_days === 7 ? '1 week' : l.remind_days + ' days') + ' before';
    return '<section class="dblock ' + info.tone + '" aria-label="Deadline">' + dateTile(l, true)
      + '<div class="col grow" style="gap:4px"><span class="dlabel">Deadline · ' + esc(info.label) + '</span>'
      + '<span class="dfull">' + esc(deadlineFull(l)) + '</span><span class="src">' + esc(src) + '</span></div>'
      + '<button class="btn sec" style="min-height:36px;padding:0 12px;align-self:flex-start" data-act="deadline" data-id="' + l.id + '" aria-label="Edit deadline">Edit</button></section>';
  }

  // -------------------------------------------------------------- dashboard

  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function mondayOf(ms) {
    var d = new Date(startOfDay(ms));
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }
  function addDays(ms, n) { var d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); }
  function dueIn(l) { return Math.round((startOfDay(l.deadline_at) - startOfDay(Date.now())) / DAY); }
  function relDay(l) { var d = dueIn(l); return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : 'in ' + d + ' days'; }

  function tableToggle(key) {
    return '<button class="link" data-act="dashTable" data-v="' + key + '">' + (dashTable[key] ? 'Chart view' : 'Table view') + '</button>';
  }

  function kpi(label, value, sub, color) {
    return '<div class="kpi"><span class="kl">' + esc(label) + '</span><span class="kv"' + (color ? ' style="color:' + color + '"' : '') + '>' + esc(value) + '</span>'
      + '<span class="src clamp2" dir="auto">' + esc(sub) + '</span></div>';
  }

  function viewDashboard() {
    var now = new Date();
    var opps = S.links.filter(function (l) { return !l.archived && (needsCountry(l) || hasDeadline(l)); });
    var open = opps.filter(isOpen);
    var countries = {};
    open.forEach(function (l) { countriesOf(l).forEach(function (c) { countries[c] = (countries[c] || 0) + 1; }); });
    var nCountries = Object.keys(countries).length;
    var soon = open.filter(function (l) { return hasDeadline(l) && dueIn(l) < 7; }).sort(function (a, b) { return a.deadline_at - b.deadline_at; });
    var apps = S.links.filter(function (l) { return !l.archived && isApplication(l); });
    var waitingN = apps.filter(function (l) { return stageOf(l) === 'submitted'; }).length;
    var acceptedN = apps.filter(function (l) { return stageOf(l) === 'accepted'; }).length;
    var stepsTotal = 0, stepsDone = 0;
    open.forEach(function (l) {
      stepsTotal += stepsOf(l).length;
      stepsDone += stepsOf(l).filter(function (x) { return x.d; }).length;
    });
    var name = S.settings.name || '';
    var greet = now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening';

    var h = '<div class="body dash"><div class="row between' + (desk ? ' wrap" style="align-items:flex-end;gap:12px">' : '" style="align-items:flex-start;gap:12px">') + '<div class="col" style="gap:2px">'
      + '<span class="s">' + WEEKDAYS[now.getDay()] + ', ' + now.getDate() + ' ' + MONTH_NAMES[now.getMonth()] + '</span>'
      + '<h1 class="h1" dir="auto">' + esc(greet + (name ? ', ' + name : '')) + '</h1></div>'
      + (desk ? '<button class="btn pri" style="background:var(--ink);min-height:40px" data-tab="#/planner">Open Planner</button>'
        : '<div class="row"><button class="avatar" style="background:var(--soft);color:var(--ink)" data-act="search" aria-label="Search">' + I.searchSm + '</button>'
        + '<button class="avatar" data-act="settings" aria-label="Settings">' + esc(initials(name || 'S').charAt(0)) + '</button></div>') + '</div>';

    if (canAnalyze() && !S.settings.hasKey) h += keyNotice();
    var pending = inboxItems().length;
    if (pending) {
      h += '<button class="hero" data-tab="#/inbox"><div><p class="k">Inbox</p><p class="v">' + pending + ' to review</p></div><span class="btn">Review</span></button>';
    }

    if (!opps.length) {
      h += '<div class="card empty"><div class="big">' + I.grid + '</div><p class="t">Your dashboard fills up as you save opportunities</p>'
        + '<p class="s">' + (web ? 'Save links with the SaveMind app on Android or Mac; they appear here within seconds.' : 'Share an opportunity to SaveMind or add a link.') + '</p>'
        + (canAnalyze() ? '<button class="btn pri" data-act="add">+ Add Link</button>' : '') + '</div>';
      return h + homeTail() + '</div>';
    }

    var prepN = apps.filter(function (l) { return stageOf(l) === 'preparing'; }).length;
    var interN = apps.filter(function (l) { return stageOf(l) === 'interested' && isOpen(l); }).length;
    h += '<section class="kpis k3" aria-label="Summary">'
      + kpiBtn('data-tab="#/planner"', 'Closing this week', String(soon.length), soon.length ? 'next: ' + titleOf(soon[0]) + ', ' + relDay(soon[0]) : 'nothing closes this week', soon.length ? 'var(--red)' : '', 'urgent')
      + kpiBtn('data-act="stageFilter" data-v="submitted"', 'Awaiting result', String(waitingN), acceptedN ? 'submitted · ' + acceptedN + ' accepted so far' : 'submitted, no answer yet', '', 'wait')
      + kpiBtn('data-act="stageFilter" data-v="preparing"', 'In preparation', String(prepN), interN ? interN + ' more you are interested in, not started' : 'you are working on these', '', 'prep')
      + '</section>';

    h += favoritesCard();
    h += '<div class="dgrid">' + upNextCard() + calendarCard() + '</div>';
    h += '<div class="dgrid">' + pipelineCard(apps) + countryCard(countries) + '</div>';
    return h + homeTail() + '</div>';
  }

  function kpiBtn(attrs, label, value, sub, color, kind) {
    return '<button class="kpi kbtn ' + kind + '" ' + attrs + '><span class="kl">' + esc(label) + '</span><span class="kv"' + (color ? ' style="color:' + color + '"' : '') + '>' + esc(value) + '</span>'
      + '<span class="src clamp2" dir="auto">' + esc(sub) + '</span></button>';
  }

  /** Favorite links as cards, each with the last "Where I am" note. */
  function favoritesCard() {
    var favs = S.links.filter(function (l) { return l.favorite && !l.archived; }).sort(function (a, b) {
      var ad = isDone(a), bd = isDone(b);
      if (ad !== bd) return ad ? 1 : -1;
      var ah = hasDeadline(a) && !ad, bh = hasDeadline(b) && !bd;
      if (ah !== bh) return ah ? -1 : 1;
      return ah ? a.deadline_at - b.deadline_at : (b.progress_at || b.saved_at) - (a.progress_at || a.saved_at);
    });
    if (!favs.length) return '';
    var h = '<section aria-label="Favorites" class="col" style="gap:10px"><div class="row between"><h2 class="h2">' + I.heartOn + ' Favorites</h2>'
      + '<button class="link" data-go="#/c/fav">See all ' + favs.length + '</button></div><div class="favgrid">';
    h += favs.slice(0, desk ? 6 : 4).map(function (l) {
      return '<button class="card favcard tap" data-act="open" data-id="' + l.id + '"><div class="row" style="gap:12px;align-items:flex-start">'
        + (hasDeadline(l) ? dateTile(l, false) : thumb(l))
        + '<div class="col grow" style="gap:4px;min-width:0"><p class="t clamp2" dir="auto">' + esc(titleOf(l)) + '</p>'
        + '<div class="row wrap" style="gap:6px">' + (stageChip(l) || '') + (hasDeadline(l) && !isDone(l) ? '<span class="src">Closes ' + esc(shortDate(l.deadline_at)) + ' · ' + relDay(l) + '</span>' : '') + '</div></div></div>'
        + (l.progress
          ? '<p class="favnote" dir="auto"><span class="favwhen">' + I.pin + 'Last update · ' + esc(ago(l.progress_at || l.updated_at)) + '</span><span class="clamp2">' + esc(l.progress) + '</span></p>'
          : '<p class="favnote empty"><span class="favwhen">' + I.pin + 'No update written yet</span></p>')
        + '</button>';
    }).join('');
    return h + '</div></section>';
  }

  /** Collections and recent links, under the dashboard on Home. */
  function homeTail() {
    var deadlines = upcomingDeadlines();
    var h = '';
    var cols = S.collections.filter(function (c) { return countIn(c.id) > 0; })
      .sort(function (a, b) { return countIn(b.id) - countIn(a.id); }).slice(0, desk ? 6 : 4);
    if (cols.length) {
      h += '<div class="row between"><h3 class="h2">Collections</h3><button class="link" data-tab="#/collections">See all</button></div>';
      h += '<div class="grid2' + (desk ? ' grid3' : '') + '">' + cols.map(function (c) {
        var col = colorOf(c);
        var n = countIn(c.id);
        var due = deadlines.filter(function (l) { return l.collection_id === c.id; }).length;
        return '<button class="card tap" data-go="#/c/' + c.id + '"><div class="tile" style="background:' + col[0] + ';color:' + col[1] + '">'
          + esc(initials(c.name)) + '</div><p class="t clamp2" dir="auto">' + esc(c.name) + '</p><span class="src">'
          + openOfTotal(c.id) + (due ? ' · ' + due + ' deadline' + (due === 1 ? '' : 's') : '') + '</span></button>';
      }).join('') + '</div>';
    }
    var recent = S.links.filter(function (l) { return !l.archived; }).slice(0, desk ? 8 : 10);
    if (recent.length) {
      h += '<div class="row between"><h3 class="h2">Recently saved</h3><button class="link" data-act="search">Search</button></div>';
      h += '<div class="col" style="gap:10px">' + recent.map(function (l) { return linkRow(l); }).join('') + '</div>';
    }
    return h;
  }

  /** How many applications sit at each stage. */
  function pipelineCard(apps) {
    var counts = {};
    STAGES.forEach(function (s) { counts[s[0]] = 0; });
    apps.forEach(function (l) { counts[stageOf(l)]++; });
    var h = '<section class="card dcard" aria-label="Applications by stage"><div class="row between"><h2 class="h2">Applications by stage</h2>' + (apps.length ? tableToggle('pipe') : '') + '</div>';
    if (!apps.length) return h + '<p class="s">Opportunities you save appear here, from interested to the final result.</p></section>';
    if (dashTable.pipe) {
      return h + '<table class="dtable"><thead><tr><th>Stage</th><th>Applications</th></tr></thead><tbody>' + STAGES.map(function (s) {
        return '<tr><td>' + esc(s[1]) + '</td><td>' + counts[s[0]] + '</td></tr>';
      }).join('') + '</tbody></table></section>';
    }
    var max = Math.max.apply(null, STAGES.map(function (s) { return counts[s[0]]; })) || 1;
    return h + '<div class="hbars">' + STAGES.map(function (s) {
      var n = counts[s[0]];
      return '<button class="hrow" data-act="stageFilter" data-v="' + s[0] + '" data-tip="' + esc(s[1] + ': ' + n) + '"><span class="hl">' + esc(s[1]) + '</span>'
        + '<span class="htrack"><span class="hbar' + (n ? '' : ' zero') + '" style="width:' + (n ? 100 * n / max : 0) + '%"></span></span><span class="hv">' + n + '</span></button>';
    }).join('') + '</div><span class="src">Tap a stage to list its applications.</span></section>';
  }

  function calendarCard() {
    var start = mondayOf(Date.now());
    var today = startOfDay(Date.now());
    var byDay = {};
    S.links.forEach(function (l) {
      if (l.archived || !hasDeadline(l)) return;
      var k = startOfDay(l.deadline_at);
      (byDay[k] = byDay[k] || []).push(l);
    });
    var h = '<section class="card dcard" aria-label="Deadlines, next 5 weeks"><div class="row between"><h2 class="h2">Deadlines, next 5 weeks</h2>' + tableToggle('cal') + '</div>';
    var i, d;
    if (dashTable.cal) {
      var rows = [];
      for (i = 0; i < 35; i++) (byDay[startOfDay(addDays(start, i))] || []).forEach(function (l) { rows.push(l); });
      h += rows.length ? '<table class="dtable"><thead><tr><th>Date</th><th>Opportunity</th><th>Status</th></tr></thead><tbody>' + rows.map(function (l) {
        return '<tr><td>' + esc(shortDate(l.deadline_at)) + '</td><td dir="auto">' + esc(titleOf(l)) + '</td><td>' + esc(deadlineInfo(l).label) + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="s">No deadlines in the next 5 weeks.</p>';
      return h + '</section>';
    }
    h += '<div class="cal cal-head" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="cal">';
    for (i = 0; i < 35; i++) {
      d = startOfDay(addDays(start, i));
      var dt = new Date(d);
      var label = (dt.getDate() === 1 || i === 0) ? dt.getDate() + ' ' + MONTHS[dt.getMonth()] : String(dt.getDate());
      var items = byDay[d] || [];
      h += '<div class="cday' + (d === today ? ' today' : '') + (d < today ? ' past' : '') + '"><span>' + label + (d === today ? ' · today' : '') + '</span>'
        + items.slice(0, 2).map(function (l) {
          return '<button class="cpill ' + deadlineInfo(l).tone + '" data-act="open" data-id="' + l.id + '" data-tip="' + esc(titleOf(l) + ' · ' + deadlineFull(l)) + '" dir="auto">' + esc(titleOf(l)) + '</button>';
        }).join('') + (items.length > 2 ? '<span class="src">+' + (items.length - 2) + ' more</span>' : '') + '</div>';
    }
    h += '</div><div class="row wrap legend" style="gap:14px"><span><i style="background:var(--red)"></i>3 days or less</span>'
      + '<span><i style="background:var(--amber-soft);border:1px solid #C27A12"></i>4 to 14 days</span>'
      + '<span><i style="background:var(--soft);border:1px solid #B0B5C0"></i>Later</span></div>';
    return h + '</section>';
  }


  function countryCard(countries) {
    var list = Object.keys(countries).map(function (c) { return { c: c, n: countries[c] }; })
      .sort(function (a, b) { return b.n - a.n; }).slice(0, 8);
    var h = '<section class="card dcard" aria-label="Open opportunities by country"><div class="row between"><h2 class="h2">Open opportunities by country</h2>' + (list.length ? tableToggle('country') : '') + '</div>';
    if (!list.length) return h + '<p class="s">Countries appear when ' + AI() + ' labels your opportunities.</p></section>';
    if (dashTable.country) {
      return h + '<table class="dtable"><thead><tr><th>Country</th><th>Open</th></tr></thead><tbody>' + list.map(function (x) {
        return '<tr><td>' + esc(countryName(x.c)) + '</td><td>' + x.n + '</td></tr>';
      }).join('') + '</tbody></table></section>';
    }
    var max = list[0].n;
    return h + '<div class="hbars">' + list.map(function (x) {
      return '<button class="hrow" data-go="#/country/' + esc(x.c) + '" data-tip="' + esc(countryName(x.c) + ': ' + x.n + ' open') + '"><span class="hl">' + esc(countryName(x.c)) + '</span>'
        + '<span class="htrack"><span class="hbar" style="width:' + (100 * x.n / max) + '%"></span></span><span class="hv">' + x.n + '</span></button>';
    }).join('') + '</div></section>';
  }

  function upNextCard() {
    var order = plannerOrder().slice(0, 5);
    var h = '<section class="card dcard" aria-label="Up next"><div class="row between"><h2 class="h2">Up next</h2><button class="link" data-tab="#/planner">All in Planner</button></div>';
    if (!order.length) return h + '<p class="s">No open deadlines.</p></section>';
    return h + '<div class="dlist" style="box-shadow:none">' + order.map(function (x, n) { return planRow(x, n + 1); }).join('') + '</div></section>';
  }

  function viewLogin() {
    var acc = S.account || {};
    var points = ['See every deadline on a calendar, colored by how close it is.',
      'Spot overloaded weeks before they happen and start the right application first.',
      'Same account as the SaveMind app on Android and Mac. Changes sync both ways.'];
    return '<div class="login"><section class="lpitch" aria-label="About SaveMind"><div class="row" style="gap:12px"><span class="slogo" style="width:40px;height:40px;border-radius:11px">' + I.bookmark + '</span>'
      + '<span style="font-family:var(--display);font-size:24px;font-weight:800">SaveMind</span></div>'
      + '<h1 class="h1 lhead">Every opportunity you saved, planned on one screen.</h1><div class="col" style="gap:14px">'
      + points.map(function (t, i) { return '<div class="row" style="gap:12px;align-items:flex-start"><span class="lnum">' + (i + 1) + '</span><span style="opacity:.9;line-height:1.5">' + t + '</span></div>'; }).join('')
      + '</div></section><section class="lform" aria-label="Sign in"><div class="card" style="max-width:400px;width:100%;padding:28px;gap:12px;box-sizing:border-box">'
      + '<h2 class="h1" style="font-size:26px">Sign in</h2><p class="s">Use the email and password from your SaveMind app.</p>'
      + (acc.available ? '<label class="lbl" for="accEmail">Email</label><input id="accEmail" class="inp" type="email" autocomplete="username" autocapitalize="off" spellcheck="false">'
        + '<label class="lbl" for="accPass">Password</label><input id="accPass" class="inp" type="password" autocomplete="current-password">'
        + '<button class="btn pri" data-act="signIn">Sign in</button><span id="authResult" class="src" role="status"></span>'
        + '<div class="row" style="gap:10px"><span style="flex:1;height:1px;background:var(--line)"></span><span class="src">New to SaveMind?</span><span style="flex:1;height:1px;background:var(--line)"></span></div>'
        + '<button class="btn sec" data-act="signUp">Create an account</button>'
        : '<p class="bad">Sync is not set up for this site.</p>')
      + '<a class="link" href="guide.html" target="_blank" rel="noopener" style="text-align:center">How SaveMind works: read the guide (Arabic)</a>'
      + '<p class="src">Your links are stored on the SaveMind sync server and visible only to your account. Save new links with the Android or Mac app; they appear here within seconds.</p>'
      + '</div></section></div>';
  }

  // ---------------------------------------------------------------- welcome

  function needsWelcome() { return !web && !S.settings.onboarded; }

  function welcomeDots() {
    return '<div class="row" style="gap:6px;justify-content:center" aria-label="Step ' + welcomeStep + ' of 3">'
      + [1, 2, 3].map(function (n) { return '<span class="wdot' + (n === welcomeStep ? ' on' : '') + '"></span>'; }).join('') + '</div>';
  }

  function viewWelcome() {
    var st = S.settings, acc = S.account || {};
    var h = '<div class="body welcome">' + welcomeDots();
    if (welcomeStep === 1) {
      h += '<div class="col" style="align-items:center;gap:10px;text-align:center;padding-top:8px"><span class="slogo" style="width:64px;height:64px;border-radius:18px">' + I.bookmark + '</span>'
        + '<h1 class="h1">Welcome to SaveMind</h1><p class="s">Save links from any app. ' + AI() + ' writes a short brief, finds deadlines, files each link and plans which opportunity to work on first.</p></div>'
        + '<div class="card" style="gap:10px">'
        + '<div class="row" style="gap:10px;align-items:flex-start"><span class="wnum">1</span><span class="s">Share a link from WhatsApp, LinkedIn, YouTube or your browser and choose SaveMind' + (desk ? ', or press + Add link.' : '.') + '</span></div>'
        + '<div class="row" style="gap:10px;align-items:flex-start"><span class="wnum">2</span><span class="s">' + AI() + ' reads it and suggests a collection, a deadline, a country and the next step.</span></div>'
        + '<div class="row" style="gap:10px;align-items:flex-start"><span class="wnum">3</span><span class="s">The Planner shows what to start today so deadlines never pile up.</span></div></div>'
        + '<label class="lbl" for="wName">What should SaveMind call you?</label>'
        + '<input id="wName" class="inp" dir="auto" maxlength="40" autocomplete="given-name" placeholder="Your first name" value="' + esc(st.name || '') + '">'
        + '<div style="flex:1"></div><button class="btn pri big" data-act="wNext1">Continue</button>';
    } else if (welcomeStep === 2) {
      var wp = providerInfo(st.provider || 'claude');
      h += '<div class="col" style="gap:6px"><h1 class="h1" style="font-size:26px">Connect your AI</h1>'
        + '<p class="s">SaveMind uses an AI service to read links. Choose one; it needs your own API key. You can switch later in Settings.</p></div>'
        + '<div class="seg wrap">' + PROVIDERS.map(function (p) {
          return '<button class="' + (wp.id === p.id ? 'on' : '') + '" data-act="provider" data-v="' + p.id + '">' + esc(p.name) + '</button>';
        }).join('') + '</div>'
        + '<div class="card" style="gap:8px"><p class="t" style="font-size:14px">How to get a ' + esc(wp.name) + ' key</p>'
        + '<p class="s">' + wp.how + '</p><p class="src">' + esc(wp.cost) + '</p>'
        + '<button class="link" style="text-align:start" data-act="getKey">Open ' + esc(wp.site) + ' ↗</button></div>';
      if (st.hasKey) {
        h += '<p class="ok">Key saved: ' + esc(st.keyHint) + '</p>';
      } else {
        h += '<label class="lbl" for="setKey">' + esc(wp.name) + ' API key</label><input id="setKey" class="inp" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(wp.ph) + '">'
          + '<span id="keyResult" class="src">The key is encrypted on this ' + deviceWord() + ' and never synced.</span>';
      }
      h += '<div style="flex:1"></div>'
        + (st.hasKey ? '<button class="btn pri big" data-act="wNext2">Continue</button>'
          : '<button class="btn pri big" data-act="wSaveKey">Save key and continue</button><button class="btn ghost" data-act="wNext2">Skip for now. Links are still saved.</button>');
    } else {
      h += '<div class="col" style="gap:6px"><h1 class="h1" style="font-size:26px">Sync (optional)</h1>'
        + '<p class="s">Use SaveMind on your phone and Mac with the same links. Without an account, everything stays on this ' + deviceWord() + ' only.</p></div>';
      if (acc.signedIn) {
        h += '<div class="card"><p class="ok">Signed in as ' + esc(acc.email) + '</p><p class="s">Your links sync automatically.</p></div>';
      } else if (acc.available) {
        h += '<div class="card" style="gap:10px"><label class="lbl" for="accEmail">Email</label><input id="accEmail" class="inp" type="email" autocomplete="username" autocapitalize="off" spellcheck="false">'
          + '<label class="lbl" for="accPass">Password</label><input id="accPass" class="inp" type="password" autocomplete="new-password" placeholder="At least 6 characters">'
          + '<div class="row"><button class="btn sec flex1" data-act="signIn">Sign in</button><button class="btn pri flex1" data-act="signUp">Create account</button></div>'
          + '<span id="authResult" class="src"></span></div>'
          + '<p class="src">Synced links are stored on the SaveMind sync server (Supabase), run by the person who shared this app with you. Access rules let each account read only its own links. Your ' + AI() + ' key is never uploaded.</p>';
      }
      h += '<div style="flex:1"></div><button class="btn pri big" data-act="wDone">' + (acc.signedIn ? 'Start using SaveMind' : 'Use on this ' + deviceWord() + ' only') + '</button>';
    }
    return h + '</div>';
  }

  function finishWelcome() {
    saveSettings({ onboarded: true });
    S.settings.onboarded = true;
    welcomeStep = 1;
    nav = ['#/home'];
    render(true);
  }

  // -------------------------------------------------------------- countries

  var ISO_CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
  var COUNTRY_TYPES = ['opportunity', 'event', 'course'];
  var regionNames = null;
  try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { regionNames = null; }

  function countryName(code) {
    if (code === 'ONLINE') return 'Online / anywhere';
    if (code === 'NONE') return 'No country yet';
    try { return (regionNames && regionNames.of(code)) || code; } catch (e) { return code; }
  }
  function countriesOf(l) { return Array.isArray(l.countries) ? l.countries : []; }
  function needsCountry(l) { return COUNTRY_TYPES.indexOf(l.content_type) >= 0; }
  function countryTile(code, big) {
    var c = code === 'ONLINE' ? ['#E0F2F7', '#0B6E82'] : code === 'NONE' ? ['#EEF0F4', '#5B6070'] : hashColor(code);
    var inner = code === 'ONLINE' ? I.globe : code === 'NONE' ? '?' : esc(code);
    return '<span class="ctile' + (big ? ' big' : '') + '" style="background:' + c[0] + ';color:' + c[1] + '">' + inner + '</span>';
  }
  function countryLabel(l) {
    var list = countriesOf(l);
    if (!list.length) return '';
    var names = list.slice(0, 2).map(countryName).join(', ');
    return list.length > 2 ? names + ' +' + (list.length - 2) : names;
  }
  /** Links grouped by country: [{code, links}] sorted by size, Online last, then those with no country. */
  function countryGroups() {
    var map = {};
    S.links.forEach(function (l) {
      if (l.archived) return;
      countriesOf(l).forEach(function (c) { (map[c] = map[c] || []).push(l); });
    });
    var groups = Object.keys(map).filter(function (c) { return c !== 'ONLINE'; })
      .map(function (c) { return { code: c, links: map[c] }; })
      .sort(function (a, b) { return b.links.length - a.links.length || countryName(a.code).localeCompare(countryName(b.code)); });
    if (map.ONLINE) groups.push({ code: 'ONLINE', links: map.ONLINE });
    var none = S.links.filter(function (l) { return !l.archived && needsCountry(l) && !countriesOf(l).length; });
    if (none.length) groups.push({ code: 'NONE', links: none });
    return groups;
  }
  function isOpen(l) { return !isDone(l) && (!hasDeadline(l) || l.deadline_at >= Date.now()); }
  function nextClose(links) {
    var next = null;
    links.forEach(function (l) { if (hasDeadline(l) && l.deadline_at >= Date.now() && (next === null || l.deadline_at < next.deadline_at)) next = l; });
    return next;
  }

  function viewCountriesList() {
    var groups = countryGroups();
    if (!groups.length) {
      return '<div class="empty"><div class="big">' + I.globe + '</div><p class="t">No countries yet</p>'
        + '<p class="s">' + AI() + ' labels opportunities, events and courses with the country where they take place. Save one to see it here.</p></div>';
    }
    return groups.map(function (g) {
      var open = g.links.filter(isOpen).length;
      var next = nextClose(g.links);
      var sub = g.code === 'NONE' ? g.links.length + ' saved before countries were added'
        : g.links.length + ' opportunit' + (g.links.length === 1 ? 'y' : 'ies') + ' · ' + (open ? open + ' open' : 'closed');
      return '<button class="card rowcard tap" data-go="#/country/' + g.code + '">' + countryTile(g.code, true)
        + '<div class="col grow"><p class="t">' + esc(countryName(g.code)) + '</p><span class="src">' + esc(sub) + '</span></div>'
        + (next ? '<span class="dchip ' + deadlineInfo(next).tone + '">Next: ' + esc(shortDate(next.deadline_at)) + '</span>' : '') + '</button>';
    }).join('');
  }

  function viewCountry(code) {
    var g = countryGroups().filter(function (x) { return x.code === code; })[0];
    var links = g ? g.links : [];
    var open = links.filter(isOpen);
    var finished = links.filter(isDone).sort(function (a, b) { return b.completed_at - a.completed_at; });
    var shown = (countryFilter === 'open' && code !== 'NONE' ? open : links.filter(function (l) { return !isDone(l); })).slice().sort(function (a, b) {
      var ah = hasDeadline(a), bh = hasDeadline(b);
      if (ah !== bh) return ah ? -1 : 1;
      return ah ? byDeadline(a, b) : b.saved_at - a.saved_at;
    });
    var h = '<div class="body"><div class="topbar"><button class="btn sec icon" data-act="back" aria-label="Back">' + I.back + '</button></div>'
      + '<div class="row" style="gap:12px">' + countryTile(code, true) + '<div class="col"><h1 class="h1" style="font-size:28px">' + esc(countryName(code)) + '</h1>'
      + '<span class="s">' + links.length + ' opportunit' + (links.length === 1 ? 'y' : 'ies') + (code === 'NONE' ? '' : ' · ' + open.length + ' open') + '</span></div></div>';
    if (code === 'NONE') {
      var mine = links.filter(function (l) { return ['analyzed', 'partial', 'failed'].indexOf(l.status) >= 0 && !l.countries_locked; }).length;
      h += '<div class="card" style="gap:8px"><p class="s">These were saved before countries were added. ' + AI() + ' can read them again and add their countries; each costs one analysis. You can also set a country by hand on each one.</p>'
        + (mine && canAnalyze() ? '<button class="btn sec" data-act="countryReanalyze">Analyze ' + (mine === 1 ? 'it' : 'all ' + mine) + '</button>' : '') + '</div>';
    } else {
      h += '<div class="row" style="gap:6px"><button class="chip' + (countryFilter === 'open' ? ' ink' : '') + '" data-act="countryFilter" data-v="open">Open (' + open.length + ')</button>'
        + '<button class="chip' + (countryFilter === 'all' ? ' ink' : '') + '" data-act="countryFilter" data-v="all">All (' + links.length + ')</button></div>';
    }
    function countryRow(l) {
      var others = countriesOf(l).filter(function (c) { return c !== code; });
      var col = collectionById(l.collection_id);
      var sub = (col ? col.name : 'Inbox') + (others.length ? ' · also ' + others.map(countryName).join(', ') : '');
      var p = planOf(l);
      return '<button class="drow" data-act="open" data-id="' + l.id + '">' + (hasDeadline(l) ? dateTile(l, false) : thumb(l))
        + '<div class="col grow"><p class="t clamp2" dir="auto">' + esc(titleOf(l)) + '</p><span class="src" dir="auto">' + esc(sub) + '</span></div>'
        + (p ? planChip(l, p) : stageChip(l)) + '</button>';
    }
    if (!shown.length) {
      h += '<div class="empty"><p class="s">' + (!links.length ? 'Nothing here yet.' : finished.length === links.length ? 'Everything here is complete.'
        : countryFilter === 'open' ? 'All of them have closed. Switch to All to see them.' : 'Nothing here yet.') + '</p></div>';
    } else {
      h += '<div class="dlist">' + shown.map(countryRow).join('') + '</div>';
    }
    if (finished.length) {
      var key = 'country:' + code, openDone = !!doneOpen[key];
      h += '<button class="donehead" data-act="doneToggle" data-v="' + esc(key) + '" aria-expanded="' + openDone + '">'
        + '<span class="chev' + (openDone ? ' open' : '') + '">' + I.chevron + '</span><span class="grow">Completed</span><span class="sbadge done">' + finished.length + '</span></button>';
      if (openDone) h += '<div class="dlist">' + finished.map(countryRow).join('') + '</div>';
    }
    return h + '</div>';
  }

  function countrySheet(id) {
    var l = linkById(id);
    if (!l) return;
    var selected = countriesOf(l).slice();
    var used = {};
    S.links.forEach(function (x) { if (x.id !== id) countriesOf(x).forEach(function (c) { used[c] = true; }); });
    var hint = !selected.length ? 'Choose every country where this opportunity takes place.'
      : l.countries_locked ? 'You set these countries. ' + aiOf(l) + ' will not change them.'
      : aiOf(l) + ' found ' + selected.map(countryName).join(', ') + '. Choose every country where the opportunity takes place.';
    var html = '<p class="h2">Countries</p><p class="s">' + esc(hint) + '</p>'
      + '<label class="lbl" for="cSearch" style="position:absolute;left:-9999px">Search countries</label>'
      + '<input id="cSearch" class="inp" placeholder="Search countries" autocomplete="off">'
      + '<div id="cList" class="col" style="gap:0"></div>'
      + '<div class="row"><button class="btn sec flex1" data-act="sheetCancel">Cancel</button><button class="btn pri flex14" id="cSave">Save countries</button></div>';
    openSheet(html, function (sheet) {
      var list = sheet.querySelector('#cList');
      var search = sheet.querySelector('#cSearch');
      function row(code) {
        var on = selected.indexOf(code) >= 0;
        var tag = on && !l.countries_locked && countriesOf(l).indexOf(code) >= 0 ? 'Found by ' + aiOf(l) : used[code] ? 'Used before' : '';
        return '<button class="crow' + (on ? ' on' : '') + '" data-code="' + code + '" role="checkbox" aria-checked="' + on + '">'
          + '<span class="pcheck' + (on ? ' on' : '') + '">' + (on ? '✓' : '') + '</span>' + countryTile(code, false)
          + '<span class="grow">' + esc(countryName(code)) + '</span><span class="src">' + tag + '</span></button>';
      }
      function draw() {
        var q = normalizeSearch(search.value.trim());
        var codes;
        if (q) {
          codes = ['ONLINE'].concat(ISO_CODES).filter(function (c) {
            return normalizeSearch(countryName(c)).indexOf(q) >= 0 || c.toLowerCase() === q;
          }).slice(0, 40);
        } else {
          var first = selected.concat(Object.keys(used).filter(function (c) { return selected.indexOf(c) < 0; }));
          if (first.indexOf('ONLINE') < 0) first.push('ONLINE');
          codes = first.concat(ISO_CODES.filter(function (c) { return first.indexOf(c) < 0; })
            .sort(function (a, b) { return countryName(a).localeCompare(countryName(b)); }));
        }
        list.innerHTML = codes.map(row).join('');
      }
      search.addEventListener('input', draw);
      list.addEventListener('click', function (e) {
        var b = e.target.closest('[data-code]');
        if (!b) return;
        var code = b.getAttribute('data-code');
        var i = selected.indexOf(code);
        if (i >= 0) selected.splice(i, 1); else if (selected.length < 8) selected.push(code);
        draw();
      });
      sheet.querySelector('#cSave').addEventListener('click', function () {
        SM.setCountries(id, JSON.stringify(selected));
        closeSheet();
        toast(selected.length ? 'Countries saved' : 'Countries cleared');
      });
      draw();
    });
  }

  function refSection(l) {
    var refs = Array.isArray(l.ref_links) ? l.ref_links : [];
    var open = !!refsOpen[l.id];
    var read = refs.filter(function (r) { return r.status === 'read'; }).length;
    var summary = !refs.length ? 'Add the official page, guidelines or an FAQ'
      : refs.length + ' link' + (refs.length === 1 ? '' : 's') + (read ? ' · ' + read + ' read by ' + aiOf(l) : refs.some(function (r) { return r.status === 'pending'; }) ? ' · reading…' : '');
    var h = '<section class="plan" aria-label="Reference links"><button class="phead" data-act="refsToggle" data-id="' + l.id + '" aria-expanded="' + open + '">'
      + '<div class="col grow" style="gap:4px"><span class="t">Reference links</span><span class="s">' + esc(summary) + '</span></div>'
      + '<span class="chev' + (open ? ' open' : '') + '">' + I.chevron + '</span></button>';
    if (open) {
      h += '<div class="pbody" style="gap:0">';
      refs.forEach(function (r, i) {
        var st = r.status === 'read' ? ['read', 'var(--green)', I.doc, ['var(--blue-soft)', 'var(--blue)']]
          : r.status === 'login' ? ['Needs a login, could not be read', 'var(--amber)', I.lock, ['var(--amber-soft)', 'var(--amber)']]
          : r.status === 'failed' ? ['Could not be read', 'var(--red)', I.doc, ['var(--red-soft)', 'var(--red)']]
          : [AI() + ' is reading it…', 'var(--blue)', I.doc, ['var(--blue-soft)', 'var(--blue)']];
        h += '<div class="pstep" style="min-height:54px"><span class="ctile" style="background:' + st[3][0] + ';color:' + st[3][1] + '">' + st[2] + '</span>'
          + '<button class="col grow" style="all:unset;display:flex;flex-direction:column;gap:2px;cursor:pointer;flex:1;min-width:0" data-act="refOpen" data-id="' + l.id + '" data-i="' + i + '">'
          + '<span class="t clamp2" style="font-size:14px;font-weight:600" dir="auto">' + esc(r.title || domainOf(r.url)) + '</span>'
          + '<span class="src" style="color:' + st[1] + ';font-weight:600">' + esc(domainOf(r.url)) + ' · ' + esc(st[0]) + '</span></button>'
          + '<button class="pdel" data-act="refRemove" data-id="' + l.id + '" data-i="' + i + '" aria-label="Remove reference link">×</button></div>';
      });
      if (refs.length < 5 && canAnalyze()) h += '<button class="link" style="text-align:start;padding-top:10px" data-act="refAdd" data-id="' + l.id + '">+ Add reference link</button>';
      h += '<p class="src" style="margin:8px 0 0">' + AI() + ' reads these with the saved link and updates the brief, deadline, country and plan.</p></div>';
    }
    return h + '</section>';
  }

  // ---------------------------------------------------------------- planner

  var DAY = 86400000;
  function stepsOf(l) { return Array.isArray(l.steps) ? l.steps : []; }
  function stepsDone(l) { return stepsOf(l).filter(function (x) { return x.d; }).length; }
  function shortDate(ms) { var d = new Date(ms); return d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  /**
   * Plan for one opportunity. Groups: week (closes within 7 days), month (within 30 days), later,
   * missed (deadline passed) and completed.
   */
  function planOf(l) {
    if (!hasDeadline(l)) return null;
    var days = dueIn(l);
    var group = isDone(l) ? 'completed' : l.deadline_at < Date.now() ? 'missed' : days <= 7 ? 'week' : days <= 30 ? 'month' : 'later';
    return { group: group, steps: stepsOf(l), done: stepsDone(l) };
  }

  function plannerItems() {
    return S.links.filter(function (l) { return !l.archived && hasDeadline(l); })
      .map(function (l) { return { l: l, p: planOf(l) }; });
  }

  function hasRank(l) { return l.plan_rank !== null && l.plan_rank !== undefined; }

  /**
   * Open opportunities in working order: the suggested order (soonest deadline first), or the
   * user's own order once they have dragged one. A link without a rank goes before the first
   * ranked link that closes later than it.
   */
  function plannerOrder() {
    var list = plannerItems().filter(function (x) { return x.p.group !== 'missed' && x.p.group !== 'completed'; })
      .sort(function (a, b) { return a.l.deadline_at - b.l.deadline_at; });
    var out = list.filter(function (x) { return hasRank(x.l); }).sort(function (a, b) { return a.l.plan_rank - b.l.plan_rank; });
    if (!out.length) return list;
    list.forEach(function (x) {
      if (hasRank(x.l)) return;
      for (var i = 0; i < out.length; i++) {
        if (hasRank(out[i].l) && out[i].l.deadline_at > x.l.deadline_at) { out.splice(i, 0, x); return; }
      }
      out.push(x);
    });
    return out;
  }
  function manualOrder() { return plannerOrder().some(function (x) { return hasRank(x.l); }); }

  /** Saves a new working order (link ids, first to last) as ranks. */
  function saveOrder(ids) {
    ids.forEach(function (id, i) {
      var l = linkById(id);
      if (!l || l.plan_rank === (i + 1) * 1000) return;
      l.plan_rank = (i + 1) * 1000;
      SM.updateLink(id, JSON.stringify({ plan_rank: l.plan_rank }));
    });
    render(false);
  }

  /** The chip on a Planner row: the application stage, or the countdown for other deadlines. */
  function planChip(l, p) {
    if (p.group === 'missed') return '<span class="dchip closed">Closed</span>';
    if (isApplication(l)) return stageChip(l);
    return p.group === 'completed' ? stageChip(l) : deadlineChip(l);
  }

  function planRow(x, n, drag) {
    var l = x.l, p = x.p;
    var h = '<button class="prow" data-act="open" data-id="' + l.id + '">'
      + (drag ? '<span class="ogrip" title="Drag to reorder" aria-hidden="true">' + I.grip + '</span>' : '') + dateTile(l, false)
      + '<div class="col grow" style="gap:5px"><div class="row between" style="align-items:flex-start"><p class="t" dir="auto">' + esc(titleOf(l)) + '</p>' + planChip(l, p) + '</div>'
      + '<span class="src">Closes ' + esc(shortDate(l.deadline_at)) + ' · ' + relDay(l) + '</span>'
      + (l.progress ? '<span class="pnow clamp2">' + esc(l.progress) + '</span>' : '');
    if (p.steps.length) {
      h += '<div class="row"><div class="pbar"><div style="width:' + Math.round(100 * p.done / p.steps.length) + '%"></div></div>'
        + '<span class="src" style="font-weight:600">' + p.done + ' of ' + p.steps.length + ' steps</span></div>';
    }
    return h + '</div></button>';
  }


  function refsRead(l) {
    return (Array.isArray(l.ref_links) ? l.ref_links : []).filter(function (r) { return r.status === 'read'; }).length;
  }

  function viewPlanner() {
    var items = plannerItems();
    var order = plannerOrder();
    var missed = items.filter(function (x) { return x.p.group === 'missed'; })
      .sort(function (a, b) { return b.l.deadline_at - a.l.deadline_at; });
    var h = '<div class="body"><div class="col" style="gap:2px"><h1 class="h1">Planner</h1>'
      + '<span class="s">' + order.length + ' open opportunit' + (order.length === 1 ? 'y' : 'ies') + '</span></div>';

    if (!items.length) {
      return h + '<div class="empty"><div class="big">' + I.planner + '</div><p class="t">No deadlines yet</p>'
        + '<p class="s">When ' + AI() + ' finds a closing date in a saved opportunity, it appears here in the order you should work on it. You can also set a deadline on any link.</p></div></div>';
    }

    var week = order.filter(function (x) { return x.p.group === 'week'; });
    var now = new Date();
    var soonest = order.slice().sort(function (a, b) { return a.l.deadline_at - b.l.deadline_at; })[0];
    var focus = soonest ? 'Next deadline: ' + titleOf(soonest.l) + ', ' + relDay(soonest.l) + ' (' + shortDate(soonest.l.deadline_at) + ').' : 'Every saved deadline has passed.';
    h += '<div class="hero" style="flex-direction:column;align-items:flex-start;gap:4px"><p class="k">Today · ' + WEEKDAYS[now.getDay()] + ' ' + now.getDate() + ' ' + MONTHS[now.getMonth()] + '</p>'
      + '<p class="v" style="font-size:22px">' + (week.length ? week.length + ' closing this week' : 'Nothing closes this week') + '</p>'
      + '<p class="k" style="opacity:.85;line-height:1.4" dir="auto">' + esc(focus) + '</p></div>';

    if (manualOrder()) {
      h += '<div class="row between"><span class="glabel">Your order</span><button class="link" data-act="planReset">Use suggested order</button></div>'
        + '<div class="dlist plist">' + order.map(function (x, i) { return planRow(x, i + 1, true); }).join('') + '</div>';
    } else {
      [['week', 'This week', 'var(--red)'], ['month', 'This month', 'var(--amber)'], ['later', 'Later', 'var(--muted-2)']].forEach(function (g) {
        var list = order.filter(function (x) { return x.p.group === g[0]; });
        if (!list.length) return;
        h += '<span class="glabel" style="color:' + g[2] + '">' + g[1] + '</span><div class="dlist plist">'
          + list.map(function (x, i) { return planRow(x, i + 1, true); }).join('') + '</div>';
      });
      if (order.length > 1) h += '<p class="src" style="text-align:center">Drag ' + I.grip + ' to put them in your own order.</p>';
    }

    var completed = S.links.filter(function (l) { return !l.archived && isDone(l); })
      .sort(function (a, b) { return b.completed_at - a.completed_at; });
    if (completed.length) {
      h += '<button class="link" style="text-align:start;color:var(--green)" data-act="toggleCompleted">' + (showCompleted ? '▾' : '▸') + ' Completed (' + completed.length + ')</button>';
      if (showCompleted) {
        h += '<div class="dlist">' + completed.map(function (l) {
          return '<button class="prow" data-act="open" data-id="' + l.id + '"><span class="pnum done">✓</span><div class="col grow" style="gap:3px"><div class="row between"><p class="t" dir="auto">'
            + esc(titleOf(l)) + '</p>' + stageChip(l) + '</div><span class="src">' + (isApplication(l) ? 'Submitted ' : 'Completed ') + esc(shortDate(l.completed_at)) + (hasDeadline(l) ? ' · deadline ' + esc(shortDate(l.deadline_at)) : '') + '</span></div></button>';
        }).join('') + '</div>';
      }
    }
    if (missed.length) {
      h += '<button class="link" style="text-align:start;color:var(--muted-2)" data-act="toggleMissed">' + (showMissed ? '▾' : '▸') + ' Missed (' + missed.length + ')</button>';
      if (showMissed) {
        h += '<div class="dlist">' + missed.map(function (x) {
          return '<button class="prow" data-act="open" data-id="' + x.l.id + '"><span class="pnum">·</span><div class="col grow" style="gap:3px"><div class="row between"><p class="t" dir="auto">'
            + esc(titleOf(x.l)) + '</p>' + planChip(x.l, x.p) + '</div><span class="src">Closed ' + esc(shortDate(x.l.deadline_at)) + '</span></div></button>';
        }).join('') + '</div>';
      }
    }
    return h + '</div>';
  }

  function planSection(l) {
    var p = planOf(l);
    if (!p || p.group === 'missed') return '';
    var open = !!planOpen[l.id];
    var summary = p.steps.length ? p.done + ' of ' + p.steps.length + ' steps done' : 'No steps yet';
    var h = '<section class="plan" aria-label="Your plan"><button class="phead" data-act="planToggle" data-id="' + l.id + '" aria-expanded="' + open + '">'
      + '<div class="col grow" style="gap:6px"><div class="row"><span class="t">Your plan</span></div>'
      + '<span class="s">' + esc(summary) + '</span>'
      + (p.steps.length ? '<div class="pbar"><div style="width:' + Math.round(100 * p.done / p.steps.length) + '%"></div></div>' : '')
      + '</div><span class="chev' + (open ? ' open' : '') + '">' + I.chevron + '</span></button>';
    if (open) {
      h += '<div class="pbody">';
      if (p.steps.length) {
        h += '<div class="psteps" data-id="' + l.id + '">' + p.steps.map(function (st, i) {
          return '<div class="pstep' + (st.d ? ' done' : '') + '" data-i="' + i + '">'
            + '<span class="pgrip" data-i="' + i + '" title="Drag to reorder" aria-hidden="true">' + I.grip + '</span>'
            + '<button class="pcheck' + (st.d ? ' on' : '') + '" data-act="stepToggle" data-id="' + l.id + '" data-i="' + i
            + '" role="checkbox" aria-checked="' + !!st.d + '" aria-label="' + esc(st.t) + '">' + (st.d ? '✓' : '') + '</button>'
            + '<div class="pmain grow"><button class="ptext" data-act="stepEdit" data-id="' + l.id + '" data-i="' + i + '" dir="auto" title="Edit step">' + esc(st.t) + '</button>'
            + (st.due ? dueChip(st, l.id, i) : '') + '</div>'
            + '<button class="pdel" data-act="stepRemove" data-id="' + l.id + '" data-i="' + i + '" aria-label="Remove step">×</button></div>';
        }).join('') + '</div>';
      } else {
        h += '<p class="s">No preparation steps yet. Add your own, or paste a task list.</p>';
      }
      h += '<div class="row between wrap"><button class="link" style="text-align:start" data-act="stepAdd" data-id="' + l.id + '">+ Add steps</button></div></div>';
    }
    return h + '</section>';
  }

  /** A copy of a link's steps in the saved shape: { t: text, d: 0|1, due: "YYYY-MM-DD" (optional) }. */
  function copySteps(l) {
    return stepsOf(l).map(function (x) {
      var o = { t: x.t, d: x.d ? 1 : 0 };
      if (validDue(x.due)) o.due = x.due;
      return o;
    });
  }
  function validDue(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function dueMs(s) { var p = s.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getTime(); }
  function ymd(ms) { var d = new Date(ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  /** The date chip under a step: red when late or due within a day, amber within a week. */
  function dueChip(st, linkId, i) {
    var ms = dueMs(st.due);
    var days = Math.round((ms - startOfDay(Date.now())) / DAY);
    var d = new Date(ms);
    var date = MONTHS[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== new Date().getFullYear() ? ', ' + d.getFullYear() : '');
    var tone = st.d ? 'done' : days < 0 ? 'late' : days <= 1 ? 'urgent' : days <= 7 ? 'soon' : '';
    var label = st.d ? date : days < 0 ? 'Overdue · ' + date : days === 0 ? 'Today · ' + date : days === 1 ? 'Tomorrow · ' + date : date;
    return '<button class="pdue ' + tone + '" data-act="stepEdit" data-id="' + linkId + '" data-i="' + i + '" aria-label="Due ' + esc(date) + ', edit">' + I.cal + esc(label) + '</button>';
  }

  // ------------------------------------------------ pasted task lists -> steps with dates
  var MONTH_WORDS = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5,
    jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
    dec: 11, december: 11,
    'يناير': 0, 'كانون الثاني': 0, 'فبراير': 1, 'شباط': 1, 'مارس': 2, 'آذار': 2, 'اذار': 2, 'أبريل': 3, 'ابريل': 3,
    'نيسان': 3, 'مايو': 4, 'أيار': 4, 'ايار': 4, 'يونيو': 5, 'يونيه': 5, 'حزيران': 5, 'يوليو': 6, 'يوليه': 6,
    'تموز': 6, 'أغسطس': 7, 'اغسطس': 7, 'آب': 7, 'سبتمبر': 8, 'أيلول': 8, 'ايلول': 8, 'أكتوبر': 9, 'اكتوبر': 9,
    'تشرين الأول': 9, 'تشرين الاول': 9, 'نوفمبر': 10, 'تشرين الثاني': 10, 'ديسمبر': 11, 'كانون الأول': 11, 'كانون الاول': 11
  };
  var MONTH_RE = Object.keys(MONTH_WORDS).sort(function (a, b) { return b.length - a.length; })
    .map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|');
  var DATE_PATTERNS = [
    { re: new RegExp('(\\d{4})-(\\d{1,2})-(\\d{1,2})(?!\\d)', 'g'), y: 1, m: 2, d: 3 },
    { re: new RegExp('(^|[^A-Za-z])(' + MONTH_RE + ')\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4})(?!\\d))?', 'gi'), mw: 2, d: 3, y: 4, lead: 1 },
    { re: new RegExp('(^|[^\\d])(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(' + MONTH_RE + ')\\.?,?(?:\\s+(\\d{4})(?!\\d))?', 'gi'), d: 2, mw: 3, y: 4, lead: 1 },
    { re: new RegExp('(^|[^\\d])(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4})(?!\\d)', 'g'), d: 2, m: 3, y: 4, lead: 1 }
  ];

  /** The last date written in a line, as { due, start, end } (the text span to remove), or null. */
  function findDate(line) {
    var best = null;
    DATE_PATTERNS.forEach(function (p) {
      p.re.lastIndex = 0;
      var m;
      while ((m = p.re.exec(line))) {
        var lead = p.lead ? m[p.lead].length : 0;
        var month = p.mw ? MONTH_WORDS[m[p.mw].toLowerCase()] : Number(m[p.m]) - 1;
        var day = Number(m[p.d]);
        var year = m[p.y] ? Number(m[p.y]) : 0;
        if (month === undefined || month < 0 || month > 11 || day < 1 || day > 31) continue;
        if (!year) {
          var now = new Date();
          year = now.getFullYear();
          if (new Date(year, month, day).getTime() < startOfDay(Date.now()) - 60 * DAY) year++;
        }
        var dt = new Date(year, month, day);
        if (dt.getMonth() !== month || year < 2000 || year > 2100) continue;
        var start = m.index + lead, end = m.index + m[0].length;
        if (!best || start > best.start) best = { due: ymd(dt.getTime()), start: start, end: end };
      }
    });
    return best;
  }

  /** Turns pasted text (one task per line, a date anywhere in it) into steps. */
  function parseSteps(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/📅|🗓️?/g, ' ').trim();
      if (!line) return;
      var done = 0;
      line = line.replace(/^\s*(?:[-*•▪◦·]|\d{1,2}[.)]|\[\s*\])\s+/, '');
      if (/^\s*\[[xX✓]\]\s*/.test(line) || /[✓✔]/.test(line)) { done = 1; line = line.replace(/^\s*\[[xX✓]\]\s*/, '').replace(/[✓✔]/g, ''); }
      var dm = /\(\s*(?:done|completed|finished|تم|انتهى)([^)]*)\)/i.exec(line);
      if (dm) done = 1;
      var found = findDate(line);
      var due = found ? found.due : null;
      if (found) line = line.slice(0, found.start) + ' ' + line.slice(found.end);
      line = line.replace(/\(\s*(?:done|completed|finished|تم|انتهى)[^)]*\)/ig, ' ')
        .replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim()
        .replace(/[\s:–—,@-]+$/, '').replace(/\s+(?:by|on|due|before)$/i, '').replace(/^[\s:–—,-]+/, '').trim();
      if (!line) {
        // A line holding only a date belongs to the task above it.
        if (due && out.length && !out[out.length - 1].due) out[out.length - 1].due = due;
        return;
      }
      var st = { t: line.slice(0, 200), d: done };
      if (due) st.due = due;
      out.push(st);
    });
    return out;
  }

  function stepSheet(l, si) {
    var cur = stepsOf(l)[si];
    if (!cur) return;
    var html = '<p class="h2">Edit step</p>'
      + '<label class="lbl" for="sText">Step</label><textarea id="sText" class="inp" dir="auto" rows="2">' + esc(cur.t) + '</textarea>'
      + '<label class="lbl" for="sDue">Deadline</label><div class="row" style="gap:8px"><input id="sDue" class="inp grow" type="date" value="' + (validDue(cur.due) ? cur.due : '') + '">'
      + '<button class="btn sec" id="sClear" type="button">No date</button></div>'
      + '<p class="src">You get a reminder the day before, at 9:00.</p>'
      + '<div class="row"><button class="btn sec flex1" data-act="sheetCancel">Cancel</button><button class="btn pri flex1" id="sOk">Save</button></div>';
    openSheet(html, function (sheet) {
      sheet.querySelector('#sClear').addEventListener('click', function () { sheet.querySelector('#sDue').value = ''; });
      sheet.querySelector('#sOk').addEventListener('click', function () {
        var t = sheet.querySelector('#sText').value.replace(/\s+/g, ' ').trim();
        var due = sheet.querySelector('#sDue').value;
        if (!t) { toast('A step needs some text. Use × to remove it.'); return; }
        closeSheet();
        var steps = copySteps(l);
        if (!steps[si]) return;
        steps[si].t = t.slice(0, 200);
        if (validDue(due)) steps[si].due = due; else delete steps[si].due;
        l.steps = steps;
        SM.setSteps(l.id, JSON.stringify(steps));
        render(false);
      });
    });
  }

  /** Moves a preparation step to a new position and saves the order. */
  function moveStep(l, from, to) {
    var steps = copySteps(l);
    if (from < 0 || from >= steps.length || to < 0 || to >= steps.length || from === to) return;
    var s = steps.splice(from, 1)[0];
    steps.splice(to, 0, s);
    l.steps = steps;
    SM.setSteps(l.id, JSON.stringify(steps));
    render(false);
  }

  // Drag a step by its handle (mouse or touch) to reorder it.
  var stepDrag = null;
  document.addEventListener('pointerdown', function (e) {
    var grip = e.target.closest && e.target.closest('.pgrip');
    if (!grip) return;
    var list = grip.closest('.psteps');
    var row = grip.closest('.pstep');
    var l = linkById(Number(list.getAttribute('data-id')));
    if (!l || !row) return;
    e.preventDefault();
    var rows = Array.prototype.slice.call(list.querySelectorAll('.pstep'));
    stepDrag = { l: l, row: row, rows: rows, from: rows.indexOf(row), to: rows.indexOf(row), y0: e.clientY,
      mids: rows.map(function (r) { var b = r.getBoundingClientRect(); return b.top + b.height / 2; }), h: row.getBoundingClientRect().height };
    row.classList.add('dragging');
    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  document.addEventListener('pointermove', function (e) {
    if (!stepDrag) return;
    var d = stepDrag, dy = e.clientY - d.y0;
    d.row.style.transform = 'translateY(' + dy + 'px)';
    var y = d.mids[d.from] + dy, to = 0;
    for (var i = 0; i < d.mids.length; i++) if (i !== d.from && d.mids[i] < y) to++;
    d.to = to;
    d.rows.forEach(function (r, i) {
      if (i === d.from) return;
      var shift = 0;
      if (d.from < to && i > d.from && i <= to) shift = -d.h;
      if (d.from > to && i < d.from && i >= to) shift = d.h;
      r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
  });
  function endStepDrag() {
    if (!stepDrag) return;
    var d = stepDrag;
    stepDrag = null;
    d.rows.forEach(function (r) { r.style.transform = ''; r.classList.remove('dragging'); });
    if (d.to !== d.from) moveStep(d.l, d.from, d.to);
  }
  document.addEventListener('pointerup', endStepDrag);
  document.addEventListener('pointercancel', endStepDrag);

  /** The user's own note on where they are with this link, shown at the top of its page. */
  function progressBlock(l) {
    if (!l.progress) {
      return '<button class="progress blank" data-act="progressEdit" data-id="' + l.id + '">' + I.pin
        + '<span class="col grow" style="gap:2px"><span class="t" style="font-size:14px">Where are you with this?</span>'
        + '<span class="src">Note your last step, e.g. Sent emails, waiting for replies from supervisors</span></span></button>';
    }
    return '<button class="progress" data-act="progressEdit" data-id="' + l.id + '" aria-label="Edit where you are">'
      + '<span class="col grow" style="gap:3px"><span class="plabel">Where I am · ' + esc(l.progress_at ? ago(l.progress_at) : '') + '</span>'
      + '<span class="ptxt">' + esc(l.progress) + '</span></span><span class="src" style="font-weight:600">Edit</span></button>';
  }

  // Drag an opportunity in the Planner by its handle (mouse or touch) to set your own order.
  var oppDrag = null, suppressClick = false;
  document.addEventListener('pointerdown', function (e) {
    var grip = e.target.closest && e.target.closest('.ogrip');
    if (!grip) return;
    var list = grip.closest('.plist'), row = grip.closest('.prow');
    if (!list || !row) return;
    e.preventDefault();
    var rows = Array.prototype.slice.call(list.querySelectorAll('.prow'));
    oppDrag = { row: row, rows: rows, from: rows.indexOf(row), to: rows.indexOf(row), y0: e.clientY, moved: false,
      mids: rows.map(function (r) { var b = r.getBoundingClientRect(); return b.top + b.height / 2; }), h: row.getBoundingClientRect().height };
    row.classList.add('dragging');
    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  document.addEventListener('pointermove', function (e) {
    if (!oppDrag) return;
    var d = oppDrag, dy = e.clientY - d.y0;
    if (Math.abs(dy) > 4) d.moved = true;
    d.row.style.transform = 'translateY(' + dy + 'px)';
    var y = d.mids[d.from] + dy, to = 0;
    for (var i = 0; i < d.mids.length; i++) if (i !== d.from && d.mids[i] < y) to++;
    d.to = to;
    d.rows.forEach(function (r, i) {
      if (i === d.from) return;
      var shift = 0;
      if (d.from < to && i > d.from && i <= to) shift = -d.h;
      if (d.from > to && i < d.from && i >= to) shift = d.h;
      r.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
  });
  function endOppDrag() {
    if (!oppDrag) return;
    var d = oppDrag;
    oppDrag = null;
    d.rows.forEach(function (r) { r.style.transform = ''; r.classList.remove('dragging'); });
    suppressClick = true;
    setTimeout(function () { suppressClick = false; }, 0);
    if (d.to === d.from) return;
    var listIds = d.rows.map(function (r) { return Number(r.getAttribute('data-id')); });
    var moved = listIds.splice(d.from, 1)[0];
    listIds.splice(d.to, 0, moved);
    // The list is one contiguous part of the whole order (a group, or everything): replace that part.
    var all = plannerOrder().map(function (x) { return x.l.id; });
    var start = Math.min.apply(null, d.rows.map(function (r) { return all.indexOf(Number(r.getAttribute('data-id'))); }));
    Array.prototype.splice.apply(all, [start, listIds.length].concat(listIds));
    saveOrder(all);
  }
  document.addEventListener('pointerup', endOppDrag);
  document.addEventListener('pointercancel', endOppDrag);
  document.addEventListener('click', function (e) {
    if (suppressClick && e.target.closest && e.target.closest('.ogrip, .prow')) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  function levelChip(l) {
    if (l.status === 'processing') return '<span class="chip proc">Processing</span>';
    if (isAgentWait(l)) return '<span class="chip proc">Waiting for Claude</span>';
    if (l.status === 'queued') {
      if (l.error === 'needs_key') return '<span class="chip proc">Waiting for ' + AI() + '</span>';
      return '<span class="chip proc">' + (l.attempts ? 'Retrying soon' : 'Queued') + '</span>';
    }
    if (l.status === 'failed') return '<span class="chip unav">Failed</span>';
    if (l.source_level === 'UNAVAILABLE') return '<span class="chip unav">Page not readable</span>';
    return '';
  }
  function levelClass(l) {
    if (l.status === 'failed' || l.source_level === 'UNAVAILABLE') return 'unav';
    if (l.source_level === 'FULL') return 'full';
    if (l.source_level === 'PARTIAL') return 'part';
    return 'proc';
  }
  function thumb(l) {
    var col = collectionById(l.collection_id);
    var c = col ? colorOf(col) : hashColor(siteOf(l));
    var img = l.image_url && /^https:\/\//i.test(l.image_url)
      ? '<img src="' + esc(l.image_url) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '';
    return '<div class="thumb" style="background:' + c[0] + ';color:' + c[1] + '">' + esc(initials(siteOf(l))) + img + '</div>';
  }

  function linkRow(l, opts) {
    opts = opts || {};
    var chip = isDone(l) || (isApplication(l) && stageOf(l) !== 'interested') ? stageChip(l)
      : l.status === 'analyzed' || l.status === 'partial'
      ? '<span class="chip">' + esc(shortAction(l)) + '</span>'
      : levelChip(l);
    return '<button class="card rowcard tap" data-act="open" data-id="' + l.id + '">' + (hasDeadline(l) ? dateTile(l, false) : thumb(l))
      + '<div class="col grow"><p class="t clamp2" dir="auto">' + esc(titleOf(l)) + '</p>'
      + '<span class="src">' + esc(siteOf(l)) + ' · ' + esc(ago(l.saved_at))
      + (l.favorite ? ' · ♥' : '') + (l.archived ? ' · Archived' : '') + '</span></div>' + chip + '</button>';
  }
  function shortAction(l) {
    var a = actionText(l);
    return a.replace(/ Later$/, '').replace(/^Try Tool$/, 'Try');
  }

  function tagsHtml(l, addButton) {
    var out = (l.tags || []).map(function (t) { return '<span class="chip tag" dir="auto">#' + esc(t) + '</span>'; }).join('');
    if (addButton) out += '<button class="chip" data-act="addTag" data-id="' + l.id + '">+ Tag</button>';
    return out ? '<div class="row wrap" style="gap:6px">' + out + '</div>' : '';
  }

  // ----------------------------------------------------------------- render

  function current() { return nav[nav.length - 1]; }

  function go(route, replace) {
    if (desk && route.indexOf('#/link/') === 0) {
      paneId = Number(route.slice(7));
      if (replace && current() === '#/add') nav.pop();
      if (!nav.length) nav = ['#/home'];
      closeSheet();
      render(true);
      return;
    }
    if (replace) nav[nav.length - 1] = route;
    else if (current() !== route) nav.push(route);
    closeSheet();
    render(true);
  }
  function goTab(route) {
    nav = route === '#/home' ? ['#/home'] : ['#/home', route];
    closeSheet();
    render(true);
  }
  function back() {
    if (closeSheet()) return true;
    if (desk && paneId !== null) { paneId = null; render(false); return true; }
    if (nav.length > 1) { nav.pop(); render(true); return true; }
    if (current() === '#/welcome') {
      if (welcomeStep > 1) { welcomeStep--; render(true); return true; }
      return false;
    }
    if (current() !== '#/home') { nav = ['#/home']; render(true); return true; }
    return false;
  }

  var scrollMemo = {};
  function render(navigated) {
    var view = document.getElementById('view');
    if (desk && current().indexOf('#/link/') === 0) {
      paneId = Number(current().slice(7));
      nav.pop();
      if (!nav.length) nav = ['#/home'];
    }
    var route = current();
    if (!navigated) scrollMemo[route] = view.scrollTop;
    var parts = route.split('/');
    var name = parts[1] || 'home';
    var arg = parts[2];
    var html;
    var tab = null;
    switch (name) {
      case 'inbox': html = viewInbox(); tab = 'inbox'; break;
      case 'add': html = viewAdd(); break;
      case 'collections': collMode = 'collections'; html = viewCollections(); tab = 'collections'; break;
      case 'c': html = viewCollection(arg); tab = 'collections'; break;
      case 'countries': collMode = 'countries'; html = viewCollections(); tab = 'collections'; break;
      case 'country': html = viewCountry(arg); tab = 'collections'; break;
      case 'link': html = viewLink(Number(arg)); break;
      case 'search': html = viewSearch(); tab = 'search'; break;
      case 'planner': html = viewPlanner(); tab = 'planner'; break;
      case 'settings': html = viewSettings(); break;
      case 'welcome': html = viewWelcome(); break;
      case 'dashboard': nav[nav.length - 1] = '#/home'; html = viewDashboard(); tab = 'home'; break;
      default: html = viewDashboard(); tab = 'home';
    }
    if (web && !(S.account || {}).signedIn) { html = viewLogin(); name = 'login'; tab = null; }
    view.innerHTML = html;
    document.body.classList.toggle('onboarding', name === 'welcome' || name === 'login');
    var wide = desk && (name === 'dashboard' || name === 'home');
    document.body.classList.toggle('wide', wide);
    document.body.classList.toggle('nosel', wide && paneId === null);
    renderTabs(tab);
    if (name === 'add') bindAdd();
    if (name === 'search') bindSearch();
    if (name === 'settings') bindSettings();
    view.scrollTop = navigated ? (scrollMemo[route] && nav.indexOf(route) < nav.length - 1 ? scrollMemo[route] : 0) : scrollMemo[route] || 0;
    if (navigated) scrollMemo[route] = 0;
    if (desk && name !== 'welcome' && name !== 'login') { renderSide(); renderPane(); }
    dirty = false;
  }

  // ------------------------------------------------------------ Mac layout

  function renderSide() {
    var side = document.getElementById('side');
    side.hidden = false;
    var route = current();
    var pending = inboxItems().length;
    function item(r, label, icon, extra) {
      var on = route === r;
      return '<button class="sitem' + (on ? ' on' : '') + '" data-tab="' + r + '"' + (on ? ' aria-current="page"' : '') + '>' + icon
        + '<span class="grow">' + label + '</span>' + (extra || '') + '</button>';
    }
    var h = '<div class="sbrand"><span class="slogo">' + I.bookmark + '</span><span>SaveMind</span></div>'
      + (canAnalyze() ? '<button class="btn pri" data-act="add" style="min-height:38px;width:100%">' + I.plusSm + ' Add link</button>' : '')
      + '<button class="ssearch" data-act="search">' + I.searchSm + '<span class="grow">Search</span><span class="src">⌘K</span></button>'
      + item('#/home', 'Home', I.grid)
      + item('#/inbox', 'Inbox', I.inbox, pending ? '<span class="sbadge">' + pending + '</span>' : '')
      + item('#/planner', 'Planner', I.planner)
      + item('#/countries', 'Countries', I.globe)
      + '<span class="slabel">Collections</span>';
    S.collections.slice().sort(function (a, b) { return countIn(b.id) - countIn(a.id); }).forEach(function (c) {
      var col = colorOf(c);
      var r = '#/c/' + c.id;
      h += '<button class="sitem small' + (route === r ? ' on' : '') + '" data-tab="' + r + '"><span class="sdot" style="background:' + col[1] + '"></span>'
        + '<span class="grow" dir="auto">' + esc(c.name) + '</span><span class="src">' + countIn(c.id) + '</span></button>';
    });
    h += '<button class="sitem small' + (route === '#/collections' ? ' on' : '') + '" data-tab="#/collections"><span class="sdot" style="background:transparent"></span><span class="grow">All collections…</span></button>';
    var acc = S.account || {};
    var status = !acc.available ? 'Sync not set up' : !acc.signedIn ? 'Not signed in' : acc.syncing ? 'Syncing…'
      : acc.error ? 'Sync paused' : acc.lastSync ? 'Synced ' + ago(acc.lastSync) : 'Waiting to sync';
    var good = acc.signedIn && !acc.error;
    h += '<div style="flex:1"></div><button class="saccount" data-act="settings"><span class="avatar" style="width:32px;height:32px;font-size:14px">'
      + esc(initials(S.settings.name || (S.account || {}).email || 'S').charAt(0)) + '</span><span class="col grow" style="gap:1px"><span class="t" style="font-size:13px" dir="auto">' + esc(S.settings.name || '')
      + '</span><span class="src" style="color:' + (good ? 'var(--green)' : 'var(--muted-2)') + ';font-weight:600">' + (good ? '● ' : '') + esc(status) + '</span></span></button>';
    side.innerHTML = h;
  }

  function renderPane() {
    var pane = document.getElementById('pane');
    pane.hidden = false;
    var keep = pane.getAttribute('data-id') === String(paneId) ? pane.scrollTop : 0;
    if (paneId === null || !linkById(paneId)) {
      paneId = null;
      pane.innerHTML = '<div class="empty" style="height:100%;justify-content:center"><div class="big">' + I.link + '</div><p class="t">Select a link</p><p class="s">Its brief, deadline and plan open here.</p></div>';
      pane.removeAttribute('data-id');
      return;
    }
    pane.innerHTML = viewLink(paneId);
    pane.setAttribute('data-id', String(paneId));
    pane.scrollTop = keep;
    document.querySelectorAll('#view [data-act="open"]:not(.cpill)').forEach(function (b) {
      b.classList.toggle('selected', Number(b.getAttribute('data-id')) === paneId);
    });
  }

  var lastOffer = null;
  /** On the Mac, offers to save a web link found on the clipboard (once per link). */
  function offerClipboard() {
    if (web) return;
    if (!desk) return;
    var text = '';
    try { text = SM.readClipboard(); } catch (e) { return; }
    var url = text ? SM.validateUrl(text) : '';
    var seen = '';
    try { seen = localStorage.getItem('sm.offered') || ''; } catch (e) { /* storage unavailable */ }
    if (!url || url === lastOffer || url === seen || SM.checkDuplicate(url) !== 'null') return;
    lastOffer = url;
    try { localStorage.setItem('sm.offered', url); } catch (e) { /* storage unavailable */ }
    var old = document.querySelector('.offer');
    if (old) old.remove();
    var bar = document.createElement('div');
    bar.className = 'offer';
    bar.innerHTML = '<div class="col grow" style="gap:2px"><span class="t" style="font-size:14px">Save the link on your clipboard?</span><span class="src clamp2">'
      + esc(shortUrl(url)) + '</span></div><button class="btn sec" data-offer="no">Not now</button><button class="btn pri" data-offer="yes">Save</button>';
    document.body.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-offer]');
      if (!b) return;
      bar.remove();
      if (b.getAttribute('data-offer') === 'yes') {
        var res = JSON.parse(SM.addLink(url, '', false));
        if (res.ok) { load(); toast('Saved. ' + AI() + ' is analyzing it.'); go('#/link/' + res.id); }
      }
    });
  }

  function renderTabs(active) {
    var tabs = document.getElementById('tabs');
    if (desk) { tabs.hidden = true; return; }
    if (!active) { tabs.hidden = true; return; }
    tabs.hidden = false;
    var pending = inboxItems().length;
    function t(id, label, icon, route) {
      return '<button class="tab' + (active === id ? ' on' : '') + '" data-tab="' + route + '">' + icon + label
        + (id === 'inbox' && pending ? '<span class="dot">' + (pending > 99 ? '99+' : pending) + '</span>' : '') + '</button>';
    }
    if (web) {
      tabs.innerHTML = t('home', 'Home', I.grid, '#/home') + t('inbox', 'Inbox', I.inbox, '#/inbox')
        + t('planner', 'Planner', I.planner, '#/planner') + t('collections', 'Collections', I.folder, '#/collections');
      return;
    }
    tabs.innerHTML = t('home', 'Home', I.home, '#/home') + t('inbox', 'Inbox', I.inbox, '#/inbox')
      + '<button class="fab" aria-label="Add link" data-act="add">' + I.plus + '</button>'
      + t('collections', 'Collections', I.folder, '#/collections') + t('planner', 'Planner', I.planner, '#/planner');
  }

  // ------------------------------------------------------------------- Home


  function keyNotice() {
    return '<div class="notice"><p class="t">Connect ' + AI() + ' to analyze links</p>'
      + '<p class="s">Links are saved either way. Add your ' + AI() + ' API key so SaveMind can write briefs, tags and collection suggestions.</p>'
      + '<button class="btn sec" style="background:#fff" data-act="settings">Open Settings</button></div>';
  }

  // ------------------------------------------------------------------ Inbox

  /** One Inbox: new links to review first, then links you left without a collection. */
  function viewInbox() {
    var items = inboxItems();
    var unsorted = S.links.filter(function (l) { return l.reviewed && !l.archived && l.collection_id === null; });
    var h = '<div class="body"><div class="row between"><h1 class="h1">Inbox</h1>' + (items.length ? '<span class="chip">' + items.length + ' to review</span>' : '') + '</div>';
    if (canAnalyze() && !S.settings.hasKey && items.length) h += keyNotice();
    if (!items.length && !unsorted.length) {
      return h + '<div class="empty"><div class="big">' + I.check + '</div><p class="t">All caught up</p>'
        + '<p class="s">New links land here for a quick review of ' + AI() + '\'s brief and suggested collection.</p></div></div>';
    }
    if (items.length) h += items.map(inboxCard).join('');
    else h += '<p class="s">Nothing new to review.</p>';
    if (unsorted.length) {
      h += '<div class="row between" style="margin-top:6px"><h3 class="h2">Without a collection</h3><span class="src">' + unsorted.length + '</span></div>'
        + '<div class="col" style="gap:10px">' + unsorted.map(function (l) { return linkRow(l); }).join('') + '</div>';
    }
    return h + '</div>';
  }

  function inboxCard(l) {
    var src = esc(domainOf(l.url)) + (l.source_app && l.source_app !== 'SaveMind' ? ' · via ' + esc(l.source_app) : '');
    var h = '<div class="card" style="gap:10px"><div class="row between"><span class="src">' + src + '</span>' + levelChip(l) + '</div>';

    if (l.status === 'queued' || l.status === 'processing' || isAgentWait(l)) {
      h += '<button class="t" style="background:none;border:0;padding:0;text-align:start" data-act="open" data-id="' + l.id + '" dir="auto">' + esc(l.title || shortUrl(l.url)) + '</button>';
      if (isAgentWait(l)) {
        h += '<p class="s">' + AGENT_WAIT_TEXT + '</p>';
      } else if (l.error === 'needs_key') {
        h += '<p class="s">Saved. Analysis starts once a ' + AI() + ' API key is added in Settings.</p>';
      } else if (l.status === 'queued' && l.error) {
        h += '<p class="s">' + esc(l.error) + '</p>';
      } else {
        h += '<div class="skel" style="width:92%"></div><div class="skel" style="width:70%"></div>';
      }
      h += '<div class="row"><button class="btn sec flex1" data-act="move" data-id="' + l.id + '">Choose collection</button>'
        + '<button class="btn sec flex1" data-act="keep" data-id="' + l.id + '">Leave in Inbox</button></div>';
      return h + '</div>';
    }

    h += '<button class="t" style="font-size:16px;background:none;border:0;padding:0;text-align:start" data-act="open" data-id="' + l.id + '" dir="auto">' + esc(titleOf(l)) + '</button>';
    if (l.status === 'failed') {
      h += '<p class="s">' + esc(l.error || 'Analysis failed.') + '</p>'
        + '<div class="row"><button class="btn sec flex1" data-act="context" data-id="' + l.id + '">Add context</button>'
        + '<button class="btn pri flex1" data-act="retry" data-id="' + l.id + '">Retry</button></div>'
        + '<div class="row"><button class="btn ghost flex1" data-act="move" data-id="' + l.id + '">Choose collection</button>'
        + '<button class="btn ghost flex1" data-act="keep" data-id="' + l.id + '">Leave in Inbox</button></div>';
      return h + '</div>';
    }
    if (l.summary) h += '<p class="s" dir="auto">' + esc(l.summary) + '</p>';
    h += tagsHtml(l, false);

    var existing = collectionById(l.suggested_collection_id);
    if (existing) {
      h += '<div class="sug"><span class="eyebrow">Suggested collection</span><div class="row between"><span class="t" dir="auto">'
        + esc(existing.name) + '</span><span class="src">' + confidenceText(l) + '</span></div></div>'
        + '<div class="row"><button class="btn sec flex1" data-act="move" data-id="' + l.id + '">Change</button>'
        + '<button class="btn pri flex1" data-act="accept" data-id="' + l.id + '">Accept</button></div>';
    } else if (l.suggested_new_name) {
      h += '<div class="sug"><span class="eyebrow">Suggested new collection</span><div class="row between"><span class="t" dir="auto">'
        + esc(l.suggested_new_name) + '</span><span class="src">Needs your approval</span></div></div>'
        + '<div class="row"><button class="btn sec flex1" data-act="move" data-id="' + l.id + '">Change</button>'
        + '<button class="btn pri flex1" data-act="accept" data-id="' + l.id + '">Create &amp; save</button></div>';
    } else {
      h += '<div class="sug muted"><span class="eyebrow" style="color:var(--muted-2)">No confident match</span><span class="s">Choose a collection, or leave it in the Inbox.</span></div>'
        + '<div class="row"><button class="btn sec flex1" data-act="keep" data-id="' + l.id + '">Leave in Inbox</button>'
        + '<button class="btn pri flex1" data-act="move" data-id="' + l.id + '">Choose collection</button></div>';
    }
    return h + '</div>';
  }

  function confidenceText(l) {
    if (l.confidence === null || l.confidence === undefined) return '';
    if (l.confidence >= 0.8) return 'Strong match';
    if (l.confidence >= 0.5) return 'Likely match';
    return 'Possible match';
  }

  // --------------------------------------------------------------- Add Link

  function viewAdd() {
    var a = addState;
    var h = '<div class="body" style="min-height:100%">';
    h += '<div class="topbar"><button class="btn ghost" style="padding:0" data-act="back">Cancel</button><span class="title">Add Link</span><span style="width:52px"></span></div>';
    h += '<label class="lbl" for="addUrl">Link</label>';
    h += '<input id="addUrl" class="inp' + (a.error ? ' err' : '') + '" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://" value="' + esc(a.url) + '">';
    h += '<div id="addErr" class="field-err"' + (a.error ? '' : ' hidden') + '>' + esc(a.error) + '</div>';
    h += '<div class="row"><button class="btn sec" data-act="paste">Paste from clipboard</button></div>';
    h += '<label class="lbl" for="addCtx">Context (optional)</label>';
    h += '<textarea id="addCtx" class="inp" dir="auto" placeholder="Why is this worth saving? ' + AI() + ' uses this as context.">' + esc(a.context) + '</textarea>';
    h += '<div id="dupBox"></div>';
    h += '<div style="flex:1"></div>';
    h += '<button id="addSave" class="btn pri big" data-act="save"' + (a.url.trim() ? '' : ' disabled') + '>Save &amp; Analyze</button>';
    return h + '</div>';
  }

  var dupTimer = null;
  function bindAdd() {
    var url = document.getElementById('addUrl');
    var ctx = document.getElementById('addCtx');
    url.addEventListener('input', function () {
      addState.url = url.value;
      addState.copy = false;
      if (addState.error) { addState.error = ''; url.classList.remove('err'); document.getElementById('addErr').hidden = true; }
      document.getElementById('addSave').disabled = !url.value.trim();
      clearTimeout(dupTimer);
      dupTimer = setTimeout(checkDup, 250);
    });
    ctx.addEventListener('input', function () { addState.context = ctx.value; });
    url.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ctx.focus(); } });
    checkDup();
    if (!addState.url) setTimeout(function () { url.focus(); }, 60);
  }

  function checkDup() {
    var box = document.getElementById('dupBox');
    if (!box) return;
    var dup = null;
    if (addState.url.trim()) {
      try { dup = JSON.parse(SM.checkDuplicate(addState.url)); } catch (e) { dup = null; }
    }
    addState.dup = dup;
    if (!dup || addState.copy) { box.innerHTML = ''; return; }
    var where = dup.collection || 'Inbox';
    box.innerHTML = '<div class="card" style="background:var(--amber-soft);box-shadow:none">'
      + '<p class="t" style="color:var(--amber)">Looks like you saved this before</p>'
      + '<p class="s" style="color:#6B4300" dir="auto">Saved ' + esc(dateShort(dup.savedAt)) + ' in ' + esc(where) + '.</p>'
      + '<div class="row"><button class="btn sec flex1" style="background:#fff" data-act="open" data-id="' + dup.id + '">View existing</button>'
      + '<button class="btn sec flex1" style="background:#fff" data-act="saveCopy">Save copy</button></div></div>';
  }

  function saveAdd() {
    var res;
    try { res = JSON.parse(SM.addLink(addState.url, addState.context, !!addState.copy)); } catch (e) { return; }
    if (res.ok) {
      addState = { url: '', context: '', copy: false, dup: null, error: '' };
      load();
      toast('Saved. ' + AI() + ' is analyzing it.');
      go('#/link/' + res.id, true);
    } else if (res.duplicate) {
      checkDup();
      toast('Already saved. View it or save a copy.');
    } else {
      addState.error = res.error || 'Enter a valid link.';
      var url = document.getElementById('addUrl');
      url.classList.add('err');
      var err = document.getElementById('addErr');
      err.textContent = addState.error;
      err.hidden = false;
    }
  }

  // ------------------------------------------------------------- Link detail

  function viewLink(id) {
    var l = linkById(id);
    if (!l) return '<div class="body"><div class="topbar"><button class="btn sec icon" data-act="back" aria-label="Back">' + I.back + '</button></div>'
      + '<div class="empty"><p class="t">This link was deleted.</p></div></div>';
    var col = collectionById(l.collection_id);
    var meta = [esc(domainOf(l.url))];
    if (l.content_type) meta.push(esc(TYPE_LABELS[l.content_type] || 'Link'));
    meta.push('Saved ' + esc(dateShort(l.saved_at)));
    if (l.source_app && l.source_app !== 'SaveMind') meta.push('via ' + esc(l.source_app));

    var h = '<div class="dhead"><div class="row between">'
      + '<button class="btn icon" data-act="back" aria-label="Back">' + I.back + '</button>'
      + '<button class="btn icon" data-act="more" data-id="' + l.id + '" aria-label="More">' + I.more + '</button></div>'
      + '<p class="meta">' + meta.join(' · ') + '</p></div>';

    h += '<div class="body with-bar" style="padding-top:20px">';
    h += '<h2 class="h1" style="font-size:26px" dir="auto">' + esc(titleOf(l)) + '</h2>';
    h += '<div class="row wrap" style="gap:6px">' + levelChip(l)
      + '<button class="chip" data-act="move" data-id="' + l.id + '">' + esc(col ? col.name : 'Inbox') + ' ▾</button>'
      + (countriesOf(l).length ? '<button class="chip cchip" data-act="countries" data-id="' + l.id + '">' + I.pin + esc(countryLabel(l)) + ' ▾</button>'
        : needsCountry(l) ? '<button class="chip" data-act="countries" data-id="' + l.id + '">+ Country</button>' : '')
      + (l.archived ? '<span class="chip">Archived</span>' : '') + '</div>';

    h += stageBlock(l);
    if (isDone(l) && !isApplication(l)) {
      h += '<section class="doneband" aria-label="Completed"><span class="dmark">✓</span><div class="col grow" style="gap:2px"><span class="t">Completed</span>'
        + '<span class="src">' + esc(WEEKDAYS[new Date(l.completed_at).getDay()] + ', ' + shortDate(l.completed_at) + ' ' + new Date(l.completed_at).getFullYear()) + '</span></div>'
        + '<button class="btn sec" style="min-height:36px;padding:0 12px" data-act="uncomplete" data-id="' + l.id + '">Undo</button></section>';
    }
    h += progressBlock(l);
    h += deadlineBlock(l);
    h += planSection(l);
    if (!isDone(l) && !isApplication(l) && (expectsDeadline(l) || hasDeadline(l))) {
      h += '<button class="btn completebtn" data-act="complete" data-id="' + l.id + '">✓ Mark as completed</button>';
    }

    if (l.status === 'queued' || l.status === 'processing' || isAgentWait(l)) {
      h += '<div class="card"><span class="lbl">Brief by ' + aiOf(l) + '</span>';
      if (isAgentWait(l)) {
        h += '<p class="s">' + AGENT_WAIT_TEXT + '</p>' + analyzeNowButton(l);
      } else if (l.error === 'needs_key') {
        h += '<p class="s">Waiting for a ' + AI() + ' API key. Add one in Settings and analysis starts automatically.</p>'
          + '<button class="btn sec" data-act="settings">Open Settings</button>';
      } else if (l.status === 'queued' && l.error) {
        h += '<p class="s">' + esc(l.error) + '</p>';
      } else {
        h += '<p class="s">Reading the page and writing a brief…</p><div class="skel" style="width:95%"></div><div class="skel" style="width:80%"></div><div class="skel" style="width:60%"></div>';
      }
      h += '</div>';
    } else if (l.status === 'failed') {
      h += '<div class="card"><span class="lbl">Analysis failed</span><p class="s">' + esc(l.error || 'Something went wrong.') + '</p>'
        + '<div class="row"><button class="btn sec flex1" data-act="context" data-id="' + l.id + '">Add context</button>'
        + '<button class="btn pri flex1" data-act="retry" data-id="' + l.id + '">Retry</button></div></div>';
      if (l.summary) h += '<div class="card"><span class="lbl">Previous brief</span><p class="s" dir="auto">' + esc(l.summary) + '</p></div>';
    } else {
      if (!l.reviewed) h += reviewBox(l);
      var longBrief = (l.summary || '').length > 260 && !briefOpen[l.id];
      h += '<div class="card"><div class="row between"><span class="lbl">Brief by ' + aiOf(l) + '</span>'
        + (l.topic ? '<span class="src" dir="auto">' + esc(l.topic) + '</span>' : '') + '</div>'
        + '<p class="s' + (longBrief ? ' clamp4' : '') + '" style="font-size:14px;color:var(--ink-2)" dir="auto">' + esc(l.summary || 'No summary.') + '</p>'
        + (longBrief ? '<button class="link" style="text-align:start" data-act="briefMore" data-id="' + l.id + '">Read the full brief</button>' : '')
        + (refsRead(l) ? '<p class="src">Based on the saved link and ' + refsRead(l) + ' reference link' + (refsRead(l) === 1 ? '' : 's') + '.</p>'
          : l.source_level === 'PARTIAL' ? '<p class="src">Based on page metadata or shared text only. Open the original for full details.</p>' : '')
        + '</div>';
    }
    h += refSection(l);

    h += tagsHtml(l, true);

    h += '<button class="card tap" data-act="notes" data-id="' + l.id + '"><span class="lbl">Notes</span>'
      + (l.notes ? '<p class="s clamp4" dir="auto" style="white-space:pre-wrap">' + esc(l.notes) + '</p>' : '<p class="s">Add a note…</p>') + '</button>';

    if (l.shared_text) {
      h += '<div class="card"><span class="lbl">Shared with the link</span><p class="s clamp3" dir="auto" style="white-space:pre-wrap">' + esc(l.shared_text) + '</p></div>';
    }
    h += '<div class="card flat" style="padding:10px 12px"><span class="urlbox">' + esc(l.url) + '</span>'
      + '<div class="row"><button class="btn ghost" style="padding:0;min-height:32px" data-act="copy" data-id="' + l.id + '">Copy link</button>'
      + '<button class="btn ghost" style="padding:0 0 0 12px;min-height:32px" data-act="share" data-id="' + l.id + '">Share</button></div></div>';
    h += '</div>';

    h += '<div class="bottombar"><button class="btn sec heart' + (l.favorite ? ' on' : '') + '" style="width:54px;min-height:54px;padding:0" data-act="fav" data-id="' + l.id + '" aria-label="Favorite">'
      + (l.favorite ? I.heartOn : I.heart) + '</button>'
      + '<button class="btn pri big" style="flex:1" data-act="visit" data-id="' + l.id + '">'
      + (isWatch(actionText(l)) ? '▶ ' : '') + esc(actionText(l)) + (l.action_label ? ' · Open' : '') + '</button></div>';
    return h;
  }

  /** Where an application stands: interested, preparing, submitted, then the result. */
  function stageBlock(l) {
    if (!isApplication(l)) return '';
    var cur = stageOf(l);
    var idx = ['interested', 'preparing', 'submitted', 'accepted', 'rejected'].indexOf(cur);
    var h = '<section class="stages" aria-label="Application stage"><div class="row between"><span class="dlabel">Application</span>'
      + '<span class="src">' + (cur === 'submitted' ? 'Awaiting the result' : cur === 'accepted' ? 'Congratulations!' : cur === 'rejected' ? 'Closed' : 'Tap a stage to move it') + '</span></div>'
      + '<div class="stagerow" role="group" aria-label="Stage">';
    ['interested', 'preparing', 'submitted'].forEach(function (s, i) {
      var cls = s === cur ? ' on' : i < Math.min(idx, 2) || idx > 2 ? ' past' : '';
      h += '<button class="stg' + cls + '" data-act="stage" data-id="' + l.id + '" data-v="' + s + '" aria-pressed="' + (s === cur) + '">'
        + '<span class="sdotn">' + (i < idx || (s === 'submitted' && idx >= 2) ? '✓' : i + 1) + '</span>' + esc(stageName(s)) + '</button>';
    });
    h += '</div>';
    if (idx >= 2) {
      h += '<div class="row" style="gap:8px"><span class="src" style="flex:none">Result</span>'
        + '<button class="stg res acc' + (cur === 'accepted' ? ' on' : '') + '" data-act="stage" data-id="' + l.id + '" data-v="' + (cur === 'accepted' ? 'submitted' : 'accepted') + '" aria-pressed="' + (cur === 'accepted') + '">★ Accepted</button>'
        + '<button class="stg res rej' + (cur === 'rejected' ? ' on' : '') + '" data-act="stage" data-id="' + l.id + '" data-v="' + (cur === 'rejected' ? 'submitted' : 'rejected') + '" aria-pressed="' + (cur === 'rejected') + '">Not accepted</button></div>';
    }
    return h + '</section>';
  }

  function reviewBox(l) {
    var existing = collectionById(l.suggested_collection_id);
    if (existing) {
      return '<div class="sug"><span class="eyebrow">Suggested collection</span><div class="row between"><span class="t" dir="auto">' + esc(existing.name)
        + '</span><button class="btn pri" style="min-height:38px" data-act="accept" data-id="' + l.id + '">Accept</button></div></div>';
    }
    if (l.suggested_new_name) {
      return '<div class="sug"><span class="eyebrow">Suggested new collection</span><div class="row between"><span class="t" dir="auto">' + esc(l.suggested_new_name)
        + '</span><button class="btn pri" style="min-height:38px" data-act="accept" data-id="' + l.id + '">Create &amp; save</button></div>'
        + '<span class="src">Created only if you approve.</span></div>';
    }
    return '<div class="sug muted"><div class="row between"><span class="s">No confident collection match.</span>'
      + '<button class="btn sec" style="min-height:38px" data-act="keep" data-id="' + l.id + '">Mark reviewed</button></div></div>';
  }

  // ------------------------------------------------------------ Collections

  function viewCollections() {
    var h = '<div class="body"><div class="row between"><h1 class="h1">Collections</h1>'
      + (collMode === 'collections' ? '<button class="btn sec" style="min-height:40px" data-act="newCollection">+ New</button>' : '') + '</div>'
      + '<div class="seg" role="tablist" aria-label="Browse by"><button role="tab" aria-selected="' + (collMode === 'collections') + '" class="' + (collMode === 'collections' ? 'on' : '') + '" data-act="collMode" data-v="collections">Collections</button>'
      + '<button role="tab" aria-selected="' + (collMode === 'countries') + '" class="' + (collMode === 'countries' ? 'on' : '') + '" data-act="collMode" data-v="countries">Countries</button></div>';
    if (collMode === 'countries') return h + viewCountriesList() + '</div>';
    var inboxCount = countIn(null);
    h += '<button class="card rowcard tap" data-tab="#/inbox"><div class="thumb" style="font-size:15px">IN</div><div class="col grow"><p class="t">Inbox</p><span class="src">Without a collection · ' + inboxCount + '</span></div></button>';
    // Empty collections go to the bottom; the rest keep their order.
    S.collections.filter(function (c) { return countIn(c.id) > 0; }).concat(S.collections.filter(function (c) { return !countIn(c.id); })).forEach(function (c) {
      var col = colorOf(c);
      h += '<button class="card rowcard tap" data-go="#/c/' + c.id + '"><div class="thumb" style="background:' + col[0] + ';color:' + col[1] + ';font-size:15px">' + esc(initials(c.name)) + '</div>'
        + '<div class="col grow"><p class="t" dir="auto">' + esc(c.name) + '</p><span class="src">' + openOfTotal(c.id) + ' · updated ' + esc(ago(c.updated_at).replace('just now', 'now')) + '</span></div></button>';
    });
    var fav = S.links.filter(function (l) { return l.favorite && !l.archived; }).length;
    var arch = S.links.filter(function (l) { return l.archived; }).length;
    h += '<button class="card rowcard tap" data-go="#/c/fav"><div class="thumb" style="background:#FCE7EC;color:#C2185B">' + I.heartOn + '</div><div class="col grow"><p class="t">Favorites</p><span class="src">' + fav + ' link' + (fav === 1 ? '' : 's') + '</span></div></button>';
    h += '<button class="card rowcard tap" data-go="#/c/archive"><div class="thumb" style="font-size:15px">AR</div><div class="col grow"><p class="t">Archive</p><span class="src">' + arch + ' link' + (arch === 1 ? '' : 's') + '</span></div></button>';
    return h + '</div>';
  }

  function viewCollection(arg) {
    var title, items, real = null;
    if (arg === 'inbox') {
      title = 'Inbox';
      items = S.links.filter(function (l) { return !l.archived && l.collection_id === null; });
    } else if (arg === 'fav') {
      title = 'Favorites';
      items = S.links.filter(function (l) { return l.favorite && !l.archived; });
    } else if (arg === 'archive') {
      title = 'Archive';
      items = S.links.filter(function (l) { return l.archived; });
    } else {
      real = collectionById(Number(arg));
      if (!real) return '<div class="body"><div class="topbar"><button class="btn sec icon" data-act="back" aria-label="Back">' + I.back + '</button></div><div class="empty"><p class="t">This collection was deleted.</p></div></div>';
      title = real.name;
      items = S.links.filter(function (l) { return !l.archived && l.collection_id === real.id; });
    }
    var h = '<div class="body"><div class="topbar"><button class="btn sec icon" data-act="back" aria-label="Back">' + I.back + '</button>'
      + (real ? '<button class="btn sec icon" data-act="collectionMenu" data-id="' + real.id + '" aria-label="Collection options">' + I.more + '</button>' : '') + '</div>';
    h += '<div class="col"><h1 class="h1" dir="auto">' + esc(title) + '</h1><span class="src">' + items.length + ' link' + (items.length === 1 ? '' : 's') + '</span></div>';
    var active = items.filter(function (l) { return !isDone(l); });
    var finished = items.filter(isDone).sort(function (a, b) { return b.completed_at - a.completed_at; });
    if (!items.length) h += '<div class="empty"><p class="s">Nothing here yet.</p></div>';
    else if (!active.length) h += '<p class="s">Everything here is complete.</p>';
    h += active.map(function (l) { return linkRow(l); }).join('');
    if (finished.length) {
      var openDone = !!doneOpen[arg];
      h += '<button class="donehead" data-act="doneToggle" data-v="' + esc(String(arg)) + '" aria-expanded="' + openDone + '">'
        + '<span class="chev' + (openDone ? ' open' : '') + '">' + I.chevron + '</span><span class="grow">Completed</span><span class="sbadge done">' + finished.length + '</span></button>';
      if (openDone) h += finished.map(function (l) { return linkRow(l); }).join('');
    }
    return h + '</div>';
  }

  // ----------------------------------------------------------------- Search

  function viewSearch() {
    var h = '<div class="body"><h1 class="h1">Search</h1>';
    h += '<label class="lbl" for="q" style="position:absolute;left:-9999px">Search saved links</label>';
    h += '<input id="q" class="inp" type="search" dir="auto" placeholder="Title, brief, tag, link or collection" autocomplete="off" value="' + esc(searchState.q) + '">';
    h += '<div id="filters" class="row wrap" style="gap:6px"></div><div id="results" class="col" style="gap:12px"></div>';
    return h + '</div>';
  }

  function searchFilters() {
    var counts = {};
    S.links.forEach(function (l) { var s = siteOf(l); counts[s] = (counts[s] || 0) + 1; });
    var sources = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 4);
    var f = [['all', 'All'], ['open', 'Open'], ['deadline', 'Deadlines'], ['fav', 'Favorites'],
      ['stage:preparing', 'Preparing'], ['stage:submitted', 'Awaiting result'], ['stage:accepted', 'Accepted'], ['stage:rejected', 'Not accepted'], ['done', 'Completed']];
    sources.forEach(function (s) { f.push(['src:' + s, s]); });
    if (S.links.some(function (l) { return l.status === 'failed'; })) f.push(['st:failed', 'Failed']);
    f.push(['archived', 'Archived']);
    return f;
  }

  function bindSearch() {
    var q = document.getElementById('q');
    q.addEventListener('input', function () { searchState.q = q.value; renderResults(); });
    renderResults();
  }

  function renderResults() {
    var filters = document.getElementById('filters');
    var results = document.getElementById('results');
    if (!filters || !results) return;
    filters.innerHTML = searchFilters().map(function (f) {
      return '<button class="chip' + (searchState.filter === f[0] ? ' ink' : '') + '" data-filter="' + esc(f[0]) + '" dir="auto">' + esc(f[1]) + '</button>';
    }).join('');
    var terms = normalizeSearch(searchState.q).split(/\s+/).filter(Boolean);
    var f = searchState.filter;
    var list = S.links.filter(function (l) {
      if (f === 'fav' && !l.favorite) return false;
      if (f === 'deadline' && !hasDeadline(l)) return false;
      if (f === 'archived' && !l.archived) return false;
      if (f.indexOf('src:') === 0 && siteOf(l) !== f.slice(4)) return false;
      if (f === 'open' && (l.archived || !isOpen(l))) return false;
      if (f === 'done' && !isDone(l)) return false;
      if (f.indexOf('stage:') === 0 && (!isApplication(l) || stageOf(l) !== f.slice(6))) return false;
      if (f === 'st:failed' && l.status !== 'failed') return false;
      if (!terms.length) return true;
      var col = collectionById(l.collection_id);
      var hay = normalizeSearch([l.title, l.page_title, l.summary, (l.tags || []).join(' '), l.url, col ? col.name : 'inbox',
        l.notes, l.topic, siteOf(l), l.shared_text, l.action_label, countriesOf(l).map(countryName).join(' ')].join(' '));
      return terms.every(function (t) { return hay.indexOf(t.replace(/^#/, '')) >= 0; });
    });
    if (f === 'deadline') list.sort(byDeadline);
    var h = '<span class="src">' + list.length + ' result' + (list.length === 1 ? '' : 's') + '</span>';
    h += list.slice(0, 200).map(function (l) {
      var c = '<div class="card" style="gap:8px"><button style="all:unset;display:flex;flex-direction:column;gap:6px;cursor:pointer" data-act="open" data-id="' + l.id + '">'
        + '<div class="row between" style="width:100%"><span class="src">' + esc(domainOf(l.url)) + '</span>' + (levelChip(l) || stageChip(l)) + '</div>'
        + '<p class="t" dir="auto">' + esc(titleOf(l)) + '</p>';
      if (l.summary && l.status !== 'failed') c += '<p class="s clamp2" dir="auto">' + esc(l.summary) + '</p>';
      if (hasDeadline(l)) {
        var dd = new Date(l.deadline_at);
        c += '<div class="row" style="gap:6px"><span class="src">Deadline ' + dd.getDate() + ' ' + MONTHS[dd.getMonth()] + ' ' + dd.getFullYear() + '</span>' + deadlineChip(l) + '</div>';
      }
      c += '</button>';
      if (l.status === 'failed') {
        c += '<p class="s">' + esc(l.error || 'Analysis failed.') + '</p><div class="row"><button class="btn sec flex1" data-act="context" data-id="' + l.id + '">Add context</button>'
          + '<button class="btn pri flex1" data-act="retry" data-id="' + l.id + '">Retry</button></div>';
      }
      return c + '</div>';
    }).join('');
    if (!list.length) h += '<div class="empty"><p class="s">No saved links match.</p></div>';
    results.innerHTML = h;
  }

  // --------------------------------------------------------------- Settings

  function viewSettings() {
    var st = S.settings;
    var h = '<div class="body"><div class="topbar"><button class="btn sec icon" data-act="back" aria-label="Back">' + I.back + '</button><span class="title">Settings</span><span style="width:44px"></span></div>';

    h += '<div class="group"><div class="item"><label class="lbl" for="setName">Your name</label>'
      + '<input id="setName" class="inp" dir="auto" maxlength="40" value="' + esc(st.name) + '"></div></div>';

    h += accountSection();
    if (web) return h + webSettingsTail();

    var pv = providerInfo(st.provider || 'claude');
    h += '<h3 class="h2">AI service</h3><div class="group"><div class="item"><span class="lbl">Analyze links with</span><div class="seg wrap">'
      + PROVIDERS.concat([AGENT_MODE]).map(function (p) {
        var keyed = st.keys && st.keys[p.id];
        return '<button class="' + (pv.id === p.id ? 'on' : '') + '" data-act="provider" data-v="' + p.id + '">' + esc(p.name) + (keyed && pv.id !== p.id ? ' ✓' : '') + '</button>';
      }).join('') + '</div><span class="src">' + esc(pv.name) + ' by ' + esc(pv.by) + '. ' + esc(pv.cost) + ' Keys are kept separately for each service, so you can switch back at any time.</span></div>';
    if (pv.id === 'agent') {
      h += '<div class="item"><div class="row between"><div class="col grow"><span class="lbl">Open Claude after saving</span>'
        + '<span class="s">Each new link opens a Claude chat that analyzes it at once through your SaveMind connector, instead of waiting for the hourly task.</span></div>'
        + '<button class="switch' + (st.autoClaude ? ' on' : '') + '" data-act="toggleAutoClaude" aria-label="Open Claude after saving"></button></div></div>';
    } else if (!st.hasKey) {
      h += apiKeyItem(st, pv);
    }
    h += '</div>';

    h += '<button class="donehead adv" data-act="advToggle" aria-expanded="' + advOpen + '"><span class="chev' + (advOpen ? ' open' : '') + '">' + I.chevron + '</span>'
      + '<span class="grow">Advanced settings</span><span class="src">Keys, model, language, usage</span></button>';
    if (advOpen) {
      h += '<div class="group">';
      if (pv.id === 'agent') {
        var waiting = S.links.filter(function (l) { return l.status === 'agent_wait'; }).length;
        h += '<div class="item"><div class="row between"><span class="lbl">Agent key</span>'
          + (waiting ? '<span class="src">' + waiting + ' link' + (waiting === 1 ? '' : 's') + ' waiting</span>' : '<span class="ok">Nothing waiting</span>') + '</div>'
          + '<span class="s">Your scheduled Claude task uses this key to read links waiting for analysis and write their briefs. It can see nothing else. '
          + 'Creating a new key replaces the old one.</span>';
        if (!(S.account || {}).signedIn) {
          h += '<p class="bad">Sign in to your SaveMind account above first: the task reaches your links through sync.</p>';
        } else if (agentKeyShown) {
          h += '<div class="keybox" dir="ltr">' + esc(agentKeyShown) + '</div>'
            + '<div class="row"><button class="btn pri flex1" data-act="copyAgentKey">Copy key</button><button class="btn sec flex1" data-act="agentKey">New key</button></div>'
            + '<p class="src">Shown once. Save it in your Claude Code cloud environment as a network secret for ' + esc('cxnyhdphmfzsylnwadxp.supabase.co') + ', header x-agent-token, no prefix.</p>';
        } else {
          h += '<button class="btn pri" data-act="agentKey">Create agent key</button>';
        }
        h += '<span id="keyResult" class="src"></span>'
          + '<button class="link" style="text-align:start" data-act="getKey">How to set up the scheduled task ↗</button></div>';
      } else if (st.hasKey) {
        h += apiKeyItem(st, pv);
      }
      if (pv.id === 'agent') {
        // No model to choose: the scheduled task runs on the model of your Claude plan.
      } else if (pv.id === 'claude') {
        h += '<div class="item"><span class="lbl">Model</span>' + MODELS.map(function (m) {
          return '<button class="radio' + (st.model === m.id ? ' on' : '') + '" data-model="' + m.id + '"><span class="ring"></span><span class="col"><span class="t">' + esc(m.name)
            + '</span><span class="s">' + esc(m.desc) + ' $' + m.price[0] + ' / $' + m.price[1] + ' per million input/output tokens.</span></span></button>';
        }).join('') + '</div>';
      } else {
        var choices = modelChoices[pv.id] || [];
        h += '<div class="item"><label class="lbl" for="setModel">Model</label>';
        if (choices.length) {
          h += '<select id="setModel" class="inp">' + (choices.indexOf(st.model) < 0 ? '<option value="' + esc(st.model) + '" selected>' + esc(st.model) + ' (not in this key\'s list)</option>' : '')
            + choices.map(function (m) { return '<option value="' + esc(m) + '"' + (m === st.model ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('') + '</select>';
        } else {
          h += '<input id="setModel" class="inp" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(st.model) + '">';
        }
        h += '<span class="src">' + (choices.length ? 'The models this key can use.' : 'Press Test to list the models your key can use, or type a model name.') + '</span></div>';
      }

      h += '<div class="item"><span class="lbl">Brief language</span><div class="seg">'
        + [['auto', 'Match source'], ['en', 'English'], ['ar', 'العربية']].map(function (o) {
          return '<button class="' + (st.lang === o[0] ? 'on' : '') + '" data-lang="' + o[0] + '">' + o[1] + '</button>';
        }).join('') + '</div></div>';

      h += '<div class="item"><div class="row between"><div class="col grow"><span class="lbl">Auto-file strong matches</span>'
        + '<span class="s">File links into an existing collection without review when ' + esc(AI()) + ' is confident. New collections always need your approval.</span></div>'
        + '<button class="switch' + (st.autoFile ? ' on' : '') + '" data-act="toggleAuto" aria-label="Auto-file strong matches"></button></div></div>';
      h += '</div>';
      h += '<h3 class="h2">Usage</h3><div class="group"><div class="item" id="stats"><span class="s">Loading…</span></div></div>';
    }

    h += '<h3 class="h2">Privacy &amp; data</h3><div class="group"><div class="item"><p class="s">'
      + 'Your links, notes and collections are stored on this ' + deviceWord()
      + ((S.account || {}).signedIn ? ' and in your SaveMind sync account (Supabase), where only you can read them. ' : '. ')
      + 'To analyze a link, SaveMind fetches the public page directly from your ' + deviceWord() + ', '
      + (pv.id === 'agent'
        ? 'then stores the extracted text, page details, any text you shared or wrote, and your collection names with the link in your sync account, where your scheduled Claude task reads them. '
        : 'then sends the extracted text, page details, any text you shared or wrote, and your collection names to the ' + esc(pv.name) + ' API (' + esc(pv.by) + ') using your key. ')
      + 'Nothing is sent anywhere else. Pages behind a login cannot be read, and summaries say when information was limited.</p></div>'
      + '<div class="item"><div class="row"><button class="btn sec flex1" data-act="export">Export backup</button><button class="btn sec flex1" data-act="import">Import backup</button></div></div>'
      + '<div class="item"><button class="btn danger" data-act="deleteAll">Delete all data</button></div></div>';

    h += '<p class="src" style="text-align:center">SaveMind ' + esc(S.version || '') + ' · Built to the SaveMind PRD v1.0</p>';
    return h + '</div>';
  }

  function apiKeyItem(st, pv) {
    var h = '';
    h += '<div class="item">';
    h += '<div class="row between"><span class="lbl">' + esc(pv.name) + ' API key</span>' + (st.hasKey ? '<span class="ok">Connected</span>' : '<span class="bad">Not connected</span>') + '</div>';
    if (st.hasKey) h += '<span class="src">Saved key ' + esc(st.keyHint) + ', encrypted on this ' + deviceWord() + '. It is never synced.</span>';
    h += '<input id="setKey" class="inp" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (st.hasKey ? 'Paste a new key to replace it' : esc(pv.ph)) + '">';
    h += '<div class="row"><button class="btn pri flex1" data-act="saveKey">Save key</button>'
      + (st.hasKey ? '<button class="btn sec flex1" data-act="testKey">Test</button><button class="btn danger" data-act="removeKey">Remove</button>' : '') + '</div>';
    h += '<span id="keyResult" class="src"></span>';
    h += '<button class="link" style="text-align:start" data-act="getKey">Get a key at ' + esc(pv.site) + ' ↗</button></div>';
    return h;
  }

  function webSettingsTail() {
    return '<h3 class="h2">About the web dashboard</h3><div class="group"><div class="item"><p class="s">'
      + 'This dashboard shows and edits the links synced to your account. Saving and analyzing new links happens in the SaveMind app on Android or Mac; '
      + 'they appear here within seconds. Your ' + AI() + ' API key is never needed here.</p></div>'
      + '<div class="item"><button class="btn sec" data-act="export">Export backup</button></div></div>'
      + '<p class="src" style="text-align:center">SaveMind web ' + esc(S.version || '') + '</p></div>';
  }

  function accountSection() {
    var acc = S.account || {};
    var h = '<h3 class="h2">Account &amp; sync</h3><div class="group"><div class="item">';
    if (!acc.available) {
      return h + '<p class="s">Sync is not set up in this build.</p></div></div>';
    }
    if (acc.signedIn) {
      var status = acc.syncing ? 'Syncing…' : acc.error ? acc.error : acc.lastSync ? 'Synced ' + ago(acc.lastSync) : 'Waiting to sync';
      h += '<div class="row"><span class="avatar">' + esc((acc.email || 'A').charAt(0).toUpperCase()) + '</span><div class="col grow">'
        + '<span class="t" style="font-size:14px">' + esc(acc.email) + '</span><span class="src" style="font-weight:600;color:' + (acc.error ? 'var(--red)' : 'var(--green)') + '">'
        + (acc.error ? '' : '● ') + esc(status) + '</span></div></div>'
        + '<div class="row"><button class="btn sec flex1" data-act="syncNow">Sync now</button><button class="btn danger flex1" data-act="signOut">Sign out</button></div>';
      return h + '</div></div>';
    }
    h += '<div class="row" style="gap:12px;align-items:flex-start"><div class="tile" style="width:44px;height:44px;border-radius:14px;background:var(--blue-soft);color:var(--blue);flex:none">⇄</div>'
      + '<div class="col"><span class="t">Sync with your ' + (desk ? 'phone' : 'Mac') + '</span><span class="s">Sign in with the same email on both devices to keep everything in step.</span></div></div>'
      + '<label class="lbl" for="accEmail">Email</label><input id="accEmail" class="inp" type="email" autocomplete="username" autocapitalize="off" spellcheck="false">'
      + '<label class="lbl" for="accPass">Password</label><input id="accPass" class="inp" type="password" autocomplete="current-password">'
      + '<div class="row"><button class="btn sec flex1" data-act="signUp">Create account</button><button class="btn pri flex1" data-act="signIn">Sign in</button></div>'
      + '<span id="authResult" class="src"></span>'
      + '<p class="src">The links on this ' + deviceWord() + ' are uploaded to your account the first time you sign in. Your ' + AI() + ' API key stays on this ' + deviceWord() + '.</p>';
    return h + '</div></div>';
  }

  function auth(create) {
    var email = document.getElementById('accEmail').value.trim();
    var pass = document.getElementById('accPass').value;
    var out = document.getElementById('authResult');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { out.className = 'bad'; out.textContent = 'Enter a valid email address.'; return; }
    if (pass.length < 6) { out.className = 'bad'; out.textContent = 'The password needs at least 6 characters.'; return; }
    out.className = 'src';
    out.textContent = create ? 'Creating your account…' : 'Signing in…';
    var id = callbackSeq++;
    callbacks[id] = function (raw) {
      var r = {};
      try { r = JSON.parse(raw); } catch (e) { r = { ok: false, error: 'Unexpected answer.' }; }
      var o = document.getElementById('authResult');
      if (r.ok && r.needsConfirm) {
        if (o) { o.className = 'ok'; o.textContent = 'Account created. Open the confirmation link sent to ' + email + ', then sign in here.'; }
      } else if (r.ok) {
        toast('Signed in. Syncing…');
        load(); render(false);
      } else if (o) {
        o.className = 'bad'; o.textContent = r.error || 'Sign-in failed.';
      }
    };
    SM.signIn(email, pass, !!create, id);
  }

  function bindSettings() {
    var name = document.getElementById('setName');
    name.addEventListener('change', function () { saveSettings({ name: name.value.trim() || 'there' }); });
    var model = document.getElementById('setModel');
    if (model) model.addEventListener('change', function () {
      var v = model.value.trim();
      if (!v) { model.value = S.settings.model; return; }
      saveSettings({ model: v });
      toast('Model set to ' + v);
    });
    renderStats();
  }

  function saveSettings(patch) {
    var st = S.settings;
    var next = { name: st.name, model: st.model, lang: st.lang, autoFile: st.autoFile, onboarded: !!st.onboarded };
    Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
    if ('provider' in patch && !('model' in patch)) delete next.model; // each service keeps its own model
    SM.saveSettings(JSON.stringify(next));
    Object.keys(patch).forEach(function (k) { S.settings[k] = patch[k]; });
  }

  function renderStats() {
    var box = document.getElementById('stats');
    if (!box) return;
    var st;
    try { st = JSON.parse(SM.getStats()); } catch (e) { return; }
    var cost = 0, runs = 0, tokIn = 0, tokOut = 0;
    (st.models || []).forEach(function (m) {
      var p = (MODELS.filter(function (x) { return x.id === m.model; })[0] || MODELS[0]).price;
      cost += (m.input * p[0] + m.output * p[1]) / 1e6;
      runs += m.runs; tokIn += m.input; tokOut += m.output;
    });
    function row(k, v) { return '<div class="stat"><span>' + k + '</span><b>' + v + '</b></div>'; }
    box.innerHTML = row('Links saved', st.links || 0)
      + row('Full source', st.full || 0) + row('Partial source', st.partial || 0) + row('Unavailable', st.unavailable || 0)
      + row('Failed', st.failed || 0) + row('Analyses run', runs)
      + row('Tokens (in / out)', tokIn.toLocaleString() + ' / ' + tokOut.toLocaleString())
      + row('Estimated cost', '$' + cost.toFixed(cost < 1 ? 3 : 2));
  }

  // ----------------------------------------------------------------- sheets

  function openSheet(html, onMount) {
    var overlay = document.getElementById('overlay');
    overlay.innerHTML = '<div class="scrim" data-act="scrim"><div class="sheet" role="dialog"><div class="handle"></div>' + html + '</div></div>';
    if (onMount) onMount(overlay.querySelector('.sheet'));
  }
  function closeSheet() {
    var overlay = document.getElementById('overlay');
    if (!overlay.innerHTML) return false;
    overlay.innerHTML = '';
    if (dirty) render(false);
    return true;
  }

  function promptSheet(opts, done) {
    var html = '<p class="h2">' + esc(opts.title) + '</p>' + (opts.hint ? '<p class="s">' + esc(opts.hint) + '</p>' : '')
      + (opts.multiline
        ? '<textarea id="pIn" class="inp" dir="auto" placeholder="' + esc(opts.placeholder || '') + '">' + esc(opts.value || '') + '</textarea>'
        : '<input id="pIn" class="inp" dir="auto" placeholder="' + esc(opts.placeholder || '') + '" value="' + esc(opts.value || '') + '">')
      + '<div class="row"><button class="btn sec flex1" data-act="sheetCancel">Cancel</button><button class="btn pri flex1" id="pOk">' + esc(opts.ok || 'Save') + '</button></div>';
    openSheet(html, function (sheet) {
      var input = sheet.querySelector('#pIn');
      setTimeout(function () { input.focus(); var v = input.value; input.value = ''; input.value = v; }, 50);
      function submit() { var v = input.value; closeSheet(); done(v); }
      sheet.querySelector('#pOk').addEventListener('click', submit);
      if (!opts.multiline) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    });
  }

  function confirmSheet(title, text, okLabel, done) {
    openSheet('<p class="h2">' + esc(title) + '</p><p class="s">' + esc(text) + '</p>'
      + '<div class="row"><button class="btn sec flex1" data-act="sheetCancel">Cancel</button><button class="btn danger flex1" id="cOk">' + esc(okLabel) + '</button></div>',
      function (sheet) { sheet.querySelector('#cOk').addEventListener('click', function () { closeSheet(); done(); }); });
  }

  function moveSheet(id) {
    var l = linkById(id);
    if (!l) return;
    var opts = '<button class="opt' + (l.collection_id === null ? ' sel' : '') + '" data-move="0"><div class="tile" style="background:var(--soft)">IN</div>Inbox</button>';
    S.collections.forEach(function (c) {
      var col = colorOf(c);
      opts += '<button class="opt' + (l.collection_id === c.id ? ' sel' : '') + '" data-move="' + c.id + '"><div class="tile" style="background:' + col[0] + ';color:' + col[1] + '">'
        + esc(initials(c.name)) + '</div><span dir="auto">' + esc(c.name) + '</span></button>';
    });
    if (l.suggested_new_name && !collectionById(l.suggested_collection_id)) {
      opts += '<button class="opt" data-act="accept" data-id="' + l.id + '"><div class="tile" style="background:var(--blue-wash);color:var(--blue)">+</div><span dir="auto">Create “' + esc(l.suggested_new_name) + '”</span></button>';
    }
    opts += '<button class="opt" id="mvNew"><div class="tile" style="background:var(--soft)">+</div>New collection…</button>';
    openSheet('<p class="h2">Move to collection</p><div class="col" style="gap:0">' + opts + '</div>', function (sheet) {
      sheet.addEventListener('click', function (e) {
        var b = e.target.closest('[data-move]');
        if (b) {
          SM.moveLink(id, Number(b.getAttribute('data-move')));
          closeSheet();
          toast('Moved');
          return;
        }
        if (e.target.closest('#mvNew')) {
          closeSheet();
          promptSheet({ title: 'New collection', placeholder: 'e.g. AI & Automation', ok: 'Create & move' }, function (name) {
            if (!name.trim()) return;
            var cid = SM.createCollection(name.trim());
            if (cid > 0) { SM.moveLink(id, cid); toast('Moved to ' + name.trim()); }
          });
        }
      });
    });
  }

  function editSheet(id) {
    var l = linkById(id);
    if (!l) return;
    var html = '<p class="h2">Edit details</p>'
      + '<label class="lbl" for="eTitle">Title</label><input id="eTitle" class="inp" dir="auto" value="' + esc(titleOf(l)) + '">'
      + '<label class="lbl" for="eAction">Action button</label><select id="eAction" class="inp">'
      + ACTIONS.concat(ACTIONS.indexOf(l.action_label) < 0 && l.action_label ? [l.action_label] : []).map(function (a) {
        return '<option' + (a === actionText(l) ? ' selected' : '') + '>' + esc(a) + '</option>';
      }).join('') + '<option value="__custom">Custom…</option></select>'
      + '<input id="eActionCustom" class="inp" placeholder="Custom action label" maxlength="24" hidden>'
      + '<label class="lbl" for="eTags">Tags</label><input id="eTags" class="inp" dir="auto" placeholder="comma separated" value="' + esc((l.tags || []).join(', ')) + '">'
      + '<label class="lbl" for="eNotes">Notes</label><textarea id="eNotes" class="inp" dir="auto">' + esc(l.notes || '') + '</textarea>'
      + '<div class="row"><button class="btn sec flex1" data-act="sheetCancel">Cancel</button><button class="btn pri flex1" id="eSave">Save</button></div>';
    openSheet(html, function (sheet) {
      var sel = sheet.querySelector('#eAction');
      var custom = sheet.querySelector('#eActionCustom');
      sel.addEventListener('change', function () { custom.hidden = sel.value !== '__custom'; if (!custom.hidden) custom.focus(); });
      sheet.querySelector('#eSave').addEventListener('click', function () {
        var action = sel.value === '__custom' ? custom.value.trim() : sel.value;
        var patch = {
          title: sheet.querySelector('#eTitle').value,
          tags: sheet.querySelector('#eTags').value.split(',').map(function (t) { return t.trim(); }).filter(Boolean),
          notes: sheet.querySelector('#eNotes').value
        };
        if (action) patch.action_label = action;
        SM.updateLink(id, JSON.stringify(patch));
        closeSheet();
        toast('Saved');
      });
    });
  }

  function actionSheet(id) {
    var l = linkById(id);
    if (!l) return;
    var opts = ACTIONS.map(function (a) {
      return '<button class="opt' + (a === l.action_label ? ' sel' : '') + '" data-action-label="' + esc(a) + '">' + (isWatch(a) ? '▶ ' : '↗ ') + esc(a) + '</button>';
    }).join('');
    openSheet('<p class="h2">Recommended action</p><p class="s">The button always opens the original link.</p><div class="col" style="gap:0">' + opts + '</div>', function (sheet) {
      sheet.addEventListener('click', function (e) {
        var b = e.target.closest('[data-action-label]');
        if (!b) return;
        SM.updateLink(id, JSON.stringify({ action_label: b.getAttribute('data-action-label') }));
        closeSheet();
      });
    });
  }

  function deadlineSheet(id) {
    var l = linkById(id);
    if (!l) return;
    var has = hasDeadline(l);
    var d = has ? new Date(l.deadline_at) : null;
    var dateVal = d ? d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) : '';
    var timeVal = d && l.deadline_has_time ? pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '';
    var remind = l.deadline_source === 'user' ? (l.remind_days || 0) : 3;
    var hint = !has ? 'Add the closing date so SaveMind shows it on Home and can remind you.'
      : l.deadline_source === 'user' ? 'You set this deadline. ' + aiOf(l) + ' will not change it.'
      : aiOf(l) + ' found ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ' in the saved link. Correct it if the official page says otherwise.';
    var opts = [[0, 'Off'], [3, '3 days before'], [7, '1 week before']];
    var html = '<p class="h2">Deadline</p><p class="s">' + esc(hint) + '</p>'
      + '<label class="lbl" for="dDate">Date</label><input id="dDate" class="inp" type="date" value="' + esc(dateVal) + '">'
      + '<label class="lbl" for="dTime">Time (optional)</label><input id="dTime" class="inp" type="time" value="' + esc(timeVal) + '">'
      + '<span class="lbl">Remind me</span><div class="row wrap" role="group" aria-label="Remind me" style="gap:6px">'
      + opts.map(function (o) {
        return '<button type="button" class="chip' + (o[0] === remind ? ' ink' : '') + '" data-remind="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>'
      + '<div class="row" style="margin-top:4px">' + (has ? '<button class="btn danger flex1" id="dRemove">Remove</button>' : '<button class="btn sec flex1" data-act="sheetCancel">Cancel</button>')
      + '<button class="btn pri flex14" id="dSave">Save deadline</button></div>';
    openSheet(html, function (sheet) {
      sheet.addEventListener('click', function (e) {
        var b = e.target.closest('[data-remind]');
        if (!b) return;
        remind = Number(b.getAttribute('data-remind'));
        sheet.querySelectorAll('[data-remind]').forEach(function (x) { x.classList.toggle('ink', x === b); });
      });
      sheet.querySelector('#dSave').addEventListener('click', function () {
        var date = sheet.querySelector('#dDate').value;
        if (!date) { toast('Choose a date'); return; }
        if (SM.setDeadline(id, date, sheet.querySelector('#dTime').value || '', remind)) {
          closeSheet();
          toast('Deadline saved');
        } else toast('That date is not valid');
      });
      var rm = sheet.querySelector('#dRemove');
      if (rm) rm.addEventListener('click', function () { SM.clearDeadline(id); closeSheet(); toast('Deadline removed'); });
    });
  }

  function moreSheet(id) {
    var l = linkById(id);
    if (!l) return;
    openSheet('<div class="col" style="gap:0">'
      + '<button class="opt" data-act="edit" data-id="' + id + '">Edit details</button>'
      + '<button class="opt" data-act="move" data-id="' + id + '">Move to collection</button>'
      + '<button class="opt" data-act="deadline" data-id="' + id + '">' + (hasDeadline(l) ? 'Edit deadline' : 'Set deadline') + '</button>'
      + '<button class="opt" data-act="share" data-id="' + id + '">Share link</button>'
      + '<button class="opt" data-act="copy" data-id="' + id + '">Copy link</button>'
      + (canAnalyze() ? '<button class="opt" data-act="retry" data-id="' + id + '">Analyze again</button>' : '')
      + (!isApplication(l) && (expectsDeadline(l) || hasDeadline(l)) ? '<button class="opt" data-act="' + (isDone(l) ? 'uncomplete' : 'complete') + '" data-id="' + id + '">' + (isDone(l) ? 'Mark as not completed' : 'Mark as completed') + '</button>' : '')
      + '<button class="opt" data-act="archive" data-id="' + id + '">' + (l.archived ? 'Unarchive' : 'Archive') + '</button>'
      + '<button class="opt red" data-act="delete" data-id="' + id + '">Delete</button></div>');
  }

  function collectionMenu(id) {
    var c = collectionById(id);
    if (!c) return;
    openSheet('<p class="h2" dir="auto">' + esc(c.name) + '</p><div class="col" style="gap:0">'
      + '<button class="opt" id="cRename">Rename</button><button class="opt red" id="cDelete">Delete collection</button></div>', function (sheet) {
      sheet.querySelector('#cRename').addEventListener('click', function () {
        closeSheet();
        promptSheet({ title: 'Rename collection', value: c.name, ok: 'Rename' }, function (name) {
          if (name.trim() && !SM.renameCollection(id, name.trim())) toast('A collection with that name already exists');
        });
      });
      sheet.querySelector('#cDelete').addEventListener('click', function () {
        closeSheet();
        confirmSheet('Delete “' + c.name + '”?', 'Its links move back to the Inbox. Nothing is deleted from your saved links.', 'Delete', function () {
          SM.deleteCollection(id);
          back();
        });
      });
    });
  }

  // ---------------------------------------------------------------- actions

  function toast(msg) {
    var old = document.querySelector('.toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  var ANALYSIS_ACTS = ['add', 'retry', 'context', 'refAdd', 'planReanalyze', 'countryReanalyze', 'reanalyze'];

  function doAction(act, id, el) {
    if (!canAnalyze() && ANALYSIS_ACTS.indexOf(act) >= 0) {
      toast('Save and analyze links in the SaveMind app on Android or Mac.');
      return;
    }
    var l = id ? linkById(id) : null;
    switch (act) {
      case 'back': back(); break;
      case 'scrim': closeSheet(); break;
      case 'sheetCancel': closeSheet(); break;
      case 'add': addState.copy = false; go('#/add'); break;
      case 'settings': go('#/settings'); break;
      case 'open': go('#/link/' + id); break;
      case 'visit': if (l) SM.openUrl(l.url); break;
      case 'save': saveAdd(); break;
      case 'saveCopy': addState.copy = true; saveAdd(); break;
      case 'paste': {
        var text = SM.readClipboard();
        var found = text ? SM.validateUrl(text) : '';
        if (!found) { toast(text ? 'The clipboard has no link' : 'The clipboard is empty'); break; }
        addState.url = found;
        var inp = document.getElementById('addUrl');
        inp.value = found;
        inp.dispatchEvent(new Event('input'));
        if (!addState.context && text.trim() !== found) {
          var rest = text.replace(found, ' ').replace(/\s+/g, ' ').trim();
          if (rest && rest.length < 1000) { addState.context = rest; document.getElementById('addCtx').value = rest; }
        }
        break;
      }
      case 'accept': {
        closeSheet();
        var name = SM.acceptSuggestion(id);
        toast(name && name !== 'Inbox' ? 'Saved to ' + name : 'Reviewed');
        break;
      }
      case 'keep': SM.setFlag(id, 'reviewed', true); closeSheet(); toast('Kept in Inbox'); break;
      case 'move': closeSheet(); moveSheet(id); break;
      case 'edit': closeSheet(); editSheet(id); break;
      case 'editAction': actionSheet(id); break;
      case 'more': moreSheet(id); break;
      case 'fav': SM.setFlag(id, 'favorite', !l.favorite); break;
      case 'archive':
        closeSheet();
        SM.setFlag(id, 'archived', !l.archived);
        toast(l.archived ? 'Unarchived' : 'Archived');
        break;
      case 'delete':
        closeSheet();
        confirmSheet('Delete this link?', 'It is removed from SaveMind and from search. This cannot be undone.', 'Delete', function () {
          SM.deleteLink(id);
          if (current() === '#/link/' + id) back();
          toast('Deleted');
        });
        break;
      case 'retry':
        closeSheet();
        SM.retry(id, '');
        toast(S.settings.hasKey ? 'Analyzing again' : 'Add a ' + AI() + ' API key in Settings first');
        break;
      case 'context':
        promptSheet({ title: 'Add context', hint: 'Describe what the link is about. ' + AI() + ' uses it when the page itself cannot be read.', multiline: true, ok: 'Save & retry' }, function (v) {
          SM.retry(id, v);
          toast('Analyzing again');
        });
        break;
      case 'notes':
        promptSheet({ title: 'Notes', value: l ? l.notes || '' : '', multiline: true, placeholder: 'Your note' }, function (v) {
          SM.updateLink(id, JSON.stringify({ notes: v }));
        });
        break;
      case 'addTag':
        promptSheet({ title: 'Add tag', placeholder: 'e.g. research' }, function (v) {
          var tag = v.trim().replace(/^#+/, '');
          if (!tag || !l) return;
          SM.updateLink(id, JSON.stringify({ tags: (l.tags || []).concat([tag]) }));
        });
        break;
      case 'copy': closeSheet(); if (l) SM.copyText(l.url); break;
      case 'share': closeSheet(); if (l) SM.shareLink(l.url, titleOf(l)); break;
      case 'newCollection':
        promptSheet({ title: 'New collection', placeholder: 'e.g. Scholarships', ok: 'Create' }, function (name) {
          if (!name.trim()) return;
          var cid = SM.createCollection(name.trim());
          if (cid > 0) toast('Created ' + name.trim());
        });
        break;
      case 'collectionMenu': collectionMenu(id); break;
      case 'deadline': closeSheet(); deadlineSheet(id); break;
      case 'search': goTab('#/search'); setTimeout(function () { var q = document.getElementById('q'); if (q) q.focus(); }, 30); break;
      case 'signIn': auth(false); break;
      case 'signUp': auth(true); break;
      case 'syncNow': SM.syncNow(); toast('Syncing…'); break;
      case 'signOut':
        confirmSheet('Sign out?', web ? 'Your links stay in your account. This browser removes its copy until you sign in again.' : 'Your links stay on this ' + deviceWord() + ' and in your account. This ' + deviceWord() + ' stops syncing until you sign in again.', 'Sign out', function () {
          SM.signOut();
          toast('Signed out');
        });
        break;
      case 'toggleMissed': showMissed = !showMissed; render(false); break;
      case 'toggleCompleted': showCompleted = !showCompleted; render(false); break;
      case 'planReset':
        plannerOrder().forEach(function (x) {
          if (!hasRank(x.l)) return;
          x.l.plan_rank = null;
          SM.updateLink(x.l.id, JSON.stringify({ plan_rank: null }));
        });
        render(false);
        toast('Back to the suggested order');
        break;
      case 'doneToggle': { var dk = el.getAttribute('data-v'); doneOpen[dk] = !doneOpen[dk]; render(false); break; }
      case 'stage': {
        if (!l) break;
        var sv = el.getAttribute('data-v');
        var wasDone = isDone(l);
        SM.updateLink(id, JSON.stringify({ stage: sv }));
        l.stage = sv;
        l.completed_at = DONE_STAGES.indexOf(sv) >= 0 ? (l.completed_at || Date.now()) : null;
        render(false);
        toast(sv === 'submitted' ? (wasDone ? 'Back to awaiting the result' : 'Submitted. It leaves the Planner and its reminders stop.')
          : sv === 'accepted' ? 'Accepted. Well done!' : sv === 'rejected' ? 'Marked as not accepted' : 'Stage: ' + stageName(sv));
        break;
      }
      case 'stageFilter': searchState.filter = 'stage:' + el.getAttribute('data-v'); searchState.q = ''; goTab('#/search'); break;
      case 'briefMore': briefOpen[id] = true; render(false); break;
      case 'advToggle': advOpen = !advOpen; render(false); break;
      case 'complete': case 'uncomplete': {
        if (!l) break;
        var on = act === 'complete';
        closeSheet();
        SM.updateLink(id, JSON.stringify({ completed: on }));
        l.completed_at = on ? Date.now() : null;
        render(false);
        toast(on ? 'Marked as completed. It leaves the Planner and its reminders stop.' : 'Back in progress');
        break;
      }
      case 'wNext1': {
        var nm = document.getElementById('wName').value.trim();
        if (!nm) { toast('Enter your name'); document.getElementById('wName').focus(); break; }
        saveSettings({ name: nm });
        if (web) { finishWelcome(); break; }
        welcomeStep = 2;
        render(true);
        break;
      }
      case 'agentKey': {
        var out = document.getElementById('keyResult');
        if (out) { out.className = 'src'; out.textContent = 'Creating…'; }
        var cid = callbackSeq++;
        callbacks[cid] = function (raw) {
          var r = {};
          try { r = JSON.parse(raw); } catch (e) { r = { ok: false, error: 'Unexpected answer.' }; }
          if (r.ok) { agentKeyShown = r.key; render(false); toast('Agent key created'); }
          else { var o = document.getElementById('keyResult'); if (o) { o.className = 'bad'; o.textContent = r.error || 'Could not create the key.'; } }
        };
        SM.createAgentKey(cid);
        break;
      }
      case 'copyAgentKey': SM.copyText(agentKeyShown); break;
      case 'provider': {
        saveSettings({ provider: el.getAttribute('data-v') });
        load();
        render(false);
        toast(S.settings.provider === 'agent' ? 'New links now wait for your scheduled Claude task'
          : S.settings.hasKey ? 'Links are now analyzed with ' + AI() : 'Add your ' + AI() + ' API key to start');
        break;
      }
      case 'wSaveKey': {
        var k = document.getElementById('setKey').value.trim();
        if (!keyLooksRight(k)) break;
        if (SM.setApiKey(k)) { load(); welcomeStep = 3; render(true); toast('Key saved'); }
        else toast('Could not save the key');
        break;
      }
      case 'wNext2': welcomeStep = 3; render(true); break;
      case 'wDone': finishWelcome(); break;
      case 'dashTable': dashTable[el.getAttribute('data-v')] = !dashTable[el.getAttribute('data-v')]; render(false); break;
      case 'collMode': go(el.getAttribute('data-v') === 'countries' ? '#/countries' : '#/collections', true); break;
      case 'countryFilter': countryFilter = el.getAttribute('data-v'); render(false); break;
      case 'countries': closeSheet(); countrySheet(id); break;
      case 'countryReanalyze':
        confirmSheet('Find their countries?', AI() + ' reads each one again to add its country. Each costs one analysis. Countries you set yourself are kept.', 'Analyze', function () {
          var n = SM.reanalyzeMissingCountries();
          toast(n ? 'Analyzing ' + n + ' opportunit' + (n === 1 ? 'y' : 'ies') : 'Nothing to analyze');
        });
        break;
      case 'refsToggle': refsOpen[id] = !refsOpen[id]; render(false); break;
      case 'refOpen': if (l && l.ref_links[Number(el.getAttribute('data-i'))]) SM.openUrl(l.ref_links[Number(el.getAttribute('data-i'))].url); break;
      case 'refRemove': SM.removeRefLink(id, Number(el.getAttribute('data-i'))); break;
      case 'refAdd':
        promptSheet({ title: 'Add reference link', hint: 'The official call, guidelines or an FAQ that explains this opportunity. ' + AI() + ' reads it and updates the brief, deadline, country and plan.', placeholder: 'https://', ok: 'Add and analyze' }, function (v) {
          if (!v.trim()) return;
          var r = JSON.parse(SM.addRefLink(id, v.trim()));
          if (r.ok) { refsOpen[id] = true; toast('Added. ' + AI() + ' is reading it.'); }
          else toast(r.error || 'Could not add the link');
        });
        break;
      case 'planToggle': planOpen[id] = !planOpen[id]; render(false); break;

      case 'stepToggle': case 'stepRemove': {
        if (!l) break;
        var i = Number(el.getAttribute('data-i'));
        var steps = copySteps(l);
        if (act === 'stepToggle') {
          var st = steps.splice(i, 1)[0];
          st.d = st.d ? 0 : 1;
          if (st.d) {
            steps.push(st); // a finished step moves to the end; drag it to put it elsewhere
          } else {
            var firstDone = -1;
            for (var k = 0; k < steps.length; k++) if (steps[k].d) { firstDone = k; break; }
            steps.splice(firstDone < 0 ? steps.length : Math.min(i, firstDone), 0, st); // back above the finished ones
          }
        } else {
          steps.splice(i, 1);
        }
        l.steps = steps;
        SM.setSteps(id, JSON.stringify(steps));
        render(false);
        break;
      }
      case 'progressEdit':
        if (!l) break;
        promptSheet({ title: 'Where are you with this?', hint: 'Your last step or what you are waiting for. It shows at the top of this opportunity and in the Planner.',
          value: l.progress || '', placeholder: 'e.g. Sent emails, waiting for replies from supervisors', ok: 'Save', multiline: true }, function (v) {
          SM.updateLink(id, JSON.stringify({ progress: v.trim().slice(0, 500) }));
          l.progress = v.trim() || null;
          l.progress_at = l.progress ? Date.now() : null;
          render(false);
          toast(l.progress ? 'Saved' : 'Note cleared');
        });
        break;
      case 'stepEdit': {
        if (!l) break;
        stepSheet(l, Number(el.getAttribute('data-i')));
        break;
      }
      case 'stepAdd':
        promptSheet({ title: 'Add steps', multiline: true, ok: 'Add',
          hint: 'One step per line. A date in the line becomes its deadline (Dec 10, 2026 · 10 Dec · 2026-12-10), and "(done …)" marks it finished. You get a reminder the day before.',
          placeholder: 'Send the English waiver request: Dec 10, 2026\nConfirm two referees: Jan 8, 2027' }, function (v) {
          if (!l) return;
          var added = parseSteps(v);
          if (!added.length) return;
          var steps = copySteps(l);
          var open = steps.filter(function (x) { return !x.d; });
          var done = steps.filter(function (x) { return x.d; });
          steps = open.concat(added.filter(function (x) { return !x.d; }), done, added.filter(function (x) { return x.d; })).slice(0, 40);
          l.steps = steps;
          SM.setSteps(id, JSON.stringify(steps));
          render(false);
          var dated = added.filter(function (x) { return x.due; }).length;
          toast('Added ' + added.length + ' step' + (added.length === 1 ? '' : 's') + (dated ? ', ' + dated + ' with a deadline' : ''));
        });
        break;
      case 'allDeadlines': searchState = { q: '', filter: 'deadline' }; goTab('#/search'); break;
      case 'saveKey': {
        var key = document.getElementById('setKey').value.trim();
        if (!key) { toast('Paste your API key first'); break; }
        if (!keyLooksRight(key)) break;
        if (SM.setApiKey(key)) {
          load(); render(false);
          var res = document.getElementById('keyResult');
          if (res) res.textContent = 'Key saved. Testing…';
          testKey();
        } else toast('Could not save the key');
        break;
      }
      case 'testKey': testKey(); break;
      case 'removeKey':
        confirmSheet('Remove API key?', 'Saved links stay. New links will wait until a key is added again.', 'Remove', function () {
          SM.setApiKey('');
          load(); render(false);
        });
        break;
      case 'getKey': SM.openUrl(providerInfo(S.settings.provider).keyUrl); break;
      case 'toggleAutoClaude': saveSettings({ autoClaude: !S.settings.autoClaude }); el.classList.toggle('on', !!S.settings.autoClaude); break;
      case 'analyzeInClaude': if (l) SM.openUrl(claudeChatUrl(l)); break;
      case 'toggleAuto': saveSettings({ autoFile: !S.settings.autoFile }); el.classList.toggle('on', S.settings.autoFile); break;
      case 'export': SM.exportData(); break;
      case 'import': SM.importData(); break;
      case 'deleteAll':
        confirmSheet('Delete all data?', (S.account && S.account.signedIn
          ? 'Every saved link, note and collection is removed from this ' + deviceWord() + ' and from your synced account, so your other devices lose them too.'
          : 'Every saved link, note and collection is removed from this ' + deviceWord() + '.') + ' Export a backup first if you may need them.', 'Delete everything', function () {
          SM.deleteAllData(false);
          toast('All data deleted');
          goTab('#/home');
        });
        break;
    }
  }

  /** A quick format check before saving a key; each service's keys look different. */
  function keyLooksRight(k) {
    var p = S.settings.provider || 'claude';
    if (p === 'claude' && !/^sk-ant-/.test(k)) { toast('Claude API keys start with sk-ant-'); return false; }
    if (k.length < 20 || /\s/.test(k)) { toast('That does not look like a complete API key'); return false; }
    return true;
  }

  function testKey() {
    var res = document.getElementById('keyResult');
    if (res) { res.className = 'src'; res.textContent = 'Testing…'; }
    var provider = S.settings.provider || 'claude';
    var id = callbackSeq++;
    callbacks[id] = function (raw) {
      var out = {};
      try { out = JSON.parse(raw); } catch (e) { out = raw === 'ok' ? { ok: true, models: [] } : { ok: false, error: String(raw) }; }
      var r = document.getElementById('keyResult');
      if (out.ok) {
        var models = out.models || [];
        if (provider !== 'claude' && models.length) {
          modelChoices[provider] = models;
          if (current() === '#/settings') render(false);
          r = document.getElementById('keyResult');
        }
        var usable = provider === 'claude' || !models.length || models.indexOf(S.settings.model) >= 0;
        if (r) {
          r.className = usable ? 'ok' : 'bad';
          r.textContent = usable ? 'Connected. ' + AI() + ' is ready.' : 'Connected, but ' + S.settings.model + ' is not available to this key. Choose a model below.';
        }
      } else if (r) {
        r.className = 'bad';
        r.textContent = out.error || 'The test failed.';
      }
    };
    SM.testApiKey(id);
  }

  // ----------------------------------------------------------------- events

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-tab],[data-go],[data-act],[data-filter],[data-model],[data-lang]');
    if (!t) return;
    if (t.hasAttribute('data-tab')) { goTab(t.getAttribute('data-tab')); return; }
    if (t.hasAttribute('data-go')) { go(t.getAttribute('data-go')); return; }
    if (t.hasAttribute('data-filter')) { searchState.filter = t.getAttribute('data-filter'); renderResults(); return; }
    if (t.hasAttribute('data-model')) {
      saveSettings({ model: t.getAttribute('data-model') });
      document.querySelectorAll('[data-model]').forEach(function (b) { b.classList.toggle('on', b === t); });
      var r = document.getElementById('keyResult');
      if (r) r.textContent = '';
      return;
    }
    if (t.hasAttribute('data-lang')) {
      saveSettings({ lang: t.getAttribute('data-lang') });
      document.querySelectorAll('[data-lang]').forEach(function (b) { b.classList.toggle('on', b === t); });
      return;
    }
    var act = t.getAttribute('data-act');
    if (act === 'scrim' && e.target !== t) return;
    var id = t.hasAttribute('data-id') ? Number(t.getAttribute('data-id')) : 0;
    doAction(act, id, t);
  });

  document.addEventListener('error', function (e) {
    if (e.target && e.target.tagName === 'IMG') e.target.remove();
  }, true);

  function typing() {
    var a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
  }

  window.SMNative = {
    changed: function () {
      if (stepDrag || oppDrag) return;
      load();
      if (web && !(S.account || {}).signedIn) { if (!typing()) render(false); return; }
      var route = current();
      if (desk && !document.getElementById('overlay').innerHTML && route !== '#/add' && route !== '#/welcome' && !typing()) { render(false); return; }
      if (desk) { renderSide(); }
      if (document.getElementById('overlay').innerHTML || route === '#/add') { dirty = true; renderTabs(document.getElementById('tabs').hidden ? null : tabOf(route)); return; }
      if (route === '#/search') { renderTabs('search'); renderResults(); return; }
      if (route === '#/settings' || route === '#/welcome') { if (!typing()) render(false); else dirty = true; return; }
      render(false);
    },
    go: function (route) { nav = ['#/home']; if (route !== '#/home') nav.push(route); closeSheet(); render(true); },
    back: back,
    toast: function (msg) { toast(msg); },
    callback: function (id, result) { var cb = callbacks[id]; delete callbacks[id]; if (cb) cb(result); }
  };

  function tabOf(route) {
    if (route === '#/home' || route === '#/dashboard') return 'home';
    if (route === '#/inbox') return 'inbox';
    if (route === '#/search') return 'search';
    if (route === '#/planner') return 'planner';
    if (route === '#/collections' || route === '#/countries' || route.indexOf('#/c/') === 0 || route.indexOf('#/country/') === 0) return 'collections';
    return null;
  }

  // ------------------------------------------------------------------- boot

  document.addEventListener('dragover', function (e) { e.preventDefault(); });
  document.addEventListener('drop', function (e) {
    e.preventDefault();
    if (!canAnalyze()) return;
    var dt = e.dataTransfer;
    var text = dt ? (dt.getData('text/uri-list') || dt.getData('text/plain') || '') : '';
    var url = text ? SM.validateUrl(text.split('\n')[0]) : '';
    if (!url) { toast('Drop a web link to save it'); return; }
    addState = { url: url, context: '', copy: false, dup: null, error: '' };
    go('#/add');
  });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); doAction('search', 0, null); }
    else if ((e.metaKey || e.ctrlKey) && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); doAction('add', 0, null); }
    else if (e.key === 'Escape' && desk) { back(); }
  });
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    if (!web) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var was = desk;
      load();
      if (was !== desk) render(false);
    }, 150);
  });

  // Hover tooltips for chart marks (data-tip).
  var tipEl = null;
  function showTip(t) {
    if (!t) { if (tipEl) tipEl.hidden = true; return; }
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
    tipEl.textContent = t.getAttribute('data-tip');
    tipEl.hidden = false;
    var r = t.getBoundingClientRect();
    tipEl.style.left = Math.max(8, Math.min(window.innerWidth - tipEl.offsetWidth - 8, r.left + r.width / 2 - tipEl.offsetWidth / 2)) + 'px';
    tipEl.style.top = Math.max(8, r.top - tipEl.offsetHeight - 8) + 'px';
  }
  document.addEventListener('mouseover', function (e) { showTip(e.target.closest ? e.target.closest('[data-tip]') : null); });
  document.addEventListener('focusin', function (e) { showTip(e.target.closest ? e.target.closest('[data-tip]') : null); });
  document.addEventListener('scroll', function () { showTip(null); }, true);

  window.addEventListener('focus', function () { setTimeout(offerClipboard, 200); });

  load();
  var initial = location.hash;
  if (initial && initial.indexOf('#/') === 0 && initial !== '#/home') nav.push(initial);
  if (needsWelcome()) nav = ['#/welcome'];
  render(true);
  setTimeout(offerClipboard, 600);
})();
