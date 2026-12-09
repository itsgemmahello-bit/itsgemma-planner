// Proves: sign-up works and signs straight in; a known email never signs anyone in; each person only ever sees
// their own hub; forged cookies and old links get nothing; saving cleans what it is sent; "send my link"
// says the same thing whether or not the email exists; deleting really deletes.
// Runs against a memory store and a fake Klaviyo, so it needs no network and no keys.
import test from 'node:test';
import assert from 'node:assert';

process.env.SESSION_SECRET = 'test-secret-that-is-long-enough-for-hmac-1234';
process.env.KLAVIYO_PRIVATE_KEY = 'pk_test';
process.env.KLAVIYO_NEWS_LIST_ID = 'LIST1';
process.env.SITE_URL = 'https://hub.example';

const S0 = await import('../netlify/functions/_lib/store.js');
const AUTH = await import('../netlify/functions/_lib/auth.js');
const mem = S0.useMemoryStore();
const sent = [];
global.fetch = async (url, opts = {}) => {
  sent.push({ url, body: opts.body ? JSON.parse(opts.body) : {} });
  return { ok: true, status: 202, json: async () => ({}), text: async () => '' };
};
const links = () => sent.filter((s) => s.url.includes('/api/events/')).map((s) => s.body.data.attributes.properties.link);

const mods = {};
for (const n of ['signup', 'session', 'me', 'save', 'resend-link', 'logout', 'delete-me']) mods[n] = await import(`../netlify/functions/${n}.js`);
const fn = (n) => mods[n];
let ipN = 0;
const call = (name, { method = 'POST', body, cookie = '' } = {}) =>
  fn(name).run({ httpMethod: method, headers: { cookie, 'x-nf-client-connection-ip': `10.0.0.${++ipN % 250}` }, body: body ? JSON.stringify(body) : '' });
const cookieOf = (r) => (r.headers['Set-Cookie'] || '').split(';')[0];
const data = (r) => JSON.parse(r.body);

let anna, ben;

test('new sign-up creates a hub, signs straight in and emails the link', async () => {
  const r = await call('signup', { body: { name: 'Anna', email: 'Anna@Example.com ', news: true } });
  assert.equal(r.statusCode, 200);
  assert.equal(data(r).status, 'in');
  anna = cookieOf(r);
  assert.match(anna, /^xmas=/);
  const me = data(await call('me', { method: 'GET', cookie: anna }));
  assert.equal(me.name, 'Anna');
  assert.equal(me.email, 'anna@example.com');
  assert.deepEqual(me.hub.lists, []);
  assert.deepEqual(me.hub.cal, { people: [], events: {}, tasks: {} });
  assert.equal(links().length, 1);
  assert.match(links()[0], /^https:\/\/hub\.example\/\?t=[A-Za-z0-9_-]{32}$/);
  assert.ok(sent.some((s) => s.url.includes('profile-subscription-bulk-create-jobs')), 'ticked box subscribes');
});

test('no box ticked, no newsletter subscription', async () => {
  const before = sent.filter((s) => s.url.includes('subscription')).length;
  const r = await call('signup', { body: { name: 'Ben', email: 'ben@example.com', news: false } });
  ben = cookieOf(r);
  assert.equal(sent.filter((s) => s.url.includes('subscription')).length, before);
});

test('signing up again with a known email never signs in, it emails a fresh link', async () => {
  const r = await call('signup', { body: { name: 'Someone else', email: 'anna@example.com' } });
  assert.equal(r.statusCode, 200);
  assert.equal(data(r).status, 'check-email');
  assert.equal(r.headers['Set-Cookie'], undefined);
});

test('the emailed link signs a device in; the replaced link stops working', async () => {
  const all = links().filter((l) => l);
  const first = all[0].split('?t=')[1];
  const latest = all[all.length - 1].split('?t=')[1];
  assert.equal((await call('session', { body: { token: first } })).statusCode, 401, 'old link replaced');
  const ok = await call('session', { body: { token: latest } });
  assert.equal(ok.statusCode, 200);
  assert.equal(data(await call('me', { method: 'GET', cookie: cookieOf(ok) })).email, 'anna@example.com');
});

test('nothing without a valid cookie or link', async () => {
  assert.equal((await call('me', { method: 'GET' })).statusCode, 401);
  assert.equal((await call('me', { method: 'GET', cookie: 'xmas=abc.9999999999999.forged' })).statusCode, 401);
  assert.equal((await call('session', { body: { token: 'ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ' } })).statusCode, 401);
  assert.equal((await call('save', { body: { hub: {} } })).statusCode, 401);
});

