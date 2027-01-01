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

var full = JSON.parse(JSON.stringify(base));
full.companyDB = [{ id: 'db1', name: 'Prospect A' }, { id: 'db2', name: 'Prospect B' }];
full.settings.logo = 'data:image/png;base64,abc';
full.plans = [{ id: 'plan1', docs: [{ id: 'doc1', name: 'brief.pdf', url: 'data:application/pdf;base64,xyz', size: 12 }] }];
full.stockOrders = [{ id: 'so1', pdf: { name: 'order.pdf', data: 'data:application/pdf;base64,qqq', size: 9 } }];
var parts = api.splitData(full);
assert('main omits companyDB', parts.main.companyDB === undefined);
assert('main strips logo', !parts.main.settings.logo && parts.main.settings.logoRef === 'logo');
assert('main replaces plan doc url', parts.main.plans[0].docs[0].url === 'blob:doc1');
assert('main replaces order pdf', parts.main.stockOrders[0].pdf.data === 'blob:pdf:so1');
assert('sidecar keeps company rows', parts.companyDB.length === 2);
assert('sidecar keeps blobs', parts.attachments.blobs.length === 2 && parts.attachments.logo.indexOf('data:image') === 0);

var assembled = api.assembleRemote(
  { data: parts.main },
  { data: { companyDB: parts.companyDB } },
  { data: parts.attachments },
  null
);
assert('assemble restores companyDB', assembled.companyDB.length === 2 && assembled.companyDB[0].id === 'db1');
assert('assemble restores logo', assembled.settings.logo === full.settings.logo);
assert('assemble restores plan doc', assembled.plans[0].docs[0].url === full.plans[0].docs[0].url);
assert('assemble restores order pdf', assembled.stockOrders[0].pdf.data === full.stockOrders[0].pdf.data);

var legacy = api.assembleRemote({ data: full }, null, null, null);
assert('legacy main file still yields companyDB', legacy.companyDB.length === 2);
assert('legacy main still needs split', api.mainNeedsSplit({ data: full }) === true);
assert('split main does not need split', api.mainNeedsSplit({ data: parts.main }) === false);

var localDb = JSON.parse(JSON.stringify(full));
localDb.companyDB[0].name = 'Prospect A local';
var remoteDb = JSON.parse(JSON.stringify(full));
remoteDb.companyDB.push({ id: 'db3', name: 'Prospect C' });
var mergedDb = api.mergeData(full, localDb, remoteDb, '2026-12-31T02:00:00.000Z', '2026-12-31T01:00:00.000Z');
assert('companyDB local edit kept', mergedDb.companyDB.filter(function (r) { return r.id === 'db1'; })[0].name === 'Prospect A local');
assert('companyDB remote add kept', mergedDb.companyDB.some(function (r) { return r.id === 'db3'; }));

var stockBase = JSON.parse(JSON.stringify(base));
stockBase.stockCounts = [{ id: 'sc1', cid: 'c1', at: '2026-12-01', lines: [{ pid: 'p1', qty: 4 }], updatedAt: '2026-12-01T00:00:00.000Z' }];
stockBase.stockMovements = [{ id: 'mv1', cid: 'c1', pid: 'p1', qty: 2, kind: 'deliver', updatedAt: '2026-12-02T00:00:00.000Z' }];
var stockLocal = JSON.parse(JSON.stringify(stockBase));
stockLocal.stockCounts.push({ id: 'sc2', cid: 'c1', at: '2026-12-20', lines: [{ pid: 'p1', qty: 3 }], updatedAt: '2026-12-20T00:00:00.000Z' });
var stockRemote = JSON.parse(JSON.stringify(stockBase));
stockRemote.stockMovements.push({ id: 'mv2', cid: 'c1', pid: 'p1', qty: 1, kind: 'adjust', updatedAt: '2026-12-21T00:00:00.000Z' });
var stockMerged = api.mergeData(stockBase, stockLocal, stockRemote, '2026-12-21T00:00:00.000Z', '2026-12-20T00:00:00.000Z');
assert('keeps local stock count', stockMerged.stockCounts.some(function (c) { return c.id === 'sc2'; }));
assert('keeps remote stock movement', stockMerged.stockMovements.some(function (m) { return m.id === 'mv2'; }));

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all passed');
