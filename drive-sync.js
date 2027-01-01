/* SOLARWATT CRM — Google Drive sync
   Source of truth lives in My Drive / Solarwatt CRM:
     solarwatt-crm-data.json          main CRM records (same file ID as before)
     solarwatt-crm-companydb.json     prospect directory
     solarwatt-crm-attachments.json   logo and embedded files
   Local storage and Export/Import still use one complete backup. */
(function (root) {
  'use strict';

  var FOLDER_NAME = 'Solarwatt CRM';
  var FILE_NAME = 'solarwatt-crm-data.json';
  var COMPANY_FILE = 'solarwatt-crm-companydb.json';
  var ATTACH_FILE = 'solarwatt-crm-attachments.json';
  var SCOPE = 'https://www.googleapis.com/auth/drive.file';
  var META_KEY = 'solarwatt.drive.meta';
  var CLIENT_KEY = 'solarwatt.drive.clientId';
  var TOKEN_KEY = 'solarwatt.drive.token';
  var SIGNED_KEY = 'solarwatt.drive.signedIn';
  var IDB_NAME = 'solarwatt-drive';
  var IDB_STORE = 'kv';
  var PUSH_MS = 2500;
  var POLL_MS = 60000;
  var ARRAY_KEYS = [
    'customers', 'contacts', 'activities', 'deals', 'reminders', 'leads', 'groups',
    'companyDB', 'mailouts', 'products', 'stockMoves', 'stockOrders', 'stockMovements', 'stockCounts', 'productionOrders', 'tasks',
    'kbTemplates', 'plans', 'events', 'budgetCats', 'budgetItems', 'partnerLevels',
    'partners'
  ];

  var host = null;
  var tokenClient = null;
  var gisReady = false;
  var applying = false;
  var busy = false;
  var dirty = false;
  var pushTimer = null;
  var pollTimer = null;
  var status = 'signin';
  var statusDetail = '';
  var lastError = '';

  function $(id) { return document.getElementById(id); }

  function meta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function setMeta(patch) {
    try { localStorage.setItem(META_KEY, JSON.stringify(Object.assign({}, meta(), patch))); }
    catch (e) {}
  }

  function clientId() {
    var stored = '';
    try { stored = String(localStorage.getItem(CLIENT_KEY) || '').trim(); } catch (e) {}
    var cfg = (root.SOLARWATT_DRIVE && root.SOLARWATT_DRIVE.clientId) ? String(root.SOLARWATT_DRIVE.clientId).trim() : '';
    return stored || cfg;
  }

  function saveClientId(v) {
    var id = String(v || '').trim();
    try {
      if (id) localStorage.setItem(CLIENT_KEY, id);
      else localStorage.removeItem(CLIENT_KEY);
    } catch (e) {}
    tokenClient = null;
    if (!id) setStatus('noid', 'Paste the Google OAuth Client ID in Settings.');
    else if (!readToken()) setStatus('signin', 'Sign in with Google to sync this CRM.');
    else paint();
    return id;
  }

  function readToken() {
    try {
      var t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
      if (t && t.access_token && t.expires_at && Date.now() < t.expires_at - 30000) return t;
    } catch (e) {}
    return null;
  }
  function writeToken(access, expiresIn) {
    var rec = {
      access_token: access,
      expires_at: Date.now() + (Math.max(60, Number(expiresIn) || 3600) * 1000)
    };
    try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify(rec)); } catch (e) {}
    try { localStorage.setItem(SIGNED_KEY, '1'); } catch (e) {}
    return rec;
  }
  function clearToken() {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

  function signedInFlag() {
    try { return localStorage.getItem(SIGNED_KEY) === '1'; } catch (e) { return false; }
  }

  function idbOpen() {
    return new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined') return rej(new Error('no-indexeddb'));
      var r;
      try { r = indexedDB.open(IDB_NAME, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error('idb')); };
    });
  }
  function idbGet(k) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var g = tx.objectStore(IDB_STORE).get(k);
        g.onsuccess = function () { res(g.result == null ? null : g.result); };
        g.onerror = function () { rej(g.error); };
      });
    }).catch(function () { return null; });
  }
  function idbPut(k, v) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(v, k);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    }).catch(function () { return false; });
  }

  function stable(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    var keys = Object.keys(v).sort();
    return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
  }
  function same(a, b) { return stable(a) === stable(b); }

  function recTime(r) {
    if (!r || typeof r !== 'object') return 0;
    var keys = ['updatedAt', 'modified', 'doneAt', 'at', 'added', 'created', 'createdAt', 'receivedAt'];
    var best = 0;
    for (var i = 0; i < keys.length; i++) {
      var raw = r[keys[i]];
      if (!raw) continue;
      var n = Date.parse(raw);
      if (!isNaN(n) && n > best) best = n;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) {
        var d = Date.parse(String(raw) + 'T12:00:00Z');
        if (!isNaN(d) && d > best) best = d;
      }
    }
    return best;
  }

  function clone(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
  }

  function indexById(list) {
    var map = {};
    (Array.isArray(list) ? list : []).forEach(function (r) {
      if (r && r.id) map[r.id] = r;
    });
    return map;
  }

  function pickConflict(localRec, remoteRec, remoteNewer) {
    var lt = recTime(localRec), rt = recTime(remoteRec);
    if (lt || rt) {
      if (rt > lt) return clone(remoteRec);
      if (lt > rt) return clone(localRec);
    }
    return clone(remoteNewer ? remoteRec : localRec);
  }

  function mergeList(base, local, remote, remoteNewer) {
    var b = indexById(base), l = indexById(local), r = indexById(remote);
    var ids = {};
    Object.keys(b).forEach(function (id) { ids[id] = 1; });
    Object.keys(l).forEach(function (id) { ids[id] = 1; });
    Object.keys(r).forEach(function (id) { ids[id] = 1; });
    var out = [];
    Object.keys(ids).forEach(function (id) {
      var B = b[id], L = l[id], R = r[id];
      if (L && R) {
        if (same(L, R)) out.push(clone(L));
        else if (B && same(L, B)) out.push(clone(R));
        else if (B && same(R, B)) out.push(clone(L));
        else out.push(pickConflict(L, R, remoteNewer));
        return;
      }
      if (L && !R) {
        if (!B) out.push(clone(L));
        else if (!same(L, B)) out.push(clone(L));
        return;
      }
      if (R && !L) {
        if (!B) out.push(clone(R));
        else if (!same(R, B)) out.push(clone(R));
      }
    });
    var order = (Array.isArray(remote) ? remote : []).concat(Array.isArray(local) ? local : []);
    var seen = {};
    var ranked = [];
    order.forEach(function (rec) {
      if (!rec || !rec.id || seen[rec.id]) return;
      var hit = null;
      for (var i = 0; i < out.length; i++) if (out[i].id === rec.id) { hit = out[i]; break; }
      if (hit) { ranked.push(hit); seen[rec.id] = 1; }
    });
    out.forEach(function (rec) { if (rec && rec.id && !seen[rec.id]) ranked.push(rec); });
    return ranked;
  }

  function mergeObjectMap(base, local, remote, remoteNewer) {
    var B = (base && typeof base === 'object' && !Array.isArray(base)) ? base : {};
    var L = (local && typeof local === 'object' && !Array.isArray(local)) ? local : {};
    var R = (remote && typeof remote === 'object' && !Array.isArray(remote)) ? remote : {};
    var keys = {};
    Object.keys(B).forEach(function (k) { keys[k] = 1; });
    Object.keys(L).forEach(function (k) { keys[k] = 1; });
    Object.keys(R).forEach(function (k) { keys[k] = 1; });
    var out = {};
    Object.keys(keys).forEach(function (k) {
      var b = B[k], l = L[k], r = R[k];
      var hasL = Object.prototype.hasOwnProperty.call(L, k);
      var hasR = Object.prototype.hasOwnProperty.call(R, k);
      var hasB = Object.prototype.hasOwnProperty.call(B, k);
      if (hasL && hasR) {
        if (same(l, r)) out[k] = clone(l);
        else if (hasB && same(l, b)) out[k] = clone(r);
        else if (hasB && same(r, b)) out[k] = clone(l);
        else out[k] = remoteNewer ? clone(r) : clone(l);
        return;
      }
      if (hasL && !hasR) {
        if (!hasB || !same(l, b)) out[k] = clone(l);
        return;
      }
      if (hasR && !hasL) {
        if (!hasB || !same(r, b)) out[k] = clone(r);
      }
    });
    return out;
  }

  function mergeSettings(base, local, remote, remoteNewer) {
    var B = base || {}, L = local || {}, R = remote || {};
    var keys = {};
    Object.keys(B).forEach(function (k) { keys[k] = 1; });
    Object.keys(L).forEach(function (k) { keys[k] = 1; });
    Object.keys(R).forEach(function (k) { keys[k] = 1; });
    var out = {};
    Object.keys(keys).forEach(function (k) {
      var hasL = Object.prototype.hasOwnProperty.call(L, k);
      var hasR = Object.prototype.hasOwnProperty.call(R, k);
      var hasB = Object.prototype.hasOwnProperty.call(B, k);
      if (hasL && hasR) {
        if (same(L[k], R[k])) out[k] = clone(L[k]);
        else if (hasB && same(L[k], B[k])) out[k] = clone(R[k]);
        else if (hasB && same(R[k], B[k])) out[k] = clone(L[k]);
        else out[k] = clone(remoteNewer ? R[k] : L[k]);
        return;
      }
      if (hasL && !hasR) {
        if (!hasB || !same(L[k], B[k])) out[k] = clone(L[k]);
        return;
      }
      if (hasR && !hasL) {
        if (!hasB || !same(R[k], B[k])) out[k] = clone(R[k]);
      }
    });
    return out;
  }

  function dataOf(payload) {
    if (!payload || typeof payload !== 'object') return null;
    var d = payload.data && typeof payload.data === 'object' ? payload.data : payload;
    if (!d || !Array.isArray(d.customers)) return null;
    return d;
  }

  function isDataUrl(s) {
    return typeof s === 'string' && s.indexOf('data:') === 0;
  }

  function companyListOf(payload) {
    if (!payload || typeof payload !== 'object') return null;
    if (payload.data && Array.isArray(payload.data.companyDB)) return payload.data.companyDB;
    if (Array.isArray(payload.companyDB)) return payload.companyDB;
    return null;
  }

  function attachDataOf(payload) {
    if (!payload || typeof payload !== 'object') return { logo: '', blobs: [] };
    var d = payload.data && typeof payload.data === 'object' ? payload.data : payload;
    return {
      logo: isDataUrl(d.logo) ? d.logo : '',
      blobs: Array.isArray(d.blobs) ? d.blobs.filter(function (b) { return b && b.id && isDataUrl(b.url); }) : []
    };
  }

  function extractAttachments(data) {
    var blobs = [];
    var seen = {};
    function add(id, url, name, size) {
      id = String(id || '');
      if (!id || !isDataUrl(url) || seen[id]) return;
      seen[id] = 1;
      blobs.push({ id: id, name: String(name || ''), size: Number(size) || 0, url: url });
    }
    function walk(v) {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (v.id && isDataUrl(v.url)) add(v.id, v.url, v.name, v.size);
      if (v.pdf && isDataUrl(v.pdf.data)) add('pdf:' + (v.id || ''), v.pdf.data, v.pdf.name, v.pdf.size);
      Object.keys(v).forEach(function (k) { walk(v[k]); });
    }
    walk(data);
    var logo = data && data.settings && data.settings.logo;
    return { logo: isDataUrl(logo) ? logo : '', blobs: blobs };
  }

  function stripMainData(data) {
    var out = clone(data) || {};
    delete out.companyDB;
    if (out.settings) {
      out.settings = clone(out.settings);
      if (out.settings.logo) {
        out.settings.logoRef = 'logo';
        delete out.settings.logo;
      }
    }
    function walk(v) {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (v.id && isDataUrl(v.url)) v.url = 'blob:' + v.id;
      if (v.pdf && isDataUrl(v.pdf.data)) v.pdf.data = 'blob:pdf:' + (v.id || '');
      Object.keys(v).forEach(function (k) { walk(v[k]); });
    }
    walk(out);
    return out;
  }

  function applyAttachments(data, att) {
    var map = {};
    ((att && att.blobs) || []).forEach(function (b) {
      if (b && b.id && isDataUrl(b.url)) map[b.id] = b.url;
    });
    if (!data.settings) data.settings = {};
    if (att && att.logo && (!data.settings.logo || data.settings.logoRef)) {
      data.settings.logo = att.logo;
    }
    if (data.settings.logoRef) delete data.settings.logoRef;
    function walk(v) {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (typeof v.url === 'string' && v.url.indexOf('blob:') === 0) {
        var id = v.url.slice(5);
        if (map[id]) v.url = map[id];
      }
      if (v.pdf && typeof v.pdf.data === 'string' && v.pdf.data.indexOf('blob:') === 0) {
        var pid = v.pdf.data.slice(5);
        if (map[pid]) v.pdf.data = map[pid];
      }
      Object.keys(v).forEach(function (k) { walk(v[k]); });
    }
    walk(data);
    return data;
  }

  function mainNeedsSplit(payload) {
    var d = dataOf(payload);
    if (!d) return false;
    if (Array.isArray(d.companyDB) && d.companyDB.length) return true;
    if (d.settings && isDataUrl(d.settings.logo)) return true;
    var found = false;
    function walk(v) {
      if (found || !v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (isDataUrl(v.url) || (v.pdf && isDataUrl(v.pdf.data))) { found = true; return; }
      Object.keys(v).forEach(function (k) { walk(v[k]); });
    }
    walk(d);
    return found;
  }

  function assembleRemote(mainPayload, companyPayload, attachPayload, local) {
    var mainData = dataOf(mainPayload);
    if (!mainData) return null;
    var data = clone(mainData);
    var mainCompany = Array.isArray(mainData.companyDB) ? mainData.companyDB : [];
    var sideCompany = companyListOf(companyPayload);
    if (sideCompany && mainCompany.length) data.companyDB = mergeList([], mainCompany, sideCompany, true);
    else if (sideCompany) data.companyDB = clone(sideCompany);
    else if (mainCompany.length) data.companyDB = clone(mainCompany);
    else if (local && Array.isArray(local.companyDB) && local.companyDB.length) data.companyDB = clone(local.companyDB);
    else data.companyDB = [];
    applyAttachments(data, attachDataOf(attachPayload));
    if (mainData.settings && isDataUrl(mainData.settings.logo)) {
      data.settings = data.settings || {};
      if (!data.settings.logo) data.settings.logo = mainData.settings.logo;
    }
    return data;
  }

  function splitData(data) {
    var full = clone(data) || {};
    return {
      main: stripMainData(full),
      companyDB: Array.isArray(full.companyDB) ? clone(full.companyDB) : [],
      attachments: extractAttachments(full)
    };
  }

  function mergeData(base, local, remote, remoteExported, localExported) {
    var remoteNewer = Date.parse(remoteExported || 0) >= Date.parse(localExported || 0);
    var B = base || {}, L = local || {}, R = remote || {};
    var out = clone(L) || {};
    ARRAY_KEYS.forEach(function (k) {
      out[k] = mergeList(B[k], L[k], R[k], remoteNewer);
    });
    var bk = (B.kanban && typeof B.kanban === 'object') ? B.kanban : {};
    var lk = (L.kanban && typeof L.kanban === 'object') ? L.kanban : {};
    var rk = (R.kanban && typeof R.kanban === 'object') ? R.kanban : {};
    out.kanban = {
      cols: mergeList(bk.cols, lk.cols, rk.cols, remoteNewer),
      cards: mergeList(bk.cards, lk.cards, rk.cards, remoteNewer)
    };
    out.stepFocus = mergeObjectMap(B.stepFocus, L.stepFocus, R.stepFocus, remoteNewer);
    out.settings = mergeSettings(B.settings, L.settings, R.settings, remoteNewer);
    return out;
  }

  function envelope(data, rev, writer) {
    return {
      exported: new Date().toISOString(),
      app: 'SOLARWATT CRM',
      auto: true,
      rev: Number(rev) || 1,
      writer: writer || 'crm',
      split: {
        companyDB: COMPANY_FILE,
        attachments: ATTACH_FILE
      },
      data: data
    };
  }

  function companyEnvelope(list, rev, writer) {
    return {
      exported: new Date().toISOString(),
      app: 'SOLARWATT CRM',
      auto: true,
      kind: 'companyDB',
      rev: Number(rev) || 1,
      writer: writer || 'crm',
      data: { companyDB: list || [] }
    };
  }

  function attachEnvelope(att, rev, writer) {
    return {
      exported: new Date().toISOString(),
      app: 'SOLARWATT CRM',
      auto: true,
      kind: 'attachments',
      rev: Number(rev) || 1,
      writer: writer || 'crm',
      data: {
        logo: (att && att.logo) || '',
        blobs: (att && att.blobs) || []
      }
    };
  }

  function setStatus(next, detail) {
    status = next;
    statusDetail = detail || '';
    paint();
  }

  function statusLabel() {
    if (status === 'synced') return 'Synced';
    if (status === 'syncing') return 'Syncing';
    if (status === 'offline') return 'Offline';
    if (status === 'error') return 'Sync error';
    if (status === 'noid') return 'Set Client ID';
    return 'Sign in';
  }

  function paint() {
    var chip = $('syncChip');
    if (chip) {
      chip.textContent = statusLabel();
      chip.dataset.state = status;
      chip.title = statusDetail || ('Google Drive · ' + FOLDER_NAME + ' / ' + FILE_NAME);
    }
    var line = $('driveStatusLine');
    if (line) line.textContent = statusDetail || statusLabel();
    var fileLine = $('driveFileLine');
    if (fileLine) {
      var m = meta();
      fileLine.textContent = m.fileId
        ? (FOLDER_NAME + ' / ' + FILE_NAME + ' · id ' + m.fileId)
        : (FOLDER_NAME + ' / ' + FILE_NAME);
    }
  }

  function isOnline() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  function isIosStandalone() {
    var ua = navigator.userAgent || '';
    var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = navigator.standalone === true ||
      (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches);
    return !!(ios && standalone);
  }

  function redirectUri() {
    return location.origin + location.pathname;
  }

  function consumeOAuthRedirect() {
    var raw = String(location.hash || '').replace(/^#/, '');
    if (raw.indexOf('access_token=') === -1) return false;
    var p = new URLSearchParams(raw);
    var access = p.get('access_token');
    var exp = p.get('expires_in');
    var state = p.get('state') || '#/dashboard';
    if (access) writeToken(access, exp);
    var next = state.charAt(0) === '#' ? state : ('#' + state);
    try { history.replaceState(null, '', location.pathname + location.search + next); }
    catch (e) { location.hash = next; }
    return !!access;
  }

  function startRedirectAuth() {
    var id = clientId();
    if (!id) { setStatus('noid', 'Paste the Google OAuth Client ID in Settings first.'); return; }
    var state = location.hash || '#/dashboard';
    try { sessionStorage.setItem('solarwatt.drive.oauthState', state); } catch (e) {}
    var url = 'https://accounts.google.com/o/oauth2/v2/auth'
      + '?client_id=' + encodeURIComponent(id)
      + '&redirect_uri=' + encodeURIComponent(redirectUri())
      + '&response_type=token'
      + '&scope=' + encodeURIComponent(SCOPE)
      + '&include_granted_scopes=true'
      + '&prompt=select_account'
      + '&state=' + encodeURIComponent(state);
    location.assign(url);
  }

  function loadGis() {
    return new Promise(function (resolve) {
      if (root.google && google.accounts && google.accounts.oauth2) {
        gisReady = true;
        return resolve(true);
      }
      var existing = document.querySelector('script[data-gis]');
      if (existing) {
        existing.addEventListener('load', function () { gisReady = true; resolve(true); });
        existing.addEventListener('error', function () { resolve(false); });
        return;
      }
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.dataset.gis = '1';
      s.onload = function () { gisReady = true; resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
  }

  function ensureTokenClient() {
    var id = clientId();
    if (!id || !(root.google && google.accounts && google.accounts.oauth2)) return null;
    if (tokenClient && tokenClient._cid === id) return tokenClient;
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: SCOPE,
      callback: function (resp) {
        if (resp && resp.access_token) {
          writeToken(resp.access_token, resp.expires_in);
          lastError = '';
          syncNow({ reason: 'signin' });
        } else {
          lastError = (resp && (resp.error_description || resp.error)) || 'Google did not return a token';
          setStatus('signin', lastError);
        }
      },
      error_callback: function (err) {
        var type = err && err.type;
        if (type === 'popup_failed_to_open' || type === 'popup_closed') {
          if (type === 'popup_failed_to_open') startRedirectAuth();
          else setStatus('signin', 'Sign-in was cancelled.');
          return;
        }
        lastError = (err && (err.message || err.type)) || 'Google sign-in failed';
        setStatus('signin', lastError);
      }
    });
    tokenClient._cid = id;
    return tokenClient;
  }

  /* Must run in the same tick as the tap — no await before requestAccessToken. */
  function signIn() {
    if (!clientId()) {
      setStatus('noid', 'Paste the Google OAuth Client ID in Settings first.');
      if (host && host.toast) host.toast('Add the Google Client ID in Settings first');
      if (host && host.goSettings) host.goSettings();
      return;
    }
    if (isIosStandalone()) {
      startRedirectAuth();
      return;
    }
    var client = ensureTokenClient();
    if (!client) {
      loadGis().then(function (ok) {
        if (!ok) { startRedirectAuth(); return; }
        setStatus('signin', 'Tap Sign in with Google again.');
        if (host && host.toast) host.toast('Google is ready — tap Sign in again');
      });
      return;
    }
    setStatus('syncing', 'Waiting for Google…');
    client.requestAccessToken({ prompt: signedInFlag() ? '' : 'select_account' });
  }

  function signOut() {
    var t = readToken();
    clearToken();
    try { localStorage.removeItem(SIGNED_KEY); } catch (e) {}
    dirty = false;
    if (t && root.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(t.access_token, function () {}); } catch (e) {}
    }
    setStatus(clientId() ? 'signin' : 'noid', 'Signed out. Local data stays in this browser.');
  }

  function authHeader() {
    var t = readToken();
    if (!t) return null;
    return { Authorization: 'Bearer ' + t.access_token };
  }

  function driveFetch(url, opts) {
    var headers = Object.assign({}, authHeader() || {}, (opts && opts.headers) || {});
    return fetch(url, Object.assign({}, opts || {}, { headers: headers })).then(function (res) {
      if (res.status === 401) {
        clearToken();
        setStatus('signin', 'Google sign-in expired. Tap Sign in.');
        var err = new Error('unauthorized');
        err.code = 401;
        throw err;
      }
      return res;
    });
  }

  function q(s) { return encodeURIComponent(s); }

  function findFolder() {
    var m = meta();
    if (m.folderId) {
      return driveFetch('https://www.googleapis.com/drive/v3/files/' + q(m.folderId) + '?fields=id,name,trashed')
        .then(function (res) {
          if (res.ok) return res.json();
          return null;
        })
        .then(function (f) {
          if (f && f.id && !f.trashed) return f;
          return searchFolder();
        });
    }
    return searchFolder();
  }

  function searchFolder() {
    var query = "mimeType = 'application/vnd.google-apps.folder' and name = '" + FOLDER_NAME.replace(/'/g, "\\'") + "' and trashed = false";
    return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q(query) + '&fields=files(id,name,modifiedTime)&pageSize=10&spaces=drive')
      .then(function (res) { return res.json(); })
      .then(function (body) {
        var files = (body && body.files) || [];
        return files[0] || null;
      });
  }

  function createFolder() {
    return driveFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' })
    }).then(function (res) {
      if (!res.ok) throw new Error('Could not create the Drive folder');
      return res.json();
    });
  }

  function ensureFolder() {
    return findFolder().then(function (f) {
      if (f && f.id) {
        setMeta({ folderId: f.id });
        return f;
      }
      return createFolder().then(function (made) {
        setMeta({ folderId: made.id });
        return made;
      });
    });
  }

  function fileFields() {
    return 'id,name,modifiedTime,version,md5Checksum,trashed,parents,headRevisionId';
  }

  function getFileMeta(id) {
    return driveFetch('https://www.googleapis.com/drive/v3/files/' + q(id) + '?fields=' + fileFields())
      .then(function (res) {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error('Could not read Drive file metadata');
        return res.json();
      });
  }

  function searchFile(folderId, name) {
    var query = "name = '" + String(name || FILE_NAME).replace(/'/g, "\\'") + "' and trashed = false";
    if (folderId) query += " and '" + folderId + "' in parents";
    return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q(query) + '&fields=files(' + fileFields() + ')&pageSize=10&spaces=drive&orderBy=modifiedTime desc')
      .then(function (res) { return res.json(); })
      .then(function (body) {
        var files = (body && body.files) || [];
        return files[0] || null;
      });
  }

  function locateNamedFile(storedId, name) {
    var start = storedId ? getFileMeta(storedId) : Promise.resolve(null);
    return start.then(function (f) {
      if (f && f.id && !f.trashed) return f;
      return ensureFolder().then(function (folder) {
        return searchFile(folder.id, name).then(function (hit) {
          if (hit) return hit;
          return searchFile(null, name);
        });
      });
    });
  }

  function locateFile() {
    return locateNamedFile(meta().fileId, FILE_NAME);
  }

  function downloadJson(id) {
    return driveFetch('https://www.googleapis.com/drive/v3/files/' + q(id) + '?alt=media')
      .then(function (res) {
        if (!res.ok) throw new Error('Could not download the Drive file');
        return res.text();
      })
      .then(function (text) {
        return { payload: JSON.parse(text), text: text };
      });
  }

  function downloadFile(id) {
    return downloadJson(id).then(function (got) {
      var data = dataOf(got.payload);
      if (!data) throw new Error('Drive file is not a SOLARWATT CRM backup');
      return { payload: got.payload, data: data, text: got.text };
    });
  }

  function stringifyPayload(obj, compactOnly) {
    if (compactOnly) return JSON.stringify(obj);
    var pretty = JSON.stringify(obj, null, 2);
    if (pretty.length <= 950000) return pretty;
    return JSON.stringify(obj);
  }

  function createFile(folderId, body, name) {
    var boundary = 'solarwatt_' + Date.now();
    var metaJson = JSON.stringify({
      name: name || FILE_NAME,
      mimeType: 'application/json',
      parents: folderId ? [folderId] : undefined
    });
    var payload =
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metaJson +
      '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + body +
      '\r\n--' + boundary + '--';
    return driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=' + fileFields(), {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: payload
    }).then(function (res) {
      if (!res.ok) throw new Error('Could not create the Drive file');
      return res.json();
    });
  }

  function updateFile(id, body, etag) {
    var headers = { 'Content-Type': 'application/json; charset=UTF-8' };
    if (etag) headers['If-Match'] = etag;
    return driveFetch('https://www.googleapis.com/upload/drive/v3/files/' + q(id) + '?uploadType=media&fields=' + fileFields(), {
      method: 'PATCH',
      headers: headers,
      body: body
    }).then(function (res) {
      if (res.status === 412) {
        var err = new Error('conflict');
        err.code = 412;
        throw err;
      }
      if (!res.ok) throw new Error('Could not write the Drive file');
      return res.json();
    });
  }

  function rememberRemote(file, data, payload, extras) {
    extras = extras || {};
    setMeta({
      fileId: file.id,
      folderId: (file.parents && file.parents[0]) || meta().folderId || '',
      version: String(file.version || ''),
      modifiedTime: file.modifiedTime || '',
      md5: file.md5Checksum || '',
      rev: payload && payload.rev ? Number(payload.rev) : (meta().rev || 0),
      exported: payload && payload.exported ? payload.exported : '',
      companyFileId: extras.companyFile && extras.companyFile.id || meta().companyFileId || '',
      companyVersion: extras.companyFile ? String(extras.companyFile.version || '') : (meta().companyVersion || ''),
      companyMd5: extras.companyFile ? (extras.companyFile.md5Checksum || '') : (meta().companyMd5 || ''),
      companyRev: extras.companyPayload && extras.companyPayload.rev ? Number(extras.companyPayload.rev) : (meta().companyRev || 0),
      attachFileId: extras.attachFile && extras.attachFile.id || meta().attachFileId || '',
      attachVersion: extras.attachFile ? String(extras.attachFile.version || '') : (meta().attachVersion || ''),
      attachMd5: extras.attachFile ? (extras.attachFile.md5Checksum || '') : (meta().attachMd5 || ''),
      attachRev: extras.attachPayload && extras.attachPayload.rev ? Number(extras.attachPayload.rev) : (meta().attachRev || 0),
      lastSyncAt: Date.now()
    });
    dirty = false;
    return idbPut('base', data);
  }

  function fileUnchanged(file, versionKey, md5Key, idKey) {
    if (!file || !file.id) return false;
    var m = meta();
    return String(file.version || '') === String(m[versionKey] || '')
      && String(file.md5Checksum || '') === String(m[md5Key] || '')
      && m[idKey] === file.id;
  }

  function localData() {
    return host && host.getData ? host.getData() : null;
  }

  function applyRemote(data) {
    if (!host || !host.applyData) return;
    applying = true;
    try { host.applyData(data); }
    finally { applying = false; }
  }

  function localIsSample() {
    var d = localData();
    return !!(d && d.settings && d.settings.sample);
  }

  function writeNamedFile(file, name, body) {
    if (file && file.id) {
      return getFileMeta(file.id).then(function (fresh) {
        if (fresh && file.version && String(fresh.version) !== String(file.version)) {
          var err = new Error('conflict');
          err.code = 412;
          throw err;
        }
        return updateFile(file.id, body);
      });
    }
    return ensureFolder().then(function (folder) { return createFile(folder.id, body, name); });
  }

  function pushSplit(files, data, writer) {
    files = files || {};
    var parts = splitData(data);
    var mainRev = (Number(meta().rev) || 0) + 1;
    if (files.main && files.main._payloadRev) mainRev = Math.max(mainRev, Number(files.main._payloadRev) + 1);
    var companyRev = (Number(meta().companyRev) || 0) + 1;
    if (files.company && files.company._payloadRev) companyRev = Math.max(companyRev, Number(files.company._payloadRev) + 1);
    var attachRev = (Number(meta().attachRev) || 0) + 1;
    if (files.attach && files.attach._payloadRev) attachRev = Math.max(attachRev, Number(files.attach._payloadRev) + 1);

    var mainPayload = envelope(parts.main, mainRev, writer || 'crm');
    var companyPayload = companyEnvelope(parts.companyDB, companyRev, writer || 'crm');
    var attachPayload = attachEnvelope(parts.attachments, attachRev, writer || 'crm');

    /* Sidecars first: if the main rewrite fails, companyDB and blobs are already safe. */
    return writeNamedFile(files.company, COMPANY_FILE, stringifyPayload(companyPayload, true)).then(function (companySaved) {
      return writeNamedFile(files.attach, ATTACH_FILE, stringifyPayload(attachPayload, true)).then(function (attachSaved) {
        return writeNamedFile(files.main, FILE_NAME, stringifyPayload(mainPayload)).then(function (mainSaved) {
          return rememberRemote(mainSaved, data, mainPayload, {
            companyFile: companySaved,
            companyPayload: companyPayload,
            attachFile: attachSaved,
            attachPayload: attachPayload
          }).then(function () { return mainSaved; });
        });
      });
    });
  }

  function pushData(file, data, writer) {
    return pushSplit({ main: file }, data, writer);
  }

  function syncCycle(opts) {
    opts = opts || {};
    if (!host) return Promise.resolve();
    if (!clientId()) { setStatus('noid', 'Paste the Google OAuth Client ID in Settings.'); return Promise.resolve(); }
    if (!readToken()) {
      setStatus(signedInFlag() ? 'signin' : (clientId() ? 'signin' : 'noid'),
        signedInFlag() ? 'Sign in again to resume Drive sync.' : 'Sign in with Google to sync.');
      return Promise.resolve();
    }
    if (!isOnline()) { setStatus('offline', 'No network. Changes stay in this browser until you are back online.'); return Promise.resolve(); }
    if (busy) return Promise.resolve();
    busy = true;
    setStatus('syncing', 'Checking Google Drive…');

    return locateFile().then(function (file) {
      var local = clone(localData());
      if (!file) {
        if (localIsSample() && !opts.forceCreate) {
          setStatus('synced', 'No Drive file yet. Sign in on the PC that already has your real data first, or tap Sync now to upload this browser.');
          if (opts.allowCreateSample) {
            return pushSplit({}, local, 'crm').then(function () {
              setStatus('synced', 'Created ' + FOLDER_NAME + ' Drive files');
            });
          }
          return null;
        }
        return pushSplit({}, local, 'crm').then(function () {
          setStatus('synced', 'Uploaded this browser to ' + FOLDER_NAME);
        });
      }

      return Promise.all([
        locateNamedFile(meta().companyFileId, COMPANY_FILE),
        locateNamedFile(meta().attachFileId, ATTACH_FILE)
      ]).then(function (sides) {
        var companyFile = sides[0];
        var attachFile = sides[1];
        var files = { main: file, company: companyFile, attach: attachFile };
        var remoteUnchanged = fileUnchanged(file, 'version', 'md5', 'fileId')
          && fileUnchanged(companyFile, 'companyVersion', 'companyMd5', 'companyFileId')
          && fileUnchanged(attachFile, 'attachVersion', 'attachMd5', 'attachFileId');

        if (remoteUnchanged && !dirty && !opts.forcePull) {
          setStatus('synced', 'Up to date with Drive · ' + (meta().modifiedTime || ''));
          return null;
        }

        return downloadFile(file.id).then(function (got) {
          file._payloadRev = got.payload && got.payload.rev;
          var companyDl = companyFile ? downloadJson(companyFile.id) : Promise.resolve(null);
          var attachDl = attachFile ? downloadJson(attachFile.id) : Promise.resolve(null);
          return Promise.all([companyDl, attachDl]).then(function (gotSides) {
            if (companyFile && gotSides[0] && gotSides[0].payload) companyFile._payloadRev = gotSides[0].payload.rev;
            if (attachFile && gotSides[1] && gotSides[1].payload) attachFile._payloadRev = gotSides[1].payload.rev;
            var remote = assembleRemote(
              got.payload,
              gotSides[0] && gotSides[0].payload,
              gotSides[1] && gotSides[1].payload,
              local
            );
            if (!remote) throw new Error('Drive file is not a SOLARWATT CRM backup');
            var needsMigrate = !companyFile || !attachFile || mainNeedsSplit(got.payload);

            if (localIsSample() && !(remote.settings && remote.settings.sample)) {
              applyRemote(remote);
              return pushSplit(files, remote, 'crm').then(function () {
                setStatus('synced', 'Loaded your CRM from Google Drive');
              });
            }

            return idbGet('base').then(function (base) {
              var localNow = clone(localData());
              var localChanged = dirty || !base || !same(localNow, base);
              var remoteChanged = !base || !same(remote, base) || !remoteUnchanged || needsMigrate;

              if (!localChanged && remoteChanged) {
                applyRemote(remote);
                if (needsMigrate || localChanged) {
                  return pushSplit(files, remote, 'crm').then(function () {
                    setStatus('synced', needsMigrate ? 'Split Drive storage and updated this browser' : 'Updated from Google Drive');
                  });
                }
                return rememberRemote(file, remote, got.payload, {
                  companyFile: companyFile,
                  companyPayload: gotSides[0] && gotSides[0].payload,
                  attachFile: attachFile,
                  attachPayload: gotSides[1] && gotSides[1].payload
                }).then(function () {
                  setStatus('synced', 'Updated from Google Drive');
                });
              }

              if (localChanged && !remoteChanged) {
                return pushSplit(files, localNow, 'crm').then(function () {
                  setStatus('synced', 'Saved to Google Drive');
                });
              }

              if (localChanged && remoteChanged) {
                var merged = mergeData(base, localNow, remote, got.payload && got.payload.exported, meta().exported);
                applyRemote(merged);
                return pushSplit(files, merged, 'crm').then(function () {
                  setStatus('synced', 'Merged Drive changes with this browser');
                  if (host.toast) host.toast('Merged Google Drive changes');
                });
              }

              if (needsMigrate) {
                return pushSplit(files, remote, 'crm').then(function () {
                  setStatus('synced', 'Split Drive storage into smaller files');
                });
              }

              return rememberRemote(file, remote, got.payload, {
                companyFile: companyFile,
                companyPayload: gotSides[0] && gotSides[0].payload,
                attachFile: attachFile,
                attachPayload: gotSides[1] && gotSides[1].payload
              }).then(function () {
                setStatus('synced', 'Up to date with Drive');
              });
            });
          });
        });
      });
    }).catch(function (err) {
      if (err && err.code === 401) return;
      if (err && err.code === 412 && !opts.retried) {
        busy = false;
        return syncCycle({ reason: 'conflict', retried: true, forcePull: true });
      }
      if (!isOnline()) {
        setStatus('offline', 'No network. Changes stay in this browser.');
        return;
      }
      lastError = (err && err.message) || 'Sync failed';
      setStatus('error', lastError);
    }).then(function () {
      busy = false;
      paint();
      if (host && host.route && host.route() === 'data' && host.render) host.render();
    });
  }

  function syncNow(opts) {
    opts = opts || {};
    if (opts.reason === 'manual' && localIsSample() && readToken()) opts.allowCreateSample = true;
    return syncCycle(opts);
  }

  function schedulePush() {
    if (applying) return;
    dirty = true;
    if (!readToken()) {
      if (clientId()) setStatus(isOnline() ? 'signin' : 'offline', 'Local change saved. Sign in to push it to Drive.');
      return;
    }
    if (!isOnline()) {
      setStatus('offline', 'Saved locally. Will sync when you are back online.');
      return;
    }
    setStatus('syncing', 'Saving to Google Drive…');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { syncCycle({ reason: 'push' }); }, PUSH_MS);
  }

  function onLocalSave() {
    if (applying) return;
    schedulePush();
  }

  function trySilentToken() {
    if (!clientId() || !signedInFlag() || readToken()) return Promise.resolve(!!readToken());
    return loadGis().then(function (ok) {
      if (!ok) return false;
      var client = ensureTokenClient();
      if (!client) return false;
      return new Promise(function (resolve) {
        var done = false;
        var prev = client.callback;
        client.callback = function (resp) {
          if (done) return;
          done = true;
          client.callback = prev;
          if (resp && resp.access_token) {
            writeToken(resp.access_token, resp.expires_in);
            resolve(true);
          } else resolve(false);
        };
        try { client.requestAccessToken({ prompt: '' }); }
        catch (e) { resolve(false); }
        setTimeout(function () { if (!done) { done = true; resolve(!!readToken()); } }, 4000);
      });
    });
  }

  function start(h) {
    host = h || {};
    consumeOAuthRedirect();
    if (!clientId()) setStatus('noid', 'Paste the Google OAuth Client ID in Settings.');
    else if (!readToken()) setStatus('signin', signedInFlag() ? 'Sign in again to resume Drive sync.' : 'Sign in with Google to sync this CRM.');
    else setStatus('syncing', 'Connecting to Google Drive…');

    loadGis().then(function () { ensureTokenClient(); paint(); });

    var boot = readToken() ? Promise.resolve(true) : trySilentToken();
    boot.then(function (ok) {
      if (ok || readToken()) return syncCycle({ reason: 'load' });
      if (clientId()) setStatus('signin', signedInFlag() ? 'Sign in again to resume Drive sync.' : 'Sign in with Google to sync this CRM.');
    });

    clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (document.hidden) return;
      if (!readToken() || !isOnline()) return;
      syncCycle({ reason: 'poll' });
    }, POLL_MS);

    root.addEventListener('online', function () { if (readToken()) syncCycle({ reason: 'online' }); else if (!isOnline()) setStatus('offline'); });
    root.addEventListener('offline', function () { setStatus('offline', 'No network. Local cache is still available.'); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && readToken()) syncCycle({ reason: 'focus' });
    });
    root.addEventListener('focus', function () {
      if (readToken()) syncCycle({ reason: 'focus' });
    });
    paint();
  }

  function panelHTML() {
    var id = clientId();
    var m = meta();
    var signed = !!readToken();
    return '' +
      '<div class="card" id="driveSyncCard"><div class="card-h"><h2>Google Drive sync</h2><span class="hint" id="driveStatusLine">' +
      (statusDetail || statusLabel()) + '</span></div><div class="card-b">' +
      '<p style="margin:0 0 11px;font-size:12.5px;color:var(--ink2)">Google Drive holds the shared copy for your phone and your assistant. The main file keeps the same ID. The prospect directory and embedded files live beside it so each file stays small. This browser keeps a local cache, and Export still writes one complete backup.</p>' +
      '<div class="bk-s" id="driveFileLine" style="margin-bottom:10px">' +
      (m.fileId ? (FOLDER_NAME + ' / ' + FILE_NAME + ' · id ' + m.fileId) : (FOLDER_NAME + ' / ' + FILE_NAME + ', ' + COMPANY_FILE + ', ' + ATTACH_FILE)) +
      '</div>' +
      '<div class="field" style="margin:0 0 12px"><label for="driveClientId">Google OAuth Client ID</label>' +
      '<input class="inp" id="driveClientId" data-role="driveClientId" value="' + String(id).replace(/"/g, '&quot;') + '" placeholder="123.apps.googleusercontent.com" autocomplete="off" spellcheck="false">' +
      '<div style="font-size:11px;color:var(--ink3);margin-top:3px">Stored only in this browser, unless you paste it into drive-config.js. It is not a secret.</div></div>' +
      '<div class="pg-actions">' +
      (signed
        ? '<button type="button" class="btn btn-p" data-act="driveSyncNow">Sync now</button><button type="button" class="btn" data-act="driveSignOut">Sign out of Google</button>'
        : '<button type="button" class="btn btn-p" data-act="driveSignIn">Sign in with Google</button>') +
      (signed ? '' : '<button type="button" class="btn" data-act="driveSyncNow">Sync now</button>') +
      '</div>' +
      '<p style="margin:10px 0 0;font-size:11.5px;color:var(--ink3);line-height:1.5">On first sign-in the app creates the folder and file if they are missing. After that it pulls on open, on focus, and every minute, and pushes a couple of seconds after each change. If Drive changed while you were editing, records are merged by id.</p>' +
      '</div></div>';
  }

  var api = {
    FOLDER_NAME: FOLDER_NAME,
    FILE_NAME: FILE_NAME,
    COMPANY_FILE: COMPANY_FILE,
    ATTACH_FILE: ATTACH_FILE,
    SCOPE: SCOPE,
    start: start,
    signIn: signIn,
    signOut: signOut,
    syncNow: syncNow,
    onLocalSave: onLocalSave,
    saveClientId: saveClientId,
    clientId: clientId,
    panelHTML: panelHTML,
    paint: paint,
    isSignedIn: function () { return !!readToken(); },
    mergeData: mergeData,
    mergeList: mergeList,
    dataOf: dataOf,
    splitData: splitData,
    assembleRemote: assembleRemote,
    stripMainData: stripMainData,
    extractAttachments: extractAttachments,
    mainNeedsSplit: mainNeedsSplit,
    applying: function () { return applying; },
    consumeOAuthRedirect: consumeOAuthRedirect
  };

  root.SolarwattDrive = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    try { consumeOAuthRedirect(); } catch (e) {}
  }
})(typeof window !== 'undefined' ? window : global);
