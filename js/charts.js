(function (global) {
  'use strict';

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isEn() {
    return Boolean(global.SiestaI18n && typeof global.SiestaI18n.isEn === 'function' && global.SiestaI18n.isEn());
  }

  function trTag(val) {
    if (global.SiestaI18n && typeof global.SiestaI18n.translateTag === 'function') {
      return global.SiestaI18n.translateTag(val);
    }
    return String(val || '');
  }

  function renderWakeRing(opts) {
    var pct = Math.max(0, Math.min(100, opts.progressPct || 0));
    var r = 88;
    var cx = 110;
    var cy = 110;
    var circ = 2 * Math.PI * r;
    var dashOffset = circ * (1 - pct / 100);

    var state = opts.sweetSpotState || 'early';
    var gradId = 'ringGrad_' + (opts.isSleeping ? 'sleep' : state);
    var c1 = '#60A5FA';
    var c2 = '#A78BFA';
    if (opts.isSleeping) {
      c1 = '#A78BFA';
      c2 = '#7DD3FC';
    } else if (state === 'sweetspot') {
      c1 = '#34D399';
      c2 = '#6EE7B7';
    } else if (state === 'approaching') {
      c1 = '#A78BFA';
      c2 = '#6EE7B7';
    } else if (state === 'overtired') {
      c1 = '#FBBF24';
      c2 = '#FB7185';
    }

    var angleRad = (-90 + (pct / 100) * 360) * (Math.PI / 180);
    var dotX = cx + r * Math.cos(angleRad);
    var dotY = cy + r * Math.sin(angleRad);
    var liveAttr = opts.liveAttr ? (' ' + opts.liveAttr) : '';

    return (
      '<div class="wake-ring-wrap ' + (opts.isSleeping ? 'is-sleeping' : '') + '">' +
        '<svg class="wake-ring-svg" viewBox="0 0 220 220" aria-hidden="true">' +
          '<defs>' +
            '<linearGradient id="' + gradId + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
              '<stop offset="0%" stop-color="' + c1 + '"/>' +
              '<stop offset="100%" stop-color="' + c2 + '"/>' +
            '</linearGradient>' +
          '</defs>' +
          '<circle class="ring-track" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke-width="14"/>' +
          '<circle class="ring-progress" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="url(#' + gradId + ')" stroke-width="14" stroke-linecap="round" ' +
            'stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>' +
          (pct > 2 ? '<circle class="ring-dot" cx="' + dotX.toFixed(2) + '" cy="' + dotY.toFixed(2) + '" r="7" fill="' + c2 + '"/>' : '') +
        '</svg>' +
        '<div class="wake-ring-center">' +
          '<div class="ring-top-label">' + esc(opts.centerTop) + '</div>' +
          '<div class="ring-main-value"' + liveAttr + '>' + esc(opts.centerMain) + '</div>' +
          '<div class="ring-sub-label">' + esc(opts.centerSub) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderRhythmTimeline(dayRows) {
    if (!dayRows || dayRows.length === 0) {
      return '<div class="empty-chart">' + (isEn() ? 'Not enough data yet.' : 'Sin datos suficientes todavía.') + '</div>';
    }

    var minHour = 6;
    var maxHour = 24.5;
    var minMin = minHour * 60;
    var spanMin = (maxHour - minHour) * 60;

    var leftPad = 48;
    var rightPad = 14;
    var topPad = 24;
    var rowH = 26;
    var width = 360;
    var plotW = width - leftPad - rightPad;
    var height = topPad + dayRows.length * rowH + 12;

    function xForMin(m) {
      var clamped = Math.max(minMin, Math.min(maxHour * 60, m));
      return leftPad + ((clamped - minMin) / spanMin) * plotW;
    }

    var ticks = [6, 9, 12, 15, 18, 21, 24];
    var gridHtml = '';
    for (var t = 0; t < ticks.length; t++) {
      var hx = xForMin(ticks[t] * 60).toFixed(1);
      var lbl = ticks[t] === 24 ? '00h' : ((ticks[t] < 10 ? '0' : '') + ticks[t] + 'h');
      gridHtml += '<line x1="' + hx + '" y1="' + (topPad - 4) + '" x2="' + hx + '" y2="' + (height - 8) + '" class="chart-grid-line"/>';
      gridHtml += '<text x="' + hx + '" y="14" text-anchor="middle" class="chart-axis-text">' + lbl + '</text>';
    }

    var rowsHtml = '';
    for (var i = 0; i < dayRows.length; i++) {
      var row = dayRows[i];
      var yTop = topPad + i * rowH;
      var yMid = yTop + rowH / 2;

      rowsHtml += '<g class="chart-day-hit" data-action="jump-day" data-day="' + esc(row.dayKey) + '" role="button" tabindex="0" aria-label="' + (isEn() ? 'View ' : 'Ver ') + esc(row.label) + '">';
      rowsHtml += '<rect x="0" y="' + yTop.toFixed(1) + '" width="' + width + '" height="' + rowH + '" fill="transparent"/>';
      rowsHtml += '<text x="4" y="' + (yMid + 4).toFixed(1) + '" class="chart-row-label">' + esc(row.label) + '</text>';
      rowsHtml += '<line x1="' + leftPad + '" y1="' + yMid.toFixed(1) + '" x2="' + (width - rightPad) + '" y2="' + yMid.toFixed(1) + '" class="chart-row-track"/>';

      if (row.wakeMinOfDay !== null && row.wakeMinOfDay !== undefined) {
        var wx = xForMin(row.wakeMinOfDay).toFixed(1);
        rowsHtml += '<circle cx="' + wx + '" cy="' + yMid.toFixed(1) + '" r="4" class="chart-wake-dot"/>';
      }

      for (var j = 0; j < row.naps.length; j++) {
        var n = row.naps[j];
        var nx = xForMin(n.startMin);
        var nx2 = xForMin(n.endMin);
        var nw = Math.max(5, nx2 - nx);
        rowsHtml += '<rect x="' + nx.toFixed(1) + '" y="' + (yMid - 7).toFixed(1) + '" width="' + nw.toFixed(1) + '" height="14" rx="5" class="chart-nap-pill"/>';
      }

      if (row.bedtimeMinOfDay !== null && row.bedtimeMinOfDay !== undefined) {
        var bx = xForMin(row.bedtimeMinOfDay).toFixed(1);
        rowsHtml += '<circle cx="' + bx + '" cy="' + yMid.toFixed(1) + '" r="4" class="chart-bed-dot"/>';
      }
      rowsHtml += '</g>';
    }

    return (
      '<svg class="rhythm-svg" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + (isEn() ? 'Daily nap rhythm' : 'Ritmo diario de siestas') + '">' +
        gridHtml +
        rowsHtml +
      '</svg>'
    );
  }

  function renderDailyTotalsChart(dayRows) {
    if (!dayRows || dayRows.length === 0) {
      return '<div class="empty-chart">' + (isEn() ? 'Not enough data yet.' : 'Sin datos suficientes todavía.') + '</div>';
    }

    var width = 360;
    var height = 152;
    var leftPad = 30;
    var rightPad = 10;
    var topPad = 16;
    var bottomPad = 24;
    var plotW = width - leftPad - rightPad;
    var plotH = height - topPad - bottomPad;

    var maxMin = 240;
    var sumActive = 0;
    var countActive = 0;
    for (var i = 0; i < dayRows.length; i++) {
      if (dayRows[i].totalNapMin > maxMin) maxMin = dayRows[i].totalNapMin;
      if (dayRows[i].totalNapMin > 0) {
        sumActive += dayRows[i].totalNapMin;
        countActive++;
      }
    }
    maxMin = Math.ceil(maxMin / 60) * 60;
    if (maxMin < 180) maxMin = 180;

    var avgMin = countActive > 0 ? sumActive / countActive : 0;
    var step = plotW / dayRows.length;
    var barW = Math.min(24, Math.max(8, step * 0.56));

    var gridHtml = '';
    for (var h = 1; h * 60 <= maxMin; h++) {
      var gy = topPad + plotH - ((h * 60) / maxMin) * plotH;
      gridHtml += '<line x1="' + leftPad + '" y1="' + gy.toFixed(1) + '" x2="' + (width - rightPad) + '" y2="' + gy.toFixed(1) + '" class="chart-grid-line"/>';
      gridHtml += '<text x="' + (leftPad - 5) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" class="chart-axis-text">' + h + 'h</text>';
    }

    var barsHtml = '';
    for (var j = 0; j < dayRows.length; j++) {
      var r = dayRows[j];
      var colX = leftPad + j * step;
      var bh = (r.totalNapMin / maxMin) * plotH;
      var bx = colX + (step - barW) / 2;
      var by = topPad + plotH - bh;

      barsHtml += '<g class="chart-day-hit" data-action="jump-day" data-day="' + esc(r.dayKey) + '" role="button" tabindex="0" aria-label="' + (isEn() ? 'View ' : 'Ver ') + esc(r.label) + '">';
      barsHtml += '<rect x="' + colX.toFixed(1) + '" y="' + topPad + '" width="' + step.toFixed(1) + '" height="' + (plotH + bottomPad) + '" fill="transparent"/>';
      if (r.totalNapMin > 0) {
        barsHtml += '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(3, bh).toFixed(1) + '" rx="4" class="chart-bar-fill"/>';
      } else {
        barsHtml += '<rect x="' + bx.toFixed(1) + '" y="' + (topPad + plotH - 3).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="3" rx="1.5" class="chart-bar-empty"/>';
      }

      if (dayRows.length <= 7 || j % 2 === 0 || j === dayRows.length - 1) {
        var cx = colX + step / 2;
        barsHtml += '<text x="' + cx.toFixed(1) + '" y="' + (height - 6) + '" text-anchor="middle" class="chart-axis-text">' + esc(r.label) + '</text>';
      }
      barsHtml += '</g>';
    }

    var avgLine = '';
    if (avgMin > 0) {
      var ay = topPad + plotH - (avgMin / maxMin) * plotH;
      avgLine = '<line x1="' + leftPad + '" y1="' + ay.toFixed(1) + '" x2="' + (width - rightPad) + '" y2="' + ay.toFixed(1) + '" class="chart-avg-line"/>';
    }

    return (
      '<svg class="totals-svg" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + (isEn() ? 'Daily nap totals' : 'Total diario de siestas') + '">' +
        gridHtml +
        barsHtml +
        avgLine +
      '</svg>'
    );
  }

  function renderProportionalDay(schedule, nowMs) {
    var E = global.SiestaEngine;
    if (!E || !schedule || !schedule.timeline) return '';

    var now = nowMs || Date.now();
    var dayStartMs = E.parseLocalDateKey(schedule.dayKey).getTime();
    var pxPerHour = 48;
    var pxPerMin = pxPerHour / 60;

    var wakeItem = null;
    var bedItem = null;
    for (var i = 0; i < schedule.timeline.length; i++) {
      if (schedule.timeline[i].kind === 'wake') wakeItem = schedule.timeline[i];
      if (schedule.timeline[i].kind === 'bedtime') bedItem = schedule.timeline[i];
    }

    var wakeHr = wakeItem ? Math.floor((wakeItem.timeMs - dayStartMs) / 3600000) : 7;
    var bedHr = bedItem ? Math.ceil((bedItem.startMs - dayStartMs) / 3600000) : 20;
    var minHour = Math.max(5, Math.min(7, wakeHr - 1));
    var maxHour = Math.min(25, Math.max(21, bedHr + 1));
    var totalHeight = (maxHour - minHour) * pxPerHour;

    function yForMs(ms) {
      var mins = (ms - dayStartMs) / E.MIN_MS - minHour * 60;
      return Math.max(0, Math.min(totalHeight - 8, mins * pxPerMin));
    }

    var en = isEn();
    var axisHtml = '';
    var gridHtml = '';
    for (var h = minHour; h <= maxHour; h++) {
      var topPx = (h - minHour) * pxPerHour;
      var dispH = h % 24;
      var lbl = (dispH < 10 ? '0' : '') + dispH + ':00';
      axisHtml += '<div class="scale-hour-lbl" style="top:' + topPx + 'px">' + lbl + '</div>';
      if (h < maxHour) {
        var slotStartMs = dayStartMs + h * 3600000;
        var slotEndMs = slotStartMs + 45 * E.MIN_MS;
        gridHtml += '<div class="scale-hour-line" style="top:' + topPx + 'px"></div>';
        gridHtml += '<button type="button" class="scale-hour-hit" style="top:' + topPx + 'px;height:' + pxPerHour + 'px" data-action="open-modal-prefill" data-type="nap" data-start="' + slotStartMs + '" data-end="' + slotEndMs + '" aria-label="' + (en ? 'Log nap at ' : 'Registrar siesta a las ') + lbl + '"></button>';
      }
    }

    var itemsHtml = '';
    for (var j = 0; j < schedule.timeline.length; j++) {
      var item = schedule.timeline[j];

      if (item.kind === 'wake') {
        var wy = yForMs(item.timeMs);
        var wAct = item.entry ? ('data-action="edit-entry" data-id="' + esc(item.entry.id) + '"') : 'data-action="open-modal" data-type="wake"';
        itemsHtml +=
          '<button type="button" class="scale-pin is-wake" style="top:' + wy.toFixed(1) + 'px" ' + wAct + '>' +
            '<span class="scale-pin-title">' + (en ? '☀️ Wake up' : '☀️ Despertar') + (item.isEstimated ? ' (est.)' : '') + '</span>' +
            '<span class="scale-pin-time">' + E.formatTime(item.timeMs) + '</span>' +
          '</button>';
      } else if (item.kind === 'nap') {
        if (item.status === 'completed') {
          var y1 = yForMs(item.startMs);
          var bh = Math.max(38, item.durationMin * pxPerMin);
          var qual = item.entry && item.entry.quality ? trTag(item.entry.quality) : '';
          var plc = item.entry && item.entry.place ? trTag(item.entry.place) : '';
          var tag = qual ? (' · ' + esc(qual)) : (plc ? (' · ' + esc(plc)) : '');
          itemsHtml +=
            '<button type="button" class="scale-block is-completed" style="top:' + y1.toFixed(1) + 'px;height:' + bh.toFixed(1) + 'px" data-action="edit-entry" data-id="' + esc(item.entry.id) + '">' +
              '<div class="scale-block-row">' +
                '<span class="scale-block-title">' + (en ? '💤 Nap ' : '💤 Siesta ') + item.index + tag + '</span>' +
                '<span class="scale-block-time">' + E.formatTime(item.startMs) + '–' + E.formatTime(item.endMs) + ' · ' + E.formatDuration(item.durationMin) + '</span>' +
              '</div>' +
            '</button>';
        } else if (item.status === 'active') {
          var actEndDisplayMs = item.expectedEndMs || item.projectedEndMs;
          var actVisualEndMs = Math.max(actEndDisplayMs, now);
          var ay = yForMs(item.startMs);
          var aDur = Math.max(30, Math.round((actVisualEndMs - item.startMs) / E.MIN_MS));
          var ah = Math.max(42, aDur * pxPerMin);
          itemsHtml +=
            '<button type="button" class="scale-block is-active" style="top:' + ay.toFixed(1) + 'px;height:' + ah.toFixed(1) + 'px" data-action="edit-active">' +
              '<div class="scale-block-row">' +
                '<span class="scale-block-title">' + (en ? '💤 Nap ' : '💤 Siesta ') + item.index + (en ? ' (in progress)' : ' (en curso)') + '</span>' +
                '<span class="scale-block-time">' + E.formatTime(item.startMs) + '–~' + E.formatTime(actEndDisplayMs) + '</span>' +
              '</div>' +
            '</button>';
        } else {
          var swTop = yForMs(item.windowStartMs);
          var swEnd = yForMs(item.windowEndMs);
          var swH = Math.max(18, swEnd - swTop);
          itemsHtml += '<div class="scale-sweetspot-band" style="top:' + swTop.toFixed(1) + 'px;height:' + swH.toFixed(1) + 'px"></div>';

          var py = yForMs(item.startMs);
          var ph = Math.max(44, item.expectedDurMin * pxPerMin);
          var pTitle = item.isBridgeNap
            ? ((en ? '⚡ Catnap (' : '⚡ Microsiesta (') + item.index + ')')
            : ((en ? '✨ Nap ' : '✨ Siesta ') + item.index + ' est.');
          itemsHtml +=
            '<button type="button" class="scale-block is-predicted" style="top:' + py.toFixed(1) + 'px;height:' + ph.toFixed(1) + 'px" data-action="open-modal-prefill" data-type="nap" data-start="' + item.startMs + '" data-end="' + item.endMs + '">' +
              '<div class="scale-block-row">' +
                '<span class="scale-block-title">' + esc(pTitle) + '</span>' +
                '<span class="scale-block-time">' + E.formatTime(item.startMs) + ' (~' + E.formatDuration(item.expectedDurMin) + ')</span>' +
              '</div>' +
            '</button>';
        }
      } else if (item.kind === 'bedtime') {
        var by = yForMs(item.startMs);
        var bAct = item.entry
          ? ('data-action="edit-entry" data-id="' + esc(item.entry.id) + '"')
          : (item.status === 'active'
            ? 'data-action="edit-active"'
            : ('data-action="open-modal-prefill" data-type="night" data-start="' + item.startMs + '"'));
        var bCls = item.status === 'completed' ? 'is-bed-done' : (item.status === 'active' ? 'is-active' : 'is-bed-pred');
        itemsHtml +=
          '<button type="button" class="scale-pin ' + bCls + '" style="top:' + by.toFixed(1) + 'px" ' + bAct + '>' +
            '<span class="scale-pin-title">' + (item.status === 'predicted' ? (en ? '🌙 Bedtime est.' : '🌙 Dormir est.') : (en ? '🌙 Bedtime' : '🌙 Dormir noche')) + '</span>' +
            '<span class="scale-pin-time">' + E.formatTime(item.startMs) + '</span>' +
          '</button>';
      }
    }

    var nowLineHtml = '';
    if (schedule.isToday) {
      var nowMins = (now - dayStartMs) / E.MIN_MS;
      if (nowMins >= minHour * 60 && nowMins <= maxHour * 60) {
        var ny = (nowMins - minHour * 60) * pxPerMin;
        nowLineHtml =
          '<div class="scale-now-line" style="top:' + ny.toFixed(1) + 'px" data-live-now-line="1" data-day-start-ms="' + dayStartMs + '" data-min-hour="' + minHour + '" data-px-per-min="' + pxPerMin + '">' +
            '<span class="scale-now-badge">' + (en ? 'Now · ' : 'Ahora · ') + E.formatTime(now) + '</span>' +
          '</div>';
      }
    }

    return (
      '<section class="scale-card">' +
        '<div class="scale-grid" style="height:' + totalHeight + 'px">' +
          '<div class="scale-axis">' + axisHtml + '</div>' +
          '<div class="scale-canvas">' +
            gridHtml +
            itemsHtml +
            nowLineHtml +
          '</div>' +
        '</div>' +
      '</section>'
    );
  }

  global.SiestaCharts = {
    renderWakeRing: renderWakeRing,
    renderRhythmTimeline: renderRhythmTimeline,
    renderDailyTotalsChart: renderDailyTotalsChart,
    renderProportionalDay: renderProportionalDay
  };
})(window);
