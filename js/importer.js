(function (global) {
  'use strict';

  var MIN_MS = 60000;
  var DAY_MS = 86400000;

  var MONTHS_MAP = {
    jan: 0, enero: 0, ene: 0,
    feb: 1, febrero: 1,
    mar: 2, marzo: 2,
    apr: 3, abr: 3, abril: 3,
    may: 4, mayo: 4,
    jun: 5, junio: 5,
    jul: 6, julio: 6,
    aug: 7, ago: 7, agosto: 7,
    sep: 8, sept: 8, septiembre: 8, setiembre: 8,
    oct: 9, octubre: 9,
    nov: 10, noviembre: 10,
    dec: 11, dic: 11, diciembre: 11
  };

  function norm(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isSQLiteHeader(buffer) {
    if (!buffer || buffer.byteLength < 15) return false;
    var view = new Uint8Array(buffer, 0, 15);
    var magic = 'SQLite format 3';
    for (var i = 0; i < magic.length; i++) {
      if (view[i] !== magic.charCodeAt(i)) return false;
    }
    return true;
  }

  function isSleepTag(raw) {
    var s = norm(raw);
    if (!s) return false;
    return /\b(sleep|sleeping|slept|nap|napping|siesta|sueno|dormir|durmiendo|descanso|night sleep)\b/.test(s);
  }

  function isExplicitNonSleep(raw) {
    var s = norm(raw);
    if (!s) return false;
    return /\b(panal|diaper|pee|poop|pipi|caca|pecho|breast|breastfeeding|nursing|biberon|bottle|formula|toma|feed|feeding|solid|solids|comida|papilla|pump|pumping|sacaleches|bano|bath|medicina|medicine|temp|temperature|temperatura|peso|weight|altura|height|growth|crecimiento|milestone|hito)\b/.test(s);
  }

  function detectDateOrder(text) {
    var re = /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/g;
    var m;
    var sawFirstOver12 = false;
    var sawSecondOver12 = false;
    while ((m = re.exec(text)) !== null) {
      var a = parseInt(m[1], 10);
      var b = parseInt(m[2], 10);
      if (a > 12) sawFirstOver12 = true;
      if (b > 12) sawSecondOver12 = true;
    }
    if (sawSecondOver12 && !sawFirstOver12) return 'MDY';
    return 'DMY';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function makeLocalDateKey(y, mZero, d) {
    return y + '-' + pad2(mZero + 1) + '-' + pad2(d);
  }

  function parseTimeParts(timeStr) {
    var m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?$/i);
    if (!m) return null;
    var h = parseInt(m[1], 10);
    var min = parseInt(m[2], 10);
    var sec = m[3] ? parseInt(m[3], 10) : 0;
    var ampm = m[4] ? m[4].replace(/\./g, '').toLowerCase() : '';
    if (min > 59 || sec > 59) return null;
    if (ampm === 'pm' && h < 12) h += 12;
    else if (ampm === 'am' && h === 12) h = 0;
    if (h > 23) return null;
    return { h: h, m: min, s: sec };
  }

  function parseDateOnly(str, dateOrder, refYear) {
    var s = norm(str).replace(/,/g, ' ');
    var mIso = s.match(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
    if (mIso) {
      return makeLocalDateKey(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
    }

    var mSlash = s.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
    if (mSlash) {
      var p1 = parseInt(mSlash[1], 10);
      var p2 = parseInt(mSlash[2], 10);
      var yr = parseInt(mSlash[3], 10);
      if (yr < 100) yr += 2000;
      var day = dateOrder === 'MDY' ? p2 : p1;
      var mon = (dateOrder === 'MDY' ? p1 : p2) - 1;
      if (mon >= 0 && mon <= 11 && day >= 1 && day <= 31) {
        return makeLocalDateKey(yr, mon, day);
      }
    }

    // Spanish: "12 dic 2026" or "12 de diciembre de 2026" or "12 dic"
    var mEs = s.match(/\b(\d{1,2})\s+(?:de\s+)?([a-z]{3,12})(?:\s+(?:de\s+)?(\d{4}))?\b/);
    if (mEs && MONTHS_MAP.hasOwnProperty(mEs[2])) {
      var dEs = parseInt(mEs[1], 10);
      var monEs = MONTHS_MAP[mEs[2]];
      var yEs = mEs[3] ? parseInt(mEs[3], 10) : (refYear || new Date().getFullYear());
      return makeLocalDateKey(yEs, monEs, dEs);
    }

    // English: "Dec 12 2026" or "December 12"
    var mEn = s.match(/\b([a-z]{3,12})\s+(\d{1,2})(?:\s+(\d{4}))?\b/);
    if (mEn && MONTHS_MAP.hasOwnProperty(mEn[1])) {
      var monEn = MONTHS_MAP[mEn[1]];
      var dEn = parseInt(mEn[2], 10);
      var yEn = mEn[3] ? parseInt(mEn[3], 10) : (refYear || new Date().getFullYear());
      return makeLocalDateKey(yEn, monEn, dEn);
    }

    return null;
  }

  function parseDateTime(raw, fallbackDayKey, dateOrder, refYear) {
    if (typeof raw === 'number' && isFinite(raw)) {
      return raw > 1e12 ? raw : raw * 1000;
    }
    var s = String(raw || '').trim();
    if (!s) return null;
    if (/^\d{10,13}$/.test(s)) {
      var num = Number(s);
      return num > 1e12 ? num : num * 1000;
    }

    // ISO timestamp with timezone or T
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
      var parsedIso = Date.parse(s);
      if (!isNaN(parsedIso)) return parsedIso;
    }

    var E = global.SiestaEngine;
    var timeMatch = s.match(/(\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)/i);
    var dateKey = parseDateOnly(s, dateOrder, refYear) || fallbackDayKey;

    if (dateKey && timeMatch) {
      var tp = parseTimeParts(timeMatch[1]);
      if (!tp) return null;
      var dObj = E ? E.parseLocalDateKey(dateKey) : new Date(dateKey + 'T00:00:00');
      dObj.setHours(tp.h, tp.m, tp.s, 0);
      return dObj.getTime();
    }

    return null;
  }

  function parseDurationMin(raw) {
    var s = norm(raw);
    if (!s) return null;
    var hms = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (hms) {
      return parseInt(hms[1], 10) * 60 + parseInt(hms[2], 10) + Math.round((parseInt(hms[3] || '0', 10)) / 60);
    }
    var hm = s.match(/(?:(\d+)\s*h(?:oras?)?)?\s*(?:(\d+)\s*m(?:in(?:utos?)?)?)?/);
    if (hm && (hm[1] || hm[2])) {
      return (parseInt(hm[1] || '0', 10) * 60) + parseInt(hm[2] || '0', 10);
    }
    if (/^\d+(?:[.,]\d+)?$/.test(s)) {
      var num = parseFloat(s.replace(',', '.'));
      if (num > 0 && num <= 900) return Math.round(num);
    }
    return null;
  }

  function classifySleepType(rawType, startMs, endMs) {
    var t = norm(rawType);
    if (/\b(night|noche|nocturn[oa]?|bedtime)\b/.test(t)) return 'night';
    if (/\b(nap|napping|siesta)\b/.test(t)) return 'nap';

    var E = global.SiestaEngine;
    var durMin = (endMs - startMs) / MIN_MS;
    var crossesMidnight = E ? (E.toLocalDateKey(startMs) !== E.toLocalDateKey(endMs)) : (new Date(startMs).getDate() !== new Date(endMs).getDate());
    var sDate = new Date(startMs);
    var eDate = new Date(endMs);
    var sh = sDate.getHours();
    var sm = sDate.getMinutes();
    var eh = eDate.getHours();

    if (crossesMidnight || durMin >= 240) return 'night';
    if (sh >= 19 && eh >= 3 && eh <= 11) return 'night';
    if (sh < 5 || (sh === 5 && sm < 30)) return 'night';
    return 'nap';
  }

  function detectDelimiter(headerLine) {
    var counts = { ',': 0, ';': 0, '\t': 0 };
    var inQuotes = false;
    for (var i = 0; i < headerLine.length; i++) {
      var ch = headerLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && counts.hasOwnProperty(ch)) counts[ch]++;
    }
    if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) return '\t';
    if (counts[';'] > counts[',']) return ';';
    return ',';
  }

  function parseCSVRows(text, delimiter) {
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var clean = text.replace(/^\uFEFF/, '');

    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r') {
          if (clean[i + 1] === '\n') i++;
          row.push(field.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          field = '';
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(function (c) { return c !== ''; })) rows.push(row);
    return rows;
  }

  function findCol(headersNorm, candidates) {
    for (var c = 0; c < candidates.length; c++) {
      for (var i = 0; i < headersNorm.length; i++) {
        if (headersNorm[i] === candidates[c]) return i;
      }
    }
    for (var c2 = 0; c2 < candidates.length; c2++) {
      for (var i2 = 0; i2 < headersNorm.length; i2++) {
        if (headersNorm[i2].indexOf(candidates[c2]) !== -1) return i2;
      }
    }
    return -1;
  }

  function parseCSVInput(text, dateOrder, refYear) {
    var firstLine = text.split(/\r?\n/)[0] || '';
    var delimiter = detectDelimiter(firstLine);
    var rows = parseCSVRows(text, delimiter);
    if (rows.length < 2) return null;

    var headersNorm = rows[0].map(norm);
    var colType = findCol(headersNorm, ['type', 'activity', 'actividad', 'tipo', 'event', 'evento', 'category', 'categoria']);
    var colStart = findCol(headersNorm, ['start time', 'start_time', 'start date', 'start', 'inicio', 'fecha inicio', 'hora inicio', 'fecha y hora de inicio', 'from', 'desde']);
    var colEnd = findCol(headersNorm, ['end time', 'end_time', 'end date', 'end', 'fin', 'fecha fin', 'hora fin', 'fecha y hora de fin', 'to', 'hasta']);
    var colDate = findCol(headersNorm, ['date', 'fecha', 'day', 'dia']);
    var colDur = findCol(headersNorm, ['duration', 'duracion', 'length', 'minutes', 'minutos']);
    var colNote = findCol(headersNorm, ['notes', 'note', 'notas', 'nota', 'details', 'detalles', 'comment', 'comentario']);

    if (colStart === -1) return null;

    var entries = [];
    var ignoredNonSleep = 0;

    for (var r = 1; r < rows.length; r++) {
      var cells = rows[r];
      var rawType = colType !== -1 ? (cells[colType] || '') : '';
      if (colType !== -1) {
        if (!isSleepTag(rawType)) {
          if (rawType) ignoredNonSleep++;
          continue;
        }
      } else if (isExplicitNonSleep(cells.join(' '))) {
        ignoredNonSleep++;
        continue;
      }

      var fallbackDate = colDate !== -1 ? parseDateOnly(cells[colDate] || '', dateOrder, refYear) : null;
      var startMs = parseDateTime(cells[colStart], fallbackDate, dateOrder, refYear);
      if (!startMs) continue;

      var endMs = colEnd !== -1 ? parseDateTime(cells[colEnd], fallbackDate || global.SiestaEngine.toLocalDateKey(startMs), dateOrder, refYear) : null;
      if (!endMs && colDur !== -1) {
        var durM = parseDurationMin(cells[colDur]);
        if (durM && durM > 0) endMs = startMs + durM * MIN_MS;
      }
      if (!endMs) continue;
      if (endMs <= startMs) endMs += DAY_MS;

      var durFinal = (endMs - startMs) / MIN_MS;
      if (durFinal < 5 || durFinal > 16 * 60) continue;

      var sleepType = classifySleepType(rawType, startMs, endMs);
      var note = colNote !== -1 ? (cells[colNote] || '').slice(0, 80) : '';

      entries.push({
        id: 'bdb_' + startMs + '_' + entries.length,
        type: sleepType,
        startMs: startMs,
        endMs: endMs,
        place: '',
        quality: sleepType === 'nap' && durFinal < 38 ? 'Corta' : '',
        note: note
      });
    }

    return { format: 'CSV', entries: entries, ignoredNonSleep: ignoredNonSleep };
  }

  function parseJSONInput(text, dateOrder, refYear) {
    var trimmed = text.trim();
    if (!trimmed || (trimmed[0] !== '[' && trimmed[0] !== '{')) return null;
    try {
      var parsed = JSON.parse(trimmed);
      var list = Array.isArray(parsed)
        ? parsed
        : (parsed.entries || parsed.activities || parsed.records || parsed.logs || parsed.data || null);
      if (!Array.isArray(list)) return null;

      var entries = [];
      var ignoredNonSleep = 0;
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!item || typeof item !== 'object') continue;
        var rawType = item.type || item.activity || item.actividad || item.tipo || item.category || '';
        if (rawType && !isSleepTag(rawType)) {
          ignoredNonSleep++;
          continue;
        }
        var sRaw = item.startMs !== undefined ? item.startMs : (item.start || item.startTime || item.start_time || item.inicio);
        var eRaw = item.endMs !== undefined ? item.endMs : (item.end || item.endTime || item.end_time || item.fin);
        var startMs = parseDateTime(sRaw, null, dateOrder, refYear);
        if (!startMs) continue;
        var endMs = parseDateTime(eRaw, global.SiestaEngine.toLocalDateKey(startMs), dateOrder, refYear);
        if (!endMs && (item.duration || item.duracion)) {
          var dM = parseDurationMin(item.duration || item.duracion);
          if (dM) endMs = startMs + dM * MIN_MS;
        }
        if (!endMs) continue;
        if (endMs <= startMs) endMs += DAY_MS;
        var durFinal = (endMs - startMs) / MIN_MS;
        if (durFinal < 5 || durFinal > 16 * 60) continue;

        var sleepType = classifySleepType(rawType, startMs, endMs);
        entries.push({
          id: 'bdb_' + startMs + '_' + entries.length,
          type: sleepType,
          startMs: startMs,
          endMs: endMs,
          place: item.place || '',
          quality: item.quality || (sleepType === 'nap' && durFinal < 38 ? 'Corta' : ''),
          note: String(item.note || item.notes || item.nota || '').slice(0, 80)
        });
      }
      return { format: 'JSON', entries: entries, ignoredNonSleep: ignoredNonSleep };
    } catch (e) {
      return null;
    }
  }

  function parseReportTextInput(text, dateOrder, refYear, nowMs) {
    var E = global.SiestaEngine;
    var lines = text.split(/\r?\n/);
    var currentDayKey = E ? E.toLocalDateKey(nowMs || Date.now()) : null;
    var entries = [];
    var ignoredNonSleep = 0;

    var rangeRe = /(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)\s*(?:-|–|—|->|hasta|to|\ba\b)\s*(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)/i;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;

      var rangeMatch = line.match(rangeRe);
      var lineDateKey = parseDateOnly(line, dateOrder, refYear);

      if (lineDateKey && !rangeMatch) {
        currentDayKey = lineDateKey;
        continue;
      }

      if (!rangeMatch) {
        if (isExplicitNonSleep(line)) ignoredNonSleep++;
        continue;
      }

      if (isExplicitNonSleep(line) && !isSleepTag(line)) {
        ignoredNonSleep++;
        continue;
      }

      var useDayKey = lineDateKey || currentDayKey;
      if (!useDayKey) continue;

      var startMs = parseDateTime(rangeMatch[1], useDayKey, dateOrder, refYear);
      var endMs = parseDateTime(rangeMatch[2], useDayKey, dateOrder, refYear);
      if (!startMs || !endMs) continue;
      if (endMs <= startMs) endMs += DAY_MS;

      var durMin = (endMs - startMs) / MIN_MS;
      if (durMin < 5 || durMin > 16 * 60) continue;

      var sleepType = classifySleepType(line, startMs, endMs);
      entries.push({
        id: 'bdb_' + startMs + '_' + entries.length,
        type: sleepType,
        startMs: startMs,
        endMs: endMs,
        place: '',
        quality: sleepType === 'nap' && durMin < 38 ? 'Corta' : '',
        note: ''
      });
    }

    return { format: 'Texto', entries: entries, ignoredNonSleep: ignoredNonSleep };
  }

  function medianMinutesToTimeStr(arr) {
    if (!arr || arr.length < 3) return null;
    var sorted = arr.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    var med = sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    med = ((med % 1440) + 1440) % 1440;
    var hh = Math.floor(med / 60);
    var mm = med % 60;
    return pad2(hh) + ':' + pad2(mm);
  }

  function inferScheduleFromEntries(entries) {
    var wakeMins = [];
    var bedMins = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e.type !== 'night') continue;
      var sD = new Date(e.startMs);
      var sh = sD.getHours();
      var sm = sD.getMinutes();
      if (sh >= 18) bedMins.push(sh * 60 + sm);
      else if (sh < 4) bedMins.push((sh + 24) * 60 + sm);

      if (e.endMs) {
        var eD = new Date(e.endMs);
        var eh = eD.getHours();
        var em = eD.getMinutes();
        if (eh >= 4 && eh <= 12) wakeMins.push(eh * 60 + em);
      }
    }
    return {
      defaultWakeTime: medianMinutesToTimeStr(wakeMins),
      targetBedtime: medianMinutesToTimeStr(bedMins)
    };
  }

  function finalizeParsedResult(parsed, opts) {
    var nowMs = opts.nowMs || Date.now();
    var daysBack = opts.daysBack === undefined ? 30 : opts.daysBack;
    var existingEntries = opts.existingEntries || [];

    var cutoffMs = typeof daysBack === 'number' ? (nowMs - daysBack * DAY_MS) : null;
    var maxMs = nowMs + 12 * 3600000;
    var filtered = [];
    var ignoredOutOfRange = 0;

    for (var i = 0; i < parsed.entries.length; i++) {
      var e = parsed.entries[i];
      if (e.startMs > maxMs) {
        ignoredOutOfRange++;
        continue;
      }
      if (cutoffMs !== null && e.startMs < cutoffMs) {
        ignoredOutOfRange++;
        continue;
      }
      filtered.push(e);
    }

    filtered.sort(function (a, b) { return a.startMs - b.startMs; });

    var duplicateCount = 0;
    var napCount = 0;
    var nightCount = 0;
    var daySet = {};
    var E = global.SiestaEngine;

    for (var j = 0; j < filtered.length; j++) {
      var cand = filtered[j];
      if (cand.type === 'nap') napCount++;
      else nightCount++;
      if (E) daySet[E.toLocalDateKey(cand.startMs)] = true;

      var isDup = false;
      for (var k = 0; k < existingEntries.length; k++) {
        var ex = existingEntries[k];
        if (ex.type === cand.type && Math.abs(ex.startMs - cand.startMs) <= 3 * MIN_MS) {
          isDup = true;
          break;
        }
      }
      if (isDup) duplicateCount++;
    }

    var newCount = filtered.length - duplicateCount;
    var preview = filtered.slice(-5).reverse();

    return {
      format: parsed.format,
      totalFound: parsed.entries.length,
      entries: filtered,
      napCount: napCount,
      nightCount: nightCount,
      daysCount: Object.keys(daySet).length,
      ignoredNonSleep: parsed.ignoredNonSleep || 0,
      ignoredOutOfRange: ignoredOutOfRange,
      duplicateCount: duplicateCount,
      newCount: newCount,
      preview: preview,
      dbMeta: parsed.dbMeta || null,
      inferredSchedule: inferScheduleFromEntries(filtered)
    };
  }

  function parseBabyDaybook(rawText, options) {
    var opts = options || {};
    var nowMs = opts.nowMs || Date.now();
    var text = String(rawText || '').trim();
    var refYear = new Date(nowMs).getFullYear();

    if (!text) {
      return {
        format: 'Vacío',
        totalFound: 0,
        entries: [],
        napCount: 0,
        nightCount: 0,
        daysCount: 0,
        ignoredNonSleep: 0,
        ignoredOutOfRange: 0,
        duplicateCount: 0,
        newCount: 0,
        preview: [],
        dbMeta: null
      };
    }

    var dateOrder = detectDateOrder(text);
    var parsed = parseJSONInput(text, dateOrder, refYear);
    if (!parsed) parsed = parseCSVInput(text, dateOrder, refYear);
    if (!parsed) parsed = parseReportTextInput(text, dateOrder, refYear, nowMs);

    return finalizeParsedResult(parsed, opts);
  }

  function findColumnName(columns, candidates) {
    var colsNorm = columns.map(norm);
    for (var c = 0; c < candidates.length; c++) {
      for (var i = 0; i < colsNorm.length; i++) {
        if (colsNorm[i] === candidates[c]) return columns[i];
      }
    }
    for (var c2 = 0; c2 < candidates.length; c2++) {
      for (var i2 = 0; i2 < colsNorm.length; i2++) {
        if (colsNorm[i2].indexOf(candidates[c2]) !== -1) return columns[i2];
      }
    }
    return null;
  }

  function parseSqlTimestamp(val, dateOrder, refYear) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number' && isFinite(val)) {
      if (val > 1e12) return val;
      if (val > 1e9) return val * 1000;
      return null;
    }
    var s = String(val).trim();
    if (/^\d{10,13}$/.test(s)) {
      var n = Number(s);
      return n > 1e12 ? n : n * 1000;
    }
    return parseDateTime(s, null, dateOrder, refYear);
  }

  function parseSqlDurationMin(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number' && isFinite(val)) {
      if (val > 60000) return Math.round(val / MIN_MS);
      if (val > 900) return Math.round(val / 60);
      if (val > 0) return Math.round(val);
      return null;
    }
    return parseDurationMin(val);
  }

  function extractBabyInfoFromDb(db) {
    var E = global.SiestaEngine;
    var info = { name: '', birthDate: '' };
    for (var i = 0; i < db.tableNames.length; i++) {
      var tName = db.tableNames[i];
      if (!/child|baby|babies|profile|kid/i.test(tName)) continue;
      var tbl = db.tables[tName];
      if (!tbl || !tbl.rows || tbl.rows.length === 0) continue;

      var nameCol = findColumnName(tbl.columns, ['name', 'first_name', 'baby_name', 'nombre']);
      var birthCol = findColumnName(tbl.columns, ['birth_date', 'birthday', 'birth_millis', 'dob', 'birth', 'fecha_nacimiento']);
      var delCol = findColumnName(tbl.columns, ['deleted', 'is_deleted', 'deleted_at']);

      for (var r = 0; r < tbl.rows.length; r++) {
        var row = tbl.rows[r];
        if (delCol && row[delCol] && row[delCol] !== 0 && row[delCol] !== '0') continue;
        if (nameCol && row[nameCol] && !info.name) {
          info.name = String(row[nameCol]).trim().slice(0, 30);
        }
        if (birthCol && row[birthCol] !== null && row[birthCol] !== undefined && !info.birthDate) {
          var bVal = row[birthCol];
          if (typeof bVal === 'number' && bVal > 1e9 && E) {
            info.birthDate = E.toLocalDateKey(bVal > 1e12 ? bVal : bVal * 1000);
          } else {
            var dk = parseDateOnly(String(bVal), 'DMY', new Date().getFullYear());
            if (dk) info.birthDate = dk;
          }
        }
        if (info.name || info.birthDate) break;
      }
      if (info.name || info.birthDate) break;
    }
    return info;
  }

  function parseBabyDaybookSQLite(arrayBuffer, options) {
    var SQL = global.SiestaSQLite;
    if (!SQL) {
      throw new Error('Lector SQLite no disponible.');
    }
    var opts = options || {};
    var nowMs = opts.nowMs || Date.now();
    var refYear = new Date(nowMs).getFullYear();
    var forcedType = opts.forcedTypeFilter !== undefined && opts.forcedTypeFilter !== null && opts.forcedTypeFilter !== ''
      ? String(opts.forcedTypeFilter) : null;

    var db = SQL.readDatabase(arrayBuffer);
    var babyInfo = extractBabyInfoFromDb(db);

    var candidates = [];
    for (var i = 0; i < db.tableNames.length; i++) {
      var tName = db.tableNames[i];
      var tbl = db.tables[tName];
      if (!tbl || !tbl.columns || tbl.columns.length === 0) continue;

      var startCol = findColumnName(tbl.columns, ['start_millis', 'start_time', 'start_date', 'start', 'begin', 'from_time', 'timestamp', 'date_start', 'inicio']);
      var endCol = findColumnName(tbl.columns, ['end_millis', 'end_time', 'end_date', 'end', 'finish', 'to_time', 'date_end', 'fin']);
      var durCol = findColumnName(tbl.columns, ['duration_millis', 'duration', 'duracion', 'length', 'minutes']);
      if (!startCol || (!endCol && !durCol)) continue;

      var score = tbl.rows.length > 0 ? 10 : 1;
      if (/sleep|nap|siesta|dormir/i.test(tName)) score += 100;
      else if (/daily_actions|actions|activities|events|logs|entries/i.test(tName)) score += 50;

      candidates.push({
        name: tName,
        table: tbl,
        startCol: startCol,
        endCol: endCol,
        durCol: durCol,
        score: score
      });
    }

    candidates.sort(function (a, b) { return b.score - a.score; });

    if (candidates.length === 0) {
      return finalizeParsedResult({
        format: 'SQLite (.db)',
        entries: [],
        ignoredNonSleep: 0,
        dbMeta: { tableName: null, tableNames: db.tableNames, distinctTypes: [], babyInfo: babyInfo }
      }, opts);
    }

    var best = candidates[0];
    var cols = best.table.columns;
    var rows = best.table.rows;
    var typeCol = findColumnName(cols, ['type', 'action_type', 'activity_type', 'category', 'kind', 'event_type', 'action', 'name']);
    var deletedCol = findColumnName(cols, ['deleted', 'is_deleted', 'deleted_at']);
    var noteCol = findColumnName(cols, ['note', 'notes', 'details', 'comment', 'nota', 'notas']);
    var isDedicatedSleepTable = /sleep|nap|siesta|dormir/i.test(best.name);

    var entries = [];
    var ignoredNonSleep = 0;
    var typeStats = {};

    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      if (deletedCol && row[deletedCol] && row[deletedCol] !== 0 && row[deletedCol] !== '0' && row[deletedCol] !== 'false') {
        continue;
      }

      var startMs = parseSqlTimestamp(row[best.startCol], 'DMY', refYear);
      if (!startMs) continue;

      var endMs = best.endCol ? parseSqlTimestamp(row[best.endCol], 'DMY', refYear) : null;
      if (!endMs && best.durCol) {
        var dMin = parseSqlDurationMin(row[best.durCol]);
        if (dMin && dMin > 0) endMs = startMs + dMin * MIN_MS;
      }
      var durFinal = (endMs && endMs > startMs) ? (endMs - startMs) / MIN_MS : 0;

      var rawTypeVal = typeCol && row[typeCol] !== null && row[typeCol] !== undefined ? String(row[typeCol]) : '';
      if (typeCol && rawTypeVal !== '' && durFinal >= 5 && durFinal <= 16 * 60) {
        if (!typeStats[rawTypeVal]) typeStats[rawTypeVal] = { value: rawTypeVal, count: 0, sumDur: 0 };
        typeStats[rawTypeVal].count++;
        typeStats[rawTypeVal].sumDur += durFinal;
      }

      if (forcedType !== null) {
        if (rawTypeVal !== forcedType) {
          ignoredNonSleep++;
          continue;
        }
      } else if (typeCol && !isDedicatedSleepTable) {
        if (!isSleepTag(rawTypeVal)) {
          ignoredNonSleep++;
          continue;
        }
      }

      if (!endMs || durFinal < 5 || durFinal > 16 * 60) continue;

      var sleepType = classifySleepType(rawTypeVal, startMs, endMs);
      var note = noteCol && row[noteCol] ? String(row[noteCol]).slice(0, 80) : '';
      entries.push({
        id: 'bdb_db_' + startMs + '_' + entries.length,
        type: sleepType,
        startMs: startMs,
        endMs: endMs,
        place: '',
        quality: sleepType === 'nap' && durFinal < 38 ? 'Corta' : '',
        note: note
      });
    }

    var distinctTypes = Object.keys(typeStats).map(function (k) {
      var st = typeStats[k];
      return {
        value: st.value,
        count: st.count,
        avgDurMin: Math.round(st.sumDur / st.count)
      };
    });
    distinctTypes.sort(function (a, b) { return b.count - a.count; });

    return finalizeParsedResult({
      format: 'SQLite (.db)',
      entries: entries,
      ignoredNonSleep: ignoredNonSleep,
      dbMeta: {
        tableName: best.name,
        tableNames: db.tableNames,
        distinctTypes: distinctTypes,
        babyInfo: babyInfo
      }
    }, opts);
  }

  function importParsedEntries(entries) {
    var S = global.SiestaStore;
    if (!S) return { added: 0, skippedDuplicates: 0, state: null };
    var state = S.load();
    var existing = state.entries || [];
    var now = Date.now();
    var added = 0;
    var skippedDuplicates = 0;

    for (var i = 0; i < entries.length; i++) {
      var cand = entries[i];
      var isDup = false;
      for (var k = 0; k < existing.length; k++) {
        var ex = existing[k];
        if (ex.type === cand.type && Math.abs(ex.startMs - cand.startMs) <= 3 * MIN_MS) {
          isDup = true;
          break;
        }
      }
      if (isDup) {
        skippedDuplicates++;
        continue;
      }
      var newEntry = {
        id: cand.id || ('bdb_' + cand.startMs + '_' + i),
        type: cand.type,
        startMs: cand.startMs,
        endMs: cand.endMs,
        place: cand.place || '',
        quality: cand.quality || '',
        note: cand.note || '',
        updatedAt: now
      };
      existing.push(newEntry);
      added++;
    }

    existing.sort(function (a, b) { return a.startMs - b.startMs; });
    state.entries = existing;
    var saved = S.save(state);
    return { added: added, skippedDuplicates: skippedDuplicates, state: saved };
  }

  global.SiestaImporter = {
    isSQLiteHeader: isSQLiteHeader,
    parseBabyDaybook: parseBabyDaybook,
    parseBabyDaybookSQLite: parseBabyDaybookSQLite,
    importParsedEntries: importParsedEntries
  };
})(window);