test('saving cleans what it is sent and each person only sees their own hub', async () => {
  const hub = {
    lists: [
      { id: 'l-shop-1', name: 'Shopping', kind: 'shop', items: [
        { id: 'i-1111', t: 'Milk', done: false, sec: 'Fridge' },
        { id: 'i-2222', t: 'Bananas', sec: 'Not an aisle' },
        { id: 'i-3333', t: '   ' },
      ] },
      { id: 'l-weird', name: 'Odd', kind: 'something-else', items: [{ id: 'i-4444', t: 'x', sec: 'Fridge' }] },
      { id: 'l-noname', name: '', items: [] },
    ],
    cal: {
      people: [{ id: 'p-sam-1', name: 'Sam', c: 'aqua' }, { id: 'p-bad', name: 'Bad colour', c: 'neon' }, { id: 'p-x', name: '' }],
      events: {
        '2027-01-05': [
          { id: 'e-1111', time: '09:00', end: '10:30', text: 'Swimming', who: ['p-sam-1', 'nobody'] },
          { id: 'e-2222', time: '25:99', text: 'Bad time' },
          { id: 'e-3333', all: true, time: '09:00', text: 'Inset day' },
          { id: 'e-4444', text: '' },
        ],
        'not-a-date': [{ id: 'e-5555', text: 'Dropped' }],
      },
      tasks: { '2027-01-05': [{ id: 't-1111', text: 'Pack the kit', done: true }, { id: 't-2222', text: '' }] },
    },
    sneaky: 'dropped',
  };
  const r = await call('save', { cookie: anna, body: { hub } });
  assert.equal(r.statusCode, 200);
  const mine = data(await call('me', { method: 'GET', cookie: anna })).hub;
  assert.equal(mine.lists.length, 2, 'unnamed list dropped');
  assert.deepEqual(mine.lists[0].items, [{ id: 'i-1111', t: 'Milk', done: false, sec: 'Fridge' }, { id: 'i-2222', t: 'Bananas', done: false, sec: 'Other' }]);
  assert.equal(mine.lists[1].kind, 'plain', 'unknown kind becomes plain');
  assert.equal(mine.lists[1].items[0].sec, undefined, 'aisle only on shopping lists');
  assert.deepEqual(mine.cal.people, [{ id: 'p-sam-1', name: 'Sam', c: 'aqua' }, { id: 'p-bad', name: 'Bad colour', c: 'navy' }]);
  assert.deepEqual(Object.keys(mine.cal.events), ['2027-01-05']);
  const evs = mine.cal.events['2027-01-05'];
  assert.equal(evs.length, 3);
  assert.deepEqual(evs[0], { id: 'e-1111', time: '09:00', end: '10:30', text: 'Swimming', all: false, who: ['p-sam-1'] });
  assert.equal(evs[1].time, '', 'bad time dropped');
  assert.equal(evs[2].time, '', 'all-day events carry no time');
  assert.deepEqual(mine.cal.tasks['2027-01-05'], [{ id: 't-1111', text: 'Pack the kit', done: true }]);
  assert.equal(mine.sneaky, undefined);
  const bens = data(await call('me', { method: 'GET', cookie: ben })).hub;
  assert.deepEqual(bens.lists, [], 'Ben cannot see Anna');
});

test('a save from an out-of-date device is refused with the newer copy', async () => {
  const r = await call('save', { cookie: anna, body: { hub: { lists: [] }, base: '2000-01-01T00:00:00.000Z' } });
  assert.equal(r.statusCode, 409);
  assert.equal(data(r).hub.lists[0].name, 'Shopping');
});

test('send my link again: same reply whether or not the email exists', async () => {
  const a = data(await call('resend-link', { body: { email: 'ben@example.com' } })).message;
  const b = data(await call('resend-link', { body: { email: 'nobody@example.com' } })).message;
  assert.equal(a, b);
});

test('deleting removes everything and the cookie stops working', async () => {
  assert.equal((await call('delete-me', { cookie: ben, body: {} })).statusCode, 400, 'needs confirming');
  const r = await call('delete-me', { cookie: ben, body: { confirm: 'DELETE' } });
  assert.equal(r.statusCode, 200);
  assert.equal((await call('me', { method: 'GET', cookie: ben })).statusCode, 401);
  assert.ok(sent.some((s) => s.url.includes('data-privacy-deletion-jobs')), 'Klaviyo asked to delete');
  const left = [...mem._map.keys()];
  assert.ok(!left.some((k) => k.includes(AUTH.hash('ben@example.com'))), 'email record gone');
  assert.ok(!left.some((k) => k.startsWith('hub/') && k !== `hub/${JSON.parse(mem._map.get(`email/${AUTH.hash('anna@example.com')}`)).id}`), 'only Anna\'s hub is left');
  // Ben can sign up fresh afterwards.
  assert.equal(data(await call('signup', { body: { name: 'Ben', email: 'ben@example.com' } })).status, 'in');
});
