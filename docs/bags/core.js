/* Daily Bags: data model and rules, shared by the app and the tests. No DOM here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BagsCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BAGS = [
    { id: 'fajr', name: 'بعد الفجر', short: 'الفجر' },
    { id: 'work', name: 'أثناء الشغل', short: 'الشغل' },
    { id: 'lunch', name: 'بعد الغداء', short: 'الغداء' },
    { id: 'maghrib', name: 'بعد المغرب', short: 'المغرب' },
    { id: 'isha', name: 'بعد العشاء', short: 'العشاء' }
  ];
  const BAG_IDS = BAGS.map((b) => b.id);
  const CATEGORIES = ['الحاضنة', 'استشارات', 'الدكتوراه', 'البيت', 'شخصي'];

  const DEFAULT_SETTINGS = { workStart: '08:00', lunch: '15:00', lat: 31.5017, lon: 34.4668 };

  /* ---------- dates (local time, keys as YYYY-MM-DD) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); }
  function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }

  /* ---------- state ---------- */
  function emptyState() {
    return { v: 1, seq: 0, tasks: {}, plan: {}, settings: { ...DEFAULT_SETTINGS } };
  }

  function normalize(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    s.seq = Number(raw.seq) || 0;
    if (raw.tasks && typeof raw.tasks === 'object') {
      for (const [id, t] of Object.entries(raw.tasks)) {
        if (!t || typeof t.title !== 'string') continue;
        s.tasks[id] = {
          id, title: t.title, cat: CATEGORIES.includes(t.cat) ? t.cat : null,
          created: t.created || null, done: t.done || null, touched: t.touched || t.created || null
        };
      }
    }
    if (raw.plan && typeof raw.plan === 'object') {
      for (const [day, bags] of Object.entries(raw.plan)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !bags) continue;
        const slot = {};
        for (const b of BAG_IDS) slot[b] = Array.isArray(bags[b]) ? bags[b].filter((id) => s.tasks[id]) : [];
        s.plan[day] = slot;
      }
    }
    if (raw.settings) {
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (raw.settings[k] != null) s.settings[k] = raw.settings[k];
    }
    dedupe(s);
    return s;
  }

  /* A task sits in at most one bag on one day. Keep the latest placement if data ever disagrees. */
  function dedupe(s) {
    const seen = new Set();
    for (const day of Object.keys(s.plan).sort().reverse()) {
      for (const b of BAG_IDS) {
        s.plan[day][b] = s.plan[day][b].filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
      }
    }
    cleanDays(s);
  }

  function cleanDays(s) {
    for (const day of Object.keys(s.plan)) {
      if (BAG_IDS.every((b) => s.plan[day][b].length === 0)) delete s.plan[day];
    }
  }

  function newId(s) { s.seq += 1; return 't' + Date.now().toString(36) + s.seq.toString(36); }

  function addTask(s, title, cat, today) {
    const t = String(title || '').trim();
    if (!t) return null;
    const id = newId(s);
    s.tasks[id] = { id, title: t.slice(0, 200), cat: CATEGORIES.includes(cat) ? cat : null, created: today, done: null, touched: today };
    return id;
  }

  function updateTask(s, id, fields) {
    const t = s.tasks[id];
    if (!t) return;
    if (fields.title != null) { const v = String(fields.title).trim(); if (v) t.title = v.slice(0, 200); }
    if (fields.cat !== undefined) t.cat = CATEGORIES.includes(fields.cat) ? fields.cat : null;
  }

  function deleteTask(s, id) { unplace(s, id); delete s.tasks[id]; }

  function placement(s, id) {
    for (const day of Object.keys(s.plan)) {
      for (const b of BAG_IDS) if (s.plan[day][b].includes(id)) return { day, bag: b };
    }
    return null;
  }

  function unplace(s, id) {
    for (const day of Object.keys(s.plan)) {
      for (const b of BAG_IDS) s.plan[day][b] = s.plan[day][b].filter((x) => x !== id);
    }
    cleanDays(s);
  }

  function place(s, id, day, bag, today) {
    if (!s.tasks[id] || !BAG_IDS.includes(bag)) return;
    unplace(s, id);
    if (!s.plan[day]) { s.plan[day] = {}; for (const b of BAG_IDS) s.plan[day][b] = []; }
    s.plan[day][bag].push(id);
    s.tasks[id].touched = today;
  }

  function move(s, id, dir) {
    const p = placement(s, id);
    if (!p) return;
    const list = s.plan[p.day][p.bag];
    const i = list.indexOf(id), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
  }

  function setDone(s, id, done, today) {
    const t = s.tasks[id];
    if (!t) return;
    t.done = done ? today : null;
    t.touched = today;
  }

  /* ---------- views ---------- */
  function dayView(s, day) {
    const slot = s.plan[day] || {};
    let total = 0, done = 0;
    const bags = BAGS.map((b) => {
      const items = (slot[b.id] || []).map((id) => s.tasks[id]).filter(Boolean);
      total += items.length; done += items.filter((t) => t.done).length;
      return { ...b, items };
    });
    return { bags, total, done };
  }

  /* Open tasks with no bag: the "what's on my mind" list. Newest first. */
  function inbox(s) {
    const placed = new Set();
    for (const day of Object.keys(s.plan)) for (const b of BAG_IDS) for (const id of s.plan[day][b]) placed.add(id);
    return Object.values(s.tasks).filter((t) => !t.done && !placed.has(t.id))
      .sort((a, b) => (b.created || '').localeCompare(a.created || '') || b.id.localeCompare(a.id));
  }

  /* Open tasks still sitting in a bag on a day before today. */
  function carryOver(s, today) {
    const out = [];
    for (const day of Object.keys(s.plan).sort()) {
      if (day >= today) continue;
      for (const b of BAG_IDS) for (const id of s.plan[day][b]) {
        const t = s.tasks[id];
        if (t && !t.done) out.push({ task: t, day, bag: b });
      }
    }
    return out;
  }

  /* choice: a bag id (place today), 'later' (back to the inbox) or 'done'. */
  function applyCarry(s, choices, today) {
    for (const [id, choice] of Object.entries(choices)) {
      if (!s.tasks[id]) continue;
      if (choice === 'done') { setDone(s, id, true, today); }
      else if (choice === 'later') unplace(s, id);
      else if (BAG_IDS.includes(choice)) place(s, id, today, choice, today);
    }
  }

  function openTasks(s, cat) {
    return Object.values(s.tasks).filter((t) => !t.done && (!cat || t.cat === cat))
      .sort((a, b) => (b.touched || '').localeCompare(a.touched || '') || a.title.localeCompare(b.title, 'ar'));
  }

  function doneTasks(s) {
    return Object.values(s.tasks).filter((t) => t.done).sort((a, b) => b.done.localeCompare(a.done));
  }

  /* ---------- prayer times (Egyptian General Authority: Fajr 19.5°, Isha 17.5°), as used in Palestine ---------- */
  const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;

  function sun(jd) {
    const D = jd - 2451545.0;
    const g = (357.529 + 0.98560028 * D) % 360;
    const q = (280.459 + 0.98564736 * D) % 360;
    const L = (q + 1.915 * Math.sin(rad(g)) + 0.020 * Math.sin(rad(2 * g))) % 360;
    const e = 23.439 - 0.00000036 * D;
    const RA = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15;
    const decl = deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L))));
    let eqt = q / 15 - ((RA % 24) + 24) % 24;
    eqt = ((eqt + 12) % 24 + 24) % 24 - 12;
    return { decl, eqt };
  }

  /* Returns minutes after local midnight for fajr, sunrise, dhuhr, maghrib, isha. tzHours: offset from UTC. */
  function prayerTimes(day, lat, lon, tzHours) {
    const d = parseKey(day);
    const y = d.getFullYear(), m = d.getMonth() + 1, dd = d.getDate();
    const A = Math.floor((14 - m) / 12), Y = y + 4800 - A, M = m + 12 * A - 3;
    const jdn = dd + Math.floor((153 * M + 2) / 5) + 365 * Y + Math.floor(Y / 4) - Math.floor(Y / 100) + Math.floor(Y / 400) - 32045;
    const jd = jdn - 0.5 - lon / 360 + 0.5; // local noon, roughly
    const { decl, eqt } = sun(jd);
    const noon = 12 + tzHours - lon / 15 - eqt;
    const span = (angle) => deg(Math.acos((-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) /
      (Math.cos(rad(decl)) * Math.cos(rad(lat))))) / 15;
    const toMin = (h) => Math.round(h * 60);
    return {
      fajr: toMin(noon - span(19.5)),
      sunrise: toMin(noon - span(0.833)),
      dhuhr: toMin(noon),
      maghrib: toMin(noon + span(0.833)),
      isha: toMin(noon + span(17.5))
    };
  }

  function hm(str) { const [h, m] = String(str).split(':').map(Number); return (h || 0) * 60 + (m || 0); }
  function fmt(min) { const h = Math.floor(min / 60) % 24, m = min % 60; const h12 = ((h + 11) % 12) + 1; return h12 + ':' + pad(m); }

  /* Start of each bag in minutes after midnight, for one day. */
  function bagStarts(day, settings, tzHours) {
    const p = prayerTimes(day, settings.lat, settings.lon, tzHours);
    return { fajr: p.fajr, work: hm(settings.workStart), lunch: hm(settings.lunch), maghrib: p.maghrib, isha: p.isha };
  }

  /* Which bag is now, given minutes after midnight. Before Fajr still counts as last night's Isha. */
  function currentBag(starts, nowMin) {
    let cur = 'isha';
    for (const b of BAG_IDS) if (nowMin >= starts[b]) cur = b;
    return cur;
  }

  return {
    BAGS, BAG_IDS, CATEGORIES, DEFAULT_SETTINGS,
    dateKey, parseKey, addDays, emptyState, normalize,
    addTask, updateTask, deleteTask, placement, place, unplace, move, setDone,
    dayView, inbox, carryOver, applyCarry, openTasks, doneTasks,
    prayerTimes, bagStarts, currentBag, hm, fmt
  };
});
