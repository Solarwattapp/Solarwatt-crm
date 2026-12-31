/* SOLARWATT CRM — Google Drive sync
   Source of truth: My Drive / Solarwatt CRM / solarwatt-crm-data.json
   Same JSON envelope as Export backup. Local storage stays the offline cache. */
(function (root) {
  'use strict';

  var FOLDER_NAME = 'Solarwatt CRM';
  var FILE_NAME = 'solarwatt-crm-data.json';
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
    'companyDB', 'mailouts', 'products', 'stockMoves', 'stockOrders', 'tasks',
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
      data: data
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

  function searchFile(folderId) {
    var query = "name = '" + FILE_NAME.replace(/'/g, "\\'") + "' and trashed = false";
    if (folderId) query += " and '" + folderId + "' in parents";
    return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q(query) + '&fields=files(' + fileFields() + ')&pageSize=10&spaces=drive&orderBy=modifiedTime desc')
      .then(function (res) { return res.json(); })
      .then(function (body) {
        var files = (body && body.files) || [];
        return files[0] || null;
      });
  }

  function locateFile() {
    var m = meta();
    var start = m.fileId ? getFileMeta(m.fileId) : Promise.resolve(null);
    return start.then(function (f) {
      if (f && f.id && !f.trashed) return f;
      return ensureFolder().then(function (folder) {
        return searchFile(folder.id).then(function (hit) {
          if (hit) return hit;
          return searchFile(null);
        });
      });
    });
  }

  function downloadFile(id) {
    return driveFetch('https://www.googleapis.com/drive/v3/files/' + q(id) + '?alt=media')
      .then(function (res) {
        if (!res.ok) throw new Error('Could not download the Drive file');
        return res.text();
      })
      .then(function (text) {
        var parsed = JSON.parse(text);
        var data = dataOf(parsed);
        if (!data) throw new Error('Drive file is not a SOLARWATT CRM backup');
        return { payload: parsed, data: data, text: text };
      });
  }

  function stringifyPayload(obj) {
    var pretty = JSON.stringify(obj, null, 2);
    if (pretty.length <= 950000) return pretty;
    return JSON.stringify(obj);
  }

  function createFile(folderId, body) {
    var boundary = 'solarwatt_' + Date.now();
    var metaJson = JSON.stringify({
      name: FILE_NAME,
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

  function rememberRemote(file, data, payload) {
    setMeta({
      fileId: file.id,
      folderId: (file.parents && file.parents[0]) || meta().folderId || '',
      version: String(file.version || ''),
      modifiedTime: file.modifiedTime || '',
      md5: file.md5Checksum || '',
      rev: payload && payload.rev ? Number(payload.rev) : (meta().rev || 0),
      exported: payload && payload.exported ? payload.exported : '',
      lastSyncAt: Date.now()
    });
    dirty = false;
    return idbPut('base', data);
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

  function pushData(file, data, writer) {
    var nextRev = (Number(meta().rev) || 0) + 1;
    if (file && file._payloadRev) nextRev = Math.max(nextRev, Number(file._payloadRev) + 1);
    var payload = envelope(data, nextRev, writer || 'crm');
    var body = stringifyPayload(payload);
    var write;
    if (file && file.id) {
      write = getFileMeta(file.id).then(function (fresh) {
        if (fresh && file.version && String(fresh.version) !== String(file.version)) {
          var err = new Error('conflict');
          err.code = 412;
          throw err;
        }
        return updateFile(file.id, body);
      });
    } else {
      write = ensureFolder().then(function (folder) { return createFile(folder.id, body); });
    }
    return write.then(function (saved) {
      return rememberRemote(saved, data, payload).then(function () { return saved; });
    });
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
            return pushData(null, local, 'crm').then(function () {
              setStatus('synced', 'Created ' + FOLDER_NAME + ' / ' + FILE_NAME);
            });
          }
          return null;
        }
        return pushData(null, local, 'crm').then(function () {
          setStatus('synced', 'Uploaded this browser to ' + FOLDER_NAME + ' / ' + FILE_NAME);
        });
      }

      var remoteUnchanged = String(file.version || '') === String(meta().version || '')
        && String(file.md5Checksum || '') === String(meta().md5 || '')
        && meta().fileId === file.id;

      if (remoteUnchanged && !dirty && !opts.forcePull) {
        setStatus('synced', 'Up to date with Drive · ' + (meta().modifiedTime || ''));
        return null;
      }

      return downloadFile(file.id).then(function (got) {
        file._payloadRev = got.payload && got.payload.rev;
        var remote = got.data;

        if (localIsSample() && !remote.settings.sample) {
          applyRemote(remote);
          return rememberRemote(file, remote, got.payload).then(function () {
            setStatus('synced', 'Loaded your CRM from Google Drive');
          });
        }

        return idbGet('base').then(function (base) {
          var localNow = clone(localData());
          var localChanged = dirty || !base || !same(localNow, base);
          var remoteChanged = !base || !same(remote, base) || !remoteUnchanged;

          if (!localChanged && remoteChanged) {
            applyRemote(remote);
            return rememberRemote(file, remote, got.payload).then(function () {
              setStatus('synced', 'Updated from Google Drive');
            });
          }

          if (localChanged && !remoteChanged) {
            return pushData(file, localNow, 'crm').then(function () {
              setStatus('synced', 'Saved to Google Drive');
            });
          }

          if (localChanged && remoteChanged) {
            var merged = mergeData(base, localNow, remote, got.payload && got.payload.exported, meta().exported);
            applyRemote(merged);
            return pushData(file, merged, 'crm').then(function () {
              setStatus('synced', 'Merged Drive changes with this browser');
              if (host.toast) host.toast('Merged Google Drive changes');
            });
          }

          return rememberRemote(file, remote, got.payload).then(function () {
            setStatus('synced', 'Up to date with Drive');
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
      '<p style="margin:0 0 11px;font-size:12.5px;color:var(--ink2)">One JSON file in Google Drive is the copy your phone and your assistant share. This browser keeps a local cache so the CRM still opens offline. Export and folder backups stay as they are.</p>' +
      '<div class="bk-s" id="driveFileLine" style="margin-bottom:10px">' +
      (m.fileId ? (FOLDER_NAME + ' / ' + FILE_NAME + ' · id ' + m.fileId) : (FOLDER_NAME + ' / ' + FILE_NAME)) +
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
    applying: function () { return applying; },
    consumeOAuthRedirect: consumeOAuthRedirect
  };

  root.SolarwattDrive = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    try { consumeOAuthRedirect(); } catch (e) {}
  }
})(typeof window !== 'undefined' ? window : global);
