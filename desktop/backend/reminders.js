'use strict';
// Deadline reminders while the app is running: a notification at 9:00 on the chosen day before the
// deadline, and one at 9:00 the day before each dated preparation step. Mirrors savemind/src/main/java/com/abdallah/savemind/Reminders.java.

const MAX_TIMER = 2147000000; // setTimeout limit (about 24.8 days); longer waits re-check later

function fireTime(link) {
  if (link.deadline_at == null) return -1;
  const days = link.remind_days || 0;
  if (days <= 0 || link.reminded || link.archived || link.completed_at) return -1;
  if (link.deadline_at <= Date.now()) return -1;
  const d = new Date(link.deadline_at);
  d.setDate(d.getDate() - days);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

function dueMs(due) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(due || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : -1;
}

/** 9:00 the day before an unfinished step's date; -1 when done, undated or already too late. */
function stepFireTime(st) {
  if (!st || st.d === 1) return -1;
  const due = dueMs(st.due);
  if (due < 0 || daysLeft(due) < 1) return -1;
  const d = new Date(due);
  d.setDate(d.getDate() - 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

function stepKey(link, st) { return (link.uid || link.id) + '|' + st.due + '|' + st.t; }

function daysLeft(deadline) {
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(deadline); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / 86400000);
}

class Reminders {
  /** @param notify function(title, body, linkId) that shows a notification */
  constructor(store, notify) {
    this.store = store;
    this.notify = notify;
    this.timers = new Map();
    this.stepTimers = new Map();
  }

  sentSteps() {
    if (!Array.isArray(this.store.prefs.stepReminded)) this.store.prefs.stepReminded = [];
    return this.store.prefs.stepReminded;
  }

  /** Schedules the next step reminder of a link (9:00 the day before each dated step). */
  scheduleSteps(link) {
    const old = this.stepTimers.get(link.id);
    if (old) clearTimeout(old);
    this.stepTimers.delete(link.id);
    if (link.archived || link.completed_at) return;
    const sent = this.sentSteps();
    let next = -1;
    for (const st of Array.isArray(link.steps) ? link.steps : []) {
      const at = stepFireTime(st);
      if (at < 0 || sent.includes(stepKey(link, st))) continue;
      if (next < 0 || at < next) next = at;
    }
    if (next < 0) return;
    const wait = Math.max(0, next - Date.now());
    const t = setTimeout(() => {
      this.stepTimers.delete(link.id);
      if (wait > MAX_TIMER) { const l = this.store.getLink(link.id); if (l) this.scheduleSteps(l); return; }
      this.fireSteps(link.id);
    }, Math.min(wait, MAX_TIMER));
    this.stepTimers.set(link.id, t);
  }

  fireSteps(linkId) {
    const l = this.store.getLink(linkId);
    if (!l) return;
    const sent = this.sentSteps();
    const due = [];
    for (const st of Array.isArray(l.steps) ? l.steps : []) {
      const at = stepFireTime(st);
      const key = st ? stepKey(l, st) : '';
      if (at < 0 || at > Date.now() + 60000 || sent.includes(key)) continue;
      sent.push(key);
      due.push(st.t);
    }
    if (sent.length > 500) sent.splice(0, sent.length - 500);
    if (due.length && !l.archived && !l.completed_at) {
      const title = due.length === 1 ? 'Tomorrow: ' + due[0] : due.length + ' steps due tomorrow';
      this.notify(title, (due.length === 1 ? '' : due.map((t) => '• ' + t).join('\n') + '\n') + (l.title || l.url), linkId);
    }
    this.store.save();
    this.scheduleSteps(l);
  }

  schedule(link) {
    if (!link) return;
    this.scheduleSteps(link);
    const old = this.timers.get(link.id);
    if (old) clearTimeout(old);
    this.timers.delete(link.id);
    const at = fireTime(link);
    if (at < 0) return;
    const wait = Math.max(0, at - Date.now());
    const t = setTimeout(() => {
      this.timers.delete(link.id);
      if (wait > MAX_TIMER) { this.schedule(this.store.getLink(link.id)); return; }
      this.fire(link.id);
    }, Math.min(wait, MAX_TIMER));
    this.timers.set(link.id, t);
  }

  scheduleAll() {
    for (const l of this.store.pendingReminders()) this.schedule(l);
    for (const l of this.store.allLinks()) this.scheduleSteps(l);
  }

  cancel(linkId) {
    const t = this.timers.get(linkId);
    if (t) clearTimeout(t);
    this.timers.delete(linkId);
    const s = this.stepTimers.get(linkId);
    if (s) clearTimeout(s);
    this.stepTimers.delete(linkId);
  }

  fire(linkId) {
    const l = this.store.getLink(linkId);
    if (!l || l.reminded || !(l.remind_days > 0) || l.archived || l.completed_at) return;
    if (l.deadline_at == null || l.deadline_at <= Date.now()) return;
    const left = daysLeft(l.deadline_at);
    const when = left <= 0 ? 'Deadline today' : left === 1 ? 'Deadline tomorrow' : 'Deadline in ' + left + ' days';
    this.notify(when, l.title || l.url, linkId);
    this.store.patchLocal(linkId, { reminded: 1 });
  }
}

module.exports = { Reminders, fireTime, daysLeft, stepFireTime };
