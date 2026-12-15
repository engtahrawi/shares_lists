// Run: node --test tests/bags/core.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../../docs/bags/core.js');

const T = '2026-12-15';

test('a new task waits in the inbox until it gets a bag', () => {
  const s = C.emptyState();
  const id = C.addTask(s, '  تصليح حنفية المطبخ ', 'البيت', T);
  assert.equal(s.tasks[id].title, 'تصليح حنفية المطبخ');
  assert.deepEqual(C.inbox(s).map((t) => t.id), [id]);
  C.place(s, id, T, 'maghrib', T);
  assert.equal(C.inbox(s).length, 0);
  assert.deepEqual(C.placement(s, id), { day: T, bag: 'maghrib' });
});

test('empty titles and unknown categories are refused', () => {
  const s = C.emptyState();
  assert.equal(C.addTask(s, '   ', null, T), null);
  const id = C.addTask(s, 'x', 'غير موجود', T);
  assert.equal(s.tasks[id].cat, null);
});

test('a task sits in one bag only, moving it leaves no copy behind', () => {
  const s = C.emptyState();
  const id = C.addTask(s, 'مقترح', null, T);
  C.place(s, id, T, 'fajr', T);
  C.place(s, id, C.addDays(T, 1), 'work', T);
  assert.deepEqual(C.placement(s, id), { day: '2026-12-16', bag: 'work' });
  assert.equal(s.plan[T], undefined);
});

test('order inside a bag can be changed', () => {
  const s = C.emptyState();
  const a = C.addTask(s, 'a', null, T), b = C.addTask(s, 'b', null, T);
  C.place(s, a, T, 'work', T); C.place(s, b, T, 'work', T);
  C.move(s, b, -1);
  assert.deepEqual(s.plan[T].work, [b, a]);
  C.move(s, b, -1); // already first: no change
  assert.deepEqual(s.plan[T].work, [b, a]);
});

test('day view counts done tasks', () => {
  const s = C.emptyState();
  const a = C.addTask(s, 'a', null, T), b = C.addTask(s, 'b', null, T);
  C.place(s, a, T, 'lunch', T); C.place(s, b, T, 'isha', T);
  C.setDone(s, a, true, T);
  const v = C.dayView(s, T);
  assert.equal(v.total, 2); assert.equal(v.done, 1);
  assert.deepEqual(v.bags.map((x) => x.id), ['fajr', 'work', 'lunch', 'maghrib', 'isha']);
});

test('unfinished tasks from earlier days are offered for carrying over', () => {
  const s = C.emptyState();
  const Y = C.addDays(T, -1);
  const a = C.addTask(s, 'a', null, Y), b = C.addTask(s, 'b', null, Y), c = C.addTask(s, 'c', null, Y), d = C.addTask(s, 'd', null, Y);
  for (const id of [a, b, c, d]) C.place(s, id, Y, 'fajr', Y);
  C.setDone(s, d, true, Y);
  assert.deepEqual(C.carryOver(s, T).map((x) => x.task.id), [a, b, c]);
  C.applyCarry(s, { [a]: 'work', [b]: 'later', [c]: 'done' }, T);
  assert.deepEqual(C.placement(s, a), { day: T, bag: 'work' });
  assert.equal(C.placement(s, b), null);
  assert.equal(s.tasks[c].done, T);
  assert.equal(C.carryOver(s, T).length, 0);
  assert.deepEqual(C.inbox(s).map((t) => t.id), [b]);
});

test('normalize repairs bad data and drops placements of missing tasks', () => {
  const s = C.normalize({ tasks: { x: { title: 'x' }, y: { nope: 1 } }, plan: { [T]: { fajr: ['x', 'ghost'], work: ['x'] }, bad: {} } });
  assert.deepEqual(Object.keys(s.tasks), ['x']);
  assert.equal(Object.keys(s.plan).length, 1);
  const all = C.BAG_IDS.flatMap((b) => s.plan[T][b]);
  assert.deepEqual(all, ['x']);
  assert.deepEqual(C.normalize(null).tasks, {});
});

test('prayer times for Gaza are in the expected range', () => {
  const p = C.prayerTimes('2026-12-15', 31.5017, 34.4668, 2);
  const within = (v, h, m, slack) => assert.ok(Math.abs(v - (h * 60 + m)) <= slack, v);
  within(p.fajr, 4, 58, 8);
  within(p.maghrib, 16, 39, 6);
  within(p.isha, 17, 59, 12);
});

test('the current bag follows the clock', () => {
  const st = { fajr: 300, work: 480, lunch: 900, maghrib: 1000, isha: 1085 };
  assert.equal(C.currentBag(st, 200), 'isha');
  assert.equal(C.currentBag(st, 310), 'fajr');
  assert.equal(C.currentBag(st, 600), 'work');
  assert.equal(C.currentBag(st, 950), 'lunch');
  assert.equal(C.currentBag(st, 1010), 'maghrib');
  assert.equal(C.currentBag(st, 1300), 'isha');
});
