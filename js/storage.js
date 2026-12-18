(function (global) {
  'use strict';

  var STORAGE_KEY = 'siesta_app_v1';
  var lastDeleted = null;
  var lastStopped = null;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function makeId() {
    return 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function defaultBaby(id) {
    return {
      id: id || 'b_main',
      profile: {
        name: '',
        birthDate: '',
        defaultWakeTime: '07:15',
        targetBedtime: '20:00',
        targetNaps: null,
        sleepNeedOffsetMin: 0
      },
      profileUpdatedAt: 0,
      dayNapOverrides: {},
      dayTags: {},
      activeSession: null,
      activeUpdatedAt: 0,
      deletedIds: {},
      entries: []
    };
  }

  function defaultState() {
    var first = defaultBaby('b_main');
    return {
      version: 2,
      activeBabyId: 'b_main',
      babies: { b_main: clone(first) },
      deletedBabyIds: {},
      profile: clone(first.profile),
      profileUpdatedAt: 0,
      settings: {
        theme: 'auto',
        lang: 'auto',
        tourDone: false,
        remindersEnabled: false,
        reminderLeadMin: 15,
        timelineView: 'scale',
        noiseAutoStop: true,
        noiseType: 'pink',
        noiseVolume: 0.45,
        noiseTimerMin: 0
      },
      sync: {
        enabled: false,
        supabaseUrl: 'https://gvleupnanmlnngxdtfxp.supabase.co',
        supabaseKey: 'sb_publishable_vwfVjcaIfBjPHm59xq0e8Q_jeyB78gq',
        familyCode: '',
        lastSyncMs: null
      },
      dayNapOverrides: {},
      dayTags: {},
      activeSession: null,
      activeUpdatedAt: 0,
      deletedIds: {},
      entries: []
    };
  }

  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var type = raw.type;
    if (type !== 'nap' && type !== 'wake' && type !== 'night') return null;
    var startMs = Number(raw.startMs);
    if (!isFinite(startMs)) return null;
    var endMs = raw.endMs !== null && raw.endMs !== undefined ? Number(raw.endMs) : null;
    if (type !== 'wake' && endMs !== null && (!isFinite(endMs) || endMs <= startMs)) {
      endMs = startMs + 60000;
    }
    return {
      id: raw.id ? String(raw.id) : makeId(),
      type: type,
      startMs: startMs,
      endMs: type === 'wake' ? null : endMs,
      place: raw.place ? String(raw.place) : '',
      quality: raw.quality ? String(raw.quality) : '',
      note: raw.note ? String(raw.note) : '',
      awakeMinutes: type === 'night' ? Math.max(0, Math.min(360, Math.round(Number(raw.awakeMinutes) || 0))) : 0,
      nightWakes: type === 'night' ? Math.max(0, Math.min(20, Math.round(Number(raw.nightWakes) || 0))) : 0,
      updatedAt: isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : startMs
    };
  }

  function sanitizeBabyRecord(raw, id) {
    var baby = defaultBaby(id);
    if (!raw || typeof raw !== 'object') return baby;

    if (raw.profile && typeof raw.profile === 'object') {
      baby.profile.name = typeof raw.profile.name === 'string' ? raw.profile.name.slice(0, 40) : '';
      baby.profile.birthDate = typeof raw.profile.birthDate === 'string' ? raw.profile.birthDate : '';
      baby.profile.defaultWakeTime = typeof raw.profile.defaultWakeTime === 'string' && /^\d{2}:\d{2}$/.test(raw.profile.defaultWakeTime)
        ? raw.profile.defaultWakeTime : '07:15';
      baby.profile.targetBedtime = typeof raw.profile.targetBedtime === 'string' && /^\d{2}:\d{2}$/.test(raw.profile.targetBedtime)
        ? raw.profile.targetBedtime : '20:00';
      baby.profile.targetNaps = (typeof raw.profile.targetNaps === 'number' && raw.profile.targetNaps >= 1 && raw.profile.targetNaps <= 5)
        ? Math.round(raw.profile.targetNaps) : null;
      if (typeof raw.profile.sleepNeedOffsetMin === 'number' && isFinite(raw.profile.sleepNeedOffsetMin)) {
        baby.profile.sleepNeedOffsetMin = Math.max(-20, Math.min(20, Math.round(raw.profile.sleepNeedOffsetMin)));
      }
    }
    if (isFinite(Number(raw.profileUpdatedAt))) {
      baby.profileUpdatedAt = Number(raw.profileUpdatedAt);
    }

    if (raw.dayNapOverrides && typeof raw.dayNapOverrides === 'object') {
      var keys = Object.keys(raw.dayNapOverrides);
      for (var k = 0; k < keys.length; k++) {
        var val = raw.dayNapOverrides[keys[k]];
        if (typeof val === 'number' && val >= 1 && val <= 5) {
          baby.dayNapOverrides[keys[k]] = Math.round(val);
        }
      }
    }

    if (raw.dayTags && typeof raw.dayTags === 'object') {
      var tKeys = Object.keys(raw.dayTags);
      for (var tk = 0; tk < tKeys.length; tk++) {
        var tVal = raw.dayTags[tKeys[tk]];
        if (tVal === 'sick' || tVal === 'teething' || tVal === 'travel' || tVal === 'daycare') {
          baby.dayTags[tKeys[tk]] = tVal;
        }
      }
    }

    if (raw.activeSession && typeof raw.activeSession === 'object') {
      var act = raw.activeSession;
      if ((act.type === 'nap' || act.type === 'night') && isFinite(Number(act.startMs))) {
        baby.activeSession = {
          id: act.id ? String(act.id) : makeId(),
          type: act.type,
          startMs: Number(act.startMs),
          place: act.place ? String(act.place) : '',
          quality: act.quality ? String(act.quality) : '',
          note: act.note ? String(act.note) : '',
          awakeMinutes: act.type === 'night' ? Math.max(0, Math.min(360, Math.round(Number(act.awakeMinutes) || 0))) : 0,
          nightWakes: act.type === 'night' ? Math.max(0, Math.min(20, Math.round(Number(act.nightWakes) || 0))) : 0
        };
      }
    }
    if (isFinite(Number(raw.activeUpdatedAt))) {
      baby.activeUpdatedAt = Number(raw.activeUpdatedAt);
    }

    if (raw.deletedIds && typeof raw.deletedIds === 'object') {
      var cutoff = Date.now() - 30 * 86400000;
      var dKeys = Object.keys(raw.deletedIds);
      for (var di = 0; di < dKeys.length; di++) {
        var ts = Number(raw.deletedIds[dKeys[di]]);
        if (isFinite(ts) && ts > cutoff) {
          baby.deletedIds[dKeys[di]] = ts;
        }
      }
    }

    if (Array.isArray(raw.entries)) {
      for (var i = 0; i < raw.entries.length; i++) {
        var clean = sanitizeEntry(raw.entries[i]);
        if (clean) baby.entries.push(clean);
      }
      baby.entries.sort(function (a, b) { return a.startMs - b.startMs; });
    }
    return baby;
  }

  function projectActiveBabyToRoot(base) {
    var active = (base.babies && base.babies[base.activeBabyId]) || defaultBaby('b_main');
    base.profile = clone(active.profile);
    base.profileUpdatedAt = active.profileUpdatedAt;
    base.dayNapOverrides = clone(active.dayNapOverrides);
    base.dayTags = clone(active.dayTags);
    base.activeSession = active.activeSession ? clone(active.activeSession) : null;
    base.activeUpdatedAt = active.activeUpdatedAt;
    base.deletedIds = clone(active.deletedIds);
    base.entries = clone(active.entries);
  }

  function sanitizeState(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== 'object') return base;

    if (raw.settings && typeof raw.settings === 'object') {
      if (raw.settings.theme === 'auto' || raw.settings.theme === 'dark' || raw.settings.theme === 'light' || raw.settings.theme === 'oled') {
        base.settings.theme = raw.settings.theme;
      }
      if (raw.settings.lang === 'auto' || raw.settings.lang === 'es' || raw.settings.lang === 'en') {
        base.settings.lang = raw.settings.lang;
      }
      base.settings.tourDone = Boolean(raw.settings.tourDone);
      base.settings.remindersEnabled = Boolean(raw.settings.remindersEnabled);
      var rl = Number(raw.settings.reminderLeadMin);
      if (rl === 5 || rl === 10 || rl === 15 || rl === 20) {
        base.settings.reminderLeadMin = rl;
      }
      if (raw.settings.timelineView === 'scale' || raw.settings.timelineView === 'list') {
        base.settings.timelineView = raw.settings.timelineView;
      }
      if (typeof raw.settings.noiseAutoStop === 'boolean') {
        base.settings.noiseAutoStop = raw.settings.noiseAutoStop;
      }
      if (raw.settings.noiseType === 'pink' || raw.settings.noiseType === 'brown' || raw.settings.noiseType === 'shush') {
        base.settings.noiseType = raw.settings.noiseType;
      }
      if (typeof raw.settings.noiseVolume === 'number' && isFinite(raw.settings.noiseVolume)) {
        base.settings.noiseVolume = Math.max(0.05, Math.min(1, raw.settings.noiseVolume));
      }
      var nt = Number(raw.settings.noiseTimerMin);
      if (nt === 0 || nt === 30 || nt === 60) {
        base.settings.noiseTimerMin = nt;
      }
    }

    if (raw.sync && typeof raw.sync === 'object') {
      base.sync.enabled = Boolean(raw.sync.enabled);
      var rUrl = typeof raw.sync.supabaseUrl === 'string' ? raw.sync.supabaseUrl.trim().replace(/\/+$/, '') : '';
      var rKey = typeof raw.sync.supabaseKey === 'string' ? raw.sync.supabaseKey.trim() : '';
      base.sync.supabaseUrl = rUrl || base.sync.supabaseUrl;
      base.sync.supabaseKey = rKey || base.sync.supabaseKey;
      base.sync.familyCode = typeof raw.sync.familyCode === 'string' ? raw.sync.familyCode.trim().toUpperCase().slice(0, 40) : '';
      base.sync.lastSyncMs = isFinite(Number(raw.sync.lastSyncMs)) && Number(raw.sync.lastSyncMs) > 0 ? Number(raw.sync.lastSyncMs) : null;
    }

    if (raw.deletedBabyIds && typeof raw.deletedBabyIds === 'object') {
      var cutoffB = Date.now() - 30 * 86400000;
      var dbKeys = Object.keys(raw.deletedBabyIds);
      for (var dbIdx = 0; dbIdx < dbKeys.length; dbIdx++) {
        var bTs = Number(raw.deletedBabyIds[dbKeys[dbIdx]]);
        if (isFinite(bTs) && bTs > cutoffB) {
          base.deletedBabyIds[dbKeys[dbIdx]] = bTs;
        }
      }
    }

    var babiesMap = {};
    var rawBabiesKeys = (raw.babies && typeof raw.babies === 'object') ? Object.keys(raw.babies) : [];
    if (rawBabiesKeys.length > 0) {
      for (var bi = 0; bi < rawBabiesKeys.length; bi++) {
        var bid = String(rawBabiesKeys[bi]);
        if (base.deletedBabyIds[bid]) continue;
        babiesMap[bid] = sanitizeBabyRecord(raw.babies[bid], bid);
      }
    }
    var validKeys = Object.keys(babiesMap);
    if (validKeys.length === 0) {
      var fallbackId = (typeof raw.activeBabyId === 'string' && raw.activeBabyId) ? raw.activeBabyId : 'b_main';
      babiesMap[fallbackId] = sanitizeBabyRecord(raw, fallbackId);
      validKeys = [fallbackId];
    }

    base.babies = babiesMap;
    base.activeBabyId = (typeof raw.activeBabyId === 'string' && babiesMap[raw.activeBabyId])
      ? raw.activeBabyId
      : validKeys[0];

    projectActiveBabyToRoot(base);
    return base;
  }

  function load() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return sanitizeState(JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }

  function save(state, opts) {
    if (state && typeof state === 'object' && (!opts || !opts.keepBabiesMap)) {
      var aid = state.activeBabyId || 'b_main';
      if (!state.babies || typeof state.babies !== 'object') state.babies = {};
      state.babies[aid] = sanitizeBabyRecord(state, aid);
    }
    var clean = sanitizeState(state);
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch (e) {
      // Ignore storage quota issues gracefully
    }
    if ((!opts || !opts.skipSync) && global.SiestaSync && typeof global.SiestaSync.schedulePush === 'function') {
      global.SiestaSync.schedulePush();
    }
    return clean;
  }

  function listBabies() {
    var st = load();
    var babies = st.babies || {};
    return Object.keys(babies).map(function (id) {
      var b = babies[id];
      return {
        id: id,
        name: (b.profile && b.profile.name) ? b.profile.name : 'Tu bebé',
        birthDate: (b.profile && b.profile.birthDate) || '',
        isActive: id === st.activeBabyId,
        hasActiveSession: Boolean(b.activeSession)
      };
    });
  }

  function switchBaby(babyId) {
    var st = load();
    if (!st.babies || !st.babies[babyId]) return st;
    st.activeBabyId = babyId;
    lastDeleted = null;
    lastStopped = null;
    return save(st, { skipSync: true, keepBabiesMap: true });
  }

  function addBaby(profileOpts) {
    var st = load();
    var newId = 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
    var b = defaultBaby(newId);
    if (profileOpts && typeof profileOpts === 'object') {
      b.profile = Object.assign({}, b.profile, profileOpts);
    }
    b.profileUpdatedAt = Date.now();
    if (!st.babies || typeof st.babies !== 'object') st.babies = {};
    st.babies[newId] = b;
    st.activeBabyId = newId;
    lastDeleted = null;
    lastStopped = null;
    return save(st, { keepBabiesMap: true });
  }

  function deleteBaby(babyId) {
    var st = load();
    var keys = Object.keys(st.babies || {});
    if (keys.length <= 1 || !st.babies[babyId]) {
      return { ok: false, state: st };
    }
    delete st.babies[babyId];
    if (!st.deletedBabyIds) st.deletedBabyIds = {};
    st.deletedBabyIds[babyId] = Date.now();
    var remaining = Object.keys(st.babies);
    st.activeBabyId = remaining[0];
    lastDeleted = null;
    lastStopped = null;
    return { ok: true, state: save(st, { keepBabiesMap: true }) };
  }

  function updateProfile(patch) {
    var state = load();
    state.profile = Object.assign({}, state.profile, patch);
    state.profileUpdatedAt = Date.now();
    return save(state);
  }

  function updateSettings(patch) {
    var state = load();
    state.settings = Object.assign({}, state.settings, patch);
    return save(state, { skipSync: true });
  }

  function updateSync(patch) {
    var state = load();
    state.sync = Object.assign({}, state.sync, patch);
    return save(state, { skipSync: true });
  }

  function setDayNapOverride(dayKey, val) {
    var state = load();
    if (val === null || val === undefined) {
      delete state.dayNapOverrides[dayKey];
    } else {
      state.dayNapOverrides[dayKey] = Math.max(1, Math.min(5, Math.round(val)));
    }
    return save(state);
  }

  function setDayTag(dayKey, tag) {
    var state = load();
    if (!state.dayTags) state.dayTags = {};
    if (!tag || state.dayTags[dayKey] === tag) {
      delete state.dayTags[dayKey];
    } else {
      state.dayTags[dayKey] = tag;
    }
    return save(state);
  }

  function startSession(type, startMs, extra) {
    var state = load();
    var ex = extra || {};
    state.activeSession = {
      id: makeId(),
      type: type === 'night' ? 'night' : 'nap',
      startMs: startMs || Date.now(),
      place: ex.place || '',
      quality: ex.quality || '',
      note: ex.note || '',
      awakeMinutes: type === 'night' ? Math.max(0, Math.min(360, Math.round(Number(ex.awakeMinutes) || 0))) : 0,
      nightWakes: type === 'night' ? Math.max(0, Math.min(20, Math.round(Number(ex.nightWakes) || 0))) : 0
    };
    state.activeUpdatedAt = Date.now();
    return save(state);
  }

  function adjustActiveStart(newStartMs) {
    var state = load();
    if (!state.activeSession) return state;
    state.activeSession.startMs = Math.min(Date.now(), newStartMs);
    state.activeUpdatedAt = Date.now();
    return save(state);
  }

  function updateActiveMeta(patch) {
    var state = load();
    if (!state.activeSession) return state;
    state.activeSession = Object.assign({}, state.activeSession, patch);
    state.activeUpdatedAt = Date.now();
    return save(state);
  }

  function logActiveNightWake(addedMin) {
    var state = load();
    if (!state.activeSession || state.activeSession.type !== 'night') return state;
    var incMin = Math.max(5, Math.min(120, Math.round(Number(addedMin) || 15)));
    state.activeSession.awakeMinutes = Math.min(360, (Number(state.activeSession.awakeMinutes) || 0) + incMin);
    state.activeSession.nightWakes = Math.min(20, (Number(state.activeSession.nightWakes) || 0) + 1);
    state.activeUpdatedAt = Date.now();
    return save(state);
  }

  function stopSession(endMs, extra) {
    var state = load();
    if (!state.activeSession) return { state: state, entry: null };
    var act = state.activeSession;
    var end = endMs || Date.now();
    if (end <= act.startMs) {
      end = act.startMs + 60000;
    }
    var ex = extra || {};
    var now = Date.now();
    var entry = sanitizeEntry({
      id: act.id,
      type: act.type,
      startMs: act.startMs,
      endMs: end,
      place: ex.place !== undefined ? ex.place : act.place,
      quality: ex.quality !== undefined ? ex.quality : act.quality,
      note: ex.note !== undefined ? ex.note : act.note,
      awakeMinutes: ex.awakeMinutes !== undefined ? ex.awakeMinutes : (act.awakeMinutes || 0),
      nightWakes: ex.nightWakes !== undefined ? ex.nightWakes : (act.nightWakes || 0),
      updatedAt: now
    });
    state.activeSession = null;
    state.activeUpdatedAt = now;
    if (entry) {
      lastStopped = {
        babyId: state.activeBabyId || 'b_main',
        entryId: entry.id,
        activeSession: clone(act)
      };
      state.entries.push(entry);
      state.entries.sort(function (a, b) { return a.startMs - b.startMs; });
    }
    return { state: save(state), entry: entry };
  }

  function undoStopSession() {
    if (!lastStopped || !lastStopped.activeSession) return null;
    var snap = lastStopped;
    lastStopped = null;
    var state = load();
    if ((state.activeBabyId || 'b_main') !== snap.babyId) return null;

    var nextEntries = [];
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].id !== snap.entryId) {
        nextEntries.push(state.entries[i]);
      }
    }
    state.entries = nextEntries;
    if (!state.deletedIds) state.deletedIds = {};
    state.deletedIds[snap.entryId] = Date.now();
    state.activeSession = clone(snap.activeSession);
    state.activeUpdatedAt = Date.now();
    return save(state);
  }

  function cancelActiveSession() {
    var state = load();
    state.activeSession = null;
    state.activeUpdatedAt = Date.now();
    return save(state);
  }

  function addEntry(rawEntry) {
    var state = load();
    var payload = Object.assign({}, rawEntry, { updatedAt: rawEntry && rawEntry.updatedAt ? rawEntry.updatedAt : Date.now() });
    var entry = sanitizeEntry(payload);
    if (!entry) return { state: state, entry: null };
    state.entries.push(entry);
    state.entries.sort(function (a, b) { return a.startMs - b.startMs; });
    return { state: save(state), entry: entry };
  }

  function updateEntry(id, patch) {
    var state = load();
    var updated = null;
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].id === id) {
        var merged = Object.assign({}, state.entries[i], patch, { id: id, updatedAt: Date.now() });
        updated = sanitizeEntry(merged);
        if (updated) state.entries[i] = updated;
        break;
      }
    }
    state.entries.sort(function (a, b) { return a.startMs - b.startMs; });
    return { state: save(state), entry: updated };
  }

  function deleteEntry(id) {
    var state = load();
    var removed = null;
    var next = [];
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].id === id) {
        removed = clone(state.entries[i]);
      } else {
        next.push(state.entries[i]);
      }
    }
    if (removed) {
      lastDeleted = removed;
      state.entries = next;
      state.deletedIds[id] = Date.now();
      save(state);
    }
    return { state: state, removed: removed };
  }

  function undoDelete() {
    if (!lastDeleted) return null;
    var toRestore = lastDeleted;
    lastDeleted = null;
    var state = load();
    delete state.deletedIds[toRestore.id];
    toRestore.updatedAt = Date.now();
    state.entries.push(sanitizeEntry(toRestore));
    state.entries.sort(function (a, b) { return a.startMs - b.startMs; });
    return save(state);
  }

  function canUndo() {
    return Boolean(lastDeleted);
  }

  function findOverlaps(startMs, endMs, excludeId) {
    var state = load();
    var end = endMs || startMs;
    var overlaps = [];
    for (var i = 0; i < state.entries.length; i++) {
      var e = state.entries[i];
      if (excludeId && e.id === excludeId) continue;
      if (e.type === 'wake') continue;
      var eEnd = e.endMs || e.startMs;
      if (startMs < eEnd && end > e.startMs) {
        overlaps.push(e);
      }
    }
    return overlaps;
  }

  function exportJSON() {
    var state = load();
    return JSON.stringify({
      app: 'Siesta',
      exportedAt: new Date().toISOString(),
      data: state
    }, null, 2);
  }

  function importJSON(rawString) {
    var parsed = JSON.parse(rawString);
    var payload = parsed && parsed.data ? parsed.data : parsed;
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.entries)) {
      throw new Error('Formato de copia de seguridad no válido.');
    }
    var clean = sanitizeState(payload);
    return save(clean);
  }

  function resetAll() {
    lastDeleted = null;
    lastStopped = null;
    var fresh = defaultState();
    try {
      global.localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    return fresh;
  }

  /**
   * Generates a realistic 10-day log for a ~7-month-old baby ("Leo") ending right before nowMs.
   */
  function loadDemoData(nowMs) {
    var E = global.SiestaEngine;
    var now = nowMs || Date.now();
    var todayKey = E.toLocalDateKey(now);

    // Birth date ~7 months ago (215 days)
    var birthDateObj = new Date(now - 215 * E.DAY_MS);
    var birthDateStr = E.toLocalDateKey(birthDateObj);

    var entries = [];
    var places = ['Cuna', 'Cuna', 'Carrito', 'Cuna', 'Brazos'];
    var templates = [
      { wake: '07:10', n1: [125, 78], n2: [148, 82], n3: [152, 34], bed: 165 },
      { wake: '07:20', n1: [132, 42], n2: [138, 95], n3: [158, 30], bed: 170 },
      { wake: '06:58', n1: [122, 85], n2: [145, 70], n3: [148, 36], bed: 162 },
      { wake: '07:15', n1: [130, 34], n2: [132, 105], n3: [160, 32], bed: 168 },
      { wake: '07:05', n1: [126, 75], n2: [146, 80], n3: [155, 38], bed: 172 },
      { wake: '07:25', n1: [128, 88], n2: [150, 62], n3: [150, 30], bed: 166 },
      { wake: '07:12', n1: [124, 92], n2: [152, 74], n3: [154, 35], bed: 168 },
      { wake: '07:02', n1: [128, 65], n2: [144, 84], n3: [152, 33], bed: 165 },
      { wake: '07:18', n1: [130, 80], n2: [146, 76], n3: [156, 32], bed: 170 }
    ];

    for (var d = 9; d >= 1; d--) {
      var dk = E.addDaysToKey(todayKey, -d);
      var tpl = templates[(9 - d) % templates.length];
      var wakeMs = E.timeStringToMs(dk, tpl.wake);

      entries.push({
        id: 'demo_w_' + d,
        type: 'wake',
        startMs: wakeMs,
        endMs: null,
        place: '',
        quality: '',
        note: ''
      });

      var n1Start = wakeMs + tpl.n1[0] * E.MIN_MS;
      var n1End = n1Start + tpl.n1[1] * E.MIN_MS;
      entries.push({
        id: 'demo_n1_' + d,
        type: 'nap',
        startMs: n1Start,
        endMs: n1End,
        place: 'Cuna',
        quality: tpl.n1[1] < 40 ? 'Corta' : 'Tranquila',
        note: ''
      });

      var n2Start = n1End + tpl.n2[0] * E.MIN_MS;
      var n2End = n2Start + tpl.n2[1] * E.MIN_MS;
      entries.push({
        id: 'demo_n2_' + d,
        type: 'nap',
        startMs: n2Start,
        endMs: n2End,
        place: places[d % places.length],
        quality: 'Tranquila',
        note: ''
      });

      var n3Start = n2End + tpl.n3[0] * E.MIN_MS;
      var n3End = n3Start + tpl.n3[1] * E.MIN_MS;
      entries.push({
        id: 'demo_n3_' + d,
        type: 'nap',
        startMs: n3Start,
        endMs: n3End,
        place: d % 2 === 0 ? 'Carrito' : 'Cuna',
        quality: tpl.n3[1] < 38 ? 'Corta' : 'Tranquila',
        note: ''
      });

      var bedStart = n3End + tpl.bed * E.MIN_MS;
      var nextWakeRef = d === 1 ? E.timeStringToMs(todayKey, '07:10') : E.timeStringToMs(E.addDaysToKey(dk, 1), templates[(10 - d) % templates.length].wake);
      if (d === 1 && now < nextWakeRef) {
        nextWakeRef = now - 45 * E.MIN_MS;
      }
      entries.push({
        id: 'demo_bed_' + d,
        type: 'night',
        startMs: bedStart,
        endMs: nextWakeRef,
        place: 'Cuna',
        quality: 'Tranquila',
        note: ''
      });
    }

    // Today's anchor & completed morning nap(s) strictly before nowMs
    var todayWakeMs = E.timeStringToMs(todayKey, '07:10');
    if (now < todayWakeMs + 30 * E.MIN_MS) {
      todayWakeMs = now - 95 * E.MIN_MS;
    }
    entries.push({
      id: 'demo_w_0',
      type: 'wake',
      startMs: todayWakeMs,
      endMs: null,
      place: '',
      quality: '',
      note: ''
    });

    // If enough time has passed since morning wake, add a completed morning nap (and maybe nap 2 if evening)
    var n1StartToday = todayWakeMs + 128 * E.MIN_MS;
    var n1EndToday = n1StartToday + 36 * E.MIN_MS; // Short 36m morning nap to showcase adaptive adjustment!
    if (n1EndToday < now - 15 * E.MIN_MS) {
      entries.push({
        id: 'demo_n1_0',
        type: 'nap',
        startMs: n1StartToday,
        endMs: n1EndToday,
        place: 'Cuna',
        quality: 'Corta',
        note: 'Despertó pronto, ajustando siguiente ventana'
      });

      var n2StartToday = n1EndToday + 135 * E.MIN_MS;
      var n2EndToday = n2StartToday + 82 * E.MIN_MS;
      if (n2EndToday < now - 15 * E.MIN_MS) {
        entries.push({
          id: 'demo_n2_0',
          type: 'nap',
          startMs: n2StartToday,
          endMs: n2EndToday,
          place: 'Cuna',
          quality: 'Tranquila',
          note: ''
        });

        var n3StartToday = n2EndToday + 150 * E.MIN_MS;
        var n3EndToday = n3StartToday + 34 * E.MIN_MS;
        if (n3EndToday < now - 15 * E.MIN_MS) {
          entries.push({
            id: 'demo_n3_0',
            type: 'nap',
            startMs: n3StartToday,
            endMs: n3EndToday,
            place: 'Carrito',
            quality: 'Corta',
            note: ''
          });
        }
      }
    }

    var cur = load();
    var state = {
      version: 2,
      profile: {
        name: 'Leo',
        birthDate: birthDateStr,
        defaultWakeTime: '07:15',
        targetBedtime: '20:00',
        targetNaps: null,
        sleepNeedOffsetMin: 0
      },
      profileUpdatedAt: now,
      settings: cur.settings,
      sync: cur.sync,
      dayNapOverrides: {},
      activeSession: null,
      activeUpdatedAt: now,
      deletedIds: {},
      entries: entries
    };

    lastDeleted = null;
    lastStopped = null;
    return save(state, { skipSync: true });
  }

  global.SiestaStore = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    listBabies: listBabies,
    switchBaby: switchBaby,
    addBaby: addBaby,
    deleteBaby: deleteBaby,
    updateProfile: updateProfile,
    updateSettings: updateSettings,
    updateSync: updateSync,
    setDayNapOverride: setDayNapOverride,
    setDayTag: setDayTag,
    startSession: startSession,
    adjustActiveStart: adjustActiveStart,
    updateActiveMeta: updateActiveMeta,
    logActiveNightWake: logActiveNightWake,
    stopSession: stopSession,
    undoStopSession: undoStopSession,
    cancelActiveSession: cancelActiveSession,
    addEntry: addEntry,
    updateEntry: updateEntry,
    deleteEntry: deleteEntry,
    undoDelete: undoDelete,
    canUndo: canUndo,
    findOverlaps: findOverlaps,
    exportJSON: exportJSON,
    importJSON: importJSON,
    resetAll: resetAll,
    loadDemoData: loadDemoData
  };
})(window);
