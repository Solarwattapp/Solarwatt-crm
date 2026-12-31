/* Merge tests for Drive sync. Run: node drive-sync.test.js */
'use strict';

var api = require('./drive-sync.js');
var failed = 0;

function assert(name, cond) {
  if (cond) console.log('ok  ' + name);
  else { failed++; console.error('FAIL  ' + name); }
}

var base = {
  settings: { currency: 'AUD', appName: 'SOLARWATT CRM' },
  customers: [{ id: 'c1', company: 'Alpha', notes: '' }, { id: 'c2', company: 'Beta', notes: '' }],
  contacts: [],
  activities: [],
  deals: [],
  reminders: [{ id: 'r1', cid: 'c1', note: 'Call', done: false }],
  leads: [], groups: [], companyDB: [], mailouts: [], products: [], stockMoves: [], stockOrders: [],
  tasks: [], kbTemplates: [], plans: [], events: [], budgetCats: [], budgetItems: [],
  partnerLevels: [], partners: [],
  kanban: {
    cols: [{ id: 'kc1', title: 'To do' }, { id: 'kc2', title: 'Done' }],
    cards: [{ id: 'kb1', col: 'kc1', title: 'Quote', pos: 0 }]
  },
  stepFocus: { kb1: 'ks1' }
};

var local = JSON.parse(JSON.stringify(base));
local.customers[0].notes = 'Called from phone';
local.reminders.push({ id: 'r_local', cid: 'c2', note: 'Phone reminder', done: false });

var remote = JSON.parse(JSON.stringify(base));
remote.kanban.cards[0].col = 'kc2';
remote.customers[1].notes = 'Assistant updated Beta';
remote.reminders.push({ id: 'r_asst', cid: 'c1', note: 'Assistant reminder', done: false, updatedAt: '2026-12-31T02:00:00.000Z' });

var merged = api.mergeData(base, local, remote, '2026-12-31T02:00:00.000Z', '2026-12-31T01:00:00.000Z');

assert('keeps local customer edit', merged.customers.filter(function (c) { return c.id === 'c1'; })[0].notes === 'Called from phone');
assert('takes remote customer edit', merged.customers.filter(function (c) { return c.id === 'c2'; })[0].notes === 'Assistant updated Beta');
assert('moves kanban card from remote', merged.kanban.cards[0].col === 'kc2');
assert('keeps local reminder', merged.reminders.some(function (r) { return r.id === 'r_local'; }));
assert('keeps assistant reminder', merged.reminders.some(function (r) { return r.id === 'r_asst'; }));
assert('keeps original reminder', merged.reminders.some(function (r) { return r.id === 'r1'; }));

var localDel = JSON.parse(JSON.stringify(base));
localDel.reminders = [];
var remoteSame = JSON.parse(JSON.stringify(base));
var mergedDel = api.mergeData(base, localDel, remoteSame, '2026-12-31T01:00:00.000Z', '2026-12-31T02:00:00.000Z');
assert('local delete wins when remote unchanged', mergedDel.reminders.length === 0);

var remoteDel = JSON.parse(JSON.stringify(base));
remoteDel.customers = remoteDel.customers.filter(function (c) { return c.id !== 'c2'; });
var localKeep = JSON.parse(JSON.stringify(base));
var mergedRemoteDel = api.mergeData(base, localKeep, remoteDel, '2026-12-31T02:00:00.000Z', '2026-12-31T01:00:00.000Z');
assert('remote delete wins when local unchanged', mergedRemoteDel.customers.length === 1 && mergedRemoteDel.customers[0].id === 'c1');

var bothEditLocal = JSON.parse(JSON.stringify(base));
bothEditLocal.customers[0].notes = 'phone';
bothEditLocal.customers[0].updatedAt = '2026-12-31T03:00:00.000Z';
var bothEditRemote = JSON.parse(JSON.stringify(base));
bothEditRemote.customers[0].notes = 'assistant';
bothEditRemote.customers[0].updatedAt = '2026-12-31T02:00:00.000Z';
var mergedBoth = api.mergeData(base, bothEditLocal, bothEditRemote, '2026-12-31T02:00:00.000Z', '2026-12-31T03:00:00.000Z');
assert('newer updatedAt wins on same record', mergedBoth.customers[0].notes === 'phone');

assert('dataOf reads envelope', api.dataOf({ data: { customers: [] } }).customers.length === 0);
assert('dataOf rejects junk', api.dataOf({ foo: 1 }) === null);

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all passed');
