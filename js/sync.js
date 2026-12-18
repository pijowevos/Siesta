(function (global) {
  'use strict';

  var TABLE_NAME = 'siesta_families';
  var PUSH_TABLE_NAME = 'siesta_push_subscriptions';
  var DEVICE_ID_KEY = 'siesta_device_id';
  var DEFAULT_CONFIG = {
    supabaseUrl: 'https://gvleupnanmlnngxdtfxp.supabase.co',
    supabaseKey: 'sb_publishable_vwfVjcaIfBjPHm59xq0e8Q_jeyB78gq'
  };
  var pushTimer = null;
  var pollTimer = null;
  var onSyncUpdateCallback = null;
  var statusInfo = {
    state: 'idle', // 'idle' | 'syncing' | 'ok' | 'error'
    message: ''
  };

  function utf8ToBase64Url(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUtf8(token) {
    var b64 = String(token || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function generateFamilyCode() {
    var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars (unambiguous, power of 2)
    var chars = '';
    var bytes = new Uint8Array(20);
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      global.crypto.getRandomValues(bytes);
    } else {
      for (var j = 0; j < bytes.length; j++) {
        bytes[j] = Math.floor(Math.random() * 256);
      }
    }
    for (var i = 0; i < 20; i++) {
      if (i > 0 && i % 4 === 0) chars += '-';
      chars += alphabet.charAt(bytes[i] & 31);
    }
    return chars;
  }

  function getSetupSQL() {
    return (
      'create table if not exists public.' + TABLE_NAME + ' (\n' +
      '  family_code text primary key check (char_length(family_code) between 6 and 40),\n' +
      '  payload jsonb not null check (octet_length(payload::text) <= 524288),\n' +
      '  updated_at timestamptz not null default now()\n' +
      ');\n' +
      'alter table public.' + TABLE_NAME + ' enable row level security;\n' +
      'grant select, insert, update, delete on public.' + TABLE_NAME + ' to anon, authenticated;\n' +
      'create policy "family_select_by_header" on public.' + TABLE_NAME + ' for select to anon, authenticated\n' +
      '  using (family_code = coalesce((nullif(current_setting(\'request.headers\', true), \'\')::jsonb ->> \'x-family-code\'), \'\'));\n' +
      'create policy "family_insert_by_header" on public.' + TABLE_NAME + ' for insert to anon, authenticated\n' +
      '  with check (family_code = coalesce((nullif(current_setting(\'request.headers\', true), \'\')::jsonb ->> \'x-family-code\'), \'\'));\n' +
      'create policy "family_update_by_header" on public.' + TABLE_NAME + ' for update to anon, authenticated\n' +
      '  using (family_code = coalesce((nullif(current_setting(\'request.headers\', true), \'\')::jsonb ->> \'x-family-code\'), \'\'))\n' +
      '  with check (family_code = coalesce((nullif(current_setting(\'request.headers\', true), \'\')::jsonb ->> \'x-family-code\'), \'\'));\n' +
      'create policy "family_delete_by_header" on public.' + TABLE_NAME + ' for delete to anon, authenticated\n' +
      '  using (family_code = coalesce((nullif(current_setting(\'request.headers\', true), \'\')::jsonb ->> \'x-family-code\'), \'\'));'
    );
  }

  function encodePairingConfig(cfg) {
    var clean = {
      u: String(cfg.supabaseUrl || '').trim().replace(/\/+$/, ''),
      k: String(cfg.supabaseKey || '').trim(),
      c: String(cfg.familyCode || '').trim().toUpperCase()
    };
    return utf8ToBase64Url(JSON.stringify(clean));
  }

  function decodePairingConfig(token) {
    var obj = JSON.parse(base64UrlToUtf8(token));
    if (!obj || !obj.u || !obj.k || !obj.c) {
      throw new Error('Enlace de emparejamiento inválido.');
    }
    return {
      supabaseUrl: String(obj.u).trim().replace(/\/+$/, ''),
      supabaseKey: String(obj.k).trim(),
      familyCode: String(obj.c).trim().toUpperCase()
    };
  }

  function encodeSnapshotLink(state) {
    var cutoff = Date.now() - 7 * 86400000;
    var recentEntries = [];
    var entries = state.entries || [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].startMs >= cutoff) {
        recentEntries.push(entries[i]);
      }
    }
    var payload = {
      v: 2,
      profile: state.profile,
      profileUpdatedAt: state.profileUpdatedAt || Date.now(),
      dayNapOverrides: state.dayNapOverrides || {},
      dayTags: state.dayTags || {},
      activeSession: state.activeSession || null,
      activeUpdatedAt: state.activeUpdatedAt || 0,
      deletedIds: state.deletedIds || {},
      entries: recentEntries
    };
    return utf8ToBase64Url(JSON.stringify(payload));
  }

  function decodeSnapshotLink(token) {
    var obj = JSON.parse(base64UrlToUtf8(token));
    if (!obj || !Array.isArray(obj.entries)) {
      throw new Error('Enlace compartido no válido.');
    }
    return obj;
  }

  /**
   * Conflict-free LWW + tombstone merge between localState and remoteState.
   */
  function mergeStates(localState, remoteState) {
    if (!remoteState || typeof remoteState !== 'object') return localState;

    var mergedDeleted = Object.assign({}, localState.deletedIds || {});
    var remDel = remoteState.deletedIds || {};
    var delKeys = Object.keys(remDel);
    for (var d = 0; d < delKeys.length; d++) {
      var dk = delKeys[d];
      var ts = Number(remDel[dk]) || 0;
      if (!mergedDeleted[dk] || ts > mergedDeleted[dk]) {
        mergedDeleted[dk] = ts;
      }
    }

    var byId = {};
    var allEntries = (localState.entries || []).concat(remoteState.entries || []);
    for (var i = 0; i < allEntries.length; i++) {
      var e = allEntries[i];
      if (!e || !e.id) continue;
      var eUpdated = Number(e.updatedAt) || Number(e.startMs) || 0;
      var delAt = mergedDeleted[e.id] || 0;
      if (delAt >= eUpdated) continue;

      var existing = byId[e.id];
      if (!existing || eUpdated > (Number(existing.updatedAt) || Number(existing.startMs) || 0)) {
        byId[e.id] = Object.assign({}, e, { updatedAt: eUpdated });
      }
    }

    var mergedEntries = Object.keys(byId).map(function (id) { return byId[id]; });
    mergedEntries.sort(function (a, b) { return a.startMs - b.startMs; });

    var locActTs = Number(localState.activeUpdatedAt) || 0;
    var remActTs = Number(remoteState.activeUpdatedAt) || 0;
    var useRemoteActive = remActTs > locActTs;
    var mergedActive = useRemoteActive ? (remoteState.activeSession || null) : (localState.activeSession || null);
    var mergedActiveTs = Math.max(locActTs, remActTs);

    var locProfTs = Number(localState.profileUpdatedAt) || 0;
    var remProfTs = Number(remoteState.profileUpdatedAt) || 0;
    var mergedProfile = Object.assign({}, localState.profile || {});
    var mergedProfileTs = locProfTs;
    if (remoteState.profile && (remProfTs > locProfTs || (!mergedProfile.birthDate && remoteState.profile.birthDate))) {
      mergedProfile = Object.assign({}, mergedProfile, remoteState.profile);
      mergedProfileTs = Math.max(locProfTs, remProfTs);
    }

    var mergedOverrides = Object.assign({}, localState.dayNapOverrides || {}, remoteState.dayNapOverrides || {});
    var mergedDayTags = Object.assign({}, localState.dayTags || {}, remoteState.dayTags || {});

    return {
      version: 2,
      profile: mergedProfile,
      profileUpdatedAt: mergedProfileTs,
      settings: localState.settings,
      sync: localState.sync,
      dayNapOverrides: mergedOverrides,
      dayTags: mergedDayTags,
      activeSession: mergedActive,
      activeUpdatedAt: mergedActiveTs,
      deletedIds: mergedDeleted,
      entries: mergedEntries
    };
  }

  function isConfigured(syncCfg) {
    return Boolean(syncCfg && syncCfg.enabled && syncCfg.supabaseUrl && syncCfg.supabaseKey && syncCfg.familyCode);
  }

  function buildHeaders(syncCfg) {
    var h = {
      'Content-Type': 'application/json',
      'apikey': syncCfg.supabaseKey,
      'x-family-code': syncCfg.familyCode
    };
    if (syncCfg.supabaseKey && syncCfg.supabaseKey.indexOf('sb_publishable_') !== 0) {
      h['Authorization'] = 'Bearer ' + syncCfg.supabaseKey;
    }
    return h;
  }

  function toSyncPayload(state) {
    return {
      version: 2,
      profile: state.profile,
      profileUpdatedAt: state.profileUpdatedAt || 0,
      dayNapOverrides: state.dayNapOverrides || {},
      dayTags: state.dayTags || {},
      activeSession: state.activeSession || null,
      activeUpdatedAt: state.activeUpdatedAt || 0,
      deletedIds: state.deletedIds || {},
      entries: state.entries || []
    };
  }

  function setStatus(st, msg) {
    statusInfo = { state: st, message: msg || '' };
    if (onSyncUpdateCallback) onSyncUpdateCallback(statusInfo);
  }

  function pullRemote(syncCfg) {
    var url = syncCfg.supabaseUrl + '/rest/v1/' + TABLE_NAME + '?family_code=eq.' + encodeURIComponent(syncCfg.familyCode) + '&select=payload';
    return fetch(url, {
      method: 'GET',
      headers: buildHeaders(syncCfg)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (rows) {
      if (!Array.isArray(rows) || rows.length === 0) return null;
      return rows[0].payload || null;
    });
  }

  function pushRemote(syncCfg, state) {
    var url = syncCfg.supabaseUrl + '/rest/v1/' + TABLE_NAME + '?on_conflict=family_code';
    var headers = buildHeaders(syncCfg);
    headers['Prefer'] = 'resolution=merge-duplicates,return=minimal';
    return fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        family_code: syncCfg.familyCode,
        payload: toSyncPayload(state),
        updated_at: new Date().toISOString()
      })
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return true;
    });
  }

  function syncNow() {
    var S = global.SiestaStore;
    if (!S) return Promise.resolve(null);
    var localState = S.load();
    var syncCfg = localState.sync;
    if (!isConfigured(syncCfg)) return Promise.resolve(null);

    setStatus('syncing', 'Sincronizando...');
    return pullRemote(syncCfg).then(function (remotePayload) {
      var latestLocal = S.load();
      var merged = remotePayload ? mergeStates(latestLocal, remotePayload) : latestLocal;
      if (!remotePayload && !(merged.profile && merged.profile.birthDate) && (!merged.entries || merged.entries.length === 0)) {
        setStatus('ok', 'Sin datos aún');
        return merged;
      }
      merged.sync = Object.assign({}, latestLocal.sync, { lastSyncMs: Date.now() });
      S.save(merged, { skipSync: true });
      return pushRemote(syncCfg, merged).then(function () {
        setStatus('ok', 'Sincronizado');
        return merged;
      });
    }).catch(function (err) {
      setStatus('error', 'Error: ' + (err && err.message ? err.message : 'red'));
      return null;
    });
  }

  function joinFamily(familyCode) {
    var S = global.SiestaStore;
    if (!S) return Promise.reject(new Error('Almacenamiento no disponible'));
    var code = String(familyCode || '').trim().toUpperCase();
    if (code.length < 6) {
      return Promise.reject(new Error('El código debe tener al menos 6 caracteres'));
    }
    var localState = S.load();
    var cfg = {
      enabled: true,
      supabaseUrl: (localState.sync && localState.sync.supabaseUrl) || DEFAULT_CONFIG.supabaseUrl,
      supabaseKey: (localState.sync && localState.sync.supabaseKey) || DEFAULT_CONFIG.supabaseKey,
      familyCode: code
    };

    setStatus('syncing', 'Conectando...');
    return pullRemote(cfg).then(function (remotePayload) {
      var hasProfile = Boolean(remotePayload && remotePayload.profile && remotePayload.profile.birthDate);
      var hasEntries = Boolean(remotePayload && Array.isArray(remotePayload.entries) && remotePayload.entries.length > 0);
      if (!remotePayload || (!hasProfile && !hasEntries)) {
        setStatus('idle', '');
        return { found: false, state: null };
      }
      var latestLocal = S.load();
      var merged = mergeStates(latestLocal, remotePayload);
      merged.sync = Object.assign({}, cfg, { lastSyncMs: Date.now() });
      S.save(merged, { skipSync: true });
      setStatus('ok', 'Sincronizado');
      return { found: true, state: merged };
    }).catch(function (err) {
      setStatus('error', 'Error: ' + (err && err.message ? err.message : 'red'));
      throw err;
    });
  }

  function schedulePush() {
    var S = global.SiestaStore;
    if (!S) return;
    var state = S.load();
    if (!isConfigured(state.sync)) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      syncNow();
    }, 800);
  }

  function startPolling(onUpdate) {
    onSyncUpdateCallback = onUpdate || null;
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (document.hidden) return;
      var S = global.SiestaStore;
      if (!S) return;
      var st = S.load();
      if (isConfigured(st.sync)) {
        syncNow();
      }
    }, 10000);
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function getStatus() {
    return statusInfo;
  }

  function getDeviceId() {
    try {
      var id = global.localStorage ? global.localStorage.getItem(DEVICE_ID_KEY) : '';
      if (id && id.length >= 4) return id;
      id = 'dev_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      if (global.localStorage) global.localStorage.setItem(DEVICE_ID_KEY, id);
      return id;
    } catch (e) {
      return 'dev_temp_' + Date.now().toString(36);
    }
  }

  function urlBase64ToUint8Array(base64String) {
    var str = String(base64String || '');
    var padding = '='.repeat((4 - (str.length % 4)) % 4);
    var base64 = (str + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; i++) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function isPushSupported() {
    if (global.SiestaNative) return false;
    var loc = global.location || {};
    var isSecure = loc.protocol === 'https:' || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
    if (!isSecure) return false;
    return Boolean(
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in global &&
      typeof global.Notification !== 'undefined'
    );
  }

  function getPushSubscription() {
    if (!isPushSupported()) return Promise.resolve(null);
    return navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg || !reg.pushManager) return null;
      return reg.pushManager.getSubscription();
    }).catch(function () {
      return null;
    });
  }

  function subscribePush() {
    var S = global.SiestaStore;
    if (!S) return Promise.reject(new Error('Almacenamiento no disponible'));
    var syncCfg = S.load().sync;
    if (!isConfigured(syncCfg)) {
      return Promise.reject(new Error('Conecta primero el código de familia'));
    }
    if (!isPushSupported()) {
      return Promise.reject(new Error('Push no compatible en este navegador'));
    }

    return global.Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') {
        throw new Error('Permiso de notificaciones denegado');
      }
      var headers = { 'apikey': syncCfg.supabaseKey };
      if (syncCfg.supabaseKey && syncCfg.supabaseKey.indexOf('sb_publishable_') !== 0) {
        headers['Authorization'] = 'Bearer ' + syncCfg.supabaseKey;
      }
      return fetch(syncCfg.supabaseUrl + '/functions/v1/siesta-push?action=vapid', {
        method: 'GET',
        headers: headers
      });
    }).then(function (res) {
      if (!res.ok) throw new Error('Error al obtener clave Push (HTTP ' + res.status + ')');
      return res.json();
    }).then(function (data) {
      if (!data || !data.publicKey) throw new Error('Clave Push inválida');
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing) return existing;
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(data.publicKey)
          });
        });
      });
    }).then(function (sub) {
      var subJson = sub.toJSON ? sub.toJSON() : JSON.parse(JSON.stringify(sub));
      var headers = buildHeaders(syncCfg);
      headers['Prefer'] = 'resolution=merge-duplicates,return=minimal';
      return fetch(syncCfg.supabaseUrl + '/rest/v1/' + PUSH_TABLE_NAME + '?on_conflict=family_code,endpoint', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          family_code: syncCfg.familyCode,
          device_id: getDeviceId(),
          endpoint: sub.endpoint,
          subscription: subJson,
          updated_at: new Date().toISOString()
        })
      }).then(function (res) {
        if (!res.ok) throw new Error('No se pudo guardar suscripción (HTTP ' + res.status + ')');
        return sub;
      });
    });
  }

  function unsubscribePush() {
    var S = global.SiestaStore;
    var syncCfg = S ? S.load().sync : null;
    return getPushSubscription().then(function (sub) {
      if (!sub) return false;
      var endpoint = sub.endpoint;
      var delPromise = Promise.resolve();
      if (isConfigured(syncCfg) && endpoint) {
        var delUrl = syncCfg.supabaseUrl + '/rest/v1/' + PUSH_TABLE_NAME +
          '?family_code=eq.' + encodeURIComponent(syncCfg.familyCode) +
          '&endpoint=eq.' + encodeURIComponent(endpoint);
        delPromise = fetch(delUrl, {
          method: 'DELETE',
          headers: buildHeaders(syncCfg)
        }).catch(function () {});
      }
      return delPromise.then(function () {
        return sub.unsubscribe();
      });
    });
  }

  function notifyPartnerPush(title, body) {
    var S = global.SiestaStore;
    if (!S) return Promise.resolve(false);
    var syncCfg = S.load().sync;
    if (!isConfigured(syncCfg)) return Promise.resolve(false);

    return fetch(syncCfg.supabaseUrl + '/functions/v1/siesta-push', {
      method: 'POST',
      headers: buildHeaders(syncCfg),
      body: JSON.stringify({
        action: 'notify',
        familyCode: syncCfg.familyCode,
        senderDeviceId: getDeviceId(),
        title: title,
        body: body
      })
    }).then(function (res) {
      return res.ok;
    }).catch(function () {
      return false;
    });
  }

  function deleteCloudData() {
    var S = global.SiestaStore;
    if (!S) return Promise.resolve({ ok: true, deletedRemote: false });
    var syncCfg = S.load().sync;
    if (!isConfigured(syncCfg)) return Promise.resolve({ ok: true, deletedRemote: false });

    var headers = buildHeaders(syncCfg);
    var pushDelUrl = syncCfg.supabaseUrl + '/rest/v1/' + PUSH_TABLE_NAME + '?family_code=eq.' + encodeURIComponent(syncCfg.familyCode);
    var famDelUrl = syncCfg.supabaseUrl + '/rest/v1/' + TABLE_NAME + '?family_code=eq.' + encodeURIComponent(syncCfg.familyCode);

    return unsubscribePush().catch(function () {}).then(function () {
      return fetch(pushDelUrl, { method: 'DELETE', headers: headers }).catch(function () {});
    }).then(function () {
      return fetch(famDelUrl, { method: 'DELETE', headers: headers });
    }).then(function (res) {
      if (!res.ok) throw new Error('No se pudo eliminar en la nube (HTTP ' + res.status + ')');
      return { ok: true, deletedRemote: true };
    });
  }

  function refreshPushRegistration() {
    var S = global.SiestaStore;
    if (!S || !isPushSupported()) return Promise.resolve(false);
    var syncCfg = S.load().sync;
    if (!isConfigured(syncCfg)) return Promise.resolve(false);
    return getPushSubscription().then(function (sub) {
      if (!sub) return false;
      var subJson = sub.toJSON ? sub.toJSON() : JSON.parse(JSON.stringify(sub));
      var headers = buildHeaders(syncCfg);
      headers['Prefer'] = 'resolution=merge-duplicates,return=minimal';
      return fetch(syncCfg.supabaseUrl + '/rest/v1/' + PUSH_TABLE_NAME + '?on_conflict=family_code,endpoint', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          family_code: syncCfg.familyCode,
          device_id: getDeviceId(),
          endpoint: sub.endpoint,
          subscription: subJson,
          updated_at: new Date().toISOString()
        })
      }).then(function (res) {
        return res.ok;
      }).catch(function () {
        return false;
      });
    });
  }

  global.SiestaSync = {
    TABLE_NAME: TABLE_NAME,
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    generateFamilyCode: generateFamilyCode,
    getSetupSQL: getSetupSQL,
    encodePairingConfig: encodePairingConfig,
    decodePairingConfig: decodePairingConfig,
    encodeSnapshotLink: encodeSnapshotLink,
    decodeSnapshotLink: decodeSnapshotLink,
    mergeStates: mergeStates,
    joinFamily: joinFamily,
    syncNow: syncNow,
    schedulePush: schedulePush,
    startPolling: startPolling,
    stopPolling: stopPolling,
    getStatus: getStatus,
    getDeviceId: getDeviceId,
    urlBase64ToUint8Array: urlBase64ToUint8Array,
    isPushSupported: isPushSupported,
    getPushSubscription: getPushSubscription,
    subscribePush: subscribePush,
    unsubscribePush: unsubscribePush,
    notifyPartnerPush: notifyPartnerPush,
    refreshPushRegistration: refreshPushRegistration,
    deleteCloudData: deleteCloudData
  };
})(window);
