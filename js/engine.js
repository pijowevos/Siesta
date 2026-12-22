(function (global) {
  'use strict';

  var MIN_MS = 60000;
  var DAY_MS = 86400000;

  function isEn() {
    return Boolean(global.SiestaI18n && typeof global.SiestaI18n.getLang === 'function' && global.SiestaI18n.getLang() === 'en');
  }

  // Pediatric sleep milestones: [ageDays, recommendedNaps, totalWakeMin, totalDaySleepMin, nightSleepMin, sweetSpotSpreadMin]
  var MILESTONES = [
    [0,    5, 440, 360, 640, 10],
    [42,   5, 480, 330, 630, 10],
    [75,   4, 510, 300, 630, 12],
    [105,  4, 540, 270, 630, 12],
    [135,  3, 560, 240, 640, 15],
    [165,  3, 585, 215, 640, 15],
    [210,  3, 605, 195, 640, 15],
    [255,  2, 620, 180, 640, 15],
    [315,  2, 640, 160, 640, 15],
    [390,  2, 655, 145, 640, 18],
    [480,  1, 680, 120, 640, 20],
    [630,  1, 700, 105, 635, 20],
    [900,  1, 730,  90, 620, 20],
    [1095, 1, 760,  75, 605, 20]
  ];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  /**
   * Local YYYY-MM-DD key from Date or epoch ms. Never uses UTC toISOString.
   */
  function toLocalDateKey(msOrDate) {
    var d = msOrDate instanceof Date ? msOrDate : new Date(msOrDate);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseLocalDateKey(key) {
    var parts = String(key).split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10) - 1;
    var day = parseInt(parts[2], 10);
    return new Date(y, m, day, 0, 0, 0, 0);
  }

  function addDaysToKey(dayKey, deltaDays) {
    var d = parseLocalDateKey(dayKey);
    d.setDate(d.getDate() + deltaDays);
    return toLocalDateKey(d);
  }

  function timeStringToMs(dayKey, timeStr) {
    var base = parseLocalDateKey(dayKey);
    var parts = String(timeStr || '07:00').split(':');
    var h = parseInt(parts[0], 10) || 0;
    var m = parseInt(parts[1], 10) || 0;
    base.setHours(h, m, 0, 0);
    return base.getTime();
  }

  function msToTimeString(ms) {
    var d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatTime(ms) {
    return msToTimeString(ms);
  }

  function formatDuration(minutes) {
    var total = Math.max(0, Math.round(minutes));
    var h = Math.floor(total / 60);
    var m = total % 60;
    if (h === 0) return m + 'm';
    if (m === 0) return h + 'h';
    return h + 'h ' + m + 'm';
  }

  function formatCountdown(minutes) {
    var rounded = Math.round(minutes);
    var en = isEn();
    if (rounded === 0) return en ? 'now' : 'ahora';
    if (rounded > 0) return (en ? 'in ' : 'en ') + formatDuration(rounded);
    return en ? (formatDuration(Math.abs(rounded)) + ' ago') : ('hace ' + formatDuration(Math.abs(rounded)));
  }

  function formatTimerHMS(totalSeconds) {
    var s = Math.max(0, Math.floor(totalSeconds));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (h > 0) return pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
    return pad2(m) + ':' + pad2(sec);
  }

  function formatDateLabelEs(dayKey, todayKey) {
    var en = isEn();
    if (dayKey === todayKey) return en ? 'Today' : 'Hoy';
    if (dayKey === addDaysToKey(todayKey, -1)) return en ? 'Yesterday' : 'Ayer';
    if (dayKey === addDaysToKey(todayKey, 1)) return en ? 'Tomorrow' : 'Mañana';
    var d = parseLocalDateKey(dayKey);
    var days = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    var months = en ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return days[d.getDay()] + ' ' + d.getDate() + ' ' + months[d.getMonth()];
  }

  function getAgeInDays(birthDateStr, refDate) {
    if (!birthDateStr) return 180;
    var birth = parseLocalDateKey(birthDateStr);
    var ref = refDate ? (refDate instanceof Date ? new Date(refDate.getTime()) : new Date(refDate)) : new Date();
    ref.setHours(12, 0, 0, 0);
    birth.setHours(12, 0, 0, 0);
    return Math.max(0, Math.round((ref.getTime() - birth.getTime()) / DAY_MS));
  }

  function formatAgeEs(birthDateStr, refDate) {
    if (!birthDateStr) return '';
    var en = isEn();
    var days = getAgeInDays(birthDateStr, refDate);
    if (days < 28) {
      var weeks = Math.floor(days / 7);
      if (weeks === 0) return days + (en ? (days === 1 ? ' day' : ' days') : (days === 1 ? ' día' : ' días'));
      return weeks + (en ? (weeks === 1 ? ' week' : ' weeks') : (weeks === 1 ? ' semana' : ' semanas'));
    }
    var birth = parseLocalDateKey(birthDateStr);
    var ref = refDate ? (refDate instanceof Date ? new Date(refDate.getTime()) : new Date(refDate)) : new Date();
    var months = (ref.getFullYear() - birth.getFullYear()) * 12 + (ref.getMonth() - birth.getMonth());
    if (ref.getDate() < birth.getDate()) months -= 1;
    months = Math.max(0, months);

    if (months < 2) {
      var w = Math.floor(days / 7);
      return w + (en ? ' weeks' : ' semanas');
    }
    if (months < 12) {
      var approxAnchor = new Date(birth.getFullYear(), birth.getMonth() + months, birth.getDate());
      var remDays = Math.max(0, Math.round((ref.getTime() - approxAnchor.getTime()) / DAY_MS));
      var remWeeks = Math.floor(remDays / 7);
      if (remWeeks >= 1 && remWeeks <= 3) {
        return en ? (months + 'm ' + remWeeks + 'w') : (months + ' meses y ' + remWeeks + ' sem');
      }
      return months + (en ? ' months' : ' meses');
    }
    var years = Math.floor(months / 12);
    var remMonths = months % 12;
    if (remMonths === 0) return years + (en ? (years === 1 ? ' yr' : ' yrs') : (years === 1 ? ' año' : ' años'));
    return en
      ? (years + 'y ' + remMonths + 'm')
      : (years + (years === 1 ? ' año y ' : ' años y ') + remMonths + (remMonths === 1 ? ' mes' : ' meses'));
  }

  /**
   * Generates progressive wake windows (WW0 shortest -> WWn longest) summing to totalWakeMin.
   */
  function buildProgressiveWakeWindows(napCount, totalWakeMin) {
    var slots = napCount + 1;
    var weights = [];
    var weightSum = 0;
    for (var i = 0; i < slots; i++) {
      var frac = slots === 1 ? 0.5 : i / (slots - 1);
      // 0.90 at start of day up to 1.10 before bedtime (0.94 to 1.06 for 1-nap)
      var span = napCount <= 1 ? 0.06 : 0.10;
      var w = (1 - span) + frac * (2 * span);
      weights.push(w);
      weightSum += w;
    }
    var out = [];
    for (var j = 0; j < slots; j++) {
      out.push(Math.round((totalWakeMin * weights[j]) / weightSum));
    }
    return out;
  }

  function buildNapDurations(napCount, totalDaySleepMin) {
    if (napCount <= 0) return [];
    var profiles = {
      1: [1.0],
      2: [1.08, 0.92],
      3: [1.10, 1.15, 0.75],
      4: [1.05, 1.15, 1.05, 0.75],
      5: [1.05, 1.10, 1.05, 0.95, 0.85]
    };
    var weights = profiles[napCount];
    if (!weights) {
      weights = [];
      for (var i = 0; i < napCount; i++) weights.push(1);
    }
    var sum = 0;
    for (var j = 0; j < weights.length; j++) sum += weights[j];
    var out = [];
    for (var k = 0; k < napCount; k++) {
      out.push(clamp(Math.round((totalDaySleepMin * weights[k]) / sum), 25, 160));
    }
    return out;
  }

  /**
   * Smooth piecewise-linear baseline by baby age in days.
   */
  function getAgeBaseline(ageDays, forcedNapCount) {
    var d = Math.max(0, ageDays || 0);
    var m0 = MILESTONES[0];
    var m1 = MILESTONES[MILESTONES.length - 1];
    var t = 0;

    if (d <= m0[0]) {
      m1 = m0;
    } else if (d >= m1[0]) {
      m0 = m1;
    } else {
      for (var i = 0; i < MILESTONES.length - 1; i++) {
        if (d >= MILESTONES[i][0] && d <= MILESTONES[i + 1][0]) {
          m0 = MILESTONES[i];
          m1 = MILESTONES[i + 1];
          t = (d - m0[0]) / (m1[0] - m0[0]);
          break;
        }
      }
    }

    var recommendedNaps = clamp(Math.round(lerp(m0[1], m1[1], t)), 1, 5);
    var totalWakeMin = Math.round(lerp(m0[2], m1[2], t));
    var totalDaySleepMin = Math.round(lerp(m0[3], m1[3], t));
    var nightSleepMin = Math.round(lerp(m0[4], m1[4], t));
    var sweetSpotSpreadMin = Math.round(lerp(m0[5], m1[5], t));

    var napCount = (typeof forcedNapCount === 'number' && forcedNapCount >= 1 && forcedNapCount <= 5)
      ? Math.round(forcedNapCount)
      : recommendedNaps;

    return {
      ageDays: d,
      recommendedNaps: recommendedNaps,
      napCount: napCount,
      wakeWindows: buildProgressiveWakeWindows(napCount, totalWakeMin),
      napDurations: buildNapDurations(napCount, totalDaySleepMin),
      totalWakeMin: totalWakeMin,
      totalDaySleepMin: totalDaySleepMin,
      nightSleepMin: nightSleepMin,
      sweetSpotSpreadMin: sweetSpotSpreadMin
    };
  }

  function findDayWakeAnchor(dayKey, entries, defaultWakeTime) {
    var dayWakes = [];
    var overnightWakes = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e.type === 'wake' && toLocalDateKey(e.startMs) === dayKey) {
        dayWakes.push(e);
      } else if (e.type === 'night' && e.endMs && toLocalDateKey(e.endMs) === dayKey) {
        var h = new Date(e.endMs).getHours();
        if (h >= 4 && h <= 12) {
          overnightWakes.push(e);
        }
      }
    }
    if (dayWakes.length > 0) {
      dayWakes.sort(function (a, b) { return a.startMs - b.startMs; });
      return {
        wakeMs: dayWakes[0].startMs,
        wakeIsEstimated: false,
        wakeSource: 'wake_entry',
        wakeEntry: dayWakes[0]
      };
    }
    if (overnightWakes.length > 0) {
      overnightWakes.sort(function (a, b) { return b.endMs - a.endMs; });
      return {
        wakeMs: overnightWakes[0].endMs,
        wakeIsEstimated: false,
        wakeSource: 'night_end',
        wakeEntry: overnightWakes[0]
      };
    }
    return {
      wakeMs: timeStringToMs(dayKey, defaultWakeTime || '07:15'),
      wakeIsEstimated: true,
      wakeSource: 'default',
      wakeEntry: null
    };
  }

  function getDayCompletedNaps(dayKey, entries) {
    var list = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e.type === 'nap' && e.endMs && toLocalDateKey(e.startMs) === dayKey) {
        list.push(e);
      }
    }
    list.sort(function (a, b) { return a.startMs - b.startMs; });
    return list;
  }

  function getDayNightBedtime(dayKey, entries) {
    var nextDayKey = addDaysToKey(dayKey, 1);
    var list = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e.type === 'night') {
        var dk = toLocalDateKey(e.startMs);
        var h = new Date(e.startMs).getHours();
        if (dk === dayKey && h >= 16 && h < 18 && e.endMs && (e.endMs - e.startMs) < 120 * MIN_MS) {
          continue;
        }
        if ((dk === dayKey && h >= 16) || (dk === nextDayKey && h < 4)) {
          list.push(e);
        }
      }
    }
    list.sort(function (a, b) { return a.startMs - b.startMs; });
    return list.length > 0 ? list[0] : null;
  }

  function findPreviousNightEntry(dayKey, entries) {
    var prevDayKey = addDaysToKey(dayKey, -1);
    var list = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (e.type !== 'night') continue;
      var dkEnd = e.endMs ? toLocalDateKey(e.endMs) : '';
      var hEnd = e.endMs ? new Date(e.endMs).getHours() : -1;
      var dkStart = toLocalDateKey(e.startMs);
      var hStart = new Date(e.startMs).getHours();
      if ((dkEnd === dayKey && hEnd >= 4 && hEnd <= 12) ||
          (dkStart === prevDayKey && hStart >= 16) ||
          (dkStart === dayKey && hStart < 4)) {
        list.push(e);
      }
    }
    list.sort(function (a, b) { return (b.endMs || b.startMs) - (a.endMs || a.startMs); });
    return list.length > 0 ? list[0] : null;
  }

  function buildWWBreakdown(ageBaseWW, learnedDelta, offsetMin, extras) {
    var en = isEn();
    var rows = [{ label: en ? 'Age baseline' : 'Referencia por edad', min: ageBaseWW, isBase: true }];
    if (learnedDelta) rows.push({ label: en ? 'Learned from history' : 'Aprendido de su historial', min: learnedDelta });
    if (offsetMin) rows.push({ label: en ? 'Manual calibration' : 'Calibración manual', min: offsetMin });
    for (var i = 0; i < extras.length; i++) {
      if (extras[i] && extras[i].min) {
        rows.push({ label: extras[i].label, min: extras[i].min });
      }
    }
    return rows;
  }

  function weightedMean(samples) {
    var sumW = 0;
    var sumV = 0;
    for (var i = 0; i < samples.length; i++) {
      sumV += samples[i].val * samples[i].weight;
      sumW += samples[i].weight;
    }
    return sumW > 0 ? { mean: sumV / sumW, weightSum: sumW } : null;
  }

  function napQualityWeight(nap, isLastNapOfMulti) {
    if (!nap) return 1.0;
    if (nap.quality === 'Tranquila') return 1.8;
    if (nap.quality === 'Inquieta') return 0.35;
    if (nap.quality === 'Corta') return 0.55;
    var durMin = nap.endMs ? (nap.endMs - nap.startMs) / MIN_MS : 0;
    if (durMin >= 50) return 1.25;
    if (durMin > 0 && durMin < 35 && !isLastNapOfMulti) return 0.55;
    return 1.0;
  }

  /**
   * Bayesian-shrunk personal wake window & nap duration learning over last 14 days.
   * Weights wake windows by how well the resulting nap went (Tranquila / >=50m vs Corta / Inquieta).
   */
  function learnFromHistory(entries, birthDateStr, nowMs, forcedNapCount, sleepNeedOffsetMin, dayTags) {
    var refMs = nowMs || Date.now();
    var ageDays = getAgeInDays(birthDateStr, refMs);
    var baseline = getAgeBaseline(ageDays, forcedNapCount);
    var baseWWs = baseline.wakeWindows;
    var baseMeanWW = baseline.totalWakeMin / baseWWs.length;
    var baseMeanNap = baseline.totalDaySleepMin / Math.max(1, baseline.napCount);
    var offsetMin = Number(sleepNeedOffsetMin) || 0;

    var todayKey = toLocalDateKey(refMs);
    var slotSamples = { first: [], middle: [], last: [], all: [] };
    var napSamples = [];
    var wakeMins = [];
    var bedtimeMins = [];
    var rawCount = 0;
    var goodNapCount = 0;
    var roughNapCount = 0;
    var excludedDaysCount = 0;

    for (var d = 13; d >= 0; d--) {
      var dayKey = addDaysToKey(todayKey, -d);
      if (dayTags && dayTags[dayKey]) {
        excludedDaysCount++;
        continue;
      }
      var recencyWeight = d <= 2 ? 2.0 : 1.0;
      var anchor = findDayWakeAnchor(dayKey, entries, null);
      var naps = getDayCompletedNaps(dayKey, entries);
      var night = getDayNightBedtime(dayKey, entries);

      if (!anchor.wakeIsEstimated) {
        var wDate = new Date(anchor.wakeMs);
        var wh = wDate.getHours();
        if (wh >= 4 && wh <= 12) {
          wakeMins.push(wh * 60 + wDate.getMinutes());
        }
      }

      if (night) {
        var nDate = new Date(night.startMs);
        var nh = nDate.getHours();
        if (nh >= 18) bedtimeMins.push(nh * 60 + nDate.getMinutes());
        else if (nh < 4) bedtimeMins.push((nh + 24) * 60 + nDate.getMinutes());
      }

      // Collect valid nap durations & quality counts
      for (var n = 0; n < naps.length; n++) {
        var dur = (naps[n].endMs - naps[n].startMs) / MIN_MS;
        if (dur >= 10 && dur <= 240) {
          napSamples.push({ val: dur, weight: recencyWeight });
        }
        var qwCount = napQualityWeight(naps[n], n === naps.length - 1 && naps.length >= 2);
        if (qwCount > 1.05) goodNapCount++;
        else if (qwCount < 0.95) roughNapCount++;
      }

      if (naps.length === 0) continue;

      if (!anchor.wakeIsEstimated) {
        var ww0 = (naps[0].startMs - anchor.wakeMs) / MIN_MS;
        if (ww0 >= 25 && ww0 <= baseMeanWW * 1.85) {
          var q0 = napQualityWeight(naps[0], naps.length >= 2 && naps.length === 1);
          var w0 = recencyWeight * q0;
          slotSamples.first.push({ val: ww0, weight: w0 });
          slotSamples.all.push({ val: ww0, weight: w0 });
          rawCount++;
        }
      }

      for (var k = 1; k < naps.length; k++) {
        var wwk = (naps[k].startMs - naps[k - 1].endMs) / MIN_MS;
        if (wwk >= 25 && wwk <= baseMeanWW * 1.85) {
          var qk = napQualityWeight(naps[k], k === naps.length - 1 && naps.length >= 2);
          var wk = recencyWeight * qk;
          slotSamples.middle.push({ val: wwk, weight: wk });
          slotSamples.all.push({ val: wwk, weight: wk });
          rawCount++;
        }
      }

      if (night && naps.length >= baseline.napCount) {
        var lastNap = naps[naps.length - 1];
        var wwl = (night.startMs - lastNap.endMs) / MIN_MS;
        var maxLastWW = baseWWs[baseWWs.length - 1] * 1.38;
        if (wwl >= 25 && wwl <= maxLastWW) {
          slotSamples.last.push({ val: wwl, weight: recencyWeight });
          slotSamples.all.push({ val: wwl, weight: recencyWeight });
          rawCount++;
        }
      }
    }

    var allStat = weightedMean(slotSamples.all);
    var firstStat = weightedMean(slotSamples.first);
    var midStat = weightedMean(slotSamples.middle);
    var lastStat = weightedMean(slotSamples.last);
    var napStat = weightedMean(napSamples);
    var rawOverallRatio = allStat ? (allStat.mean / baseMeanWW) : 1;

    var learnedWWs = [];
    for (var idx = 0; idx < baseWWs.length; idx++) {
      var baseVal = baseWWs[idx];
      var slotType = idx === 0 ? 'first' : (idx === baseWWs.length - 1 ? 'last' : 'middle');
      var specificStat = slotType === 'first' ? firstStat : (slotType === 'last' ? lastStat : midStat);
      var overallRatio = slotType === 'last' ? Math.min(1.03, rawOverallRatio) : rawOverallRatio;

      // Blend specific slot stat with overall tendency if slot has few samples
      var targetObs = baseVal;
      var effWeight = 0;
      if (specificStat && allStat) {
        var slotShare = clamp(specificStat.weightSum / (specificStat.weightSum + 3), 0, 1);
        targetObs = lerp(baseVal * overallRatio, specificStat.mean, slotShare);
        effWeight = Math.min(0.70, (specificStat.weightSum + allStat.weightSum * 0.35) / (specificStat.weightSum + allStat.weightSum * 0.35 + 5));
      } else if (allStat) {
        targetObs = baseVal * overallRatio;
        effWeight = Math.min(0.55, allStat.weightSum / (allStat.weightSum + 6));
      }

      var blended = Math.round(lerp(baseVal, targetObs, effWeight)) + offsetMin;
      var maxClamp = slotType === 'last' ? Math.round(baseVal * 1.25) : Math.round(baseVal * 1.55);
      learnedWWs.push(clamp(blended, Math.round(baseVal * 0.60), maxClamp));
    }

    // Ensure non-decreasing progressive tendency across naps, without forcing last bedtime window up against direct evidence
    for (var p = 1; p < learnedWWs.length; p++) {
      var isLastSlot = p === learnedWWs.length - 1;
      if (isLastSlot && lastStat && lastStat.weightSum >= 2) continue;
      var dropTol = isLastSlot ? 20 : 10;
      if (learnedWWs[p] < learnedWWs[p - 1] - dropTol) {
        learnedWWs[p] = Math.round((learnedWWs[p] + learnedWWs[p - 1]) / 2);
      }
    }

    var learnedDurs = [];
    var napEffWeight = napStat ? Math.min(0.70, napStat.weightSum / (napStat.weightSum + 5)) : 0;
    var napRatio = napStat ? (napStat.mean / baseMeanNap) : 1;
    for (var j = 0; j < baseline.napDurations.length; j++) {
      var bDur = baseline.napDurations[j];
      var obsDur = bDur * napRatio;
      learnedDurs.push(clamp(Math.round(lerp(bDur, obsDur, napEffWeight)), 20, 180));
    }

    var confidence = 'baseline';
    if (rawCount >= 10) confidence = 'high';
    else if (rawCount >= 4) confidence = 'medium';

    var typicalWakeMin = null;
    if (wakeMins.length >= 3) {
      wakeMins.sort(function (a, b) { return a - b; });
      var wMid = Math.floor(wakeMins.length / 2);
      typicalWakeMin = wakeMins.length % 2 === 1 ? wakeMins[wMid] : Math.round((wakeMins[wMid - 1] + wakeMins[wMid]) / 2);
    }
    var typicalBedtimeMin = null;
    if (bedtimeMins.length >= 3) {
      bedtimeMins.sort(function (a, b) { return a - b; });
      var bMid = Math.floor(bedtimeMins.length / 2);
      typicalBedtimeMin = bedtimeMins.length % 2 === 1 ? bedtimeMins[bMid] : Math.round((bedtimeMins[bMid - 1] + bedtimeMins[bMid]) / 2);
    }

    return {
      baseline: baseline,
      wakeWindows: learnedWWs,
      napDurations: learnedDurs,
      sampleCount: rawCount,
      confidence: confidence,
      observedStats: {
        firstWW: firstStat ? Math.round(firstStat.mean) : null,
        middleWW: midStat ? Math.round(midStat.mean) : null,
        lastWW: lastStat ? Math.round(lastStat.mean) : null,
        avgNapDur: napStat ? Math.round(napStat.mean) : null,
        typicalWakeMin: typicalWakeMin,
        typicalBedtimeMin: typicalBedtimeMin,
        goodNapCount: goodNapCount,
        roughNapCount: roughNapCount,
        excludedDaysCount: excludedDaysCount
      }
    };
  }

  /**
   * Computes sleep-pressure wake window adjustment based on previous nap length.
   */
  function computeNapPressureAdjustment(prevNapDurMin, baseWW) {
    if (prevNapDurMin === null || prevNapDurMin === undefined) {
      return { adjMin: 0, reason: null };
    }
    var en = isEn();
    if (prevNapDurMin < 38) {
      var shorten = Math.round(Math.min(25, Math.min(baseWW * 0.25, (42 - prevNapDurMin) * 0.65)));
      if (shorten >= 4) {
        return { adjMin: -shorten, reason: en ? 'Short nap' : 'Siesta corta' };
      }
    } else if (prevNapDurMin > 100) {
      var lengthen = Math.round(Math.min(20, Math.min(baseWW * 0.15, (prevNapDurMin - 95) * 0.25)));
      if (lengthen >= 4) {
        return { adjMin: lengthen, reason: en ? 'Long nap' : 'Siesta larga' };
      }
    }
    return { adjMin: 0, reason: null };
  }

  /**
   * Predicts the full schedule for `dayKey` given state, current timestamp `nowMs`, and optional `simOpts`.
   */
  function predictDaySchedule(dayKey, state, nowMs, simOpts) {
    var now = nowMs || Date.now();
    var todayKey = toLocalDateKey(now);
    var isToday = dayKey === todayKey;
    var profile = state.profile || {};
    var entries = state.entries || [];
    var active = state.activeSession || null;
    var offsetMin = Number(profile.sleepNeedOffsetMin) || 0;
    var simStartOff = (isToday && simOpts) ? clamp(Math.round(Number(simOpts.startOffsetMin) || 0), -60, 60) : 0;
    var simDurOff = (isToday && simOpts) ? clamp(Math.round(Number(simOpts.durOffsetMin) || 0), -45, 60) : 0;

    var overrideNaps = state.dayNapOverrides && state.dayNapOverrides[dayKey];
    var profileTargetNaps = typeof profile.targetNaps === 'number' ? profile.targetNaps : null;
    var forcedNapCount = (typeof overrideNaps === 'number') ? overrideNaps : profileTargetNaps;
    var isAutoNapCount = forcedNapCount === null || forcedNapCount === undefined;

    var learned = learnFromHistory(entries, profile.birthDate, now, forcedNapCount, profile.sleepNeedOffsetMin, state.dayTags);
    var targetNaps = learned.baseline.napCount;
    var spreadMin = learned.baseline.sweetSpotSpreadMin;

    var defaultWakeUsed = profile.defaultWakeTime || '07:15';
    if ((!profile.defaultWakeTime || profile.defaultWakeTime === '07:15') && learned.observedStats.typicalWakeMin !== null) {
      var tw = learned.observedStats.typicalWakeMin;
      defaultWakeUsed = pad2(Math.floor(tw / 60)) + ':' + pad2(tw % 60);
    }
    var anchor = findDayWakeAnchor(dayKey, entries, defaultWakeUsed);
    var completedNaps = getDayCompletedNaps(dayKey, entries);
    var nightBedEntry = getDayNightBedtime(dayKey, entries);
    var prevNight = findPreviousNightEntry(dayKey, entries);

    // Early morning wake protection ("Protección madrugón")
    var habitualWakeMs = timeStringToMs(dayKey, defaultWakeUsed);
    var earlyWakeCutoffMs = timeStringToMs(dayKey, '06:45');
    var madrugonStretch = 0;
    if (!anchor.wakeIsEstimated && anchor.wakeMs < earlyWakeCutoffMs && (habitualWakeMs - anchor.wakeMs) >= 35 * MIN_MS) {
      var earlyByMin = (habitualWakeMs - anchor.wakeMs) / MIN_MS;
      madrugonStretch = Math.min(25, Math.round(earlyByMin * 0.35));
    }

    // Fragmented previous night adjustment ("Noche movida")
    var roughNightAdj = 0;
    if (prevNight && ((prevNight.awakeMinutes || 0) >= 25 || (prevNight.nightWakes || 0) >= 3)) {
      var awakeBasis = (prevNight.awakeMinutes || 0) || (prevNight.nightWakes || 0) * 12;
      roughNightAdj = -clamp(Math.round(awakeBasis * 0.25), 8, 22);
    }

    var nextDayKey = addDaysToKey(dayKey, 1);
    var activeNapForDay = (active && active.type === 'nap' && (isToday || toLocalDateKey(active.startMs) === dayKey)) ? active : null;
    var activeNightForDay = (active && active.type === 'night' && (
      (toLocalDateKey(active.startMs) === dayKey && new Date(active.startMs).getHours() >= 15) ||
      (toLocalDateKey(active.startMs) === nextDayKey && new Date(active.startMs).getHours() < 4)
    )) ? active : null;
    var activeNightFromYesterday = (active && active.type === 'night' && isToday && !activeNightForDay) ? active : null;

    var hasTrustedTargetBed = Boolean(
      learned.observedStats.typicalBedtimeMin !== null ||
      (profile.targetBedtime && profile.targetBedtime !== '20:00')
    );
    var targetBedMs;
    if ((!profile.targetBedtime || profile.targetBedtime === '20:00') && learned.observedStats.typicalBedtimeMin !== null) {
      targetBedMs = parseLocalDateKey(dayKey).getTime() + learned.observedStats.typicalBedtimeMin * MIN_MS;
    } else {
      targetBedMs = timeStringToMs(dayKey, profile.targetBedtime || '20:00');
      if (targetBedMs < anchor.wakeMs + 6 * 3600000) {
        targetBedMs += DAY_MS;
      }
    }

    var timeline = [];
    timeline.push({
      kind: 'wake',
      status: anchor.wakeIsEstimated ? 'estimated' : 'completed',
      timeMs: anchor.wakeMs,
      isEstimated: anchor.wakeIsEstimated,
      source: anchor.wakeSource,
      entry: anchor.wakeSource === 'wake_entry' ? anchor.wakeEntry : null
    });

    var prevWakeMs = anchor.wakeMs;
    var prevNapDurMin = null;
    var lastAdjInfo = { adjMin: 0, reason: null };
    var nextPredictedNap = null;
    var activeNapItem = null;
    var completedNapTotalMin = 0;
    var expectedCompletedNapMin = 0;
    var predictedNapTotalMin = 0;
    var completedWakeMin = 0;
    var expectedPriorWakeMin = 0;
    var en = isEn();

    var totalSlots = Math.max(targetNaps, completedNaps.length + (activeNapForDay ? 1 : 0));

    for (var i = 0; i < totalSlots; i++) {
      var wwIdx = Math.min(i, learned.wakeWindows.length - 2);
      var baseWW = learned.wakeWindows[wwIdx];
      var ageBaseWW = learned.baseline.wakeWindows[Math.min(wwIdx, learned.baseline.wakeWindows.length - 1)];
      var learnedDelta = baseWW - ageBaseWW - offsetMin;
      var napExtras = [];
      var adjInfo = computeNapPressureAdjustment(prevNapDurMin, baseWW);
      if (adjInfo.adjMin) {
        napExtras.push({ label: adjInfo.reason, min: adjInfo.adjMin });
      }
      if (i === 0 && madrugonStretch > 0) {
        var earlyLbl = en ? 'Early wake protection' : 'Protección madrugón';
        adjInfo = { adjMin: adjInfo.adjMin + madrugonStretch, reason: earlyLbl };
        napExtras.push({ label: earlyLbl, min: madrugonStretch });
      }
      if (i === 0 && roughNightAdj < 0) {
        var roughLbl = en ? 'Rough night' : 'Noche movida';
        adjInfo = {
          adjMin: adjInfo.adjMin + roughNightAdj,
          reason: adjInfo.reason ? (adjInfo.reason + ' · ' + roughLbl) : roughLbl
        };
        napExtras.push({ label: roughLbl, min: roughNightAdj });
      }

      var deficitSoFar = completedNaps.length >= 2 ? (expectedCompletedNapMin - completedNapTotalMin) : 0;
      if (i >= completedNaps.length && deficitSoFar >= 35) {
        var debtAdj = -Math.round(Math.min(20, (deficitSoFar - 25) * 0.35));
        if (debtAdj <= -4) {
          var debtLbl = en ? 'Sleep debt today' : 'Deuda de sueño hoy';
          adjInfo = {
            adjMin: adjInfo.adjMin + debtAdj,
            reason: adjInfo.reason ? (adjInfo.reason + ' · ' + debtLbl) : debtLbl
          };
          napExtras.push({ label: debtLbl, min: debtAdj });
        }
      }

      var minSafeWW = Math.max(30, Math.round(baseWW * 0.72));
      var effectiveWW = Math.max(minSafeWW, baseWW + adjInfo.adjMin);
      var expectedDur = learned.napDurations[Math.min(i, learned.napDurations.length - 1)] || 45;

      if (i < completedNaps.length) {
        var nap = completedNaps[i];
        var durMin = Math.max(1, Math.round((nap.endMs - nap.startMs) / MIN_MS));
        var priorWW = Math.max(0, Math.round((nap.startMs - prevWakeMs) / MIN_MS));
        completedNapTotalMin += durMin;
        expectedCompletedNapMin += expectedDur;
        completedWakeMin += priorWW;
        expectedPriorWakeMin += baseWW;
        timeline.push({
          kind: 'nap',
          status: 'completed',
          index: i + 1,
          startMs: nap.startMs,
          endMs: nap.endMs,
          durationMin: durMin,
          priorWakeMin: priorWW,
          entry: nap
        });
        prevWakeMs = nap.endMs;
        prevNapDurMin = durMin;
        lastAdjInfo = computeNapPressureAdjustment(durMin, learned.wakeWindows[Math.min(i + 1, learned.wakeWindows.length - 1)]);
      } else if (i === completedNaps.length && activeNapForDay) {
        var elapsedActMin = Math.max(0, (now - activeNapForDay.startMs) / MIN_MS);
        var expectedEndMs = activeNapForDay.startMs + expectedDur * MIN_MS;
        var projectedEndMs = now >= expectedEndMs ? (now + 5 * MIN_MS) : expectedEndMs;
        var projectedDurMin = Math.round((projectedEndMs - activeNapForDay.startMs) / MIN_MS);
        var priorActWW = Math.max(0, Math.round((activeNapForDay.startMs - prevWakeMs) / MIN_MS));
        predictedNapTotalMin += projectedDurMin;
        activeNapItem = {
          kind: 'nap',
          status: 'active',
          index: i + 1,
          startMs: activeNapForDay.startMs,
          expectedEndMs: expectedEndMs,
          projectedEndMs: projectedEndMs,
          expectedDurMin: expectedDur,
          elapsedMin: elapsedActMin,
          priorWakeMin: priorActWW,
          entry: activeNapForDay
        };
        timeline.push(activeNapItem);
        prevWakeMs = projectedEndMs;
        prevNapDurMin = projectedDurMin;
        lastAdjInfo = { adjMin: 0, reason: null };
      } else {
        if (nightBedEntry || activeNightForDay) break;

        var idealStartMs = prevWakeMs + effectiveWW * MIN_MS;
        var lastWWBase = learned.wakeWindows[learned.wakeWindows.length - 1];
        var latestBridgeStart = targetBedMs - 85 * MIN_MS;
        var minBedFinishCutoff = targetBedMs - 55 * MIN_MS;
        var isBridgeNap = false;
        var usedDur = expectedDur;

        // Bedtime protection: avoid predicting a full late nap right before bedtime
        if (idealStartMs > latestBridgeStart || idealStartMs + expectedDur * MIN_MS > minBedFinishCutoff) {
          var remainingToEarliestBed = (targetBedMs - 45 * MIN_MS - prevWakeMs) / MIN_MS;
          if (isAutoNapCount && i >= 1 && remainingToEarliestBed <= lastWWBase * 1.35) {
            break;
          }
          // Needs a short micro-bridge nap to survive until bedtime without severe overtiredness
          if (idealStartMs < targetBedMs - 65 * MIN_MS) {
            isBridgeNap = true;
            usedDur = clamp(Math.round((targetBedMs - 60 * MIN_MS - idealStartMs) / MIN_MS), 15, 25);
          } else {
            break;
          }
        }

        var isSimTarget = !nextPredictedNap && (simStartOff !== 0 || simDurOff !== 0);
        if (isSimTarget) {
          idealStartMs += simStartOff * MIN_MS;
          usedDur = clamp(usedDur + simDurOff, 15, 160);
          if (simStartOff !== 0) {
            napExtras.push({ label: en ? 'Start simulation' : 'Simulación inicio', min: simStartOff });
          }
        }

        var wStartMs = idealStartMs - spreadMin * MIN_MS;
        var wEndMs = idealStartMs + spreadMin * MIN_MS;
        predictedNapTotalMin += usedDur;

        var actualWW = Math.round((idealStartMs - prevWakeMs) / MIN_MS);
        var predItem = {
          kind: 'nap',
          status: 'predicted',
          index: i + 1,
          startMs: idealStartMs,
          endMs: idealStartMs + usedDur * MIN_MS,
          windowStartMs: wStartMs,
          windowEndMs: wEndMs,
          expectedDurMin: usedDur,
          wakeWindowMin: actualWW,
          baseWakeWindowMin: baseWW,
          adjustmentMin: actualWW - baseWW,
          adjustmentReason: adjInfo.reason,
          breakdown: buildWWBreakdown(ageBaseWW, learnedDelta, offsetMin, napExtras),
          isBridgeNap: isBridgeNap
        };
        timeline.push(predItem);
        if (!nextPredictedNap) nextPredictedNap = predItem;

        prevWakeMs = predItem.endMs;
        prevNapDurMin = usedDur;
        lastAdjInfo = computeNapPressureAdjustment(usedDur, lastWWBase);
      }
    }

    // Auto sleep-debt bridge nap when multiple short naps leave a wide gap to bedtime
    var sleepDeficitMin = completedNaps.length >= 2 ? (expectedCompletedNapMin - completedNapTotalMin) : 0;
    if (isAutoNapCount && !nightBedEntry && !activeNightForDay && sleepDeficitMin >= 45 && !nextPredictedNap) {
      var lastWWForDebt = learned.wakeWindows[learned.wakeWindows.length - 1];
      var bridgeStartMs = prevWakeMs + Math.round(lastWWForDebt * 0.80) * MIN_MS;
      var gapToBedMin = (targetBedMs - prevWakeMs) / MIN_MS;
      if (gapToBedMin > lastWWForDebt * 1.15 && bridgeStartMs < targetBedMs - 70 * MIN_MS) {
        var bridgeDur = clamp(Math.round((targetBedMs - 60 * MIN_MS - bridgeStartMs) / MIN_MS), 20, 25);
        var bridgeItem = {
          kind: 'nap',
          status: 'predicted',
          index: completedNaps.length + (activeNapItem ? 1 : 0) + 1,
          startMs: bridgeStartMs,
          endMs: bridgeStartMs + bridgeDur * MIN_MS,
          windowStartMs: bridgeStartMs - spreadMin * MIN_MS,
          windowEndMs: bridgeStartMs + spreadMin * MIN_MS,
          expectedDurMin: bridgeDur,
          wakeWindowMin: Math.round((bridgeStartMs - prevWakeMs) / MIN_MS),
          baseWakeWindowMin: lastWWForDebt,
          adjustmentMin: -Math.round(lastWWForDebt * 0.20),
          adjustmentReason: en ? 'Sleep debt today' : 'Deuda de sueño hoy',
          isBridgeNap: true
        };
        timeline.push(bridgeItem);
        if (!nextPredictedNap) nextPredictedNap = bridgeItem;
        predictedNapTotalMin += bridgeDur;
        prevWakeMs = bridgeItem.endMs;
        prevNapDurMin = bridgeDur;
      }
    }

    // Bedtime prediction or logged night sleep
    var baseBedWW = learned.wakeWindows[learned.wakeWindows.length - 1];
    var ageBaseBedWW = learned.baseline.wakeWindows[learned.baseline.wakeWindows.length - 1];
    var learnedBedDelta = baseBedWW - ageBaseBedWW - offsetMin;
    var bedExtras = [];
    var bedAdj = computeNapPressureAdjustment(prevNapDurMin, baseBedWW);
    if (bedAdj.adjMin > 10) {
      bedAdj = { adjMin: 10, reason: bedAdj.reason };
    }
    if (bedAdj.adjMin) {
      bedExtras.push({ label: bedAdj.reason, min: bedAdj.adjMin });
    }
    if (sleepDeficitMin >= 35) {
      var bedDebtAdj = -Math.round(Math.min(20, (sleepDeficitMin - 25) * 0.35));
      if (bedDebtAdj <= -4) {
        var bedDebtLbl = en ? 'Sleep debt today' : 'Deuda de sueño hoy';
        bedAdj = {
          adjMin: bedAdj.adjMin + bedDebtAdj,
          reason: bedAdj.reason ? (bedAdj.reason + ' · ' + bedDebtLbl) : bedDebtLbl
        };
        bedExtras.push({ label: bedDebtLbl, min: bedDebtAdj });
      }
    }
    var wakeExcessMin = completedNaps.length >= 1 ? (completedWakeMin - expectedPriorWakeMin) : 0;
    if (wakeExcessMin >= 20) {
      var wakePressureAdj = -Math.round(Math.min(35, (wakeExcessMin - 10) * 0.45));
      if (wakePressureAdj <= -4) {
        var wakeAccLbl = en ? 'Accumulated wake today' : 'Vigilia acumulada hoy';
        bedAdj = {
          adjMin: bedAdj.adjMin + wakePressureAdj,
          reason: bedAdj.reason ? (bedAdj.reason + ' · ' + wakeAccLbl) : wakeAccLbl
        };
        bedExtras.push({ label: wakeAccLbl, min: wakePressureAdj });
      }
    }
    var minSafeBedWW = Math.max(45, Math.round(baseBedWW * 0.72));
    var effectiveBedWW = Math.max(minSafeBedWW, baseBedWW + bedAdj.adjMin);
    var rawBedMs = prevWakeMs + effectiveBedWW * MIN_MS;
    var diffToTargetMin = (targetBedMs - rawBedMs) / MIN_MS;
    var circadianNudgeMin = 0;
    if (diffToTargetMin < 0 && (hasTrustedTargetBed ? diffToTargetMin >= -150 : diffToTargetMin >= -60)) {
      circadianNudgeMin = clamp(Math.round(diffToTargetMin * 0.35), -30, 0);
    } else if (diffToTargetMin > 0 && diffToTargetMin <= 60) {
      circadianNudgeMin = clamp(Math.round(diffToTargetMin * 0.30), 0, 15);
    }
    var minBedMs = prevWakeMs + minSafeBedWW * MIN_MS;
    var predictedBedMs = Math.max(minBedMs, rawBedMs + circadianNudgeMin * MIN_MS);
    var actualBedNudge = Math.round((predictedBedMs - rawBedMs) / MIN_MS);
    if (actualBedNudge) {
      bedExtras.push({ label: en ? 'Circadian nudge' : 'Ajuste circadiano', min: actualBedNudge });
    }

    var bedItem;
    if (nightBedEntry) {
      bedItem = {
        kind: 'bedtime',
        status: 'completed',
        startMs: nightBedEntry.startMs,
        endMs: nightBedEntry.endMs || null,
        priorWakeMin: Math.max(0, Math.round((nightBedEntry.startMs - prevWakeMs) / MIN_MS)),
        entry: nightBedEntry
      };
    } else if (activeNightForDay) {
      bedItem = {
        kind: 'bedtime',
        status: 'active',
        startMs: activeNightForDay.startMs,
        priorWakeMin: Math.max(0, Math.round((activeNightForDay.startMs - prevWakeMs) / MIN_MS)),
        entry: activeNightForDay
      };
    } else {
      bedItem = {
        kind: 'bedtime',
        status: 'predicted',
        startMs: predictedBedMs,
        windowStartMs: predictedBedMs - spreadMin * MIN_MS,
        windowEndMs: predictedBedMs + spreadMin * MIN_MS,
        wakeWindowMin: Math.round((predictedBedMs - prevWakeMs) / MIN_MS),
        adjustmentMin: bedAdj.adjMin + actualBedNudge,
        adjustmentReason: bedAdj.reason,
        breakdown: buildWWBreakdown(ageBaseBedWW, learnedBedDelta, offsetMin, bedExtras)
      };
    }
    timeline.push(bedItem);

    // Live status summary (meaningful for today)
    var mode = 'awake';
    var elapsedMin = Math.max(0, (now - prevWakeMs) / MIN_MS);
    var nextEvent = null;
    var currentWakeWindowMin = effectiveBedWW;
    var sweetSpotState = 'early';
    var progressPct = 0;

    if (activeNapItem) {
      mode = 'sleeping_nap';
      elapsedMin = Math.max(0, (now - activeNapItem.startMs) / MIN_MS);
      currentWakeWindowMin = activeNapItem.expectedDurMin;
      progressPct = clamp((elapsedMin / Math.max(15, activeNapItem.expectedDurMin)) * 100, 0, 100);
      var napIdealMs = activeNapItem.expectedEndMs || activeNapItem.projectedEndMs;
      nextEvent = {
        kind: 'wake_from_nap',
        label: en ? 'Estimated wake' : 'Despertar estimado',
        idealMs: napIdealMs,
        windowStartMs: napIdealMs - 10 * MIN_MS,
        windowEndMs: napIdealMs + 10 * MIN_MS,
        countdownMin: (napIdealMs - now) / MIN_MS,
        isOvertime: now > napIdealMs,
        adjustmentMin: 0,
        adjustmentReason: null
      };
    } else if (activeNightForDay || activeNightFromYesterday) {
      var nightAct = activeNightForDay || activeNightFromYesterday;
      mode = 'sleeping_night';
      elapsedMin = Math.max(0, (now - nightAct.startMs) / MIN_MS);
      currentWakeWindowMin = learned.baseline.nightSleepMin;
      progressPct = clamp((elapsedMin / Math.max(60, learned.baseline.nightSleepMin)) * 100, 0, 100);
      nextEvent = {
        kind: 'wake_morning',
        label: en ? 'Night sleep in progress' : 'Sueño nocturno en curso',
        idealMs: nightAct.startMs + learned.baseline.nightSleepMin * MIN_MS,
        countdownMin: (nightAct.startMs + learned.baseline.nightSleepMin * MIN_MS - now) / MIN_MS,
        adjustmentMin: 0,
        adjustmentReason: null
      };
    } else if (nightBedEntry) {
      mode = 'night_logged';
      elapsedMin = 0;
      nextEvent = null;
    } else if (nextPredictedNap) {
      mode = 'awake';
      // Elapsed since last wake (morning wake or last completed nap)
      var lastWakeAnchorMs = completedNaps.length > 0 ? completedNaps[completedNaps.length - 1].endMs : anchor.wakeMs;
      elapsedMin = Math.max(0, (now - lastWakeAnchorMs) / MIN_MS);
      currentWakeWindowMin = nextPredictedNap.wakeWindowMin;
      progressPct = clamp((elapsedMin / Math.max(15, currentWakeWindowMin)) * 100, 0, 115);

      if (now > nextPredictedNap.windowEndMs) sweetSpotState = 'overtired';
      else if (now >= nextPredictedNap.windowStartMs) sweetSpotState = 'sweetspot';
      else if (now >= nextPredictedNap.windowStartMs - 18 * MIN_MS) sweetSpotState = 'approaching';
      else sweetSpotState = 'early';

      nextEvent = {
        kind: 'nap',
        index: nextPredictedNap.index,
        label: nextPredictedNap.isBridgeNap
          ? (en ? 'Bridge catnap' : 'Microsiesta puente')
          : ((en ? 'Nap ' : 'Siesta ') + nextPredictedNap.index),
        idealMs: nextPredictedNap.startMs,
        windowStartMs: nextPredictedNap.windowStartMs,
        windowEndMs: nextPredictedNap.windowEndMs,
        countdownMin: (nextPredictedNap.startMs - now) / MIN_MS,
        expectedDurMin: nextPredictedNap.expectedDurMin,
        wakeWindowMin: nextPredictedNap.wakeWindowMin,
        adjustmentMin: nextPredictedNap.adjustmentMin,
        adjustmentReason: nextPredictedNap.adjustmentReason,
        breakdown: nextPredictedNap.breakdown || [],
        isBridgeNap: nextPredictedNap.isBridgeNap
      };
    } else {
      // No more naps left today -> heading to bedtime
      mode = 'awake';
      var lastWakeMs2 = completedNaps.length > 0 ? completedNaps[completedNaps.length - 1].endMs : anchor.wakeMs;
      elapsedMin = Math.max(0, (now - lastWakeMs2) / MIN_MS);
      currentWakeWindowMin = Math.max(45, Math.round((bedItem.startMs - lastWakeMs2) / MIN_MS));
      progressPct = clamp((elapsedMin / Math.max(30, currentWakeWindowMin)) * 100, 0, 115);

      if (now > bedItem.windowEndMs) sweetSpotState = 'overtired';
      else if (now >= bedItem.windowStartMs) sweetSpotState = 'sweetspot';
      else if (now >= bedItem.windowStartMs - 20 * MIN_MS) sweetSpotState = 'approaching';
      else sweetSpotState = 'early';

      nextEvent = {
        kind: 'bedtime',
        label: en ? 'Bedtime' : 'Hora de dormir',
        idealMs: bedItem.startMs,
        windowStartMs: bedItem.windowStartMs,
        windowEndMs: bedItem.windowEndMs,
        countdownMin: (bedItem.startMs - now) / MIN_MS,
        wakeWindowMin: currentWakeWindowMin,
        adjustmentMin: bedItem.adjustmentMin,
        adjustmentReason: bedItem.adjustmentReason,
        breakdown: bedItem.breakdown || []
      };
    }

    return {
      dayKey: dayKey,
      isToday: isToday,
      dayTag: (state.dayTags && state.dayTags[dayKey]) || '',
      mode: mode,
      elapsedMin: elapsedMin,
      lastWakeMs: completedNaps.length > 0 ? completedNaps[completedNaps.length - 1].endMs : anchor.wakeMs,
      wakeIsEstimated: anchor.wakeIsEstimated,
      currentWakeWindowMin: currentWakeWindowMin,
      progressPct: progressPct,
      sweetSpotState: sweetSpotState,
      nextEvent: nextEvent,
      timeline: timeline,
      learned: learned,
      isAutoNapCount: isAutoNapCount,
      targetNaps: targetNaps,
      recommendedNaps: learned.baseline.recommendedNaps,
      sleepDebtAlert: sleepDeficitMin >= 35 ? { deficitMin: Math.round(sleepDeficitMin) } : null,
      totals: {
        completedNaps: completedNaps.length,
        completedNapMin: completedNapTotalMin,
        predictedTotalNapMin: completedNapTotalMin + predictedNapTotalMin
      }
    };
  }

  /**
   * Computes daily summaries & Napper-style timeline rows for the last `daysCount` days.
   */
  function computeStats(entries, daysCount, nowMs) {
    var count = daysCount || 7;
    var now = nowMs || Date.now();
    var todayKey = toLocalDateKey(now);
    var dayRows = [];

    var totalNaps = 0;
    var totalNapMin = 0;
    var daysWithNaps = 0;
    var wwSum = 0;
    var wwCount = 0;

    for (var offset = count - 1; offset >= 0; offset--) {
      var dk = addDaysToKey(todayKey, -offset);
      var dObj = parseLocalDateKey(dk);
      var dayStartMs = dObj.getTime();
      var anchor = findDayWakeAnchor(dk, entries, null);
      var naps = getDayCompletedNaps(dk, entries);
      var night = getDayNightBedtime(dk, entries);

      var napPills = [];
      var dayNapSum = 0;
      for (var i = 0; i < naps.length; i++) {
        var dur = Math.max(1, Math.round((naps[i].endMs - naps[i].startMs) / MIN_MS));
        var startMin = (naps[i].startMs - dayStartMs) / MIN_MS;
        var endMin = (naps[i].endMs - dayStartMs) / MIN_MS;
        napPills.push({
          startMin: startMin,
          endMin: endMin,
          durMin: dur
        });
        dayNapSum += dur;

        if (i === 0 && !anchor.wakeIsEstimated) {
          var ww0 = (naps[0].startMs - anchor.wakeMs) / MIN_MS;
          if (ww0 >= 25 && ww0 <= 480) {
            wwSum += ww0;
            wwCount++;
          }
        } else if (i > 0) {
          var wwk = (naps[i].startMs - naps[i - 1].endMs) / MIN_MS;
          if (wwk >= 25 && wwk <= 480) {
            wwSum += wwk;
            wwCount++;
          }
        }
      }

      if (naps.length > 0) {
        daysWithNaps++;
        totalNaps += naps.length;
        totalNapMin += dayNapSum;
      }

      var en = isEn();
      var shortLabels = en ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
      var label = offset === 0 ? (en ? 'Today' : 'Hoy') : (shortLabels[dObj.getDay()] + ' ' + dObj.getDate());

      dayRows.push({
        dayKey: dk,
        label: label,
        wakeMinOfDay: !anchor.wakeIsEstimated ? (anchor.wakeMs - dayStartMs) / MIN_MS : null,
        naps: napPills,
        bedtimeMinOfDay: night ? (night.startMs - dayStartMs) / MIN_MS : null,
        totalNapMin: dayNapSum
      });
    }

    return {
      daysCount: count,
      dayRows: dayRows,
      daysWithNaps: daysWithNaps,
      avgNapsPerDay: daysWithNaps > 0 ? Math.round((totalNaps / daysWithNaps) * 10) / 10 : 0,
      avgTotalNapMin: daysWithNaps > 0 ? Math.round(totalNapMin / daysWithNaps) : 0,
      avgSingleNapMin: totalNaps > 0 ? Math.round(totalNapMin / totalNaps) : 0,
      avgWakeWindowMin: wwCount > 0 ? Math.round(wwSum / wwCount) : 0
    };
  }

  /**
   * Detects whether recent 7-10 day patterns suggest dropping a nap (e.g. 4->3, 3->2, 2->1).
   */
  function detectNapTransition(entries, birthDateStr, nowMs, targetBedtime) {
    var now = nowMs || Date.now();
    var ageDays = getAgeInDays(birthDateStr, now);
    var baseline = getAgeBaseline(ageDays);
    var fromNaps = baseline.recommendedNaps;
    var toNaps = Math.max(1, fromNaps - 1);

    if (fromNaps < 2) {
      return {
        status: 'stable',
        daysLogged: 0,
        fromNaps: 1,
        toNaps: 1,
        reasons: []
      };
    }

    var todayKey = toLocalDateKey(now);
    var baseMeanWW = baseline.totalWakeMin / baseline.wakeWindows.length;
    var wwSamples = [];
    var fewerNapDays = 0;
    var shortLastNapDurs = [];
    var lateBedOffsets = [];
    var daysLogged = 0;

    for (var d = 1; d <= 10; d++) {
      var dk = addDaysToKey(todayKey, -d);
      var anchor = findDayWakeAnchor(dk, entries, null);
      var naps = getDayCompletedNaps(dk, entries);
      var night = getDayNightBedtime(dk, entries);

      if (naps.length === 0) continue;
      daysLogged++;

      if (!anchor.wakeIsEstimated) {
        var ww0 = (naps[0].startMs - anchor.wakeMs) / MIN_MS;
        if (ww0 >= 25 && ww0 <= baseMeanWW * 1.9) wwSamples.push(ww0);
      }
      for (var k = 1; k < naps.length; k++) {
        var wwk = (naps[k].startMs - naps[k - 1].endMs) / MIN_MS;
        if (wwk >= 25 && wwk <= baseMeanWW * 1.9) wwSamples.push(wwk);
      }
      if (night) {
        var lastNapEnd = naps[naps.length - 1].endMs;
        var wwl = (night.startMs - lastNapEnd) / MIN_MS;
        if (wwl >= 25 && wwl <= baseMeanWW * 1.9) wwSamples.push(wwl);

        var tBedMs = timeStringToMs(dk, targetBedtime || '20:00');
        if (tBedMs < anchor.wakeMs + 6 * 3600000) tBedMs += DAY_MS;
        lateBedOffsets.push((night.startMs - tBedMs) / MIN_MS);
      }

      if (d <= 7 && naps.length <= toNaps && (!anchor.wakeIsEstimated || night)) {
        fewerNapDays++;
      }

      if (naps.length >= fromNaps) {
        var ln = naps[naps.length - 1];
        shortLastNapDurs.push((ln.endMs - ln.startMs) / MIN_MS);
      }
    }

    if (daysLogged < 5) {
      return {
        status: 'insufficient',
        daysLogged: daysLogged,
        fromNaps: fromNaps,
        toNaps: toNaps,
        reasons: []
      };
    }

    var reasons = [];
    var en = isEn();
    if (wwSamples.length >= 5) {
      var wwSum = 0;
      for (var s = 0; s < wwSamples.length; s++) wwSum += wwSamples[s];
      var avgWW = wwSum / wwSamples.length;
      if (avgWW >= baseMeanWW * 1.12) {
        reasons.push(en
          ? ('Average wake windows (' + formatDuration(avgWW) + ') exceed the ' + fromNaps + '-nap reference by ' + Math.round(((avgWW / baseMeanWW) - 1) * 100) + '%.')
          : ('Sus ventanas medias (' + formatDuration(avgWW) + ') superan un ' + Math.round(((avgWW / baseMeanWW) - 1) * 100) + '% la referencia de ' + fromNaps + ' siestas.'));
      }
    }

    if (fewerNapDays >= 3) {
      reasons.push(en
        ? (fewerNapDays + ' of the last 7 days already naturally settled at ' + toNaps + ' naps.')
        : (fewerNapDays + ' de los últimos 7 días ya hizo ' + toNaps + ' siestas de forma natural.'));
    }

    var hasShortLast = false;
    if (shortLastNapDurs.length >= 3) {
      var lnSum = 0;
      for (var m = 0; m < shortLastNapDurs.length; m++) lnSum += shortLastNapDurs[m];
      if ((lnSum / shortLastNapDurs.length) < 32) hasShortLast = true;
    }
    var hasLateBed = false;
    if (lateBedOffsets.length >= 3) {
      var bSum = 0;
      for (var b = 0; b < lateBedOffsets.length; b++) bSum += lateBedOffsets[b];
      if ((bSum / lateBedOffsets.length) >= 20) hasLateBed = true;
    }
    if (hasShortLast || hasLateBed) {
      reasons.push(hasShortLast
        ? (en ? 'The last nap is getting shorter (<32m) or harder to settle for.' : 'La última siesta se está acortando (<32m) o cuesta conciliarla.')
        : (en ? 'Bedtime has shifted more than 20m past the target.' : 'La hora de dormir se está retrasando más de 20m respecto al objetivo.'));
    }

    var isTransition = reasons.length >= 2 || (fewerNapDays >= 4 && reasons.length >= 1);
    return {
      status: isTransition ? 'transition' : 'stable',
      daysLogged: daysLogged,
      fromNaps: fromNaps,
      toNaps: toNaps,
      reasons: reasons
    };
  }

  /**
   * Actionable sleep insights over the last `daysCount` days (places, optimal calm-nap WW, 24h totals, fragmented nights).
   */
  function computeInsights(entries, birthDateStr, daysCount, nowMs) {
    var count = daysCount || 14;
    var now = nowMs || Date.now();
    var todayKey = toLocalDateKey(now);
    var baseline = getAgeBaseline(getAgeInDays(birthDateStr, now));
    var expected24h = baseline.totalDaySleepMin + baseline.nightSleepMin;

    var placeMap = {};
    var bestNapWWs = [];
    var total24hList = [];
    var roughNightsCount = 0;
    var roughAwakeSum = 0;

    for (var offset = count - 1; offset >= 0; offset--) {
      var dk = addDaysToKey(todayKey, -offset);
      var anchor = findDayWakeAnchor(dk, entries, null);
      var naps = getDayCompletedNaps(dk, entries);
      var night = getDayNightBedtime(dk, entries);

      var dayNapSum = 0;
      for (var i = 0; i < naps.length; i++) {
        var n = naps[i];
        var dur = (n.endMs - n.startMs) / MIN_MS;
        if (dur < 10 || dur > 240) continue;
        dayNapSum += dur;

        if (n.place) {
          if (!placeMap[n.place]) placeMap[n.place] = { sum: 0, count: 0 };
          placeMap[n.place].sum += dur;
          placeMap[n.place].count++;
        }

        if (n.quality === 'Tranquila' || (dur >= 55 && n.quality !== 'Inquieta')) {
          var prevEnd = i === 0 ? (!anchor.wakeIsEstimated ? anchor.wakeMs : null) : naps[i - 1].endMs;
          if (prevEnd) {
            var priorWW = (n.startMs - prevEnd) / MIN_MS;
            if (priorWW >= 25 && priorWW <= 480) bestNapWWs.push(priorWW);
          }
        }
      }

      if (night && night.endMs) {
        var nightDur = (night.endMs - night.startMs) / MIN_MS;
        var netNight = Math.max(0, nightDur - (night.awakeMinutes || 0));
        if (nightDur >= 240 && nightDur <= 900 && naps.length > 0) {
          total24hList.push(dayNapSum + netNight);
        }
        if ((night.awakeMinutes || 0) >= 20 || (night.nightWakes || 0) >= 2) {
          roughNightsCount++;
          roughAwakeSum += (night.awakeMinutes || 0);
        }
      }
    }

    var placeStats = Object.keys(placeMap).map(function (pl) {
      return {
        place: pl,
        count: placeMap[pl].count,
        avgDurMin: Math.round(placeMap[pl].sum / placeMap[pl].count)
      };
    });
    placeStats.sort(function (a, b) { return b.avgDurMin - a.avgDurMin; });

    var bestNapWWMin = null;
    if (bestNapWWs.length >= 2) {
      var bSum = 0;
      for (var bi = 0; bi < bestNapWWs.length; bi++) bSum += bestNapWWs[bi];
      bestNapWWMin = Math.round(bSum / bestNapWWs.length);
    }

    var avgTotal24hMin = null;
    if (total24hList.length >= 1) {
      var tSum = 0;
      for (var ti = 0; ti < total24hList.length; ti++) tSum += total24hList[ti];
      avgTotal24hMin = Math.round(tSum / total24hList.length);
    }

    return {
      placeStats: placeStats,
      bestNapWWMin: bestNapWWMin,
      avgTotal24hMin: avgTotal24hMin,
      recommended24hMin: expected24h - 60,
      recommended24hMax: expected24h + 60,
      roughNightsCount: roughNightsCount,
      avgNightAwakeMin: roughNightsCount > 0 ? Math.round(roughAwakeSum / roughNightsCount) : 0
    };
  }

  /**
   * Generates concise, age- and streak-aware contextual guidance cards (up to 2).
   */
  function computeGuidance(entries, birthDateStr, nowMs, dayTags) {
    var now = nowMs || Date.now();
    var ageDays = getAgeInDays(birthDateStr, now);
    var cards = [];
    var en = isEn();

    if (ageDays >= 105 && ageDays <= 140) {
      cards.push({
        icon: '🌱',
        title: en ? 'Sleep maturation (4 months)' : 'Maduración del sueño (4 meses)',
        body: en
          ? 'Sleep cycles shift to ~35–45 min phases. Temporary short naps are normal; prioritize calm wind-downs and dim light.'
          : 'Los ciclos pasan a fases de ~35–45 min. Es habitual ver siestas cortas temporales; prioriza ventanas suaves y luz tenue.',
        tone: 'info'
      });
    } else if (ageDays >= 225 && ageDays <= 275) {
      cards.push({
        icon: '🌱',
        title: en ? '8–9 month milestone' : 'Etapa de 8–9 meses',
        body: en
          ? 'Separation anxiety and crawling can temporarily shift naps or early wakes. The 3 → 2 nap transition stabilizes around now.'
          : 'La ansiedad por separación y el gateo suelen mover horarios o despertar en la madrugada. La transición 3 → 2 siestas se consolida aquí.',
        tone: 'info'
      });
    } else if (ageDays >= 345 && ageDays <= 410) {
      cards.push({
        icon: '🌱',
        title: en ? '12 month stage' : 'Etapa de los 12 meses',
        body: en
          ? 'Many babies resist a nap for a few days without being ready for 1 nap yet. Keep 2 naps unless signals persist 7+ days.'
          : 'Muchos bebés rechazan puntualmente una siesta durante unos días sin estar aún listos para pasar a 1 sola. Mantén 2 siestas salvo señal clara 7+ días.',
        tone: 'info'
      });
    } else if (ageDays >= 510 && ageDays <= 580) {
      cards.push({
        icon: '🌱',
        title: en ? '18 month stage' : 'Etapa de los 18 meses',
        body: en
          ? 'Growing independence and language bursts can trigger bedtime resistance, even though they still need a ~1h 30m midday nap.'
          : 'Mayor autonomía y lengua en explosión: puede resistirse al acostar aunque siga necesitando su siesta de mediodía (~1h 30m).',
        tone: 'info'
      });
    }

    var todayKey = toLocalDateKey(now);
    var recentNaps = [];
    var recentRoughNights = 0;
    var recentCalmNaps = 0;

    for (var d = 0; d <= 5; d++) {
      var dk = addDaysToKey(todayKey, -d);
      if (dayTags && dayTags[dk]) continue;
      var naps = getDayCompletedNaps(dk, entries);
      for (var i = 0; i < naps.length; i++) {
        var dur = (naps[i].endMs - naps[i].startMs) / MIN_MS;
        recentNaps.push(dur);
        if (naps[i].quality === 'Tranquila' || (dur >= 50 && naps[i].quality !== 'Inquieta')) {
          recentCalmNaps++;
        }
      }
      var night = getDayNightBedtime(dk, entries);
      if (night && ((night.awakeMinutes || 0) >= 25 || (night.nightWakes || 0) >= 3)) {
        recentRoughNights++;
      }
    }

    var lastFourShort = 0;
    var slice4 = recentNaps.slice(0, 4);
    for (var j = 0; j < slice4.length; j++) {
      if (slice4[j] > 5 && slice4[j] < 38) lastFourShort++;
    }

    if (ageDays >= 150 && slice4.length >= 3 && lastFourShort >= 3) {
      cards.push({
        icon: '⚡',
        title: en ? 'Short nap streak' : 'Racha de siestas cortas',
        body: en
          ? (lastFourShort + ' of the last ' + slice4.length + ' naps were under 38 min. Try adjusting ±10m in Quick calibration to find their sweet spot.')
          : ('Lleváis ' + lastFourShort + ' de las últimas ' + slice4.length + ' siestas por debajo de 38 min. Prueba ajustar ±10m en Calibración rápida para dar con su punto.'),
        tone: 'warn'
      });
    } else if (recentRoughNights >= 2) {
      cards.push({
        icon: '🌙',
        title: en ? 'Multiple restless nights' : 'Varias noches movidas seguidas',
        body: en
          ? 'After fragmented nights, the engine gently shortens the first wake window to prevent morning overtiredness.'
          : 'Al acumular desvelos nocturnos, el algoritmo acorta suavemente su 1ª ventana para evitar sobrecansancio matutino.',
        tone: 'warn'
      });
    } else if (recentCalmNaps >= 4) {
      cards.push({
        icon: '✨',
        title: en ? 'Steady rhythm this week' : 'Ritmo muy estable esta semana',
        body: en
          ? (recentCalmNaps + ' calm or consolidated naps in recent days. Current wake windows fit their rhythm well.')
          : (recentCalmNaps + ' siestas consolidadas o tranquilas en los últimos días. Las ventanas actuales encajan muy bien con su ritmo.'),
        tone: 'good'
      });
    }

    return cards.slice(0, 2);
  }

  global.SiestaEngine = {
    MIN_MS: MIN_MS,
    DAY_MS: DAY_MS,
    toLocalDateKey: toLocalDateKey,
    parseLocalDateKey: parseLocalDateKey,
    addDaysToKey: addDaysToKey,
    timeStringToMs: timeStringToMs,
    msToTimeString: msToTimeString,
    formatTime: formatTime,
    formatDuration: formatDuration,
    formatCountdown: formatCountdown,
    formatTimerHMS: formatTimerHMS,
    formatDateLabelEs: formatDateLabelEs,
    getAgeInDays: getAgeInDays,
    formatAgeEs: formatAgeEs,
    getAgeBaseline: getAgeBaseline,
    learnFromHistory: learnFromHistory,
    predictDaySchedule: predictDaySchedule,
    computeStats: computeStats,
    computeInsights: computeInsights,
    computeGuidance: computeGuidance,
    detectNapTransition: detectNapTransition
  };
})(window);
