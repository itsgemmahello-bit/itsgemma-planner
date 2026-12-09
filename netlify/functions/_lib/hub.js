import * as A from './auth.js';

// Everything a person keeps in their hub: their lists, and their calendar (people, events, actions).
// Everything a browser sends is cleaned here before it is saved: lengths capped, unknown fields dropped.
const LIMITS = { lists: 30, listName: 40, items: 300, item: 120, people: 12, person: 24, days: 400, perDay: 40, text: 120 };
const AISLES = ['Fruit and veg', 'Bakery', 'Meat and fish', 'Fridge', 'Cupboard', 'Frozen', 'Drinks', 'Household', 'Other'];
const KINDS = ['todo', 'shop', 'meals', 'plain'];
const COLOURS = ['navy', 'aqua', 'blush', 'sage', 'sun', 'lilac'];

const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const id = (v) => (/^[A-Za-z0-9_-]{4,40}$/.test(String(v || '')) ? String(v) : A.newId());
const day = (k) => /^\d{4}-\d{2}-\d{2}$/.test(String(k || ''));
const clock = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : '');
const one = (v, list, fallback) => (list.includes(v) ? v : fallback);

const empty = () => ({ lists: [], cal: { people: [], events: {}, tasks: {} }, updatedAt: null });

function cleanLists(input) {
  return (Array.isArray(input) ? input : []).slice(0, LIMITS.lists)
    .map((l) => {
      const kind = one(l && l.kind, KINDS, 'plain');
      const items = (Array.isArray(l && l.items) ? l.items : []).slice(0, LIMITS.items)
        .map((i) => {
          const it = { id: id(i && i.id), t: str(i && i.t, LIMITS.item), done: Boolean(i && i.done) };
          if (kind === 'shop') it.sec = one(i && i.sec, AISLES, 'Other');
          return it;
        })
        .filter((i) => i.t);
      return { id: id(l && l.id), name: str(l && l.name, LIMITS.listName), kind, items };
    })
    .filter((l) => l.name);
}

function cleanByDay(obj, max, mapper) {
  const out = {};
  const src = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  Object.keys(src).filter(day).sort().slice(0, max).forEach((k) => {
    const rows = (Array.isArray(src[k]) ? src[k] : []).slice(0, LIMITS.perDay).map(mapper).filter(Boolean);
    if (rows.length) out[k] = rows;
  });
  return out;
}

function cleanCal(input) {
  const c = input && typeof input === 'object' ? input : {};
  const people = (Array.isArray(c.people) ? c.people : []).slice(0, LIMITS.people)
    .map((p) => ({ id: id(p && p.id), name: str(p && p.name, LIMITS.person), c: one(p && p.c, COLOURS, 'navy') }))
    .filter((p) => p.name);
  const ids = new Set(people.map((p) => p.id));
  const events = cleanByDay(c.events, LIMITS.days, (e) => {
    const text = str(e && e.text, LIMITS.text);
    if (!text) return null;
    const all = Boolean(e && e.all);
    const who = (Array.isArray(e && e.who) ? e.who : []).map(String).filter((w) => ids.has(w)).slice(0, LIMITS.people);
    return { id: id(e && e.id), time: all ? '' : clock(e && e.time), end: all ? '' : clock(e && e.end), text, all, who };
  });
  const tasks = cleanByDay(c.tasks, LIMITS.days, (t) => {
    const text = str(t && t.text, LIMITS.text);
    return text ? { id: id(t && t.id), text, done: Boolean(t && t.done) } : null;
  });
  return { people, events, tasks };
}

function clean(input) {
  const h = input && typeof input === 'object' ? input : {};
  return { lists: cleanLists(h.lists), cal: cleanCal(h.cal) };
}

export { clean, empty, LIMITS, AISLES, KINDS, COLOURS };
