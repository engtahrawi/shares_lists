/* Daily Bags: the interface. Data lives in localStorage on this device. */
(function () {
  'use strict';
  const C = window.BagsCore;
  const KEY = 'daily-bags-v1';
  const $ = (sel, el = document) => el.querySelector(sel);

  /* ---------- storage ---------- */
  function load() {
    try { return C.normalize(JSON.parse(localStorage.getItem(KEY) || 'null')); }
    catch (e) { return C.emptyState(); }
  }
  let S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('تعذّر الحفظ على هذا الجهاز'); }
  }
  window.addEventListener('storage', (e) => { if (e.key === KEY) { S = load(); render(); } });

  /* ---------- time ---------- */
  const today = () => C.dateKey(new Date());
  const tzHours = (day) => -C.parseKey(day).getTimezoneOffset() / 60;
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const fmtDay = new Intl.DateTimeFormat('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtShort = new Intl.DateTimeFormat('ar-u-nu-latn', { weekday: 'long' });
  function dayLabel(k) {
    const t = today();
    if (k === t) return 'اليوم';
    if (k === C.addDays(t, 1)) return 'غداً';
    if (k === C.addDays(t, -1)) return 'أمس';
    return fmtDay.format(C.parseKey(k));
  }
  function ago(k) {
    if (!k) return '';
    const days = Math.round((C.parseKey(today()) - C.parseKey(k)) / 864e5);
    if (days <= 0) return 'اليوم';
    if (days === 1) return 'أمس';
    if (days === 2) return 'قبل يومين';
    if (days <= 10) return 'قبل ' + days + ' أيام';
    return 'قبل ' + days + ' يوماً';
  }
  /* Arabic number agreement: مهمة واحدة، مهمتان، 3 مهام، 11 مهمة */
  function tasksWord(n, adj) {
    if (n === 1) return 'مهمة واحدة' + (adj ? ' ' + adj[0] : '');
    if (n === 2) return 'مهمتان' + (adj ? ' ' + adj[1] : '');
    if (n >= 3 && n <= 10) return n + ' مهام' + (adj ? ' ' + adj[2] : '');
    return n + ' مهمة' + (adj ? ' ' + adj[0] : '');
  }
  const bagName = (id) => (C.BAGS.find((b) => b.id === id) || {}).name || '';

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  let toastTimer = null;
  function toast(msg, action) {
    const el = $('#toast');
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button type="button" id="toast-act">' + esc(action.label) + '</button>' : '');
    el.classList.add('show');
    if (action) $('#toast-act').onclick = () => { el.classList.remove('show'); action.run(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6000 : 2600);
  }
  function commit(msg, action) { save(); render(); if (msg) toast(msg, action); }

  /* ---------- icons ---------- */
  const svg = (body, size = 22, sw = 1.8) =>
    '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  const I = {
    fajr: svg('<path d="M3 18h18"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M12 6v3M5.6 10.6l1.6 1.2M18.4 10.6l-1.6 1.2"/>', 20),
    work: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12h18"/>', 20),
    lunch: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 20),
    maghrib: svg('<path d="M3 18h18M3 21h18"/><path d="M7 18a5 5 0 0 1 10 0"/><path d="M12 9V5M10 7l2 2 2-2"/>', 20),
    isha: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>', 20),
    plus: svg('<path d="M12 5v14M5 12h14"/>', 22, 2),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 20, 2),
    next: svg('<path d="M15 6l-6 6 6 6"/>', 20, 2),
    prev: svg('<path d="M9 6l6 6-6 6"/>', 20, 2),
    carry: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>', 22),
    cal: svg('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>'),
    mind: svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-1.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>'),
    list: svg('<path d="M10 6h10M10 12h10M10 18h10M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17"/>'),
    bagSmall: svg('<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>', 16, 2),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 20, 2),
    down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>', 20, 2)
  };
  const CHECK_ON = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#2E7D5B"/><path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHECK_OFF = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="#B9B3A6" stroke-width="1.6"/></svg>';

  /* ---------- routing ---------- */
  const ui = { day: null, filter: null, showDone: false, carry: null };
  const route = () => (location.hash || '#today').slice(1).split('?')[0];
  window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });

  function render() {
    const r = route();
    const view = $('#view');
    if (r === 'inbox') view.innerHTML = inboxView();
    else if (r === 'tasks') view.innerHTML = tasksView();
    else if (r === 'carry') view.innerHTML = carryView();
    else view.innerHTML = todayView();
    renderTabs(r);
  }

  function renderTabs(r) {
    const tabs = $('#tabs');
    if (r === 'carry') { tabs.hidden = true; return; }
    tabs.hidden = false;
    const n = C.inbox(S).length;
    const tab = (id, label, icon, extra) =>
      '<a class="tab" href="#' + id + '"' + ((r === id || (id === 'today' && !['inbox', 'tasks'].includes(r))) ? ' aria-current="page"' : '') + '>' +
      icon + label + (extra || '') + '</a>';
    tabs.innerHTML = '<div class="in">' +
      tab('today', 'اليوم', I.cal) +
      tab('inbox', 'ما في راسي', I.mind, n ? '<span class="count" aria-label="' + tasksWord(n) + '">' + n + '</span>' : '') +
      tab('tasks', 'مهامي', I.list) + '</div>';
  }

  /* ---------- Today ---------- */
  function bagHint(id, st) {
    const f = C.fmt;
    if (id === 'fajr') return 'من ' + f(st.fajr) + ' حتى ' + f(st.work);
    if (id === 'work') return 'من ' + f(st.work) + ' حتى ' + f(st.lunch);
    if (id === 'lunch') return 'من ' + f(st.lunch) + ' حتى المغرب ' + f(st.maghrib);
    if (id === 'maghrib') return 'من ' + f(st.maghrib) + ' حتى العشاء ' + f(st.isha);
    return 'من ' + f(st.isha) + ' حتى النوم';
  }

  function todayView() {
    const t = today();
    const day = ui.day || t;
    const v = C.dayView(S, day);
    const st = C.bagStarts(day, S.settings, tzHours(day));
    const nowBag = day === t ? C.currentBag(st, nowMin()) : null;
    const pct = v.total ? Math.round(v.done / v.total * 100) : 0;
    const carry = day === t ? C.carryOver(S, t) : [];

    let h = '<header class="top"><div class="top-row"><div style="display:flex;flex-direction:column;gap:2px">' +
      '<span class="sub">' + esc(fmtDay.format(C.parseKey(day))) + '</span>' +
      '<h1>' + (day === t ? 'يومي' : esc(dayLabel(day))) + '</h1></div>' +
      '<div class="progress"><span class="sub">أنجزت ' + v.done + ' من ' + v.total + '</span>' +
      '<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="نسبة الإنجاز"><i style="width:' + pct + '%"></i></div></div></div>' +
      '<div class="top-row" style="align-items:center"><div class="daynav">' +
      '<button class="icon-btn" data-act="day" data-n="-1" aria-label="اليوم السابق">' + I.prev + '</button>' +
      '<button class="icon-btn" data-act="day" data-n="1" aria-label="اليوم التالي">' + I.next + '</button>' +
      (day !== t ? '<button class="today-link" data-act="day" data-n="0">العودة إلى اليوم</button>' : '') +
      '</div><button class="icon-btn" data-act="settings" aria-label="الإعدادات">' + I.gear + '</button></div>';
    if (carry.length) {
      h += '<a class="banner" href="#carry"><span style="color:#8A5A10;display:flex;flex:none">' + I.carry + '</span>' +
        '<span>' + (carry.length === 1 ? 'بقيت' : 'بقي') + ' <b>' + tasksWord(carry.length) +
        '</b> من أيام سابقة. ' + 'رحّلها' + ' إلى حقائب اليوم</span><span style="color:var(--muted);display:flex">' + I.next + '</span></a>';
    }
    h += '</header><div class="bags">';
    for (const b of v.bags) {
      const isNow = b.id === nowBag;
      h += '<section class="bag bag-' + b.id + (isNow ? ' now' : '') + '" aria-label="' + esc(b.name) + '">' +
        '<div class="bag-head"><span class="bag-ico">' + I[b.id] + '</span><div class="bag-title">' +
        '<h2>' + esc(b.name) + (isNow ? '<span class="now-tag">الآن</span>' : '') + '</h2>' +
        '<span class="sub">' + esc(bagHint(b.id, st)) + '</span></div>' +
        '<button class="icon-btn bag-add" data-act="add" data-bag="' + b.id + '" aria-label="أضف مهمة إلى ' + esc(b.name) + '">' + I.plus + '</button></div>';
      if (!b.items.length) {
        h += '<button class="empty" data-act="add" data-bag="' + b.id + '">الحقيبة فارغة. اضغط لإضافة مهمة</button>';
      }
      for (const it of b.items) {
        h += '<div class="item' + (it.done ? ' done' : '') + '">' +
          '<button class="check" data-act="done" data-id="' + it.id + '" aria-pressed="' + !!it.done + '" aria-label="' + (it.done ? 'إلغاء الإنجاز: ' : 'أنجزت: ') + esc(it.title) + '">' + (it.done ? CHECK_ON : CHECK_OFF) + '</button>' +
          '<button class="item-main" data-act="edit" data-id="' + it.id + '"><span class="item-title">' + esc(it.title) + '</span>' +
          (it.cat ? '<span class="item-meta">' + esc(it.cat) + '</span>' : '') + '</button></div>';
      }
      h += '</section>';
    }
    return h + '</div>';
  }

  /* ---------- Inbox ---------- */
  function inboxView() {
    const list = C.inbox(S);
    let h = '<header class="top" style="gap:4px"><h1>ما في راسي</h1><p class="lead">اكتب كل ما يشغلك الآن. تقرر لاحقاً متى تعمل عليه.</p></header>' +
      '<form class="quick" data-form="quick"><label for="quick" class="sr">مهمة جديدة</label>' +
      '<input id="quick" name="q" autocomplete="off" enterkeyhint="done" placeholder="مثلاً: تصليح باب البلكونة" maxlength="200">' +
      '<button class="btn" type="submit">أضف</button></form>';
    if (!list.length) return h + '<div class="blank">رأسك فاضي. كل ما يخطر لك اكتبه هنا.</div>';
    h += '<div class="section-label"><b>بانتظار حقيبة (' + list.length + ')</b><span>اضغط (ضع) لاختيار حقيبتها</span></div><div class="list">';
    for (const t of list) {
      h += '<div class="row"><button class="item-main" data-act="edit" data-id="' + t.id + '"><span class="item-title">' + esc(t.title) + '</span>' +
        '<span class="item-meta">' + (t.cat ? esc(t.cat) + ' • ' : '') + 'أضيفت ' + esc(ago(t.created)) + '</span></button>' +
        '<button class="put" data-act="add" data-id="' + t.id + '">' + I.bagSmall + 'ضع</button></div>';
    }
    return h + '</div>';
  }

  /* ---------- Tasks ---------- */
  function statusHtml(t) {
    const p = C.placement(S, t.id);
    const td = today();
    let s;
    if (!p) s = '<span>بلا حقيبة</span>';
    else if (p.day === td) s = '<span class="in bag-' + p.bag + '">اليوم: ' + esc(bagName(p.bag)) + '</span>';
    else if (p.day > td) s = '<span class="in bag-' + p.bag + '">' + esc(dayLabel(p.day)) + ': ' + esc(bagName(p.bag)) + '</span>';
    else s = '<span class="in bag-maghrib">متأخرة من ' + esc(dayLabel(p.day)) + '</span>';
    return s + '<span style="color:var(--ring)">•</span><span>آخر تحريك ' + esc(ago(t.touched)) + '</span>';
  }

  function tasksView() {
    const all = C.openTasks(S);
    const list = C.openTasks(S, ui.filter);
    let h = '<header class="top"><div class="top-row"><div style="display:flex;flex-direction:column;gap:2px"><h1>مهامي</h1>' +
      '<span class="sub">' + (all.length ? tasksWord(all.length, ['مفتوحة', 'مفتوحتان', 'مفتوحة']) : 'لا مهام مفتوحة') + '</span></div>' +
      '<button class="icon-btn solid" data-act="add" aria-label="مهمة جديدة">' + I.plus + '</button></div></header>' +
      '<div class="chips" role="group" aria-label="تصفية حسب التصنيف">' +
      '<button class="chip" data-act="filter" data-cat="" aria-pressed="' + !ui.filter + '">الكل</button>' +
      C.CATEGORIES.map((c) => '<button class="chip" data-act="filter" data-cat="' + esc(c) + '" aria-pressed="' + (ui.filter === c) + '">' + esc(c) + '</button>').join('') +
      '</div>';
    if (!list.length) h += '<div class="blank">' + (all.length ? 'لا توجد مهام مفتوحة في هذا التصنيف.' : 'لا توجد مهام مفتوحة. أضف أول مهمة من زر +') + '</div>';
    else {
      h += '<div class="list">';
      for (const t of list) {
        h += '<button class="task-card" data-act="edit" data-id="' + t.id + '"><span class="head"><span class="t">' + esc(t.title) + '</span>' +
          (t.cat ? '<span class="tag">' + esc(t.cat) + '</span>' : '') + '</span><span class="status">' + statusHtml(t) + '</span></button>';
      }
      h += '</div>';
    }
    const done = C.doneTasks(S);
    if (done.length) {
      h += '<button class="toggle-done" data-act="showdone">' + (ui.showDone ? 'إخفاء المنجزة' : 'عرض المنجزة (' + done.length + ')') + '</button>';
      if (ui.showDone) {
        h += '<div class="list">';
        for (const t of done.slice(0, 100)) {
          h += '<div class="row item done"><button class="check" data-act="done" data-id="' + t.id + '" aria-pressed="true" aria-label="إعادة فتح: ' + esc(t.title) + '">' + CHECK_ON + '</button>' +
            '<button class="item-main" data-act="edit" data-id="' + t.id + '"><span class="item-title">' + esc(t.title) + '</span><span class="item-meta">أنجزت ' + esc(ago(t.done)) + '</span></button></div>';
        }
        h += '</div>';
      }
    }
    return h;
  }

  /* ---------- Carry over ---------- */
  function carryView() {
    const t = today();
    const list = C.carryOver(S, t);
    if (!ui.carry) ui.carry = {};
    for (const c of list) if (!ui.carry[c.task.id]) ui.carry[c.task.id] = c.bag;
    let h = '<header class="top" style="gap:6px"><div class="daynav"><a class="icon-btn" href="#today" aria-label="رجوع">' + I.prev + '</a></div>' +
      '<h1>بقي من أيام سابقة</h1><p class="lead">لكل مهمة: اختر حقيبتها اليوم، أو أعدها إلى (ما في راسي)، أو علّمها منجزة.</p></header>';
    if (!list.length) return h + '<div class="blank">لا شيء متبقٍ. يومك نظيف.</div><div style="padding:0 16px"><a class="btn wide" href="#today" style="display:flex;align-items:center;justify-content:center;text-decoration:none">ابدأ يومي</a></div>';
    h += '<div class="list" style="padding-bottom:110px">';
    for (const c of list) {
      const ch = ui.carry[c.task.id];
      h += '<div class="carry-card"><div style="display:flex;flex-direction:column;gap:2px"><span style="font-size:16px;font-weight:600">' + esc(c.task.title) + '</span>' +
        '<span class="sub">كانت في ' + esc(bagName(c.bag)) + '، ' + esc(dayLabel(c.day)) + '</span></div>' +
        '<div class="carry-opts" role="group" aria-label="حقيبتها اليوم">' +
        C.BAGS.map((b) => '<button class="bag-btn bag-' + b.id + '" data-act="carry" data-id="' + c.task.id + '" data-v="' + b.id + '" aria-pressed="' + (ch === b.id) + '">' + esc(b.short) + '</button>').join('') +
        '</div><div class="carry-more">' +
        '<button data-act="carry" data-id="' + c.task.id + '" data-v="later" aria-pressed="' + (ch === 'later') + '">أعدها إلى راسي</button>' +
        '<button class="ok" data-act="carry" data-id="' + c.task.id + '" data-v="done" aria-pressed="' + (ch === 'done') + '">أنجزتها</button></div></div>';
    }
    return h + '</div><div class="footer-bar"><button class="btn wide" data-act="carry-apply">ابدأ يومي</button></div>';
  }

  /* ---------- sheets ---------- */
  let sheet = null; // { kind, ...state }
  let lastFocus = null;
  function openSheet(state) {
    lastFocus = document.activeElement;
    $('#toast').classList.remove('show');
    sheet = state;
    renderSheet();
    const first = $('#sheet-root [data-autofocus]') || $('#sheet-root .sheet');
    if (first) first.focus();
  }
  function closeSheet() {
    if (!sheet) return;
    sheet = null;
    $('#sheet-root').innerHTML = '';
    if (lastFocus && document.body.contains(lastFocus)) lastFocus.focus();
  }
  function renderSheet() {
    if (!sheet) return;
    const keepText = $('#sheet-root input[name="title"]');
    if (keepText) sheet.text = keepText.value;
    let body = '';
    if (sheet.kind === 'add') body = addSheet();
    else if (sheet.kind === 'edit') body = editSheet();
    else if (sheet.kind === 'settings') body = settingsSheet();
    $('#sheet-root').innerHTML = '<div class="scrim" data-act="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">' +
      '<div class="grab"></div>' + body + '</div></div>';
  }
  function sheetHead(title) {
    return '<div class="sheet-head"><h2 id="sheet-title">' + esc(title) + '</h2><button class="icon-btn" data-act="close" aria-label="إغلاق">' + I.close + '</button></div>';
  }
  function bagPicker(selected, allowNone) {
    return '<div class="field"><span class="lbl" id="bag-lbl">في أي حقيبة؟</span><div class="bag-grid" role="group" aria-labelledby="bag-lbl">' +
      C.BAGS.map((b) => '<button class="bag-btn bag-' + b.id + '" data-act="s-bag" data-v="' + b.id + '" aria-pressed="' + (selected === b.id) + '">' + esc(b.name) + '</button>').join('') +
      (allowNone ? '<button class="bag-btn none" data-act="s-bag" data-v="none" aria-pressed="' + (selected === 'none') + '">بلا حقيبة</button>' : '') +
      '</div></div>';
  }
  function dayPicker(st) {
    if (st.bag === 'none') return '';
    const t = today(), tm = C.addDays(t, 1);
    const which = st.date === t ? 'today' : st.date === tm ? 'tomorrow' : 'other';
    return '<div class="field"><span class="lbl" id="day-lbl">أي يوم؟</span><div class="days" role="group" aria-labelledby="day-lbl">' +
      '<button class="day-btn" data-act="s-day" data-v="' + t + '" aria-pressed="' + (which === 'today') + '">اليوم</button>' +
      '<button class="day-btn" data-act="s-day" data-v="' + tm + '" aria-pressed="' + (which === 'tomorrow') + '">غداً</button>' +
      '<button class="day-btn" data-act="s-day" data-v="other" aria-pressed="' + (which === 'other') + '">يوم آخر</button>' +
      (which === 'other' || st.otherOpen ? '<label class="sr" for="s-date">التاريخ</label><input class="date-in" type="date" id="s-date" data-input="s-date" min="' + t + '" value="' + esc(st.date) + '">' : '') +
      '</div></div>';
  }
  function catPicker(selected) {
    return '<div class="field"><span class="lbl" id="cat-lbl">التصنيف (اختياري)</span><div class="days" role="group" aria-labelledby="cat-lbl" style="gap:6px">' +
      C.CATEGORIES.map((c) => '<button class="chip" data-act="s-cat" data-v="' + esc(c) + '" aria-pressed="' + (selected === c) + '">' + esc(c) + '</button>').join('') +
      '</div></div>';
  }

  function openAdd(opts) {
    const t = today();
    // From a bag's + the bag is chosen; from (ضع) the current bag is suggested; from مهامي's + nothing is.
    const bag = opts.bag || (opts.id ? C.currentBag(C.bagStarts(t, S.settings, tzHours(t)), nowMin()) : 'none');
    openSheet({ kind: 'add', text: '', cat: null, pick: opts.id || null, bag, date: ui.day && ui.day >= t ? ui.day : t, otherOpen: false });
  }

  function addSheet() {
    const st = sheet;
    const inb = C.inbox(S);
    const inboxIds = new Set(inb.map((t) => t.id));
    const others = C.openTasks(S).filter((t) => !inboxIds.has(t.id));
    const choices = inb.concat(others).slice(0, 60);
    let h = sheetHead(st.bag === 'none' ? 'مهمة جديدة' : 'ضع مهمة في حقيبة');
    h += '<div class="field"><label for="s-title">مهمة جديدة</label><input class="text" id="s-title" name="title" data-input="s-title" autocomplete="off" maxlength="200" placeholder="اكتب المهمة" value="' + esc(st.text) + '"' + (st.pick ? '' : ' data-autofocus') + '></div>';
    if (st.text.trim()) h += catPicker(st.cat);
    if (choices.length && !st.text.trim()) {
      h += '<div class="field"><span class="lbl" id="pick-lbl">أو اختر من مهامك</span><div class="pick-list" role="group" aria-labelledby="pick-lbl">' +
        choices.map((t) => {
          const p = C.placement(S, t.id);
          const src = !p ? 'من راسي' : (p.day === today() ? 'اليوم: ' : dayLabel(p.day) + ': ') + bagName(p.bag);
          return '<button class="pick" data-act="s-pick" data-id="' + t.id + '" aria-pressed="' + (st.pick === t.id) + '">' + (st.pick === t.id ? CHECK_ON : CHECK_OFF) +
            '<span>' + esc(t.title) + '</span><small>' + esc(src) + '</small></button>';
        }).join('') + '</div></div>';
    }
    h += bagPicker(st.bag, true) + dayPicker(st);
    const ready = st.text.trim() || st.pick;
    const label = st.bag === 'none' ? 'احفظها في (ما في راسي)' : 'ضعها في ' + bagName(st.bag);
    h += '<button class="btn wide" data-act="s-save"' + (ready ? '' : ' disabled') + '>' + esc(label) + '</button>';
    return h;
  }

  function openEdit(id) {
    const t = S.tasks[id];
    if (!t) return;
    const p = C.placement(S, id);
    openSheet({ kind: 'edit', id, text: t.title, cat: t.cat, bag: p ? p.bag : 'none', date: p ? (p.day < today() ? today() : p.day) : today(), confirmDelete: false });
  }

  function editSheet() {
    const st = sheet;
    const t = S.tasks[st.id];
    if (!t) return sheetHead('المهمة غير موجودة');
    const p = C.placement(S, st.id);
    let h = sheetHead('تعديل المهمة');
    h += '<div class="field"><label for="s-title">المهمة</label><input class="text" id="s-title" name="title" data-input="s-title" maxlength="200" value="' + esc(st.text) + '"></div>';
    h += catPicker(st.cat) + bagPicker(st.bag, true) + dayPicker(st);
    if (p) {
      const list = S.plan[p.day][p.bag];
      const i = list.indexOf(st.id);
      if (list.length > 1) {
        h += '<div class="field"><span class="lbl">ترتيبها داخل الحقيبة (' + (i + 1) + ' من ' + list.length + ')</span><div class="actions">' +
          '<button class="btn ghost" data-act="s-move" data-n="-1"' + (i === 0 ? ' disabled' : '') + '>' + I.up + ' للأعلى</button>' +
          '<button class="btn ghost" data-act="s-move" data-n="1"' + (i === list.length - 1 ? ' disabled' : '') + '>' + I.down + ' للأسفل</button></div></div>';
      }
    }
    h += '<div class="actions"><button class="btn ghost" data-act="s-done">' + (t.done ? 'إعادة فتحها' : 'أنجزتها') + '</button>' +
      '<button class="btn danger" data-act="s-delete">' + (st.confirmDelete ? 'تأكيد الحذف' : 'حذف') + '</button></div>';
    h += '<button class="btn wide" data-act="s-save">حفظ</button>';
    return h;
  }

  function settingsSheet() {
    const s = S.settings;
    const t = today();
    const p = C.prayerTimes(t, s.lat, s.lon, tzHours(t));
    return sheetHead('الإعدادات') +
      '<p class="note">مواقيت اليوم لمدينة غزة (حساب تقريبي، الهيئة المصرية): الفجر ' + C.fmt(p.fajr) + '، المغرب ' + C.fmt(p.maghrib) + '، العشاء ' + C.fmt(p.isha) + '.</p>' +
      '<div class="field"><label for="set-work">بداية الدوام (بداية حقيبة أثناء الشغل)</label><input class="text" type="time" id="set-work" data-input="set-work" value="' + esc(s.workStart) + '"></div>' +
      '<div class="field"><label for="set-lunch">وقت الغداء (بداية حقيبة بعد الغداء)</label><input class="text" type="time" id="set-lunch" data-input="set-lunch" value="' + esc(s.lunch) + '"></div>' +
      '<div class="field"><span class="lbl">نسخة احتياطية</span><p class="note">مهامك محفوظة على هذا الجهاز فقط. خذ نسخة من وقت لآخر، أو انقلها إلى جهاز آخر.</p>' +
      '<div class="actions"><button class="btn ghost" data-act="export">تنزيل نسخة</button><button class="btn ghost" data-act="import">استعادة من نسخة</button></div>' +
      '<input type="file" id="import-file" accept="application/json,.json" hidden></div>' +
      '<button class="btn wide" data-act="close">تم</button>';
  }

  /* ---------- actions ---------- */
  function saveSheet() {
    const st = sheet;
    const text = (($('#s-title') || {}).value || '').trim();
    const t = today();
    const date = st.date && st.date >= t ? st.date : t;
    if (st.kind === 'add') {
      let id = st.pick;
      if (text) id = C.addTask(S, text, st.cat, t);
      if (!id) return;
      if (st.bag === 'none') { if (!text) C.unplace(S, id); closeSheet(); commit('حُفظت في (ما في راسي)'); }
      else { C.place(S, id, date, st.bag, t); closeSheet(); commit('وُضعت في ' + bagName(st.bag) + (date !== t ? '، ' + dayLabel(date) : '')); }
    } else if (st.kind === 'edit') {
      C.updateTask(S, st.id, { title: text, cat: st.cat });
      const p = C.placement(S, st.id);
      if (st.bag === 'none') { if (p) C.unplace(S, st.id); }
      else if (!p || p.bag !== st.bag || p.day !== date) C.place(S, st.id, date, st.bag, t);
      closeSheet(); commit('حُفظت');
    }
  }

  function download(name, text) {
    if (window.DailyBagsAndroid) { window.DailyBagsAndroid.saveBackup(name, text); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    const t = today();
    if (act === 'scrim') { if (e.target === el) closeSheet(); return; }
    switch (act) {
      case 'day': {
        const n = Number(el.dataset.n);
        ui.day = n === 0 ? null : C.addDays(ui.day || t, n);
        if (ui.day === t) ui.day = null;
        render(); break;
      }
      case 'done': {
        const tk = S.tasks[id]; if (!tk) return;
        C.setDone(S, id, !tk.done, t);
        commit(tk.done ? 'أحسنت، أنجزتها' : null); break;
      }
      case 'add': openAdd({ bag: el.dataset.bag, id }); break;
      case 'edit': openEdit(id); break;
      case 'filter': ui.filter = el.dataset.cat || null; render(); break;
      case 'showdone': ui.showDone = !ui.showDone; render(); break;
      case 'settings': openSheet({ kind: 'settings' }); break;
      case 'close': closeSheet(); break;
      case 'carry': ui.carry[id] = el.dataset.v; render(); break;
      case 'carry-apply': {
        C.applyCarry(S, ui.carry || {}, t);
        ui.carry = null; ui.day = null;
        save(); location.hash = '#today'; toast('يومك جاهز'); break;
      }
      case 's-bag': sheet.bag = el.dataset.v; renderSheet(); break;
      case 's-day':
        if (el.dataset.v === 'other') { sheet.otherOpen = true; if (sheet.date === t || sheet.date === C.addDays(t, 1)) sheet.date = C.addDays(t, 2); }
        else { sheet.date = el.dataset.v; sheet.otherOpen = false; }
        renderSheet(); break;
      case 's-cat': sheet.cat = sheet.cat === el.dataset.v ? null : el.dataset.v; renderSheet(); break;
      case 's-pick': {
        sheet.pick = sheet.pick === id ? null : id;
        if (sheet.pick && sheet.bag === 'none') sheet.bag = C.currentBag(C.bagStarts(t, S.settings, tzHours(t)), nowMin());
        renderSheet(); break;
      }
      case 's-move': C.move(S, sheet.id, Number(el.dataset.n)); save(); render(); renderSheet(); break;
      case 's-done': {
        const tk = S.tasks[sheet.id]; C.setDone(S, sheet.id, !tk.done, t);
        closeSheet(); commit(tk.done ? 'أحسنت، أنجزتها' : 'أُعيد فتحها'); break;
      }
      case 's-delete': {
        if (!sheet.confirmDelete) { sheet.confirmDelete = true; renderSheet(); break; }
        const snap = JSON.stringify(S);
        C.deleteTask(S, sheet.id); closeSheet();
        commit('حُذفت المهمة', { label: 'تراجع', run: () => { S = C.normalize(JSON.parse(snap)); save(); render(); } });
        break;
      }
      case 's-save': saveSheet(); break;
      case 'export': download('daily-bags-' + t + '.json', JSON.stringify(S, null, 1)); break;
      case 'import': $('#import-file').click(); break;
    }
  });

  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.input;
    if (!k || !sheet) return;
    if (k === 's-title') {
      const had = !!(sheet.text || '').trim();
      sheet.text = e.target.value;
      const has = !!sheet.text.trim();
      if (has) sheet.pick = sheet.kind === 'add' ? null : sheet.pick;
      if (had !== has && sheet.kind === 'add') {
        const pos = e.target.selectionStart;
        renderSheet();
        const inp = $('#s-title'); inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (_) {}
      }
    } else if (k === 's-date') { if (e.target.value) sheet.date = e.target.value; }
    else if (k === 'set-work' && e.target.value) { S.settings.workStart = e.target.value; save(); render(); }
    else if (k === 'set-lunch' && e.target.value) { S.settings.lunch = e.target.value; save(); render(); }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id !== 'import-file' || !e.target.files[0]) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(r.result);
        if (!data || typeof data.tasks !== 'object') throw new Error('bad');
        const snap = JSON.stringify(S);
        S = C.normalize(data); closeSheet();
        commit('استُعيدت ' + tasksWord(Object.keys(S.tasks).length), { label: 'تراجع', run: () => { S = C.normalize(JSON.parse(snap)); save(); render(); } });
      } catch (err) { toast('الملف ليس نسخة صالحة من حقائب اليوم'); }
    };
    r.readAsText(e.target.files[0]);
  });

  document.addEventListener('submit', (e) => {
    const f = e.target.dataset.form;
    if (!f) return;
    e.preventDefault();
    if (f === 'quick') {
      const inp = $('#quick');
      if (C.addTask(S, inp.value, null, today())) { save(); render(); const n = $('#quick'); if (n) n.focus(); toast('أُضيفت إلى (ما في راسي)'); }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheet) { closeSheet(); return; }
    if (e.key === 'Enter' && sheet && e.target.id === 's-title') { e.preventDefault(); saveSheet(); }
    if (e.key === 'Tab' && sheet) {
      const items = [...document.querySelectorAll('#sheet-root button:not([disabled]), #sheet-root input:not([hidden])')];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* Keep "now" and the date current while the app stays open. */
  let lastDay = today(), lastBag = null;
  function tick() {
    const t = today();
    const b = C.currentBag(C.bagStarts(t, S.settings, tzHours(t)), nowMin());
    if (t !== lastDay || b !== lastBag) { lastDay = t; lastBag = b; if (!sheet) render(); }
  }
  setInterval(tick, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  /* Android back button: close an open sheet first. */
  window.DailyBagsBack = () => { if (sheet) { closeSheet(); return true; } return false; };

  render();
  lastBag = C.currentBag(C.bagStarts(today(), S.settings, tzHours(today())), nowMin());

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
