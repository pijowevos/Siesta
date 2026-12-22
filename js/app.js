(function (global) {
  'use strict';

  var E = global.SiestaEngine;
  var S = global.SiestaStore;
  var C = global.SiestaCharts;
  var N = global.SiestaNoise;
  var Y = global.SiestaSync;
  var I = global.SiestaImporter;
  var L = global.SiestaI18n;

  function tr(key, vars) {
    return (L && typeof L.t === 'function') ? L.t(key, vars) : key;
  }

  function trTag(val) {
    return (L && typeof L.translateTag === 'function') ? L.translateTag(val) : String(val || '');
  }

  function isEn() {
    return Boolean(L && typeof L.isEn === 'function' && L.isEn());
  }

  function haptic(ms) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(ms || 15); } catch (e) {}
    }
  }

  var ui = {
    tab: 'hoy', // 'hoy' | 'resumen' | 'ajustes'
    selectedDayKey: E.toLocalDateKey(Date.now()),
    lastTodayKey: E.toLocalDateKey(Date.now()),
    statsDays: 7,
    modal: null,
    toast: null,
    toastTimer: null,
    confirmReset: false,
    confirmCloudDelete: false,
    showSql: false,
    recentNapFeedback: null,
    notifiedKeys: {},
    pushSubscribed: false,
    lastActiveSig: null,
    showWhy: false,
    showForgot: false,
    showDayTags: false,
    guideAutoChecked: false,
    sim: { open: false, startOffsetMin: 0, durOffsetMin: 0 }
  };

  var currentSchedule = null;
  var lastScheduledReminderKey = '';

  function syncTodayRollover() {
    var nowKey = E.toLocalDateKey(Date.now());
    if (nowKey !== ui.lastTodayKey) {
      if (ui.selectedDayKey === ui.lastTodayKey) {
        ui.selectedDayKey = nowKey;
        ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      }
      ui.lastTodayKey = nowKey;
      return true;
    }
    return false;
  }

  function isEditingText() {
    var el = document.activeElement;
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function getActiveSignature(active) {
    return active ? (String(active.type || 'nap') + ':' + String(active.startMs)) : 'none';
  }

  function syncNativeNotification(state) {
    var nativeBridge = global.SiestaNative;
    if (!nativeBridge) return;
    try {
      if (state && state.activeSession) {
        if (typeof nativeBridge.setActiveSleep === 'function') {
          nativeBridge.setActiveSleep(
            String(state.activeSession.type || 'nap'),
            Number(state.activeSession.startMs),
            String((state.profile && state.profile.name) || '')
          );
        }
      } else if (typeof nativeBridge.clearActiveSleep === 'function') {
        nativeBridge.clearActiveSleep();
      }
    } catch (e) {}
  }

  function syncNativeWidget(state, schedule) {
    var nativeBridge = global.SiestaNative;
    if (!nativeBridge || typeof nativeBridge.updateWidgetState !== 'function') return;
    try {
      var active = state && state.activeSession;
      var babyName = (state && state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
      var nextLabel = (schedule && schedule.nextEvent && schedule.nextEvent.label) ? schedule.nextEvent.label : '';
      var nextTime = (schedule && schedule.nextEvent && schedule.nextEvent.idealMs) ? E.formatTime(schedule.nextEvent.idealMs) : '';
      nativeBridge.updateWidgetState(
        Boolean(active),
        active ? String(active.type || 'nap') : '',
        active ? Number(active.startMs) : 0,
        String(babyName),
        String(nextLabel),
        String(nextTime)
      );
    } catch (e) {}
  }

  function syncScheduledReminder(state, schedule) {
    var nativeBridge = global.SiestaNative;
    if (!nativeBridge || typeof nativeBridge.scheduleReminder !== 'function') return;
    try {
      if (!state || !state.settings || !state.settings.remindersEnabled || !schedule || !schedule.isToday || schedule.mode !== 'awake' || !schedule.nextEvent) {
        if (lastScheduledReminderKey !== '' && typeof nativeBridge.cancelReminder === 'function') {
          nativeBridge.cancelReminder();
          lastScheduledReminderKey = '';
        }
        return;
      }
      var lead = Number(state.settings.reminderLeadMin) || 15;
      var triggerMs = Math.round(schedule.nextEvent.idealMs - lead * E.MIN_MS);
      if (triggerMs <= Date.now() + 30000) {
        if (lastScheduledReminderKey !== '' && typeof nativeBridge.cancelReminder === 'function') {
          nativeBridge.cancelReminder();
          lastScheduledReminderKey = '';
        }
        return;
      }
      var key = String(triggerMs) + '|' + String(schedule.nextEvent.label || '');
      if (key === lastScheduledReminderKey) return;
      lastScheduledReminderKey = key;
      var title = '✨ ' + schedule.nextEvent.label + (isEn() ? ' in ' : ' en ') + lead + 'm';
      var body = (isEn() ? 'Est. time: ' : 'Hora estimada: ') + E.formatTime(schedule.nextEvent.idealMs) + (isEn() ? ' · Prepare routine' : ' · Prepara la rutina');
      nativeBridge.scheduleReminder(triggerMs, title, body);
    } catch (e) {}
  }

  function fireLocalNotification(title, body, tag) {
    if (global.SiestaNative && typeof global.SiestaNative.notifyEvent === 'function') {
      try {
        global.SiestaNative.notifyEvent(title, body);
        return Promise.resolve(true);
      } catch (e) {}
    }
    var opts = {
      body: body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: tag || 'siesta-alert',
      renotify: true
    };
    if (typeof navigator !== 'undefined' && navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === 'function') {
      return navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && typeof reg.showNotification === 'function') {
          return reg.showNotification(title, opts).then(function () { return true; });
        }
        if (typeof global.Notification !== 'undefined' && global.Notification.permission === 'granted') {
          new global.Notification(title, opts);
          return true;
        }
        return false;
      }).catch(function () {
        if (typeof global.Notification !== 'undefined' && global.Notification.permission === 'granted') {
          try { new global.Notification(title, opts); return true; } catch (e) {}
        }
        return false;
      });
    }
    if (typeof global.Notification !== 'undefined' && global.Notification.permission === 'granted') {
      try {
        new global.Notification(title, opts);
        return Promise.resolve(true);
      } catch (e) {}
    }
    return Promise.resolve(false);
  }

  function notifyLocalPartnerChange(prevSig, nextState) {
    var nextSig = getActiveSignature(nextState && nextState.activeSession);
    if (prevSig === null || nextSig === prevSig) {
      ui.lastActiveSig = nextSig;
      return;
    }
    var babyLabel = (nextState && nextState.profile && nextState.profile.name) ? nextState.profile.name : tr('baby_default');
    var title = '';
    var body = '';
    if (nextState && nextState.activeSession) {
      var isNight = nextState.activeSession.type === 'night';
      title = isNight ? tr('notif_remote_night_started') : tr('notif_remote_nap_started');
      body = tr('notif_remote_started_body', { name: babyLabel, time: E.formatTime(nextState.activeSession.startMs) });
    } else {
      title = tr('notif_remote_woke_title');
      body = tr('notif_remote_woke_body', { name: babyLabel });
    }
    ui.lastActiveSig = nextSig;

    if (global.SiestaNative && typeof global.SiestaNative.notifyEvent === 'function') {
      try { global.SiestaNative.notifyEvent(title, body); } catch (e) {}
    } else if (typeof global.Notification !== 'undefined' && global.Notification.permission === 'granted' && document.hidden) {
      try {
        new global.Notification(title, { body: body, icon: 'icons/icon-192.png' });
      } catch (e) {}
    }
    if (!document.hidden) {
      showToast(title + ' · ' + body, false);
    }
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyTheme(themePref) {
    var resolved = themePref || 'auto';
    if (resolved === 'auto') {
      resolved = (global.matchMedia && global.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
    document.documentElement.setAttribute('data-theme', resolved);
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'light' ? '#FAF8F5' : (resolved === 'oled' ? '#000000' : '#0D1221'));
    }
  }

  function getResolvedTheme(themePref) {
    if (themePref === 'light' || themePref === 'dark' || themePref === 'oled') return themePref;
    return (global.matchMedia && global.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
  }

  function showToast(message, undoAction) {
    if (ui.toastTimer) clearTimeout(ui.toastTimer);
    var act = undoAction === true ? 'undo-delete' : (typeof undoAction === 'string' ? undoAction : '');
    ui.toast = { message: message, undoAction: act };
    renderToastOnly();
    ui.toastTimer = setTimeout(function () {
      ui.toast = null;
      renderToastOnly();
    }, act ? 6000 : 5000);
  }

  function renderToastOnly() {
    var existing = document.getElementById('siesta-toast');
    if (existing) existing.remove();
    if (!ui.toast) return;
    var el = document.createElement('div');
    el.id = 'siesta-toast';
    el.className = 'toast';
    el.innerHTML =
      '<span>' + esc(ui.toast.message) + '</span>' +
      (ui.toast.undoAction ? '<button type="button" class="toast-undo" data-action="' + esc(ui.toast.undoAction) + '">' + esc(tr('undo_btn')) + '</button>' : '');
    document.body.appendChild(el);
  }

  function renderOnboarding(state) {
    var defaultBirth = E.addDaysToKey(E.toLocalDateKey(Date.now()), -180);
    return (
      '<main class="onboarding">' +
        '<div class="onboard-hero">' +
          '<img class="onboard-logo" src="icons/icon.svg" alt="Siesta">' +
          '<h1 class="onboard-title">Siesta</h1>' +
          '<p class="onboard-sub">' + esc(tr('ob_sub')) + '</p>' +
        '</div>' +
        '<form id="onboarding-join-form" class="card-panel form-stack">' +
          '<div class="panel-title">' + esc(tr('ob_join_title')) + '</div>' +
          '<div class="panel-sub">' + esc(tr('ob_join_sub')) + '</div>' +
          '<div class="row-2">' +
            '<input id="ob-family-code" class="input" type="text" maxlength="40" autocomplete="off" autocapitalize="characters" placeholder="' + esc(tr('ob_join_ph')) + '">' +
            '<button type="submit" id="ob-join-btn" class="btn-block primary">' + esc(tr('ob_join_btn')) + '</button>' +
          '</div>' +
        '</form>' +
        '<form id="onboarding-form" class="card-panel form-stack">' +
          '<div class="panel-title">' + esc(tr('ob_create_title')) + '</div>' +
          '<div class="field">' +
            '<label for="ob-name">' + esc(tr('ob_name_lbl')) + '</label>' +
            '<input id="ob-name" class="input" type="text" maxlength="30" placeholder="' + esc(tr('ob_name_ph')) + '">' +
          '</div>' +
          '<div class="field">' +
            '<label for="ob-birth">' + esc(tr('ob_birth_lbl')) + '</label>' +
            '<input id="ob-birth" class="input" type="date" required value="' + esc(defaultBirth) + '" max="' + esc(E.toLocalDateKey(Date.now())) + '">' +
          '</div>' +
          '<div class="field">' +
            '<label for="ob-wake">' + esc(tr('ob_wake_lbl')) + '</label>' +
            '<input id="ob-wake" class="input" type="time" value="07:15">' +
          '</div>' +
          '<button type="submit" class="primary-cta">' + esc(tr('ob_start_btn')) + '</button>' +
        '</form>' +
        '<button type="button" class="btn-block" data-action="open-guide">' + esc(tr('open_guide_btn')) + '</button>' +
        '<button type="button" class="btn-block" data-action="open-bdb-import">' + esc(tr('ob_import_bdb')) + '</button>' +
        '<button type="button" class="btn-block" data-action="load-demo">' + esc(tr('ob_demo_btn')) + '</button>' +
      '</main>'
    );
  }

  function renderHeader(state) {
    var todayKey = E.toLocalDateKey(Date.now());
    var ageText = E.formatAgeEs(state.profile.birthDate, Date.now());
    var babyName = state.profile.name ? state.profile.name : tr('baby_default');
    var babies = S.listBabies();
    var dateLabel = E.formatDateLabelEs(ui.selectedDayKey, todayKey);
    var resolvedTheme = getResolvedTheme(state.settings.theme);
    var themeIcon = resolvedTheme === 'dark' ? '🌙' : (resolvedTheme === 'oled' ? '🕯️' : '☀️');
    var nextDisabled = ui.selectedDayKey >= todayKey ? ' disabled' : '';

    return (
      '<header class="top-header">' +
        '<button type="button" class="baby-ident baby-ident-btn" data-action="open-baby-switcher" aria-label="' + esc(tr('aria_switch_baby')) + '">' +
          '<div class="baby-avatar" aria-hidden="true">🌙</div>' +
          '<div class="baby-title">' +
            '<div class="baby-name">' + esc(babyName) + '<span class="baby-caret">' + (babies.length > 1 ? ' ▾ (' + babies.length + ')' : ' ▾') + '</span></div>' +
            '<div class="baby-age">' + esc(ageText) + '</div>' +
          '</div>' +
        '</button>' +
        '<div class="header-controls">' +
          (ui.tab === 'hoy'
            ? '<div class="date-stepper">' +
                '<button type="button" class="icon-btn" data-action="prev-day" aria-label="' + esc(tr('aria_prev_day')) + '">‹</button>' +
                '<button type="button" class="date-pill-btn" data-action="go-today">' + esc(dateLabel) + '</button>' +
                '<button type="button" class="icon-btn" data-action="next-day" aria-label="' + esc(tr('aria_next_day')) + '"' + nextDisabled + '>›</button>' +
              '</div>'
            : '') +
          '<button type="button" class="theme-toggle-btn help-icon-btn" data-action="open-guide" aria-label="' + esc(tr('help_btn_label')) + '">?</button>' +
          '<button type="button" class="theme-toggle-btn" data-action="toggle-theme" aria-label="' + esc(tr('aria_toggle_theme')) + '">' + themeIcon + '</button>' +
        '</div>' +
      '</header>'
    );
  }

  function renderWakeBanner(schedule) {
    if (!schedule.isToday || !schedule.wakeIsEstimated || schedule.mode !== 'awake') return '';
    return (
      '<section class="wake-banner">' +
        '<div class="wake-banner-top">' +
          '<span>' + esc(tr('wake_banner_q')) + '</span>' +
          '<span class="panel-sub">' + esc(isEn() ? 'Improves 1st prediction' : 'Mejora la 1ª predicción') + '</span>' +
        '</div>' +
        '<div class="wake-chips">' +
          '<button type="button" class="chip-btn" data-action="quick-wake" data-offset="0">' + esc(tr('wake_now')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-wake" data-offset="-15">' + esc(tr('wake_ago', { min: 15 })) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-wake" data-offset="-30">' + esc(tr('wake_ago', { min: 30 })) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-wake-fixed" data-time="07:00">07:00</button>' +
          '<button type="button" class="chip-btn" data-action="open-modal" data-type="wake">' + esc(tr('wake_custom')) + '</button>' +
        '</div>' +
      '</section>'
    );
  }

  function renderNoiseControls(state, isSleeping) {
    if (!N) return '';
    var nState = N.getState();
    var showFull = isSleeping || nState.playing;
    if (!showFull) return '';

    var curType = nState.playing ? nState.type : (state.settings.noiseType || 'pink');
    var curVol = Math.round((nState.playing ? nState.volume : (state.settings.noiseVolume || 0.45)) * 100);
    var curTimer = nState.playing ? (Number(nState.timerMinutes) || 0) : (Number(state.settings.noiseTimerMin) || 0);
    var remLabel = (nState.playing && nState.remainingMin !== null) ? (' · ⏱ ' + nState.remainingMin + 'm') : '';

    var timerPills = [
      { m: 0, l: tr('noise_cont') },
      { m: 30, l: '30m' },
      { m: 60, l: '60m' }
    ].map(function (t) {
      return '<button type="button" class="nap-pill ' + (curTimer === t.m ? 'is-active' : '') + '" data-action="noise-timer" data-min="' + t.m + '">' + esc(t.l) + '</button>';
    }).join('');

    return (
      '<div class="noise-bar">' +
        '<div class="noise-row">' +
          '<span class="noise-title">' + (nState.playing ? ((isEn() ? '🔊 Sound playing' : '🔊 Sonido activo') + remLabel) : ('🔈 ' + tr('white_noise').replace(/^🔊\s*/, ''))) + '</span>' +
          '<button type="button" class="mini-btn ' + (nState.playing ? 'primary' : '') + '" data-action="noise-toggle">' +
            (nState.playing ? (isEn() ? '⏹ Pause' : '⏹ Pausar') : (isEn() ? '▶ Play' : '▶ Reproducir')) +
          '</button>' +
        '</div>' +
        '<div class="noise-row">' +
          '<div class="nap-count-pills">' +
            '<button type="button" class="nap-pill ' + (curType === 'pink' ? 'is-active' : '') + '" data-action="noise-type" data-noise="pink">' + esc(isEn() ? 'Pink' : 'Rosa') + '</button>' +
            '<button type="button" class="nap-pill ' + (curType === 'brown' ? 'is-active' : '') + '" data-action="noise-type" data-noise="brown">' + esc(isEn() ? 'Rain' : 'Lluvia') + '</button>' +
            '<button type="button" class="nap-pill ' + (curType === 'shush' ? 'is-active' : '') + '" data-action="noise-type" data-noise="shush">Shhh</button>' +
          '</div>' +
          '<input type="range" class="noise-slider" id="noise-vol" min="10" max="100" value="' + curVol + '" aria-label="' + esc(tr('noise_vol')) + '">' +
        '</div>' +
        '<div class="noise-row">' +
          '<span class="panel-sub">' + esc(isEn() ? 'Auto fade-out' : 'Apagado suave') + '</span>' +
          '<div class="nap-count-pills">' + timerPills + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderHeroCard(state, schedule) {
    if (!schedule.isToday) {
      var todayStr = E.formatDateLabelEs(schedule.dayKey, E.toLocalDateKey(Date.now()));
      var rightBtn = state.activeSession
        ? '<button type="button" class="btn-block primary" data-action="go-today">' + esc(tr('view_live_timer_btn')) + '</button>'
        : '<button type="button" class="btn-block primary" data-action="start-nap">' + esc(tr('start_nap')) + '</button>';
      return (
        '<section class="wake-banner">' +
          '<div class="wake-banner-top">' +
            '<span>' + esc(tr('past_day_viewing', { day: todayStr })) + '</span>' +
          '</div>' +
          '<div class="row-2">' +
            '<button type="button" class="btn-block" data-action="go-today">' + esc(tr('go_today_btn')) + '</button>' +
            rightBtn +
          '</div>' +
        '</section>'
      );
    }
    var now = Date.now();
    var mode = schedule.mode;
    var active = state.activeSession;
    var ringHtml = '';
    var sweetHtml = '';
    var primaryBtnHtml = '';
    var secondaryHtml = '';
    var isSleeping = mode === 'sleeping_nap' || mode === 'sleeping_night';

    if (isSleeping) {
      var isNight = mode === 'sleeping_night';
      var secElapsed = Math.max(0, Math.floor((now - active.startMs) / 1000));
      ringHtml = C.renderWakeRing({
        progressPct: schedule.progressPct,
        sweetSpotState: 'early',
        isSleeping: true,
        centerTop: isNight ? tr('night_sleep') : tr('nap_in_progress'),
        centerMain: E.formatTimerHMS(secElapsed),
        centerSub: tr('start_label', { time: E.formatTime(active.startMs) }),
        liveAttr: 'data-live="nap-elapsed"'
      });

      if (schedule.nextEvent) {
        var sleepCdText = (schedule.nextEvent.kind === 'wake_from_nap' && schedule.nextEvent.countdownMin < 0)
          ? ('+' + E.formatDuration(Math.abs(schedule.nextEvent.countdownMin)) + ' extra')
          : E.formatCountdown(schedule.nextEvent.countdownMin);
        sweetHtml =
          '<div class="sweetspot-panel">' +
            '<div class="sweetspot-top">' +
              '<span class="sweetspot-title">' + esc(schedule.nextEvent.label) + ': ' + E.formatTime(schedule.nextEvent.idealMs) + '</span>' +
              '<span class="sweetspot-countdown" data-live="countdown">' + esc(sleepCdText) + '</span>' +
            '</div>' +
            '<div class="sweetspot-window">' +
              '<span>' + esc(tr('est_duration')) + '</span>' +
              '<span>' + esc(E.formatDuration(schedule.currentWakeWindowMin)) + '</span>' +
            '</div>' +
          '</div>';
      }

      var isStaleNight = isNight && (schedule.elapsedMin >= 720 || (new Date(now).getHours() >= 10 && schedule.elapsedMin >= 540));
      primaryBtnHtml =
        (isStaleNight ? '<div class="routine-cue" style="margin-bottom:8px">' + esc(tr('stale_night_hint')) + '</div>' : '') +
        '<button type="button" class="primary-cta is-stop" data-action="stop-active">' +
          esc(isNight ? tr('stop_night') : tr('stop_nap')) +
        '</button>';

      secondaryHtml =
        '<div class="secondary-actions">' +
          '<button type="button" class="ghost-btn" data-action="nudge-active" data-delta="-10">' + esc(isEn() ? '-10m start' : '-10m inicio') + '</button>' +
          '<button type="button" class="ghost-btn" data-action="nudge-active" data-delta="-5">' + esc(isEn() ? '-5m start' : '-5m inicio') + '</button>' +
          '<button type="button" class="ghost-btn" data-action="edit-active">' + esc(tr('btn_adjust_time')) + '</button>' +
          '<button type="button" class="ghost-btn danger" data-action="cancel-active">' + esc(tr('btn_cancel')) + '</button>' +
        '</div>' +
        (isNight
          ? '<div class="night-wake-bar">' +
              '<div class="panel-head">' +
                '<span class="panel-sub">' + esc(isEn() ? 'Night wakings tonight' : 'Desvelos esta noche') + '</span>' +
                '<span class="panel-sub tabular">' + esc(tr('woke_up_count', { n: Number(active.nightWakes) || 0 })) + ' · ' + (Number(active.awakeMinutes) || 0) + 'm</span>' +
              '</div>' +
              '<div class="nudge-row">' +
                '<button type="button" class="nudge-btn" data-action="log-night-wake" data-min="10">' + esc(isEn() ? '+10m awake' : '+10m desvelo') + '</button>' +
                '<button type="button" class="nudge-btn" data-action="log-night-wake" data-min="20">' + esc(isEn() ? '+20m awake' : '+20m desvelo') + '</button>' +
                '<button type="button" class="nudge-btn" data-action="log-night-wake" data-min="30">' + esc(isEn() ? '+30m awake' : '+30m desvelo') + '</button>' +
              '</div>' +
            '</div>'
          : '');
    } else if (mode === 'night_logged') {
      ringHtml = C.renderWakeRing({
        progressPct: 100,
        sweetSpotState: 'sweetspot',
        isSleeping: true,
        centerTop: tr('good_night'),
        centerMain: '🌙',
        centerSub: tr('day_done')
      });
      primaryBtnHtml =
        '<button type="button" class="primary-cta" data-action="start-nap">' + esc(tr('start_nap')) + '</button>';
      secondaryHtml =
        '<div class="secondary-actions">' +
          '<button type="button" class="ghost-btn" data-action="open-modal" data-type="nap">' + esc(tr('past_nap')) + '</button>' +
          '<button type="button" class="ghost-btn" data-action="start-night">' + esc(tr('start_night')) + '</button>' +
        '</div>';
    } else {
      // Awake
      var awakeMin = Math.max(0, (now - schedule.lastWakeMs) / E.MIN_MS);
      ringHtml = C.renderWakeRing({
        progressPct: schedule.progressPct,
        sweetSpotState: schedule.sweetSpotState,
        isSleeping: false,
        centerTop: tr('awake_for'),
        centerMain: E.formatDuration(awakeMin),
        centerSub: tr('window_est', { dur: E.formatDuration(schedule.currentWakeWindowMin) }),
        liveAttr: 'data-live="awake-elapsed"'
      });

      var ev = schedule.nextEvent;
      if (ev) {
        var panelClass = 'sweetspot-panel state-' + schedule.sweetSpotState;
        var statusTag = '';
        if (schedule.sweetSpotState === 'sweetspot') statusTag = isEn() ? ' · SweetSpot now' : ' · SweetSpot ahora';
        else if (schedule.sweetSpotState === 'overtired') statusTag = isEn() ? ' · Window passed' : ' · Ventana superada';

        var reasonText = '';
        if (ev.adjustmentReason && ev.adjustmentMin) {
          var sign = ev.adjustmentMin > 0 ? '+' : '';
          reasonText = ev.adjustmentReason + ' (' + sign + ev.adjustmentMin + 'm)';
        } else if (schedule.learned.confidence !== 'baseline') {
          reasonText = isEn() ? 'Tuned from recent days' : 'Calibrado con tus últimos días';
        } else {
          reasonText = (isEn() ? 'Age baseline (' : 'Referencia por edad (') + E.formatDuration(ev.wakeWindowMin) + ')';
        }

        var routineCue = '';
        if (schedule.sweetSpotState === 'approaching') {
          routineCue = '<div class="routine-cue">' + esc(isEn() ? '🕯️ Start wind-down soon: diaper, sleep sack & dim light' : '🕯️ Empieza la rutina ahora: pañal, saco y luz tenue') + '</div>';
        } else if (schedule.sweetSpotState === 'sweetspot') {
          routineCue = '<div class="routine-cue">' + esc(isEn() ? '✨ Ideal window to put down now' : '✨ Momento óptimo para acostar ahora') + '</div>';
        } else if (schedule.sweetSpotState === 'overtired') {
          routineCue = '<div class="routine-cue">' + esc(isEn() ? '💛 Past window: keep room calm and low-stimulation' : '💛 Ventana superada: ambiente muy tranquilo y sin estímulos') + '</div>';
        }

        var breakdownHtml = '';
        if (ui.showWhy && ev.breakdown && ev.breakdown.length > 0) {
          var bRows = ev.breakdown.map(function (b) {
            var bVal = b.isBase ? E.formatDuration(b.min) : ((b.min > 0 ? '+' : '') + b.min + 'm');
            return '<div class="why-item"><span>' + esc(b.label) + '</span><span class="tabular">' + esc(bVal) + '</span></div>';
          }).join('');
          breakdownHtml =
            '<div class="why-breakdown">' +
              bRows +
              '<div class="why-item is-total"><span>' + esc(tr('final_window')) + '</span><span class="tabular">' + esc(E.formatDuration(ev.wakeWindowMin)) + '</span></div>' +
            '</div>';
        }

        sweetHtml =
          '<div class="' + panelClass + '">' +
            '<div class="sweetspot-top">' +
              '<span class="sweetspot-title">' + esc(ev.label) + ': ' + E.formatTime(ev.idealMs) + esc(statusTag) + '</span>' +
              '<span class="sweetspot-countdown" data-live="countdown">' + esc(E.formatCountdown(ev.countdownMin)) + '</span>' +
            '</div>' +
            '<div class="sweetspot-window">' +
              '<span>SweetSpot: ' + E.formatTime(ev.windowStartMs) + ' – ' + E.formatTime(ev.windowEndMs) + '</span>' +
              (ev.expectedDurMin ? '<span>~' + E.formatDuration(ev.expectedDurMin) + '</span>' : '') +
            '</div>' +
            '<div class="why-row-wrap">' +
              '<div class="reason-pill">✨ ' + esc(reasonText) + '</div>' +
              '<button type="button" class="why-toggle-btn" data-action="toggle-why">' + esc(ui.showWhy ? tr('hide_btn') : tr('why_btn')) + '</button>' +
            '</div>' +
            breakdownHtml +
            routineCue +
          '</div>';
      }

      primaryBtnHtml =
        '<button type="button" class="primary-cta" data-action="start-nap">' + esc(tr('start_nap')) + '</button>';

      var nPlaying = N && N.getState().playing;
      secondaryHtml =
        '<div class="secondary-actions">' +
          '<button type="button" class="ghost-btn" data-action="open-modal" data-type="nap">' + esc(tr('past_nap')) + '</button>' +
          '<button type="button" class="ghost-btn" data-action="start-night">' + esc(tr('start_night')) + '</button>' +
          (!nPlaying ? '<button type="button" class="ghost-btn" data-action="noise-toggle">' + esc(tr('white_noise')) + '</button>' : '') +
        '</div>';
    }

    return (
      '<section class="hero-card ' + (isSleeping ? 'is-sleeping' : '') + '">' +
        ringHtml +
        sweetHtml +
        primaryBtnHtml +
        secondaryHtml +
        renderNoiseControls(state, isSleeping) +
      '</section>'
    );
  }

  function renderNapCountSelector(state, schedule) {
    var autoLabel = 'Auto (' + schedule.recommendedNaps + ')';
    var buttons = '<button type="button" class="nap-pill ' + (schedule.isAutoNapCount ? 'is-active' : '') + '" data-action="set-day-naps" data-naps="auto">' + esc(autoLabel) + '</button>';
    for (var n = 1; n <= 5; n++) {
      var active = !schedule.isAutoNapCount && schedule.targetNaps === n;
      buttons += '<button type="button" class="nap-pill ' + (active ? 'is-active' : '') + '" data-action="set-day-naps" data-naps="' + n + '">' + n + '</button>';
    }
    var viewMode = (state.settings && state.settings.timelineView) || 'scale';
    return (
      '<div class="section-bar">' +
        '<span class="section-title">' + esc(tr('day_plan')) + '</span>' +
        '<div class="nap-count-pills" role="group" aria-label="Número de siestas">' + buttons + '</div>' +
      '</div>' +
      '<div class="section-bar">' +
        '<span class="panel-sub">' + esc(tr('day_view')) + '</span>' +
        '<div class="nap-count-pills" role="group" aria-label="Modo de vista">' +
          '<button type="button" class="nap-pill ' + (viewMode === 'scale' ? 'is-active' : '') + '" data-action="set-timeline-view" data-view="scale">' + esc(tr('scale')) + '</button>' +
          '<button type="button" class="nap-pill ' + (viewMode === 'list' ? 'is-active' : '') + '" data-action="set-timeline-view" data-view="list">' + esc(tr('list')) + '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderQuickToolsRow(schedule) {
    var canAwakeTools = schedule.isToday && schedule.mode === 'awake';
    var tagMap = {
      sick: tr('tag_sick'),
      teething: tr('tag_teething'),
      travel: tr('tag_travel'),
      daycare: tr('tag_daycare')
    };
    var dayPillLbl = schedule.dayTag ? (tagMap[schedule.dayTag] || tr('quick_day')) : tr('quick_day');
    return (
      '<div class="quick-tools-row">' +
        (canAwakeTools
          ? '<button type="button" class="chip-btn ' + (ui.showForgot ? 'is-active' : '') + '" data-action="toggle-forgot">' + esc(tr('quick_forgot')) + '</button>'
          : '') +
        '<button type="button" class="chip-btn ' + (ui.showDayTags || schedule.dayTag ? 'is-active' : '') + '" data-action="toggle-day-tags-panel">' + esc(dayPillLbl) + '</button>' +
        (canAwakeTools
          ? '<button type="button" class="chip-btn ' + (ui.sim.open ? 'is-active' : '') + '" data-action="toggle-sim">' + esc(tr('quick_sim')) + '</button>'
          : '') +
      '</div>'
    );
  }

  function renderForgotQuickBar(schedule) {
    if (!ui.showForgot || !schedule.isToday || schedule.mode !== 'awake') return '';
    return (
      '<section class="sim-bar">' +
        '<span class="panel-sub">' + esc(tr('forgot_title')) + '</span>' +
        '<div class="wake-chips">' +
          '<button type="button" class="chip-btn" data-action="start-nap-ago" data-ago="15">' + esc(tr('forgot_ago_15')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-past-nap" data-dur="30">' + esc(tr('forgot_dur_30')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-past-nap" data-dur="45">' + esc(tr('forgot_dur_45')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-past-nap" data-dur="60">' + esc(tr('forgot_dur_60')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="quick-past-nap" data-dur="90">' + esc(tr('forgot_dur_90')) + '</button>' +
        '</div>' +
      '</section>'
    );
  }

  function renderSimBar(schedule) {
    if (!ui.sim.open || !schedule.isToday || schedule.mode !== 'awake') return '';
    var sOff = ui.sim.startOffsetMin || 0;
    var dOff = ui.sim.durOffsetMin || 0;
    var sOpts = [-30, -15, 0, 15, 30].map(function (v) {
      var lbl = v === 0 ? tr('sim_normal') : ((v > 0 ? '+' : '') + v + 'm');
      return '<button type="button" class="nap-pill ' + (sOff === v ? 'is-active' : '') + '" data-action="sim-start" data-val="' + v + '">' + esc(lbl) + '</button>';
    }).join('');
    var dOpts = [
      { v: -25, l: tr('sim_short') },
      { v: 0, l: tr('sim_normal') },
      { v: 25, l: tr('sim_long') }
    ].map(function (o) {
      return '<button type="button" class="nap-pill ' + (dOff === o.v ? 'is-active' : '') + '" data-action="sim-dur" data-val="' + o.v + '">' + esc(o.l) + '</button>';
    }).join('');

    return (
      '<section class="sim-bar">' +
        '<div class="sim-row">' +
          '<span class="panel-sub"><strong>' + esc(tr('sim_title')) + '</strong> · ' + esc(tr('sim_sub')) + '</span>' +
          '<button type="button" class="nudge-btn" data-action="sim-reset">' + esc(tr('sim_reset')) + '</button>' +
        '</div>' +
        '<div class="sim-row"><span class="panel-sub">' + esc(tr('sim_if_starts')) + '</span><div class="nap-count-pills">' + sOpts + '</div></div>' +
        '<div class="sim-row"><span class="panel-sub">' + esc(tr('sim_dur')) + '</span><div class="nap-count-pills">' + dOpts + '</div></div>' +
      '</section>'
    );
  }

  function renderDaySummaryFooter(schedule) {
    return (
      '<div class="day-summary-card">' +
        '<div class="summary-metric">' +
          '<span class="summary-val">' + schedule.totals.completedNaps + ' / ' + schedule.targetNaps + '</span>' +
          '<span class="summary-lbl">' + esc(tr('naps_done')) + '</span>' +
        '</div>' +
        '<div class="summary-metric">' +
          '<span class="summary-val">' + E.formatDuration(schedule.totals.completedNapMin) + '</span>' +
          '<span class="summary-lbl">' + esc(tr('day_sleep')) + '</span>' +
        '</div>' +
        '<div class="summary-metric">' +
          '<span class="summary-val">~' + E.formatDuration(schedule.totals.predictedTotalNapMin) + '</span>' +
          '<span class="summary-lbl">' + esc(tr('predicted_total')) + '</span>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTimeline(schedule) {
    var html = '<div class="timeline-list">';
    var items = schedule.timeline;

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.kind === 'wake') {
        var wakeAction = item.entry ? ('data-action="edit-entry" data-id="' + esc(item.entry.id) + '"') : 'data-action="open-modal" data-type="wake"';
        html +=
          '<div class="tl-item">' +
            '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot wake"></div><div class="tl-line tl-line-bottom"></div></div>' +
            '<button type="button" class="tl-card" ' + wakeAction + '>' +
              '<div class="tl-card-row">' +
                '<span class="tl-title">' + esc(tr('wake_morning_tl')) + '</span>' +
                '<span class="tl-time">' + E.formatTime(item.timeMs) + '</span>' +
              '</div>' +
              '<div class="tl-meta">' +
                '<span>' + esc(item.isEstimated ? tr('wake_est_meta') : (item.source === 'night_end' ? tr('wake_from_night') : tr('logged_lbl'))) + '</span>' +
              '</div>' +
            '</button>' +
          '</div>';
      } else if (item.kind === 'nap') {
        if (item.status === 'completed') {
          var tags = '';
          if (item.entry.place) tags += '<span class="tag">' + esc(trTag(item.entry.place)) + '</span>';
          if (item.entry.quality) {
            var qCls = item.entry.quality === 'Tranquila' ? 'mint' : (item.entry.quality === 'Corta' ? 'amber' : 'accent');
            tags += '<span class="tag ' + qCls + '">' + esc(trTag(item.entry.quality)) + '</span>';
          }
          if (item.entry.note) tags += '<span class="tag">' + esc(item.entry.note) + '</span>';

          html +=
            '<div class="tl-item">' +
              '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot completed"></div><div class="tl-line tl-line-bottom"></div></div>' +
              '<button type="button" class="tl-card" data-action="edit-entry" data-id="' + esc(item.entry.id) + '">' +
                '<div class="tl-card-row">' +
                  '<span class="tl-title">' + esc(tr('nap_n_tl', { n: item.index })) + '</span>' +
                  '<span class="tl-time">' + E.formatTime(item.startMs) + ' – ' + E.formatTime(item.endMs) + '</span>' +
                '</div>' +
                '<div class="tl-meta">' +
                  '<span>' + esc(isEn() ? 'Duration: ' : 'Duración: ') + '<strong>' + E.formatDuration(item.durationMin) + '</strong></span>' +
                  '<span>' + esc(isEn() ? 'Prior wake: ' : 'Vigilia previa: ') + E.formatDuration(item.priorWakeMin) + '</span>' +
                '</div>' +
                (tags ? '<div class="tl-tags">' + tags + '</div>' : '') +
              '</button>' +
            '</div>';
        } else if (item.status === 'active') {
          var actEndMs = item.expectedEndMs || item.projectedEndMs;
          html +=
            '<div class="tl-item">' +
              '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot active"></div><div class="tl-line tl-line-bottom"></div></div>' +
              '<button type="button" class="tl-card is-active" data-action="edit-active">' +
                '<div class="tl-card-row">' +
                  '<span class="tl-title">' + esc(tr('nap_active_tl', { n: item.index })) + '</span>' +
                  '<span class="tl-time">' + E.formatTime(item.startMs) + ' – ~' + E.formatTime(actEndMs) + '</span>' +
                '</div>' +
                '<div class="tl-meta">' +
                  '<span>' + esc(isEn() ? 'Est. wake ' : 'Fin estimado en ') + E.formatTime(actEndMs) + '</span>' +
                  '<span>' + esc(isEn() ? 'Prior wake: ' : 'Vigilia previa: ') + E.formatDuration(item.priorWakeMin) + '</span>' +
                '</div>' +
              '</button>' +
            '</div>';
        } else {
          // Predicted nap ghost card
          var predLabel = item.isBridgeNap ? tr('catnap_tl', { n: item.index }) : tr('nap_est_tl', { n: item.index });
          var adjNote = item.adjustmentReason ? (' · ' + item.adjustmentReason + ' (' + (item.adjustmentMin > 0 ? '+' : '') + item.adjustmentMin + 'm)') : '';
          html +=
            '<div class="tl-item">' +
              '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot predicted"></div><div class="tl-line tl-line-bottom"></div></div>' +
              '<div class="tl-card is-predicted">' +
                '<div class="tl-card-row">' +
                  '<span class="tl-title">' + esc(predLabel) + '</span>' +
                  '<span class="tl-time">' + E.formatTime(item.startMs) + '</span>' +
                '</div>' +
                '<div class="tl-meta">' +
                  '<span>SweetSpot: ' + E.formatTime(item.windowStartMs) + ' – ' + E.formatTime(item.windowEndMs) + '</span>' +
                  '<span>~' + E.formatDuration(item.expectedDurMin) + '</span>' +
                '</div>' +
                '<div class="tl-meta"><span>' + esc(isEn() ? 'Window ' : 'Ventana ') + E.formatDuration(item.wakeWindowMin) + esc(adjNote) + '</span></div>' +
                '<div class="tl-quick-actions">' +
                  (schedule.isToday ? '<button type="button" class="mini-btn primary" data-action="start-nap">' + esc(isEn() ? 'Start now' : 'Iniciar ahora') + '</button>' : '') +
                  '<button type="button" class="mini-btn" data-action="open-modal-prefill" data-type="nap" data-start="' + item.startMs + '" data-end="' + item.endMs + '">' + esc(isEn() ? 'Log time' : 'Registrar hora') + '</button>' +
                '</div>' +
              '</div>' +
            '</div>';
        }
      } else if (item.kind === 'bedtime') {
        if (item.status === 'completed') {
          html +=
            '<div class="tl-item">' +
              '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot bedtime"></div><div class="tl-line tl-line-bottom"></div></div>' +
              '<button type="button" class="tl-card" data-action="edit-entry" data-id="' + esc(item.entry.id) + '">' +
                '<div class="tl-card-row">' +
                  '<span class="tl-title">' + esc(tr('night_sleep_tl')) + '</span>' +
                  '<span class="tl-time">' + E.formatTime(item.startMs) + (item.endMs ? ' – ' + E.formatTime(item.endMs) : '') + '</span>' +
                '</div>' +
                '<div class="tl-meta"><span>' + esc(isEn() ? 'Final wake: ' : 'Última vigilia: ') + E.formatDuration(item.priorWakeMin) + '</span></div>' +
                ((item.entry.awakeMinutes > 0) ? '<div class="tl-tags"><span class="tag amber">🌙 ' + esc(tr('awake_min_short', { m: item.entry.awakeMinutes })) + '</span></div>' : '') +
              '</button>' +
            '</div>';
        } else if (item.status === 'active') {
          html +=
            '<div class="tl-item">' +
              '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot bedtime"></div><div class="tl-line tl-line-bottom"></div></div>' +
              '<button type="button" class="tl-card is-active" data-action="edit-active">' +
                '<div class="tl-card-row">' +
                  '<span class="tl-title">' + esc(tr('night_sleep_tl') + ' (' + tr('in_progress_short') + ')') + '</span>' +
                  '<span class="tl-time">' + E.formatTime(item.startMs) + '</span>' +
                '</div>' +
                '<div class="tl-meta"><span>' + esc(isEn() ? 'Final wake: ' : 'Última vigilia: ') + E.formatDuration(item.priorWakeMin) + '</span></div>' +
              '</button>' +
            '</div>';
        } else {
          html +=
            '<div class="tl-item">' +
              '<div class="tl-rail"><div class="tl-line tl-line-top"></div><div class="tl-dot predicted"></div><div class="tl-line tl-line-bottom"></div></div>' +
              '<div class="tl-card is-predicted">' +
                '<div class="tl-card-row">' +
                  '<span class="tl-title">' + esc(tr('bedtime_est_tl')) + '</span>' +
                  '<span class="tl-time">' + E.formatTime(item.startMs) + '</span>' +
                '</div>' +
                '<div class="tl-meta">' +
                  '<span>' + esc(tr('window_range', { start: E.formatTime(item.windowStartMs), end: E.formatTime(item.windowEndMs) })) + '</span>' +
                  '<span>' + esc(tr('last_ww_est', { dur: E.formatDuration(item.wakeWindowMin) })) + '</span>' +
                '</div>' +
                '<div class="tl-quick-actions">' +
                  '<button type="button" class="mini-btn" data-action="open-modal-prefill" data-type="night" data-start="' + item.startMs + '">' + esc(tr('btn_log_bed')) + '</button>' +
                '</div>' +
              '</div>' +
            '</div>';
        }
      }
    }

    html += '</div>';
    html += renderDaySummaryFooter(schedule);
    return html;
  }

  function renderRecentNapFeedback(schedule) {
    if (!schedule.isToday || !ui.recentNapFeedback) return '';
    var fb = ui.recentNapFeedback;
    return (
      '<section class="nap-feedback-banner">' +
        '<div class="wake-banner-top">' +
          '<span>' + esc(tr('recent_nap_ask', { dur: E.formatDuration(fb.durMin) })) + '</span>' +
          '<button type="button" class="icon-btn" style="width:26px;height:26px;font-size:13px" data-action="dismiss-nap-feedback" aria-label="' + esc(tr('btn_close')) + '">✕</button>' +
        '</div>' +
        '<div class="wake-chips">' +
          '<button type="button" class="chip-btn" data-action="rate-recent-nap" data-quality="Tranquila">😌 ' + esc(trTag('Tranquila')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="rate-recent-nap" data-quality="Corta">⚡ ' + esc(trTag('Corta')) + '</button>' +
          '<button type="button" class="chip-btn" data-action="rate-recent-nap" data-quality="Inquieta">😣 ' + esc(trTag('Inquieta')) + '</button>' +
        '</div>' +
      '</section>'
    );
  }

  function renderDayTagBar(schedule) {
    if (!ui.showDayTags) return '';
    var tag = schedule.dayTag || '';
    var tagOpts = [
      { id: 'sick', l: tr('tag_sick') },
      { id: 'teething', l: tr('tag_teething') },
      { id: 'travel', l: tr('tag_travel') },
      { id: 'daycare', l: tr('tag_daycare') }
    ];
    var pills = tagOpts.map(function (t) {
      return '<button type="button" class="chip-btn ' + (tag === t.id ? 'is-active' : '') + '" data-action="toggle-day-tag" data-tag="' + t.id + '">' + esc(t.l) + '</button>';
    }).join('');
    return (
      '<section class="day-tag-bar ' + (tag ? 'is-atypical' : '') + '">' +
        '<div class="panel-head">' +
          '<span class="panel-sub">' + esc(tag ? tr('day_tag_active') : tr('day_tag_opt')) + '</span>' +
        '</div>' +
        '<div class="wake-chips">' + pills + '</div>' +
      '</section>'
    );
  }

  function renderHoyTab(state) {
    var simOpts = (ui.sim.open && (ui.sim.startOffsetMin || ui.sim.durOffsetMin))
      ? { startOffsetMin: ui.sim.startOffsetMin, durOffsetMin: ui.sim.durOffsetMin }
      : null;
    currentSchedule = E.predictDaySchedule(ui.selectedDayKey, state, Date.now(), simOpts);
    var viewMode = (state.settings && state.settings.timelineView) || 'scale';
    var debtHtml = currentSchedule.sleepDebtAlert
      ? '<div class="debt-alert-banner">' + esc(tr('debt_banner', { min: currentSchedule.sleepDebtAlert.deficitMin })) + '</div>'
      : '';
    var bodyTimeline = viewMode === 'list'
      ? renderTimeline(currentSchedule)
      : (C.renderProportionalDay(currentSchedule, Date.now()) + renderDaySummaryFooter(currentSchedule));

    return (
      renderWakeBanner(currentSchedule) +
      renderRecentNapFeedback(currentSchedule) +
      renderHeroCard(state, currentSchedule) +
      debtHtml +
      renderNapCountSelector(state, currentSchedule) +
      renderQuickToolsRow(currentSchedule) +
      renderForgotQuickBar(currentSchedule) +
      renderSimBar(currentSchedule) +
      renderDayTagBar(currentSchedule) +
      bodyTimeline
    );
  }

  function renderResumenTab(state) {
    var stats = E.computeStats(state.entries, ui.statsDays, Date.now());
    var learned = E.learnFromHistory(state.entries, state.profile.birthDate, Date.now(), state.profile.targetNaps, state.profile.sleepNeedOffsetMin, state.dayTags);
    var transition = E.detectNapTransition(state.entries, state.profile.birthDate, Date.now(), state.profile.targetBedtime);
    var baseWW = learned.baseline.wakeWindows;
    var adWW = learned.wakeWindows;

    var confLabel = tr('conf_age');
    if (learned.confidence === 'high') confLabel = tr('conf_high', { n: learned.sampleCount });
    else if (learned.confidence === 'medium') confLabel = tr('conf_med', { n: learned.sampleCount });
    else if (learned.sampleCount > 0) confLabel = tr('conf_low', { n: learned.sampleCount });

    var wwRowsHtml = '';
    for (var i = 0; i < adWW.length; i++) {
      var lbl = i === 0 ? tr('ww_first') : (i === adWW.length - 1 ? tr('ww_last') : tr('ww_mid', { n: i + 1 }));
      wwRowsHtml +=
        '<div class="ww-row">' +
          '<span>' + esc(lbl) + '</span>' +
          '<span class="tabular"><strong>' + E.formatDuration(adWW[i]) + '</strong> <span class="panel-sub">' + esc(tr('ref_prefix', { dur: E.formatDuration(baseWW[Math.min(i, baseWW.length - 1)]) })) + '</span></span>' +
        '</div>';
    }

    var transitionHtml = '';
    if (transition.status === 'transition') {
      var reasonsLis = transition.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('');
      transitionHtml =
        '<section class="transition-card">' +
          '<div class="panel-head">' +
            '<span class="panel-title">' + esc(tr('trans_title', { from: transition.fromNaps, to: transition.toNaps })) + '</span>' +
          '</div>' +
          '<ul class="transition-reasons">' + reasonsLis + '</ul>' +
          '<button type="button" class="mini-btn primary" style="align-self:flex-start" data-action="try-transition-naps" data-naps="' + transition.toNaps + '">' + esc(tr('trans_try_btn', { to: transition.toNaps })) + '</button>' +
        '</section>';
    }

    return (
      '<div class="section-bar">' +
        '<span class="section-title">' + esc(tr('sleep_patterns')) + '</span>' +
        '<div class="nap-count-pills">' +
          '<button type="button" class="nap-pill ' + (ui.statsDays === 7 ? 'is-active' : '') + '" data-action="set-stats-days" data-days="7">' + esc(tr('days_7')) + '</button>' +
          '<button type="button" class="nap-pill ' + (ui.statsDays === 14 ? 'is-active' : '') + '" data-action="set-stats-days" data-days="14">' + esc(tr('days_14')) + '</button>' +
        '</div>' +
      '</div>' +
      transitionHtml +
      '<div class="kpi-grid">' +
        '<div class="kpi-card"><span class="kpi-val">' + (stats.avgNapsPerDay || '—') + '</span><span class="kpi-lbl">' + esc(tr('kpi_naps_day')) + '</span></div>' +
        '<div class="kpi-card"><span class="kpi-val">' + (stats.avgTotalNapMin ? E.formatDuration(stats.avgTotalNapMin) : '—') + '</span><span class="kpi-lbl">' + esc(tr('kpi_day_day')) + '</span></div>' +
        '<div class="kpi-card"><span class="kpi-val">' + (stats.avgSingleNapMin ? E.formatDuration(stats.avgSingleNapMin) : '—') + '</span><span class="kpi-lbl">' + esc(tr('kpi_avg_nap')) + '</span></div>' +
      '</div>' +
      (function () {
        var insights = E.computeInsights(state.entries, state.profile.birthDate, ui.statsDays, Date.now());
        var rows = [];
        if (insights.placeStats && insights.placeStats.length > 0) {
          var maxPlace = insights.placeStats[0].avgDurMin || 1;
          var placeHtml = insights.placeStats.slice(0, 4).map(function (ps) {
            var pct = Math.max(12, Math.min(100, Math.round((ps.avgDurMin / maxPlace) * 100)));
            return (
              '<div class="insight-item">' +
                '<div class="insight-row-top">' +
                  '<span>' + esc(trTag(ps.place)) + ' <span class="panel-sub">(' + ps.count + ')</span></span>' +
                  '<strong class="tabular">' + E.formatDuration(ps.avgDurMin) + esc(tr('insight_avg_suffix')) + '</strong>' +
                '</div>' +
                '<div class="insight-bar-track"><div class="insight-bar-fill" style="width:' + pct + '%"></div></div>' +
              '</div>'
            );
          }).join('');
          rows.push(placeHtml);
        }
        if (insights.bestNapWWMin) {
          rows.push('<div class="ww-row"><span>' + esc(tr('insight_best_ww')) + '</span><strong class="tabular">~' + E.formatDuration(insights.bestNapWWMin) + '</strong></div>');
        }
        if (insights.avgTotal24hMin) {
          rows.push(
            '<div class="ww-row">' +
              '<span>' + esc(tr('insight_total_24h')) + '</span>' +
              '<span class="tabular"><strong>' + E.formatDuration(insights.avgTotal24hMin) + '</strong> <span class="panel-sub">(ref. ' + E.formatDuration(insights.recommended24hMin) + '–' + E.formatDuration(insights.recommended24hMax) + ')</span></span>' +
            '</div>'
          );
        }
        if (insights.roughNightsCount > 0) {
          rows.push('<div class="ww-row"><span>' + esc(tr('insight_rough_nights')) + '</span><strong class="tabular">' + insights.roughNightsCount + (insights.avgNightAwakeMin ? tr('insight_awake_note', { m: insights.avgNightAwakeMin }) : '') + '</strong></div>');
        }
        if (rows.length === 0) return '';
        return (
          '<section class="card-panel">' +
            '<div class="panel-head"><span class="panel-title">' + esc(tr('detected_insights')) + '</span><span class="panel-sub">' + ui.statsDays + 'd</span></div>' +
            '<div class="insight-list">' + rows.join('') + '</div>' +
          '</section>'
        );
      })() +
      (function () {
        var guidance = E.computeGuidance ? E.computeGuidance(state.entries, state.profile.birthDate, Date.now(), state.dayTags) : [];
        if (!guidance || guidance.length === 0) return '';
        var gItems = guidance.map(function (g) {
          return (
            '<div class="guidance-item tone-' + esc(g.tone || 'info') + '">' +
              '<div class="guidance-title">' + esc(g.icon + ' ' + g.title) + '</div>' +
              '<div class="guidance-body">' + esc(g.body) + '</div>' +
            '</div>'
          );
        }).join('');
        return (
          '<section class="card-panel">' +
            '<div class="panel-head"><span class="panel-title">' + esc(tr('guidance_title')) + '</span></div>' +
            '<div class="guidance-list">' + gItems + '</div>' +
          '</section>'
        );
      })() +
      '<section class="card-panel">' +
        '<div class="panel-head">' +
          '<span class="panel-title">' + esc(tr('rhythm_title')) + '</span>' +
          '<span class="panel-sub">' + esc(tr('rhythm_sub')) + '</span>' +
        '</div>' +
        C.renderRhythmTimeline(stats.dayRows) +
      '</section>' +
      '<section class="card-panel">' +
        '<div class="panel-head">' +
          '<span class="panel-title">' + esc(tr('totals_title')) + '</span>' +
          '<span class="panel-sub">' + esc(tr('totals_sub')) + '</span>' +
        '</div>' +
        C.renderDailyTotalsChart(stats.dayRows) +
      '</section>' +
      '<section class="card-panel">' +
        '<div class="panel-head">' +
          '<span class="panel-title">' + esc(tr('learned_title')) + '</span>' +
          '<span class="panel-sub">' + esc(confLabel) + '</span>' +
        '</div>' +
        '<div class="panel-sub">' + esc(tr('learned_desc')) +
          ((learned.observedStats.goodNapCount + learned.observedStats.roughNapCount > 0)
            ? esc(tr('learned_counts', { good: learned.observedStats.goodNapCount, rough: learned.observedStats.roughNapCount }))
            : '') +
          (learned.observedStats.excludedDaysCount > 0
            ? esc(tr('learned_excl', { n: learned.observedStats.excludedDaysCount }))
            : '') +
        '</div>' +
        '<div class="ww-compare-list">' + wwRowsHtml + '</div>' +
      '</section>' +
      '<button type="button" class="btn-block primary" data-action="open-pediatric-report">' + esc(tr('pediatric_report_btn')) + '</button>'
    );
  }

  function renderAjustesTab(state) {
    var p = state.profile;
    var s = state.settings;
    var sy = state.sync || {};
    var notifSupported = typeof global.Notification !== 'undefined';
    var sleepOffset = Number(p.sleepNeedOffsetMin) || 0;
    var syncStatus = Y ? Y.getStatus() : { state: 'idle', message: '' };
    var syncBadgeCls = sy.enabled ? (syncStatus.state === 'error' ? 'error' : 'ok') : '';
    var isRt = Y && typeof Y.isRealtimeConnected === 'function' && Y.isRealtimeConnected();
    var syncBadgeText = sy.enabled
      ? (syncStatus.state === 'error'
          ? syncStatus.message
          : (isRt ? tr('sync_rt') : (sy.lastSyncMs ? tr('sync_last', { time: E.formatTime(sy.lastSyncMs) }) : tr('sync_active'))))
      : tr('sync_local');

    var needOpts = [
      { v: -20, l: '-20m' },
      { v: -10, l: '-10m' },
      { v: 0, l: tr('need_std') },
      { v: 10, l: '+10m' },
      { v: 20, l: '+20m' }
    ];
    var needPills = needOpts.map(function (o) {
      return '<button type="button" class="nap-pill ' + (sleepOffset === o.v ? 'is-active' : '') + '" data-action="set-sleep-need" data-offset="' + o.v + '">' + esc(o.l) + '</button>';
    }).join('');

    return (
      '<form id="settings-form" class="card-panel form-stack">' +
        '<div class="panel-title">' + esc(tr('sec_profile')) + '</div>' +
        '<div class="field">' +
          '<label for="set-name">' + esc(tr('set_name_lbl')) + '</label>' +
          '<input id="set-name" class="input" type="text" maxlength="30" value="' + esc(p.name) + '" placeholder="' + esc(tr('set_name_ph')) + '">' +
        '</div>' +
        '<div class="field">' +
          '<label for="set-birth">' + esc(tr('set_birth_lbl')) + '</label>' +
          '<input id="set-birth" class="input" type="date" required value="' + esc(p.birthDate) + '">' +
        '</div>' +
        '<div class="row-2">' +
          '<div class="field">' +
            '<label for="set-wake">' + esc(tr('set_wake_lbl')) + '</label>' +
            '<input id="set-wake" class="input" type="time" value="' + esc(p.defaultWakeTime) + '">' +
          '</div>' +
          '<div class="field">' +
            '<label for="set-bed">' + esc(tr('set_bed_lbl')) + '</label>' +
            '<input id="set-bed" class="input" type="time" value="' + esc(p.targetBedtime) + '">' +
          '</div>' +
        '</div>' +
        '<div class="field">' +
          '<label for="set-naps">' + esc(tr('set_naps_lbl')) + '</label>' +
          '<select id="set-naps" class="input">' +
            '<option value="auto"' + (p.targetNaps === null ? ' selected' : '') + '>' + esc(tr('set_naps_auto')) + '</option>' +
            '<option value="1"' + (p.targetNaps === 1 ? ' selected' : '') + '>' + esc(tr('set_naps_1')) + '</option>' +
            '<option value="2"' + (p.targetNaps === 2 ? ' selected' : '') + '>' + esc(tr('set_naps_n', { n: 2 })) + '</option>' +
            '<option value="3"' + (p.targetNaps === 3 ? ' selected' : '') + '>' + esc(tr('set_naps_n', { n: 3 })) + '</option>' +
            '<option value="4"' + (p.targetNaps === 4 ? ' selected' : '') + '>' + esc(tr('set_naps_n', { n: 4 })) + '</option>' +
            '<option value="5"' + (p.targetNaps === 5 ? ' selected' : '') + '>' + esc(tr('set_naps_n', { n: 5 })) + '</option>' +
          '</select>' +
        '</div>' +
        '<div class="field">' +
          '<label>' + esc(tr('set_cal_lbl')) + '</label>' +
          '<div class="nap-count-pills" style="align-self:flex-start">' + needPills + '</div>' +
        '</div>' +
        '<button type="submit" class="btn-block primary">' + esc(tr('save_changes')) + '</button>' +
        '<button type="button" class="btn-block" data-action="open-baby-switcher">' + esc(tr('manage_babies_btn')) + '</button>' +
      '</form>' +
      '<section class="card-panel form-stack">' +
        '<div class="panel-title">' + esc(tr('sec_appearance')) + '</div>' +
        '<div class="nap-count-pills" style="align-self:flex-start;flex-wrap:wrap">' +
          '<button type="button" class="nap-pill ' + (s.theme === 'auto' ? 'is-active' : '') + '" data-action="set-theme" data-theme="auto">' + esc(tr('theme_auto')) + '</button>' +
          '<button type="button" class="nap-pill ' + (s.theme === 'dark' ? 'is-active' : '') + '" data-action="set-theme" data-theme="dark">' + esc(tr('theme_dark')) + '</button>' +
          '<button type="button" class="nap-pill ' + (s.theme === 'oled' ? 'is-active' : '') + '" data-action="set-theme" data-theme="oled">' + esc(tr('theme_oled')) + '</button>' +
          '<button type="button" class="nap-pill ' + (s.theme === 'light' ? 'is-active' : '') + '" data-action="set-theme" data-theme="light">' + esc(tr('theme_light')) + '</button>' +
        '</div>' +
        '<div class="field">' +
          '<label>' + esc(tr('sec_language')) + '</label>' +
          '<div class="nap-count-pills" style="align-self:flex-start">' +
            '<button type="button" class="nap-pill ' + ((s.lang || 'auto') === 'auto' ? 'is-active' : '') + '" data-action="set-lang" data-lang="auto">' + esc(tr('lang_auto')) + '</button>' +
            '<button type="button" class="nap-pill ' + (s.lang === 'es' ? 'is-active' : '') + '" data-action="set-lang" data-lang="es">' + esc(tr('lang_es')) + '</button>' +
            '<button type="button" class="nap-pill ' + (s.lang === 'en' ? 'is-active' : '') + '" data-action="set-lang" data-lang="en">' + esc(tr('lang_en')) + '</button>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn-block" data-action="toggle-noise-autostop">' +
          esc(s.noiseAutoStop ? tr('noise_autostop_on') : tr('noise_autostop_off')) +
        '</button>' +
      '</section>' +
      '<section class="card-panel form-stack">' +
        '<div class="panel-title">' + esc(tr('sec_notifications')) + '</div>' +
        (function () {
          var isAndroidApp = Boolean(global.SiestaNative);
          var leadMin = Number(s.reminderLeadMin) || 15;
          var leadPills = [5, 10, 15, 20].map(function (mVal) {
            return '<button type="button" class="nap-pill ' + (leadMin === mVal ? 'is-active' : '') + '" data-action="set-reminder-lead" data-min="' + mVal + '">' + esc(tr('lead_before', { m: mVal })) + '</button>';
          }).join('');
          var remHtml = (notifSupported || isAndroidApp)
            ? '<button type="button" class="btn-block ' + (s.remindersEnabled ? 'primary' : '') + '" data-action="toggle-reminders">' +
                esc(s.remindersEnabled ? tr('rem_on') : tr('rem_off')) +
              '</button>' +
              (s.remindersEnabled ? '<div class="nap-count-pills" style="align-self:flex-start">' + leadPills + '</div>' : '')
            : '<div class="panel-sub">' + esc(tr('rem_unsupported')) + '</div>';

          var partnerPushHtml = '';
          if (global.SiestaNative && typeof global.SiestaNative.hasNotificationPermission === 'function') {
            var hasPerm = false;
            var hasFcm = false;
            try { hasPerm = Boolean(global.SiestaNative.hasNotificationPermission()); } catch (e) {}
            try { hasFcm = typeof global.SiestaNative.isFcmConfigured === 'function' && Boolean(global.SiestaNative.isFcmConfigured()); } catch (e) {}
            partnerPushHtml = (hasPerm
              ? '<div class="panel-sub" style="color:var(--mint)">' + esc(tr('android_perm_ok')) + '</div>'
              : '<button type="button" class="btn-block" data-action="request-native-notif">' + esc(tr('android_perm_req')) + '</button>') +
              (hasFcm
                ? '<div class="panel-sub" style="color:' + (sy.enabled ? 'var(--mint)' : 'var(--text-muted)') + '">' + esc(sy.enabled ? tr('android_fcm_ok') : tr('android_fcm_wait')) + '</div>'
                : '<div class="panel-sub">' + esc(tr('android_fcm_unconfigured')) + '</div>');
          } else if (Y && Y.isPushSupported()) {
            if (sy.enabled) {
              partnerPushHtml =
                '<button type="button" class="btn-block ' + (ui.pushSubscribed ? '' : 'primary') + '" data-action="toggle-push">' +
                  esc(ui.pushSubscribed ? tr('push_on') : tr('push_off')) +
                '</button>';
            } else {
              partnerPushHtml = '<div class="panel-sub">' + esc(tr('push_need_family')) + '</div>';
            }
          } else {
            var isIOS = /iPhone|iPad|iPod/i.test((navigator && navigator.userAgent) || '');
            var isStandalone = Boolean(global.navigator && global.navigator.standalone) || (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches);
            if (isIOS && !isStandalone) {
              partnerPushHtml = '<div class="panel-sub">' + esc(tr('ios_pwa_hint')) + '</div>';
            }
          }

          return remHtml + partnerPushHtml +
            '<button type="button" class="btn-block" data-action="test-notification">' + esc(tr('test_notif_btn')) + '</button>';
        })() +
      '</section>' +
      '<section class="card-panel form-stack">' +
        '<div class="panel-head">' +
          '<span class="panel-title">' + esc(tr('sec_sync')) + '</span>' +
          '<span class="sync-badge ' + syncBadgeCls + '">' + esc(syncBadgeText) + '</span>' +
        '</div>' +
        '<div class="panel-sub">' + esc(tr('sync_sub')) + '</div>' +
        '<div class="field">' +
          '<label for="sync-code">' + esc(tr('sync_code_lbl')) + '</label>' +
          '<div class="row-2">' +
            '<input id="sync-code" class="input" type="text" maxlength="40" value="' + esc(sy.familyCode || '') + '" placeholder="' + esc(tr('ob_join_ph')) + '">' +
            '<button type="button" class="btn-block" data-action="gen-family-code">' + esc(tr('sync_gen')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="row-2">' +
          '<button type="button" class="btn-block primary" data-action="save-sync">' + esc(tr('sync_save')) + '</button>' +
          '<button type="button" class="btn-block" data-action="copy-pair-link">' + esc(tr('sync_pair')) + '</button>' +
        '</div>' +
        '<button type="button" class="btn-block" data-action="share-snapshot">' + esc(tr('sync_whatsapp')) + '</button>' +
        '<details>' +
          '<summary class="panel-sub" style="cursor:pointer">' + esc(tr('sync_supa_details')) + '</summary>' +
          '<div class="form-stack" style="margin-top:10px">' +
            '<div class="field">' +
              '<label for="sync-url">Supabase Project URL</label>' +
              '<input id="sync-url" class="input" type="url" value="' + esc(sy.supabaseUrl || (Y && Y.DEFAULT_CONFIG ? Y.DEFAULT_CONFIG.supabaseUrl : '')) + '">' +
            '</div>' +
            '<div class="field">' +
              '<label for="sync-key">Supabase Publishable / Anon Key</label>' +
              '<input id="sync-key" class="input" type="password" value="' + esc(sy.supabaseKey || (Y && Y.DEFAULT_CONFIG ? Y.DEFAULT_CONFIG.supabaseKey : '')) + '">' +
            '</div>' +
            '<button type="button" class="btn-block" data-action="toggle-sql">' + esc(ui.showSql ? tr('sync_sql_hide') : tr('sync_sql_show')) + '</button>' +
            (ui.showSql && Y
              ? '<pre style="font-size:11px;overflow-x:auto;background:var(--bg-soft);padding:10px;border-radius:12px;margin:0">' + esc(Y.getSetupSQL()) + '</pre>' +
                '<button type="button" class="btn-block" data-action="copy-sync-sql">' + esc(tr('sync_sql_copy')) + '</button>'
              : '') +
          '</div>' +
        '</details>' +
        (sy.enabled ? '<button type="button" class="btn-block danger" data-action="disable-sync">' + esc(tr('sync_disable')) + '</button>' : '') +
      '</section>' +
      '<section class="card-panel form-stack">' +
        '<div class="panel-title">' + esc(tr('sec_backup')) + '</div>' +
        '<button type="button" class="btn-block primary" data-action="open-bdb-import">' + esc(tr('ob_import_bdb')) + '</button>' +
        '<button type="button" class="btn-block" data-action="export-json">' + esc(tr('backup_export')) + '</button>' +
        '<label class="btn-block" style="cursor:pointer">' + esc(tr('backup_import')) + '<input type="file" id="import-file" accept=".json,application/json" class="hidden"></label>' +
        '<button type="button" class="btn-block" data-action="load-demo">' + esc(tr('backup_demo')) + '</button>' +
        (ui.confirmReset
          ? '<div class="row-2">' +
              '<button type="button" class="btn-block danger" data-action="confirm-reset">' + esc(tr('confirm_reset_yes')) + '</button>' +
              '<button type="button" class="btn-block" data-action="cancel-reset">' + esc(tr('btn_cancel')) + '</button>' +
            '</div>'
          : '<button type="button" class="btn-block danger" data-action="ask-reset">' + esc(tr('ask_reset')) + '</button>') +
        (sy.enabled
          ? (ui.confirmCloudDelete
              ? '<div class="row-2">' +
                  '<button type="button" class="btn-block danger" data-action="confirm-cloud-delete">' + esc(tr('confirm_cloud_yes')) + '</button>' +
                  '<button type="button" class="btn-block" data-action="cancel-cloud-delete">' + esc(tr('btn_cancel')) + '</button>' +
                '</div>'
              : '<button type="button" class="btn-block danger" data-action="ask-cloud-delete">' + esc(tr('ask_cloud')) + '</button>')
          : '') +
      '</section>' +
      '<section class="card-panel form-stack">' +
        '<div class="panel-title">' + esc(tr('sec_privacy')) + '</div>' +
        '<div class="panel-sub">' + esc(tr('privacy_desc')) + '</div>' +
        '<button type="button" class="btn-block" data-action="open-guide">' + esc(tr('settings_guide_btn')) + '</button>' +
        '<a class="btn-block" href="privacy.html" style="text-decoration:none">' + esc(tr('privacy_link')) + '</a>' +
      '</section>'
    );
  }

  function buildBdbPreviewParts(state, m) {
    var parsed = null;
    var dbParseError = m.dbError || '';

    if (m.dbBuffer && I && typeof I.parseBabyDaybookSQLite === 'function') {
      try {
        parsed = I.parseBabyDaybookSQLite(m.dbBuffer, {
          daysBack: m.daysBack,
          nowMs: Date.now(),
          existingEntries: state.entries || [],
          forcedTypeFilter: m.forcedTypeFilter
        });
      } catch (err) {
        dbParseError = err && err.message ? err.message : 'No se pudo leer el archivo .db';
      }
    } else if (I) {
      parsed = I.parseBabyDaybook(m.rawText || '', {
        daysBack: m.daysBack,
        nowMs: Date.now(),
        existingEntries: state.entries || []
      });
    }

    var previewHtml = '';
    if (dbParseError) {
      previewHtml = '<div class="overlap-warn">⚠️ ' + esc(dbParseError) + '</div>';
    } else if (m.dbBuffer || (m.rawText && m.rawText.trim())) {
      if (parsed && parsed.entries.length > 0) {
        var listItems = parsed.preview.map(function (e) {
          var durM = Math.round((e.endMs - e.startMs) / E.MIN_MS);
          var dk = E.toLocalDateKey(e.startMs);
          var lbl = E.formatDateLabelEs(dk, E.toLocalDateKey(Date.now()));
          var ico = e.type === 'night' ? (isEn() ? '🌙 Night' : '🌙 Noche') : (isEn() ? '💤 Nap' : '💤 Siesta');
          return (
            '<div class="bdb-preview-row">' +
              '<span>' + esc(lbl) + ' · ' + ico + '</span>' +
              '<span class="tabular">' + E.formatTime(e.startMs) + '–' + E.formatTime(e.endMs) + ' (' + E.formatDuration(durM) + ')</span>' +
            '</div>'
          );
        }).join('');

        var srcLabel = parsed.format + (m.fileName ? (' · ' + m.fileName) : '') + (parsed.dbMeta && parsed.dbMeta.tableName ? ((isEn() ? ' (table ' : ' (tabla ') + parsed.dbMeta.tableName + ')') : '');
        previewHtml =
          '<div class="bdb-summary-box">' +
            '<div class="bdb-summary-head">' +
              '<strong>' + esc(srcLabel) + '</strong>' +
              '<span class="sync-badge ok">' + parsed.newCount + (isEn() ? ' new' : ' nuevos') + '</span>' +
            '</div>' +
            '<div class="panel-sub">' +
              parsed.napCount + (isEn() ? ' naps · ' : ' siestas · ') + parsed.nightCount + (isEn() ? ' nights · ' : ' noches · ') + parsed.daysCount + (isEn() ? ' days' : ' días') +
              (parsed.ignoredNonSleep ? ' · ' + parsed.ignoredNonSleep + (isEn() ? ' non-sleep skipped' : ' no-sueño ignorados') : '') +
              (parsed.duplicateCount ? ' · ' + parsed.duplicateCount + (isEn() ? ' duplicates' : ' duplicados') : '') +
            '</div>' +
            '<div class="bdb-preview-list">' + listItems + '</div>' +
          '</div>';
      } else if (parsed && parsed.dbMeta && parsed.dbMeta.distinctTypes && parsed.dbMeta.distinctTypes.length > 0) {
        var typePills = parsed.dbMeta.distinctTypes.slice(0, 8).map(function (dt) {
          var isSel = m.forcedTypeFilter !== null && m.forcedTypeFilter !== undefined && String(m.forcedTypeFilter) === String(dt.value);
          return (
            '<button type="button" class="chip-btn ' + (isSel ? 'is-active' : '') + '" data-action="bdb-type-filter" data-type-val="' + esc(dt.value) + '">' +
              (isEn() ? 'Type "' : 'Tipo "') + esc(dt.value) + '" (' + dt.count + ' · ~' + E.formatDuration(dt.avgDurMin) + ')' +
            '</button>'
          );
        }).join('');
        previewHtml =
          '<div class="bdb-summary-box">' +
            '<div class="bdb-summary-head"><strong>' + esc(isEn() ? 'Select which type maps to Sleep / Naps' : 'Selecciona qué tipo corresponde a Sueño/Siestas') + '</strong></div>' +
            '<div class="panel-sub">' + (isEn() ? 'Internal codes found in table ' : 'En la tabla ') + '<code>' + esc(parsed.dbMeta.tableName || '') + '</code>' + esc(isEn() ? '. Pick the one matching typical nap length:' : ' hay códigos internos. Elige el que tenga duración media de siesta:') + '</div>' +
            '<div class="wake-chips">' + typePills + '</div>' +
          '</div>';
      } else {
        previewHtml =
          '<div class="overlap-warn">' + esc(isEn() ? 'No sleep entries found in that range' : 'No se han detectado registros de sueño en ese rango') +
          (parsed && parsed.ignoredOutOfRange ? (' (' + parsed.ignoredOutOfRange + (isEn() ? ' older entries excluded).' : ' registros anteriores fuera del filtro).')) : (isEn() ? '. Try adjusting the range or checking the file.' : '. Prueba a cambiar el filtro o revisar el archivo.')) +
          '</div>';
      }
    }

    var canImport = Boolean(parsed && parsed.newCount > 0 && !dbParseError);
    return { parsed: parsed, previewHtml: previewHtml, canImport: canImport };
  }

  function renderBdbImportModal(state) {
    var m = ui.modal;
    var daysBack = m.daysBack;
    var parts = buildBdbPreviewParts(state, m);
    var needsBirth = !state.profile.birthDate;
    var detectedBirth = parts.parsed && parts.parsed.dbMeta && parts.parsed.dbMeta.babyInfo && parts.parsed.dbMeta.babyInfo.birthDate;
    var defaultBirth = m.birthDate || detectedBirth || E.addDaysToKey(E.toLocalDateKey(Date.now()), -180);

    return (
      '<div class="modal-backdrop" data-action="close-modal-backdrop">' +
        '<div class="modal-sheet" role="dialog" aria-modal="true" aria-label="' + esc(tr('bdb_title')) + '">' +
          '<div class="sheet-handle"></div>' +
          '<div class="sheet-header">' +
            '<h2 class="sheet-title">' + esc(tr('bdb_title')) + '</h2>' +
            '<button type="button" class="icon-btn" data-action="close-modal" aria-label="' + esc(tr('btn_close')) + '">✕</button>' +
          '</div>' +
          '<div class="panel-sub">' + esc(isEn() ? 'Upload your Baby Daybook .db backup (or CSV / text / JSON). Processed 100% locally and imports sleep only.' : 'Sube directamente la copia .db de Baby Daybook (o CSV / texto / JSON). Se procesa 100 % en tu dispositivo y solo importa el sueño.') + '</div>' +
          '<div class="nap-count-pills" style="align-self:flex-start">' +
            '<button type="button" class="nap-pill ' + (daysBack === 30 ? 'is-active' : '') + '" data-action="bdb-range" data-days="30">' + esc(tr('bdb_days_30')) + '</button>' +
            '<button type="button" class="nap-pill ' + (daysBack === 14 ? 'is-active' : '') + '" data-action="bdb-range" data-days="14">' + esc(tr('days_14')) + '</button>' +
            '<button type="button" class="nap-pill ' + (daysBack === null ? 'is-active' : '') + '" data-action="bdb-range" data-days="all">' + esc(isEn() ? 'All' : 'Todo') + '</button>' +
          '</div>' +
          '<label class="btn-block primary" style="cursor:pointer">' + esc(tr('bdb_file_pick')) + '<input type="file" id="bdb-file" accept=".db,.sqlite,.sqlite3,.csv,.tsv,.txt,.json" class="hidden"></label>' +
          '<div class="field">' +
            '<label for="bdb-text">' + esc(tr('bdb_paste_summary')) + '</label>' +
            '<textarea id="bdb-text" class="input bdb-textarea" rows="3" placeholder="' + esc(tr('bdb_paste_ph')) + '">' + esc(m.rawText || '') + '</textarea>' +
          '</div>' +
          (needsBirth
            ? '<div class="field"><label for="bdb-birth">' + esc(tr('bdb_birth_lbl')) + '</label><input id="bdb-birth" class="input" type="date" value="' + esc(defaultBirth) + '"></div>'
            : '') +
          '<div id="bdb-preview-area">' + parts.previewHtml + '</div>' +
          '<button type="button" id="bdb-submit-btn" class="primary-cta" data-action="bdb-confirm"' + (parts.canImport ? '' : ' disabled style="opacity:0.45;cursor:default"') + '>' +
            esc(parts.canImport ? tr('bdb_btn_count', { n: parts.parsed.newCount }) : tr('bdb_btn_empty')) +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function buildPediatricReportData(state, days) {
    var now = Date.now();
    var numDays = days === 30 ? 30 : 14;
    var stats = E.computeStats(state.entries, numDays, now);
    var insights = E.computeInsights(state.entries, state.profile.birthDate, numDays, now);
    var learned = E.learnFromHistory(state.entries, state.profile.birthDate, now, state.profile.targetNaps, state.profile.sleepNeedOffsetMin, state.dayTags);
    var babyName = (state.profile && state.profile.name) ? state.profile.name : tr('baby_short');
    var ageText = E.formatAgeEs(state.profile.birthDate, now) || '—';
    var tags = state.dayTags || {};
    var tagNames = {
      sick: tr('tag_sick').replace(/^\S+\s*/, ''),
      teething: tr('tag_teething').replace(/^\S+\s*/, ''),
      travel: tr('tag_travel').replace(/^\S+\s*/, ''),
      daycare: tr('tag_daycare').replace(/^\S+\s*/, '')
    };

    var tableRows = stats.dayRows.slice().reverse().map(function (r) {
      var wakeStr = r.wakeMinOfDay !== null ? E.formatTime(E.parseLocalDateKey(r.dayKey).getTime() + r.wakeMinOfDay * E.MIN_MS) : '—';
      var bedStr = r.bedtimeMinOfDay !== null
        ? E.msToTimeString(E.parseLocalDateKey(r.dayKey).getTime() + r.bedtimeMinOfDay * E.MIN_MS)
        : '—';
      var dayDur = r.totalNapMin ? E.formatDuration(r.totalNapMin) : '—';
      var noteTag = tags[r.dayKey] ? (tagNames[tags[r.dayKey]] || '') : '';
      return (
        '<tr>' +
          '<td>' + esc(r.dayKey) + (noteTag ? (' (' + esc(noteTag) + ')') : '') + '</td>' +
          '<td class="tabular">' + esc(wakeStr) + '</td>' +
          '<td class="tabular">' + r.naps.length + ' (' + esc(dayDur) + ')</td>' +
          '<td class="tabular">' + esc(bedStr) + '</td>' +
        '</tr>'
      );
    }).join('');

    var wwSummary = learned.wakeWindows.map(function (w, idx) {
      var l = idx === 0 ? (isEn() ? '1st' : '1ª') : (idx === learned.wakeWindows.length - 1 ? (isEn() ? 'Bed' : 'Noche') : String(idx + 1));
      return l + ': ' + E.formatDuration(w);
    }).join(' · ');

    return {
      babyName: babyName,
      ageText: ageText,
      numDays: numDays,
      stats: stats,
      insights: insights,
      learned: learned,
      wwSummary: wwSummary,
      tableRows: tableRows
    };
  }

  function renderPediatricReportModal(state) {
    var m = ui.modal;
    var r = buildPediatricReportData(state, m.days || 14);
    var total24 = r.insights.avgTotal24hMin
      ? (E.formatDuration(r.insights.avgTotal24hMin) + ' (ref. ' + E.formatDuration(r.insights.recommended24hMin) + '–' + E.formatDuration(r.insights.recommended24hMax) + ')')
      : '—';

    return (
      '<div class="modal-backdrop" data-action="close-modal-backdrop">' +
        '<div class="modal-sheet" id="pediatric-report-sheet" role="dialog" aria-modal="true" aria-label="' + esc(tr('rep_title', { name: r.babyName })) + '">' +
          '<div class="sheet-handle report-no-print"></div>' +
          '<div class="sheet-header">' +
            '<h2 class="sheet-title">' + esc(tr('rep_title', { name: r.babyName })) + '</h2>' +
            '<button type="button" class="icon-btn report-no-print" data-action="close-modal" aria-label="' + esc(tr('btn_close')) + '">✕</button>' +
          '</div>' +
          '<div class="nap-count-pills report-no-print" style="align-self:flex-start">' +
            '<button type="button" class="nap-pill ' + (r.numDays === 14 ? 'is-active' : '') + '" data-action="report-range" data-days="14">' + esc(tr('days_14')) + '</button>' +
            '<button type="button" class="nap-pill ' + (r.numDays === 30 ? 'is-active' : '') + '" data-action="report-range" data-days="30">' + esc(isEn() ? '30 days' : '30 días') + '</button>' +
          '</div>' +
          '<div class="bdb-summary-box">' +
            '<div class="bdb-preview-row"><span>' + esc(tr('rep_age')) + '</span><strong>' + esc(r.ageText) + '</strong></div>' +
            '<div class="bdb-preview-row"><span>' + esc(tr('rep_period')) + '</span><strong>' + esc(tr('rep_last_n', { n: r.numDays })) + '</strong></div>' +
            '<div class="bdb-preview-row"><span>' + esc(tr('kpi_naps_day')) + '</span><strong class="tabular">' + (r.stats.avgNapsPerDay || '—') + '</strong></div>' +
            '<div class="bdb-preview-row"><span>' + esc(tr('rep_day_avg')) + '</span><strong class="tabular">' + (r.stats.avgTotalNapMin ? E.formatDuration(r.stats.avgTotalNapMin) : '—') + '</strong></div>' +
            '<div class="bdb-preview-row"><span>' + esc(tr('rep_total_24h')) + '</span><strong class="tabular">' + esc(total24) + '</strong></div>' +
            '<div class="bdb-preview-row"><span>' + esc(tr('rep_rough')) + '</span><strong class="tabular">' + r.insights.roughNightsCount + (r.insights.avgNightAwakeMin ? tr('insight_awake_note', { m: r.insights.avgNightAwakeMin }) : '') + '</strong></div>' +
            '<div class="bdb-preview-row"><span>' + esc(tr('rep_ww')) + '</span><strong class="tabular">' + esc(r.wwSummary) + '</strong></div>' +
          '</div>' +
          '<div style="max-height:240px;overflow-y:auto">' +
            '<table class="report-table">' +
              '<thead><tr><th>' + esc(tr('rep_col_day')) + '</th><th>' + esc(tr('rep_col_wake')) + '</th><th>' + esc(tr('rep_col_naps')) + '</th><th>' + esc(tr('rep_col_night')) + '</th></tr></thead>' +
              '<tbody>' + r.tableRows + '</tbody>' +
            '</table>' +
          '</div>' +
          '<div class="row-2 report-no-print">' +
            '<button type="button" class="btn-block primary" data-action="print-report">' + esc(tr('rep_print')) + '</button>' +
            '<button type="button" class="btn-block" data-action="download-report">' + esc(tr('rep_download')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderBabySwitcherModal(state) {
    var babies = S.listBabies();
    var now = Date.now();
    var listHtml = babies.map(function (b) {
      var age = b.birthDate ? E.formatAgeEs(b.birthDate, now) : (isEn() ? 'No date' : 'Sin fecha');
      var statusBadge = b.hasActiveSession ? '<span class="sync-badge ok">💤 ' + esc(tr('in_progress_lbl')) + '</span>' : (b.isActive ? '<span class="sync-badge">' + esc(tr('bs_active')) + '</span>' : '');
      return (
        '<div class="baby-switch-row">' +
          '<button type="button" class="baby-switch-card ' + (b.isActive ? 'is-active' : '') + '" data-action="switch-baby" data-baby-id="' + esc(b.id) + '">' +
            '<div><strong>' + esc(b.name) + '</strong><div class="panel-sub">' + esc(age) + '</div></div>' +
            statusBadge +
          '</button>' +
          (babies.length > 1
            ? '<button type="button" class="icon-btn" style="color:var(--coral)" data-action="delete-baby" data-baby-id="' + esc(b.id) + '" aria-label="' + esc(tr('bs_del_confirm')) + '">🗑️</button>'
            : '') +
        '</div>'
      );
    }).join('');
    var defBirth = E.addDaysToKey(E.toLocalDateKey(now), -180);

    return (
      '<div class="modal-backdrop" data-action="close-modal-backdrop">' +
        '<div class="modal-sheet" role="dialog" aria-modal="true" aria-label="' + esc(tr('bs_title')) + '">' +
          '<div class="sheet-handle"></div>' +
          '<div class="sheet-header">' +
            '<h2 class="sheet-title">' + esc(tr('bs_title')) + '</h2>' +
            '<button type="button" class="icon-btn" data-action="close-modal" aria-label="' + esc(tr('btn_close')) + '">✕</button>' +
          '</div>' +
          '<div class="baby-switcher-list">' + listHtml + '</div>' +
          '<form id="add-baby-form" class="bdb-summary-box" style="gap:10px">' +
            '<div class="panel-title">' + esc(tr('bs_add_title')) + '</div>' +
            '<div class="row-2">' +
              '<input id="new-baby-name" class="input" type="text" maxlength="30" required placeholder="' + esc(tr('ob_name_ph')) + '">' +
              '<input id="new-baby-birth" class="input" type="date" required value="' + esc(defBirth) + '" max="' + esc(E.toLocalDateKey(now)) + '">' +
            '</div>' +
            '<button type="submit" class="btn-block primary">' + esc(tr('bs_add_btn')) + '</button>' +
          '</form>' +
        '</div>' +
      '</div>'
    );
  }

  function renderGuideModal() {
    var m = ui.modal || {};
    var step = Math.max(0, Math.min(3, Number(m.step) || 0));
    var steps = [
      { ico: '🌙', k: 'guide_s1' },
      { ico: '⏱️', k: 'guide_s2' },
      { ico: '✨', k: 'guide_s3' },
      { ico: '👨‍👩‍👦', k: 'guide_s4' }
    ];
    var cur = steps[step];
    var dotsHtml = steps.map(function (s, idx) {
      return '<button type="button" class="guide-dot ' + (idx === step ? 'is-active' : '') + '" data-action="guide-goto" data-step="' + idx + '" aria-label="' + (idx + 1) + ' / ' + steps.length + '"></button>';
    }).join('');

    return (
      '<div class="modal-backdrop" data-action="close-modal-backdrop">' +
        '<div class="modal-sheet" role="dialog" aria-modal="true" aria-label="' + esc(tr('guide_header')) + '">' +
          '<div class="sheet-handle"></div>' +
          '<div class="sheet-header">' +
            '<h2 class="sheet-title">' + esc(tr('guide_header')) + ' <span class="panel-sub">(' + (step + 1) + ' / ' + steps.length + ')</span></h2>' +
            '<button type="button" class="icon-btn" data-action="close-guide" aria-label="Cerrar">✕</button>' +
          '</div>' +
          '<div class="guide-hero-ico" aria-hidden="true">' + cur.ico + '</div>' +
          '<div class="guide-step-title">' + esc(tr(cur.k + '_title')) + '</div>' +
          '<div class="guide-step-sub">' + esc(tr(cur.k + '_sub')) + '</div>' +
          '<div class="guide-bullets">' +
            '<div class="guide-bullet">' + esc(tr(cur.k + '_b1')) + '</div>' +
            '<div class="guide-bullet">' + esc(tr(cur.k + '_b2')) + '</div>' +
            '<div class="guide-bullet">' + esc(tr(cur.k + '_b3')) + '</div>' +
          '</div>' +
          '<div class="guide-dots">' + dotsHtml + '</div>' +
          '<div class="guide-footer">' +
            (step === 0
              ? '<button type="button" class="btn-block" data-action="close-guide">' + esc(tr('guide_skip')) + '</button>'
              : '<button type="button" class="btn-block" data-action="guide-prev">' + esc(tr('guide_prev')) + '</button>') +
            (step < steps.length - 1
              ? '<button type="button" class="primary-cta" data-action="guide-next">' + esc(tr('guide_next')) + '</button>'
              : '<button type="button" class="primary-cta" data-action="close-guide">' + esc(tr('guide_done')) + '</button>') +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderModal(state) {
    var m = ui.modal;
    if (!m) return '';
    if (m.mode === 'guide') return renderGuideModal();
    if (m.mode === 'import-bdb') return renderBdbImportModal(state);
    if (m.mode === 'pediatric-report') return renderPediatricReportModal(state);
    if (m.mode === 'baby-switcher') return renderBabySwitcherModal(state);
    var isWake = m.type === 'wake';
    var isActiveEdit = m.mode === 'edit-active';
    var showEnd = !isWake && !isActiveEdit;

    var startMs = E.timeStringToMs(m.startDate, m.startTime);
    var endMs = showEnd ? E.timeStringToMs(m.endDate, m.endTime) : null;
    if (showEnd && endMs <= startMs) {
      endMs += E.DAY_MS;
    }

    var durBadge = '';
    var overlapHtml = '';
    if (showEnd) {
      var durMin = Math.round((endMs - startMs) / E.MIN_MS);
      durBadge = '<div class="duration-badge">' + esc(tr('m_dur', { dur: E.formatDuration(durMin) })) + '</div>';
      var overlaps = S.findOverlaps(startMs, endMs, m.entryId || null);
      if (overlaps.length > 0) {
        overlapHtml = '<div class="overlap-warn">' + esc(tr('m_overlap', { time: E.formatTime(overlaps[0].startMs) })) + '</div>';
      }
    }

    var title = tr('m_add_nap');
    if (m.mode === 'edit') title = m.type === 'wake' ? tr('m_edit_wake') : (m.type === 'night' ? tr('m_edit_night') : tr('m_edit_nap'));
    else if (isActiveEdit) title = tr('m_edit_active');
    else if (m.type === 'wake') title = tr('m_wake_title');
    else if (m.type === 'night') title = tr('m_night_title');

    var places = ['Cuna', 'Brazos', 'Carrito', 'Coche'];
    var qualities = ['Tranquila', 'Corta', 'Inquieta'];

    var placeChips = '';
    for (var p = 0; p < places.length; p++) {
      placeChips += '<button type="button" class="chip-btn ' + (m.place === places[p] ? 'is-active' : '') + '" data-action="modal-chip" data-field="place" data-val="' + places[p] + '">' + esc(trTag(places[p])) + '</button>';
    }
    var qualChips = '';
    for (var q = 0; q < qualities.length; q++) {
      qualChips += '<button type="button" class="chip-btn ' + (m.quality === qualities[q] ? 'is-active' : '') + '" data-action="modal-chip" data-field="quality" data-val="' + qualities[q] + '">' + esc(trTag(qualities[q])) + '</button>';
    }

    return (
      '<div class="modal-backdrop" data-action="close-modal-backdrop">' +
        '<div class="modal-sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
          '<div class="sheet-handle"></div>' +
          '<div class="sheet-header">' +
            '<h2 class="sheet-title">' + esc(title) + '</h2>' +
            '<button type="button" class="icon-btn" data-action="close-modal" aria-label="' + esc(tr('btn_close')) + '">✕</button>' +
          '</div>' +
          '<div class="field">' +
            '<label>' + esc(isWake ? tr('m_wake_dt') : tr('m_start_dt')) + '</label>' +
            '<div class="row-2">' +
              '<input type="date" id="m-start-date" class="input" value="' + esc(m.startDate) + '">' +
              '<input type="time" id="m-start-time" class="input" value="' + esc(m.startTime) + '">' +
            '</div>' +
            '<div class="nudge-row">' +
              '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="start" data-delta="-15">-15m</button>' +
              '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="start" data-delta="-5">-5m</button>' +
              '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="start" data-delta="5">+5m</button>' +
              '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="start" data-delta="15">+15m</button>' +
              '<button type="button" class="nudge-btn" data-action="modal-now" data-target="start">' + esc(tr('wake_now')) + '</button>' +
            '</div>' +
          '</div>' +
          (showEnd
            ? '<div class="field">' +
                '<label>' + esc(tr('m_end_dt')) + '</label>' +
                '<div class="row-2">' +
                  '<input type="date" id="m-end-date" class="input" value="' + esc(m.endDate) + '">' +
                  '<input type="time" id="m-end-time" class="input" value="' + esc(m.endTime) + '">' +
                '</div>' +
                '<div class="nudge-row">' +
                  '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="end" data-delta="-15">-15m</button>' +
                  '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="end" data-delta="-5">-5m</button>' +
                  '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="end" data-delta="5">+5m</button>' +
                  '<button type="button" class="nudge-btn" data-action="modal-nudge" data-target="end" data-delta="15">+15m</button>' +
                  '<button type="button" class="nudge-btn" data-action="modal-now" data-target="end">' + esc(tr('wake_now')) + '</button>' +
                '</div>' +
              '</div>'
            : '') +
          durBadge +
          overlapHtml +
          (!isWake
            ? (m.type === 'night'
                ? '<div class="field"><label for="m-awake-min">' + esc(tr('m_awake_night')) + '</label><input id="m-awake-min" class="input" type="number" min="0" max="360" value="' + esc(Number(m.awakeMinutes) || 0) + '" placeholder="30"></div>'
                : '') +
              '<div class="field"><label>' + esc(tr('m_place')) + '</label><div class="wake-chips">' + placeChips + '</div></div>' +
              '<div class="field"><label>' + esc(tr('m_quality')) + '</label><div class="wake-chips">' + qualChips + '</div></div>' +
              '<div class="field"><label for="m-note">' + esc(tr('m_note')) + '</label><input id="m-note" class="input" type="text" maxlength="80" value="' + esc(m.note) + '" placeholder="' + esc(tr('m_note_ph')) + '"></div>'
            : '') +
          '<button type="button" class="primary-cta" data-action="save-modal">' + esc(tr('m_save')) + '</button>' +
          (m.mode === 'edit' ? '<button type="button" class="btn-block danger" data-action="delete-modal">' + esc(tr('m_delete')) + '</button>' : '') +
        '</div>' +
      '</div>'
    );
  }

  function renderBottomNav() {
    return (
      '<nav class="bottom-nav" aria-label="Navegación principal">' +
        '<button type="button" class="nav-btn ' + (ui.tab === 'hoy' ? 'is-active' : '') + '" data-action="nav" data-tab="hoy">' +
          '<span class="nav-ico">🌙</span><span>' + esc(tr('nav_today')) + '</span>' +
        '</button>' +
        '<button type="button" class="nav-btn ' + (ui.tab === 'resumen' ? 'is-active' : '') + '" data-action="nav" data-tab="resumen">' +
          '<span class="nav-ico">📊</span><span>' + esc(tr('nav_summary')) + '</span>' +
        '</button>' +
        '<button type="button" class="nav-btn ' + (ui.tab === 'ajustes' ? 'is-active' : '') + '" data-action="nav" data-tab="ajustes">' +
          '<span class="nav-ico">⚙️</span><span>' + esc(tr('nav_settings')) + '</span>' +
        '</button>' +
      '</nav>'
    );
  }

  function render() {
    var root = document.getElementById('app');
    if (!root) return;
    var state = S.load();
    applyTheme(state.settings.theme);
    if (L) L.setLang(state.settings.lang || 'auto');
    if (global.SiestaNative && typeof global.SiestaNative.setLanguage === 'function' && L) {
      try { global.SiestaNative.setLanguage(L.getLang()); } catch (e) {}
    }
    syncNativeNotification(state);
    ui.lastActiveSig = getActiveSignature(state.activeSession);

    if (!state.profile.birthDate) {
      syncScheduledReminder(state, null);
      root.innerHTML = renderOnboarding(state) + renderModal(state);
      renderToastOnly();
      return;
    }

    var content = '';
    if (ui.tab === 'hoy') content = renderHoyTab(state);
    else if (ui.tab === 'resumen') content = renderResumenTab(state);
    else content = renderAjustesTab(state);

    var schedForReminder = (ui.tab === 'hoy' && currentSchedule && currentSchedule.isToday)
      ? currentSchedule
      : E.predictDaySchedule(E.toLocalDateKey(Date.now()), state, Date.now());
    syncScheduledReminder(state, schedForReminder);
    syncNativeWidget(state, schedForReminder);

    root.innerHTML =
      '<main class="app-main">' +
        renderHeader(state) +
        content +
      '</main>' +
      renderBottomNav() +
      renderModal(state);

    renderToastOnly();
  }

  function openModal(opts) {
    var now = Date.now();
    var dayKey = ui.selectedDayKey;
    var defStart = opts.startMs || (dayKey === E.toLocalDateKey(now) ? now - 45 * E.MIN_MS : E.timeStringToMs(dayKey, '10:00'));
    var defEnd = opts.endMs || (dayKey === E.toLocalDateKey(now) ? now : defStart + 45 * E.MIN_MS);

    ui.modal = {
      mode: opts.mode || 'new',
      entryId: opts.entryId || null,
      type: opts.type || 'nap',
      startDate: E.toLocalDateKey(defStart),
      startTime: E.msToTimeString(defStart),
      endDate: E.toLocalDateKey(defEnd),
      endTime: E.msToTimeString(defEnd),
      place: opts.place || '',
      quality: opts.quality || '',
      note: opts.note || '',
      awakeMinutes: Number(opts.awakeMinutes) || 0,
      nightWakes: Number(opts.nightWakes) || 0
    };
    render();
  }

  function syncModalInputsToState() {
    if (!ui.modal) return;
    var sd = document.getElementById('m-start-date');
    var st = document.getElementById('m-start-time');
    var ed = document.getElementById('m-end-date');
    var et = document.getElementById('m-end-time');
    var nt = document.getElementById('m-note');
    var aw = document.getElementById('m-awake-min');
    if (sd) ui.modal.startDate = sd.value;
    if (st) ui.modal.startTime = st.value;
    if (ed) ui.modal.endDate = ed.value;
    if (et) ui.modal.endTime = et.value;
    if (nt) ui.modal.note = nt.value;
    if (aw) ui.modal.awakeMinutes = Math.max(0, Math.min(360, parseInt(aw.value || '0', 10) || 0));
  }

  function handleAction(target) {
    var action = target.getAttribute('data-action');
    if (!action) return;

    var state = S.load();

    if (action === 'open-guide') {
      ui.modal = { mode: 'guide', step: 0 };
      render();
      return;
    }

    if (action === 'guide-next') {
      if (ui.modal && ui.modal.mode === 'guide') {
        ui.modal.step = Math.min(3, (Number(ui.modal.step) || 0) + 1);
        render();
      }
      return;
    }

    if (action === 'guide-prev') {
      if (ui.modal && ui.modal.mode === 'guide') {
        ui.modal.step = Math.max(0, (Number(ui.modal.step) || 0) - 1);
        render();
      }
      return;
    }

    if (action === 'guide-goto') {
      if (ui.modal && ui.modal.mode === 'guide') {
        ui.modal.step = Math.max(0, Math.min(3, parseInt(target.getAttribute('data-step') || '0', 10) || 0));
        render();
      }
      return;
    }

    if (action === 'close-guide') {
      S.updateSettings({ tourDone: true });
      ui.modal = null;
      render();
      return;
    }

    if (action === 'load-demo') {
      S.loadDemoData(Date.now());
      ui.selectedDayKey = E.toLocalDateKey(Date.now());
      ui.tab = 'hoy';
      showToast(tr('toast_demo_loaded'), false);
      render();
      return;
    }

    if (action === 'nav') {
      ui.tab = target.getAttribute('data-tab') || 'hoy';
      ui.confirmReset = false;
      ui.confirmCloudDelete = false;
      render();
      return;
    }

    if (action === 'toggle-theme') {
      var cur = getResolvedTheme(state.settings.theme);
      var nextTheme = cur === 'dark' ? 'oled' : (cur === 'oled' ? 'light' : 'dark');
      S.updateSettings({ theme: nextTheme });
      render();
      return;
    }

    if (action === 'set-theme') {
      S.updateSettings({ theme: target.getAttribute('data-theme') || 'auto' });
      render();
      return;
    }

    if (action === 'set-lang') {
      var langPref = target.getAttribute('data-lang') || 'auto';
      S.updateSettings({ lang: langPref });
      if (L) L.setLang(langPref);
      render();
      return;
    }

    if (action === 'set-timeline-view') {
      S.updateSettings({ timelineView: target.getAttribute('data-view') || 'scale' });
      render();
      return;
    }

    if (action === 'set-sleep-need') {
      var offset = parseInt(target.getAttribute('data-offset') || '0', 10);
      S.updateProfile({ sleepNeedOffsetMin: offset });
      showToast(tr('toast_cal_applied', { val: (offset > 0 ? '+' : '') + offset }), false);
      render();
      return;
    }

    if (action === 'noise-toggle') {
      if (N) {
        N.toggle(state.settings.noiseType || 'pink', state.settings.noiseVolume || 0.45, Number(state.settings.noiseTimerMin) || 0, function () {
          render();
        });
        render();
      }
      return;
    }

    if (action === 'noise-timer') {
      var nMin = parseInt(target.getAttribute('data-min') || '0', 10) || 0;
      S.updateSettings({ noiseTimerMin: nMin });
      if (N) N.setTimer(nMin, function () { render(); });
      showToast(nMin > 0 ? (isEn() ? 'Soft fade-out in ' + nMin + ' min' : 'Apagado suave en ' + nMin + ' min') : tr('noise_cont'), false);
      render();
      return;
    }

    if (action === 'toggle-day-tag') {
      var tagId = target.getAttribute('data-tag') || '';
      var setRes = S.setDayTag(ui.selectedDayKey, tagId);
      showToast(setRes && setRes.dayTags && setRes.dayTags[ui.selectedDayKey] ? tr('toast_day_tag_set') : tr('toast_day_tag_cleared'), false);
      render();
      return;
    }

    if (action === 'open-pediatric-report') {
      ui.modal = { mode: 'pediatric-report', days: 14 };
      render();
      return;
    }

    if (action === 'report-range') {
      if (!ui.modal || ui.modal.mode !== 'pediatric-report') return;
      ui.modal.days = parseInt(target.getAttribute('data-days') || '14', 10) || 14;
      render();
      return;
    }

    if (action === 'print-report') {
      if (typeof global.print === 'function') global.print();
      return;
    }

    if (action === 'download-report') {
      var repDays = (ui.modal && ui.modal.days) || 14;
      var rep = buildPediatricReportData(state, repDays);
      var total24Html = rep.insights.avgTotal24hMin
        ? (E.formatDuration(rep.insights.avgTotal24hMin) + ' (ref. ' + E.formatDuration(rep.insights.recommended24hMin) + '–' + E.formatDuration(rep.insights.recommended24hMax) + ')')
        : '—';
      var docHtml =
        '<!doctype html><html lang="' + (isEn() ? 'en' : 'es') + '"><head><meta charset="utf-8"><title>' + esc(tr('rep_title', { name: rep.babyName })) + '</title>' +
        '<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#111827}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}th,td{border-bottom:1px solid #e5e7eb;padding:7px 6px;text-align:left}.box{background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:12px;margin:12px 0;font-size:13px;line-height:1.6}</style></head><body>' +
        '<h1>' + esc(tr('rep_title', { name: rep.babyName })) + ' (' + esc(rep.ageText) + ')</h1>' +
        '<div class="box">' +
          '<strong>' + esc(tr('rep_period')) + ':</strong> ' + esc(tr('rep_last_n', { n: rep.numDays })) + '<br>' +
          '<strong>' + esc(tr('kpi_naps_day')) + ':</strong> ' + (rep.stats.avgNapsPerDay || '—') + ' · <strong>' + esc(tr('rep_day_avg')) + ':</strong> ' + (rep.stats.avgTotalNapMin ? E.formatDuration(rep.stats.avgTotalNapMin) : '—') + '<br>' +
          '<strong>' + esc(tr('rep_total_24h')) + ':</strong> ' + esc(total24Html) + '<br>' +
          '<strong>' + esc(tr('rep_rough')) + ':</strong> ' + rep.insights.roughNightsCount + (rep.insights.avgNightAwakeMin ? tr('insight_awake_note', { m: rep.insights.avgNightAwakeMin }) : '') + '<br>' +
          '<strong>' + esc(tr('rep_ww')) + ':</strong> ' + esc(rep.wwSummary) +
        '</div>' +
        '<table><thead><tr><th>' + esc(tr('rep_col_day')) + '</th><th>' + esc(tr('rep_col_wake')) + '</th><th>' + esc(tr('rep_col_naps')) + '</th><th>' + esc(tr('rep_col_night')) + '</th></tr></thead><tbody>' + rep.tableRows + '</tbody></table>' +
        '</body></html>';
      var blobR = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
      var urlR = URL.createObjectURL(blobR);
      var aR = document.createElement('a');
      aR.href = urlR;
      aR.download = (isEn() ? 'siesta-report-' : 'siesta-informe-') + E.toLocalDateKey(Date.now()) + '.html';
      document.body.appendChild(aR);
      aR.click();
      aR.remove();
      URL.revokeObjectURL(urlR);
      showToast(tr('toast_report_downloaded'), false);
      return;
    }

    if (action === 'noise-type') {
      var nType = target.getAttribute('data-noise') || 'pink';
      S.updateSettings({ noiseType: nType });
      if (N) N.setType(nType);
      render();
      return;
    }

    if (action === 'toggle-noise-autostop') {
      S.updateSettings({ noiseAutoStop: !state.settings.noiseAutoStop });
      render();
      return;
    }

    if (action === 'jump-day') {
      var dayTarget = target.getAttribute('data-day');
      if (dayTarget) {
        ui.selectedDayKey = dayTarget;
        ui.tab = 'hoy';
        showToast((isEn() ? 'Viewing ' : 'Viendo ') + E.formatDateLabelEs(dayTarget, E.toLocalDateKey(Date.now())), false);
        render();
      }
      return;
    }

    if (action === 'try-transition-naps') {
      var tNaps = parseInt(target.getAttribute('data-naps') || '2', 10);
      var todayK = E.toLocalDateKey(Date.now());
      S.setDayNapOverride(todayK, tNaps);
      ui.selectedDayKey = todayK;
      ui.tab = 'hoy';
      showToast(isEn() ? ('Trying ' + tNaps + '-nap plan today') : ('Probando plan de ' + tNaps + ' siestas hoy'), false);
      render();
      return;
    }

    function getShareBaseUrl() {
      if (global.location.protocol === 'file:' || global.location.hostname === 'appassets.androidplatform.net') {
        return 'https://pijowevos.github.io/Siesta/';
      }
      return global.location.href.split('#')[0].split('?')[0];
    }

    if (action === 'share-snapshot') {
      if (!Y) return;
      var shareUrl = getShareBaseUrl() + '#share=' + Y.encodeSnapshotLink(state);
      if (navigator.share) {
        navigator.share({ title: 'Siesta · Estado de ' + (state.profile.name || 'tu bebé'), url: shareUrl }).catch(function () {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(function () {
          showToast('Enlace copiado para enviar por WhatsApp', false);
        }).catch(function () {
          showToast('No se pudo copiar automáticamente', false);
        });
      }
      return;
    }

    if (action === 'gen-family-code') {
      var codeInp = document.getElementById('sync-code');
      if (codeInp && Y) codeInp.value = Y.generateFamilyCode();
      return;
    }

    if (action === 'toggle-sql') {
      ui.showSql = !ui.showSql;
      render();
      return;
    }

    if (action === 'copy-sync-sql') {
      if (Y && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(Y.getSetupSQL()).then(function () {
          showToast('SQL copiado al portapapeles', false);
        });
      }
      return;
    }

    if (action === 'save-sync') {
      var uEl = document.getElementById('sync-url');
      var kEl = document.getElementById('sync-key');
      var cEl = document.getElementById('sync-code');
      var defCfg = (Y && Y.DEFAULT_CONFIG) ? Y.DEFAULT_CONFIG : { supabaseUrl: '', supabaseKey: '' };
      var uVal = (uEl && uEl.value.trim()) ? uEl.value.trim().replace(/\/+$/, '') : (state.sync && state.sync.supabaseUrl) || defCfg.supabaseUrl;
      var kVal = (kEl && kEl.value.trim()) ? kEl.value.trim() : (state.sync && state.sync.supabaseKey) || defCfg.supabaseKey;
      var cVal = cEl ? cEl.value.trim().toUpperCase() : '';
      if (!uVal || !kVal || cVal.length < 6) {
        showToast(tr('toast_code_min'), false);
        return;
      }
      S.updateSync({ enabled: true, supabaseUrl: uVal, supabaseKey: kVal, familyCode: cVal });
      if (Y) {
        if (typeof Y.reconnectRealtime === 'function') Y.reconnectRealtime();
        if (typeof Y.refreshPushRegistration === 'function') Y.refreshPushRegistration();
        Y.syncNow().then(function (merged) {
          showToast(merged ? tr('toast_sync_on') : (isEn() ? 'Saved, check connection' : 'Guardado, revisa la conexión'), false);
          render();
        });
      }
      return;
    }

    if (action === 'copy-pair-link') {
      if (!Y) return;
      var uEl2 = document.getElementById('sync-url');
      var kEl2 = document.getElementById('sync-key');
      var cEl2 = document.getElementById('sync-code');
      var defCfg2 = Y.DEFAULT_CONFIG || { supabaseUrl: '', supabaseKey: '' };
      var cfg = {
        supabaseUrl: (uEl2 && uEl2.value.trim()) || (state.sync && state.sync.supabaseUrl) || defCfg2.supabaseUrl,
        supabaseKey: (kEl2 && kEl2.value.trim()) || (state.sync && state.sync.supabaseKey) || defCfg2.supabaseKey,
        familyCode: (cEl2 && cEl2.value.trim().toUpperCase()) || (state.sync && state.sync.familyCode) || ''
      };
      if (!cfg.supabaseUrl || !cfg.supabaseKey || cfg.familyCode.length < 6) {
        showToast('Escribe o genera primero un código de familia', false);
        return;
      }
      var pairUrl = getShareBaseUrl() + '#sync=' + Y.encodePairingConfig(cfg);
      if (navigator.share) {
        navigator.share({ title: 'Siesta · Enlace de pareja', url: pairUrl }).catch(function () {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pairUrl).then(function () {
          showToast('Enlace de pareja copiado', false);
        });
      }
      return;
    }

    if (action === 'disable-sync') {
      S.updateSync({ enabled: false });
      if (Y && typeof Y.reconnectRealtime === 'function') Y.reconnectRealtime();
      showToast(tr('toast_sync_off'), false);
      render();
      return;
    }

    if (action === 'open-baby-switcher') {
      ui.modal = { mode: 'baby-switcher' };
      render();
      return;
    }

    if (action === 'switch-baby') {
      var targetId = target.getAttribute('data-baby-id');
      if (targetId) {
        var swSt = S.switchBaby(targetId);
        ui.lastActiveSig = getActiveSignature(swSt.activeSession);
        ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
        ui.selectedDayKey = E.toLocalDateKey(Date.now());
        ui.modal = null;
        showToast(tr('toast_switched', { name: (swSt.profile && swSt.profile.name) || tr('baby_default') }), false);
        render();
      }
      return;
    }

    if (action === 'delete-baby') {
      var delBabyId = target.getAttribute('data-baby-id');
      if (delBabyId) {
        var delRes = S.deleteBaby(delBabyId);
        if (delRes.ok) {
          ui.lastActiveSig = getActiveSignature(delRes.state.activeSession);
          showToast(tr('toast_baby_deleted'), false);
        } else {
          showToast(tr('toast_min_one_baby'), false);
        }
        render();
      }
      return;
    }

    if (action === 'start-nap-ago') {
      haptic(15);
      var agoMin = parseInt(target.getAttribute('data-ago') || '15', 10) || 15;
      var sAgoMs = Date.now() - agoMin * E.MIN_MS;
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      S.startSession('nap', sAgoMs);
      ui.lastActiveSig = getActiveSignature(S.load().activeSession);
      if (Y) {
        var bNameAgo = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_nap_start', { name: bNameAgo }), tr('notif_partner_started_at', { time: E.formatTime(sAgoMs) }));
      }
      ui.selectedDayKey = E.toLocalDateKey(sAgoMs);
      showToast(tr('toast_nap_started_ago', { time: E.formatTime(sAgoMs) }), false);
      render();
      return;
    }

    if (action === 'quick-past-nap') {
      haptic(15);
      var pDurMin = parseInt(target.getAttribute('data-dur') || '45', 10) || 45;
      var pEndMs = Date.now();
      var pStartMs = pEndMs - pDurMin * E.MIN_MS;
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      var addedPast = S.addEntry({ type: 'nap', startMs: pStartMs, endMs: pEndMs });
      if (addedPast.entry) {
        ui.recentNapFeedback = { entryId: addedPast.entry.id, durMin: pDurMin };
      }
      if (Y) {
        var bNamePast = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_woke', { name: bNamePast }), tr('notif_partner_nap_dur', { dur: E.formatDuration(pDurMin) }));
      }
      ui.selectedDayKey = E.toLocalDateKey(pEndMs);
      showToast(tr('toast_past_nap_added', { dur: E.formatDuration(pDurMin) }), false);
      render();
      return;
    }

    if (action === 'open-bdb-import') {
      ui.modal = {
        mode: 'import-bdb',
        daysBack: 30,
        rawText: '',
        dbBuffer: null,
        dbError: '',
        fileName: '',
        forcedTypeFilter: null,
        birthDate: E.addDaysToKey(E.toLocalDateKey(Date.now()), -180)
      };
      render();
      return;
    }

    if (action === 'bdb-range') {
      if (!ui.modal || ui.modal.mode !== 'import-bdb') return;
      var tArea = document.getElementById('bdb-text');
      if (tArea) ui.modal.rawText = tArea.value;
      var bInp = document.getElementById('bdb-birth');
      if (bInp) ui.modal.birthDate = bInp.value;
      var dAttr = target.getAttribute('data-days');
      ui.modal.daysBack = dAttr === 'all' ? null : parseInt(dAttr, 10);
      render();
      return;
    }

    if (action === 'bdb-type-filter') {
      if (!ui.modal || ui.modal.mode !== 'import-bdb') return;
      var tv = target.getAttribute('data-type-val');
      ui.modal.forcedTypeFilter = (ui.modal.forcedTypeFilter === tv) ? null : tv;
      render();
      return;
    }

    if (action === 'bdb-confirm') {
      if (!ui.modal || ui.modal.mode !== 'import-bdb' || !I) return;
      var tArea2 = document.getElementById('bdb-text');
      if (tArea2) ui.modal.rawText = tArea2.value;
      var bInp2 = document.getElementById('bdb-birth');

      var parsedNow = ui.modal.dbBuffer
        ? I.parseBabyDaybookSQLite(ui.modal.dbBuffer, {
            daysBack: ui.modal.daysBack,
            nowMs: Date.now(),
            existingEntries: state.entries || [],
            forcedTypeFilter: ui.modal.forcedTypeFilter
          })
        : I.parseBabyDaybook(ui.modal.rawText || '', {
            daysBack: ui.modal.daysBack,
            nowMs: Date.now(),
            existingEntries: state.entries || []
          });

      var babyInfo = parsedNow.dbMeta && parsedNow.dbMeta.babyInfo;
      var profPatch = {};
      if (!state.profile.birthDate) {
        if (babyInfo && babyInfo.birthDate) profPatch.birthDate = babyInfo.birthDate;
        else if (bInp2 && bInp2.value) profPatch.birthDate = bInp2.value;
      }
      if (!state.profile.name && babyInfo && babyInfo.name) {
        profPatch.name = babyInfo.name;
      }
      var inf = parsedNow.inferredSchedule;
      if (inf) {
        if (inf.defaultWakeTime && state.profile.defaultWakeTime === '07:15') {
          profPatch.defaultWakeTime = inf.defaultWakeTime;
        }
        if (inf.targetBedtime && state.profile.targetBedtime === '20:00') {
          profPatch.targetBedtime = inf.targetBedtime;
        }
      }
      if (Object.keys(profPatch).length > 0) {
        S.updateProfile(profPatch);
      }

      var impRes = I.importParsedEntries(parsedNow.entries);
      ui.modal = null;
      ui.selectedDayKey = E.toLocalDateKey(Date.now());
      ui.tab = 'resumen';
      showToast('Importados ' + impRes.added + ' registros de Baby Daybook', false);
      render();
      return;
    }

    if (action === 'toggle-why') {
      ui.showWhy = !ui.showWhy;
      render();
      return;
    }

    if (action === 'toggle-forgot') {
      ui.showForgot = !ui.showForgot;
      render();
      return;
    }

    if (action === 'toggle-day-tags-panel') {
      ui.showDayTags = !ui.showDayTags;
      render();
      return;
    }

    if (action === 'toggle-sim') {
      ui.sim.open = !ui.sim.open;
      render();
      return;
    }

    if (action === 'sim-start') {
      ui.sim.startOffsetMin = parseInt(target.getAttribute('data-val') || '0', 10) || 0;
      render();
      return;
    }

    if (action === 'sim-dur') {
      ui.sim.durOffsetMin = parseInt(target.getAttribute('data-val') || '0', 10) || 0;
      render();
      return;
    }

    if (action === 'sim-reset') {
      ui.sim.startOffsetMin = 0;
      ui.sim.durOffsetMin = 0;
      render();
      return;
    }

    if (action === 'log-night-wake') {
      haptic(15);
      var wMin = parseInt(target.getAttribute('data-min') || '15', 10) || 15;
      S.logActiveNightWake(wMin);
      showToast(tr('toast_night_wake', { min: wMin }), false);
      if (Y) {
        var bNameWakeLog = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_night_wake', { name: bNameWakeLog }), tr('notif_partner_wake_noted', { min: wMin }));
      }
      render();
      return;
    }

    if (action === 'prev-day') {
      ui.selectedDayKey = E.addDaysToKey(ui.selectedDayKey, -1);
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      render();
      return;
    }

    if (action === 'next-day') {
      var tk = E.toLocalDateKey(Date.now());
      if (ui.selectedDayKey < tk) {
        ui.selectedDayKey = E.addDaysToKey(ui.selectedDayKey, 1);
        ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
        render();
      }
      return;
    }

    if (action === 'go-today') {
      ui.selectedDayKey = E.toLocalDateKey(Date.now());
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      render();
      return;
    }

    if (action === 'quick-wake') {
      var off = parseInt(target.getAttribute('data-offset') || '0', 10);
      var wakeMsQ = Date.now() + off * E.MIN_MS;
      S.addEntry({ type: 'wake', startMs: wakeMsQ });
      if (Y) {
        var bNameQW = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_woke', { name: bNameQW }), tr('notif_partner_day_wake', { time: E.formatTime(wakeMsQ) }));
      }
      showToast(tr('toast_wake_logged'), false);
      render();
      return;
    }

    if (action === 'quick-wake-fixed') {
      var tStr = target.getAttribute('data-time') || '07:00';
      S.addEntry({ type: 'wake', startMs: E.timeStringToMs(ui.selectedDayKey, tStr) });
      if (Y) {
        var bNameQWF = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_woke', { name: bNameQWF }), tr('notif_partner_day_wake', { time: tStr }));
      }
      showToast(tr('toast_wake_at', { time: tStr }), false);
      render();
      return;
    }

    if (action === 'start-nap') {
      haptic(15);
      var nowNapMs = Date.now();
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      S.startSession('nap', nowNapMs);
      ui.lastActiveSig = getActiveSignature(S.load().activeSession);
      if (Y) {
        var bNameNap = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_nap_start', { name: bNameNap }), tr('notif_partner_started_at', { time: E.formatTime(nowNapMs) }));
      }
      ui.selectedDayKey = E.toLocalDateKey(nowNapMs);
      render();
      return;
    }

    if (action === 'start-night') {
      haptic(15);
      var nowNightMs = Date.now();
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      S.startSession('night', nowNightMs);
      ui.lastActiveSig = getActiveSignature(S.load().activeSession);
      if (Y) {
        var bNameNight = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_night_start', { name: bNameNight }), tr('notif_partner_started_at', { time: E.formatTime(nowNightMs) }));
      }
      ui.selectedDayKey = E.toLocalDateKey(nowNightMs);
      render();
      return;
    }

    if (action === 'stop-active') {
      ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
      stopActiveFromNative(Date.now());
      return;
    }

    if (action === 'rate-recent-nap') {
      if (!ui.recentNapFeedback) return;
      var qVal = target.getAttribute('data-quality') || '';
      S.updateEntry(ui.recentNapFeedback.entryId, { quality: qVal });
      ui.recentNapFeedback = null;
      showToast(tr('toast_quality_saved', { q: trTag(qVal) }), false);
      render();
      return;
    }

    if (action === 'dismiss-nap-feedback') {
      ui.recentNapFeedback = null;
      render();
      return;
    }

    if (action === 'nudge-active') {
      if (!state.activeSession) return;
      var delta = parseInt(target.getAttribute('data-delta') || '0', 10);
      S.adjustActiveStart(state.activeSession.startMs + delta * E.MIN_MS);
      ui.lastActiveSig = getActiveSignature(S.load().activeSession);
      render();
      return;
    }

    if (action === 'cancel-active') {
      S.cancelActiveSession();
      ui.lastActiveSig = 'none';
      showToast(tr('toast_timer_cancelled'), false);
      render();
      return;
    }

    if (action === 'edit-active') {
      if (!state.activeSession) return;
      openModal({
        mode: 'edit-active',
        type: state.activeSession.type,
        startMs: state.activeSession.startMs,
        place: state.activeSession.place,
        quality: state.activeSession.quality,
        note: state.activeSession.note
      });
      return;
    }

    if (action === 'set-day-naps') {
      var rawN = target.getAttribute('data-naps');
      S.setDayNapOverride(ui.selectedDayKey, rawN === 'auto' ? null : parseInt(rawN, 10));
      render();
      return;
    }

    if (action === 'set-stats-days') {
      ui.statsDays = parseInt(target.getAttribute('data-days') || '7', 10);
      render();
      return;
    }

    if (action === 'open-modal') {
      openModal({ mode: 'new', type: target.getAttribute('data-type') || 'nap' });
      return;
    }

    if (action === 'open-modal-prefill') {
      var tp = target.getAttribute('data-type') || 'nap';
      var sMs = Number(target.getAttribute('data-start'));
      var eMs = target.getAttribute('data-end') ? Number(target.getAttribute('data-end')) : (sMs + 60 * E.MIN_MS);
      openModal({ mode: 'new', type: tp, startMs: sMs, endMs: eMs });
      return;
    }

    if (action === 'edit-entry') {
      var id = target.getAttribute('data-id');
      var found = null;
      for (var i = 0; i < state.entries.length; i++) {
        if (state.entries[i].id === id) { found = state.entries[i]; break; }
      }
      if (!found) return;
      openModal({
        mode: 'edit',
        entryId: found.id,
        type: found.type,
        startMs: found.startMs,
        endMs: found.endMs || found.startMs,
        place: found.place,
        quality: found.quality,
        note: found.note,
        awakeMinutes: found.awakeMinutes || 0,
        nightWakes: found.nightWakes || 0
      });
      return;
    }

    if (action === 'close-modal') {
      ui.modal = null;
      render();
      return;
    }

    if (action === 'modal-chip') {
      syncModalInputsToState();
      var field = target.getAttribute('data-field');
      var val = target.getAttribute('data-val');
      ui.modal[field] = ui.modal[field] === val ? '' : val;
      render();
      return;
    }

    if (action === 'modal-nudge') {
      syncModalInputsToState();
      var tgt = target.getAttribute('data-target');
      var dMin = parseInt(target.getAttribute('data-delta') || '0', 10);
      if (tgt === 'start') {
        var msS = E.timeStringToMs(ui.modal.startDate, ui.modal.startTime) + dMin * E.MIN_MS;
        ui.modal.startDate = E.toLocalDateKey(msS);
        ui.modal.startTime = E.msToTimeString(msS);
      } else {
        var msE = E.timeStringToMs(ui.modal.endDate, ui.modal.endTime) + dMin * E.MIN_MS;
        ui.modal.endDate = E.toLocalDateKey(msE);
        ui.modal.endTime = E.msToTimeString(msE);
      }
      render();
      return;
    }

    if (action === 'modal-now') {
      syncModalInputsToState();
      var now = Date.now();
      if (target.getAttribute('data-target') === 'start') {
        ui.modal.startDate = E.toLocalDateKey(now);
        ui.modal.startTime = E.msToTimeString(now);
      } else {
        ui.modal.endDate = E.toLocalDateKey(now);
        ui.modal.endTime = E.msToTimeString(now);
      }
      render();
      return;
    }

    if (action === 'save-modal') {
      syncModalInputsToState();
      var m = ui.modal;
      var sMs2 = E.timeStringToMs(m.startDate, m.startTime);
      var eMs2 = (m.type !== 'wake' && m.mode !== 'edit-active') ? E.timeStringToMs(m.endDate, m.endTime) : null;
      if (eMs2 !== null && eMs2 <= sMs2) {
        eMs2 += E.DAY_MS;
      }

      if (m.mode === 'edit-active') {
        S.adjustActiveStart(sMs2);
        S.updateActiveMeta({ place: m.place, quality: m.quality, note: m.note, awakeMinutes: m.awakeMinutes || 0 });
        ui.lastActiveSig = getActiveSignature(S.load().activeSession);
        showToast(tr('toast_active_updated'), false);
      } else if (m.mode === 'edit' && m.entryId) {
        S.updateEntry(m.entryId, {
          startMs: sMs2,
          endMs: eMs2,
          place: m.place,
          quality: m.quality,
          note: m.note,
          awakeMinutes: m.awakeMinutes || 0
        });
        showToast(tr('toast_entry_updated'), false);
      } else {
        S.addEntry({
          type: m.type,
          startMs: sMs2,
          endMs: eMs2,
          place: m.place,
          quality: m.quality,
          note: m.note,
          awakeMinutes: m.awakeMinutes || 0
        });
        showToast(tr('toast_entry_saved'), false);
      }
      ui.modal = null;
      render();
      return;
    }

    if (action === 'delete-modal') {
      if (ui.modal && ui.modal.entryId) {
        S.deleteEntry(ui.modal.entryId);
        ui.modal = null;
        showToast(tr('toast_entry_deleted'), true);
        render();
      }
      return;
    }

    if (action === 'undo-delete') {
      S.undoDelete();
      ui.toast = null;
      render();
      return;
    }

    if (action === 'undo-stop') {
      if (S.undoStopSession && S.undoStopSession()) {
        haptic(15);
        ui.recentNapFeedback = null;
        ui.lastActiveSig = getActiveSignature(S.load().activeSession);
        showToast(tr('session_resumed'), false);
      } else {
        ui.toast = null;
      }
      render();
      return;
    }

    if (action === 'request-native-notif') {
      if (global.SiestaNative && typeof global.SiestaNative.requestNotificationPermission === 'function') {
        try { global.SiestaNative.requestNotificationPermission(); } catch (e) {}
        setTimeout(render, 1200);
      }
      return;
    }

    if (action === 'toggle-push') {
      if (!Y) return;
      if (ui.pushSubscribed) {
        Y.unsubscribePush().then(function () {
          ui.pushSubscribed = false;
          showToast(tr('toast_push_off'), false);
          render();
        }).catch(function () {
          showToast(tr('toast_notif_unsupported'), false);
        });
      } else {
        Y.subscribePush().then(function () {
          ui.pushSubscribed = true;
          showToast(tr('toast_push_on'), false);
          render();
        }).catch(function (err) {
          showToast((err && err.message) ? err.message : tr('toast_notif_denied'), false);
          render();
        });
      }
      return;
    }

    if (action === 'set-reminder-lead') {
      var rLead = parseInt(target.getAttribute('data-min') || '15', 10) || 15;
      S.updateSettings({ reminderLeadMin: rLead });
      lastScheduledReminderKey = '';
      showToast(tr('toast_rem_on'), false);
      render();
      return;
    }

    if (action === 'test-notification') {
      var sendTest = function () {
        fireLocalNotification(
          isEn() ? '🔔 Siesta Test' : '🔔 Prueba de Siesta',
          isEn() ? 'Notifications and alerts are ready ✓' : 'Las notificaciones y avisos están listos ✓',
          'siesta-test'
        ).then(function (ok) {
          showToast(ok ? (isEn() ? 'Test notification sent' : 'Notificación de prueba enviada') : tr('toast_notif_denied'), false);
        });
      };
      if (global.SiestaNative && typeof global.SiestaNative.hasNotificationPermission === 'function') {
        if (!global.SiestaNative.hasNotificationPermission() && typeof global.SiestaNative.requestNotificationPermission === 'function') {
          try { global.SiestaNative.requestNotificationPermission(); } catch (e) {}
          showToast(isEn() ? 'Allow notification permission in Android' : 'Acepta el permiso de notificaciones en Android', false);
          return;
        }
        sendTest();
      } else if (typeof global.Notification !== 'undefined') {
        if (global.Notification.permission === 'granted') {
          sendTest();
        } else {
          global.Notification.requestPermission().then(function (perm) {
            if (perm === 'granted') sendTest();
            else showToast(tr('toast_notif_denied'), false);
            render();
          });
        }
      } else {
        showToast(tr('toast_notif_unsupported'), false);
      }
      return;
    }

    if (action === 'toggle-reminders') {
      if (state.settings.remindersEnabled) {
        S.updateSettings({ remindersEnabled: false });
        lastScheduledReminderKey = '';
        render();
      } else if (global.SiestaNative) {
        if (typeof global.SiestaNative.hasNotificationPermission === 'function' && !global.SiestaNative.hasNotificationPermission()) {
          if (typeof global.SiestaNative.requestNotificationPermission === 'function') {
            try { global.SiestaNative.requestNotificationPermission(); } catch (e) {}
          }
        }
        S.updateSettings({ remindersEnabled: true });
        showToast(tr('toast_rem_on'), false);
        render();
      } else if (typeof global.Notification !== 'undefined') {
        global.Notification.requestPermission().then(function (perm) {
          if (perm === 'granted') {
            S.updateSettings({ remindersEnabled: true });
            showToast(tr('toast_rem_on'), false);
          } else {
            showToast(tr('toast_notif_denied'), false);
          }
          render();
        });
      }
      return;
    }

    if (action === 'export-json') {
      var json = S.exportJSON();
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'siesta-backup-' + E.toLocalDateKey(Date.now()) + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(tr('toast_backup_exported'), false);
      return;
    }

    if (action === 'ask-reset') {
      ui.confirmReset = true;
      render();
      return;
    }

    if (action === 'cancel-reset') {
      ui.confirmReset = false;
      render();
      return;
    }

    if (action === 'confirm-reset') {
      S.resetAll();
      ui.confirmReset = false;
      ui.confirmCloudDelete = false;
      ui.tab = 'hoy';
      render();
      return;
    }

    if (action === 'ask-cloud-delete') {
      ui.confirmCloudDelete = true;
      render();
      return;
    }

    if (action === 'cancel-cloud-delete') {
      ui.confirmCloudDelete = false;
      render();
      return;
    }

    if (action === 'confirm-cloud-delete') {
      if (!Y) return;
      target.disabled = true;
      Y.deleteCloudData().then(function () {
        S.resetAll();
        ui.pushSubscribed = false;
        ui.confirmReset = false;
        ui.confirmCloudDelete = false;
        ui.tab = 'hoy';
        showToast(tr('toast_cloud_deleted'), false);
        render();
      }).catch(function (err) {
        target.disabled = false;
        showToast((err && err.message) ? err.message : 'No se pudo eliminar en la nube', false);
      });
      return;
    }
  }

  function updateLiveCounters() {
    if (syncTodayRollover() && !ui.modal && !isEditingText()) {
      render();
      return;
    }
    if (ui.tab !== 'hoy' || !currentSchedule || !currentSchedule.isToday) return;
    var state = S.load();
    var now = Date.now();

    var napEl = document.querySelector('[data-live="nap-elapsed"]');
    if (napEl && state.activeSession) {
      var sec = Math.max(0, Math.floor((now - state.activeSession.startMs) / 1000));
      napEl.textContent = E.formatTimerHMS(sec);
    }

    var awakeEl = document.querySelector('[data-live="awake-elapsed"]');
    if (awakeEl && currentSchedule.mode === 'awake') {
      var awakeMin = Math.max(0, (now - currentSchedule.lastWakeMs) / E.MIN_MS);
      awakeEl.textContent = E.formatDuration(awakeMin);
    }

    var cdEl = document.querySelector('[data-live="countdown"]');
    if (cdEl && currentSchedule.nextEvent) {
      var cdMin = (currentSchedule.nextEvent.idealMs - now) / E.MIN_MS;
      cdEl.textContent = (currentSchedule.nextEvent.kind === 'wake_from_nap' && cdMin < 0)
        ? ('+' + E.formatDuration(Math.abs(cdMin)) + ' extra')
        : E.formatCountdown(cdMin);
    }

    var nowLine = document.querySelector('[data-live-now-line="1"]');
    if (nowLine) {
      var dStart = Number(nowLine.getAttribute('data-day-start-ms'));
      var minH = Number(nowLine.getAttribute('data-min-hour'));
      var ppm = Number(nowLine.getAttribute('data-px-per-min'));
      var ny = ((now - dStart) / E.MIN_MS - minH * 60) * ppm;
      if (ny >= 0) {
        nowLine.style.top = ny.toFixed(1) + 'px';
        var badge = nowLine.querySelector('.scale-now-badge');
        if (badge) badge.textContent = (isEn() ? 'Now · ' : 'Ahora · ') + E.formatTime(now);
      }
    }
  }

  function checkReminders() {
    var state = S.load();
    if (!state.settings.remindersEnabled || !state.profile.birthDate) return;
    var hasNative = Boolean(global.SiestaNative && typeof global.SiestaNative.hasNotificationPermission === 'function' && global.SiestaNative.hasNotificationPermission());
    var hasWebPerm = typeof global.Notification !== 'undefined' && global.Notification.permission === 'granted';
    if (!hasNative && !hasWebPerm) return;

    var now = Date.now();
    var sched = E.predictDaySchedule(E.toLocalDateKey(now), state, now);
    if (sched.mode !== 'awake' || !sched.nextEvent) return;
    var lead = Number(state.settings.reminderLeadMin) || 15;
    var minsLeft = (sched.nextEvent.idealMs - now) / E.MIN_MS;
    if (minsLeft <= lead && minsLeft > 1) {
      var dedupKey = sched.dayKey + '_' + sched.nextEvent.kind + '_pre_' + Math.round(sched.nextEvent.idealMs / E.MIN_MS);
      if (!ui.notifiedKeys[dedupKey]) {
        ui.notifiedKeys[dedupKey] = true;
        fireLocalNotification(
          tr('notif_sweetspot_title', { label: sched.nextEvent.label }),
          tr('notif_sweetspot_pre', { min: Math.max(1, Math.round(minsLeft)), time: E.formatTime(sched.nextEvent.idealMs) }),
          'siesta-sweetspot'
        );
      }
    } else if (minsLeft <= 1 && minsLeft >= -3) {
      var nowKey = sched.dayKey + '_' + sched.nextEvent.kind + '_now_' + Math.round(sched.nextEvent.idealMs / E.MIN_MS);
      if (!ui.notifiedKeys[nowKey]) {
        ui.notifiedKeys[nowKey] = true;
        fireLocalNotification(
          tr('notif_sweetspot_now_title', { label: sched.nextEvent.label }),
          tr('notif_sweetspot_now_body', { time: E.formatTime(sched.nextEvent.idealMs) }),
          'siesta-sweetspot'
        );
      }
    }
  }

  function stopActiveFromNative(stopMs) {
    var state = S.load();
    if (!state.activeSession) return false;
    haptic(20);
    if (N && state.settings.noiseAutoStop && N.getState().playing) {
      N.stop();
    }
    var res = S.stopSession(stopMs || Date.now());
    ui.lastActiveSig = getActiveSignature(S.load().activeSession);
    ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
    if (res.entry && res.entry.type === 'nap') {
      var dur = Math.round((res.entry.endMs - res.entry.startMs) / E.MIN_MS);
      ui.recentNapFeedback = { entryId: res.entry.id, durMin: dur };
      showToast(tr('nap_saved', { dur: E.formatDuration(dur) }), 'undo-stop');
      if (Y) {
        var bNameStopNap = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_woke', { name: bNameStopNap }), tr('notif_partner_nap_dur', { dur: E.formatDuration(dur) }));
      }
    } else {
      showToast(tr('night_saved'), 'undo-stop');
      if (Y && res.entry) {
        var durNight = Math.round((res.entry.endMs - res.entry.startMs) / E.MIN_MS);
        var bNameStopNight = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
        Y.notifyPartnerPush(tr('notif_partner_woke', { name: bNameStopNight }), tr('notif_partner_night_dur', { dur: E.formatDuration(durNight) }));
      }
    }
    render();
    return true;
  }

  function startNapFromNative(startMs) {
    var state = S.load();
    if (state.activeSession) return false;
    haptic(15);
    var ts = startMs || Date.now();
    ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
    S.startSession('nap', ts);
    ui.lastActiveSig = getActiveSignature(S.load().activeSession);
    if (Y) {
      var bNameNap = (state.profile && state.profile.name) ? state.profile.name : tr('baby_default');
      Y.notifyPartnerPush(tr('notif_partner_nap_start', { name: bNameNap }), tr('notif_partner_started_at', { time: E.formatTime(ts) }));
    }
    ui.selectedDayKey = E.toLocalDateKey(ts);
    showToast(tr('notif_remote_nap_started'), false);
    render();
    return true;
  }

  function initEvents() {
    document.addEventListener('click', function (ev) {
      var backdrop = ev.target.closest('[data-action="close-modal-backdrop"]');
      if (backdrop && ev.target === backdrop) {
        if (ui.modal && ui.modal.mode === 'guide') {
          S.updateSettings({ tourDone: true });
        }
        ui.modal = null;
        render();
        return;
      }
      var actionEl = ev.target.closest('[data-action]');
      if (actionEl) {
        handleAction(actionEl);
      }
    });

    document.addEventListener('input', function (ev) {
      if (ev.target && ev.target.id === 'noise-vol' && N) {
        var vol = Math.max(0.1, Math.min(1, Number(ev.target.value) / 100));
        N.setVolume(vol);
        S.updateSettings({ noiseVolume: vol });
      }
      if (ev.target && ev.target.id === 'bdb-text' && ui.modal && ui.modal.mode === 'import-bdb') {
        ui.modal.rawText = ev.target.value;
        ui.modal.dbBuffer = null;
        ui.modal.dbError = '';
        var area = document.getElementById('bdb-preview-area');
        var btn = document.getElementById('bdb-submit-btn');
        if (area && btn) {
          var p = buildBdbPreviewParts(S.load(), ui.modal);
          area.innerHTML = p.previewHtml;
          btn.disabled = !p.canImport;
          btn.style.opacity = p.canImport ? '' : '0.45';
          btn.style.cursor = p.canImport ? 'pointer' : 'default';
          btn.textContent = p.canImport ? ('Importar ' + p.parsed.newCount + ' registros') : 'Importar registros';
        }
      }
    });

    document.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'bdb-text' && ui.modal && ui.modal.mode === 'import-bdb') {
        ui.modal.rawText = ev.target.value;
        ui.modal.dbBuffer = null;
        ui.modal.dbError = '';
        render();
        return;
      }

      if (ev.target && ev.target.id === 'bdb-file') {
        var bFile = ev.target.files && ev.target.files[0];
        if (!bFile || !ui.modal) return;
        var bufReader = new FileReader();
        bufReader.onload = function () {
          var buf = bufReader.result;
          var u8 = new Uint8Array(buf);
          ui.modal.fileName = bFile.name || '';
          ui.modal.forcedTypeFilter = null;
          if (I && I.isSQLiteHeader(buf)) {
            ui.modal.dbBuffer = buf;
            ui.modal.dbError = '';
            ui.modal.rawText = '';
            render();
            return;
          }
          // Detect ZIP (.zip) or GZIP (.gz) compressed backups
          if ((u8.length >= 2 && u8[0] === 0x50 && u8[1] === 0x4b) || (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b)) {
            ui.modal.dbBuffer = null;
            ui.modal.rawText = '';
            ui.modal.dbError = 'Este archivo está comprimido (.zip/.gz). Descomprímelo primero para seleccionar el archivo .db interior.';
            render();
            return;
          }
          ui.modal.dbBuffer = null;
          ui.modal.dbError = '';
          ui.modal.rawText = new TextDecoder('utf-8').decode(buf);
          render();
        };
        bufReader.readAsArrayBuffer(bFile);
        return;
      }
      if (ev.target && ev.target.id === 'import-file') {
        var file = ev.target.files && ev.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            S.importJSON(reader.result);
            ui.selectedDayKey = E.toLocalDateKey(Date.now());
            ui.tab = 'hoy';
            showToast('Historial importado correctamente', false);
            render();
          } catch (err) {
            showToast('Error al importar el archivo JSON', false);
          }
        };
        reader.readAsText(file);
        return;
      }

      if (ui.modal && ev.target && ev.target.id && ev.target.id.indexOf('m-') === 0) {
        syncModalInputsToState();
        render();
      }
    });

    document.addEventListener('submit', function (ev) {
      if (ev.target && ev.target.id === 'onboarding-join-form') {
        ev.preventDefault();
        if (!Y) return;
        var codeEl = document.getElementById('ob-family-code');
        var joinBtn = document.getElementById('ob-join-btn');
        var code = codeEl ? codeEl.value.trim().toUpperCase() : '';
        if (code.length < 6) {
          showToast(tr('toast_code_min'), false);
          return;
        }
        if (joinBtn) {
          joinBtn.disabled = true;
          joinBtn.textContent = tr('ob_joining_btn');
        }
        Y.joinFamily(code).then(function (res) {
          if (res && res.found && res.state) {
            ui.lastActiveSig = getActiveSignature(res.state.activeSession);
            ui.selectedDayKey = E.toLocalDateKey(Date.now());
            ui.tab = 'hoy';
            var bNameJoin = (res.state.profile && res.state.profile.name) ? res.state.profile.name : tr('baby_default');
            showToast(tr('toast_connected', { name: bNameJoin }), false);
            if (typeof Y.refreshPushRegistration === 'function') Y.refreshPushRegistration();
            if (!S.load().settings.tourDone) {
              ui.modal = { mode: 'guide', step: 0 };
              ui.guideAutoChecked = true;
            }
            render();
          } else {
            if (joinBtn) {
              joinBtn.disabled = false;
              joinBtn.textContent = tr('ob_join_btn');
            }
            showToast(tr('toast_code_not_found'), false);
          }
        }).catch(function () {
          if (joinBtn) {
            joinBtn.disabled = false;
            joinBtn.textContent = tr('ob_join_btn');
          }
          showToast(tr('toast_conn_err'), false);
        });
        return;
      }

      if (ev.target && ev.target.id === 'add-baby-form') {
        ev.preventDefault();
        var nbNameEl = document.getElementById('new-baby-name');
        var nbBirthEl = document.getElementById('new-baby-birth');
        var nbName = nbNameEl ? nbNameEl.value.trim() : '';
        var nbBirth = nbBirthEl ? nbBirthEl.value : '';
        if (!nbBirth) return;
        var addedSt = S.addBaby({ name: nbName, birthDate: nbBirth });
        ui.lastActiveSig = getActiveSignature(addedSt.activeSession);
        ui.sim = { open: false, startOffsetMin: 0, durOffsetMin: 0 };
        ui.selectedDayKey = E.toLocalDateKey(Date.now());
        ui.tab = 'hoy';
        ui.modal = null;
        showToast(tr('toast_baby_added', { name: nbName || tr('baby_short') }), false);
        render();
        return;
      }

      if (ev.target && ev.target.id === 'onboarding-form') {
        ev.preventDefault();
        var name = document.getElementById('ob-name').value.trim();
        var birth = document.getElementById('ob-birth').value;
        var wake = document.getElementById('ob-wake').value;
        if (!birth) return;
        S.updateProfile({ name: name, birthDate: birth, defaultWakeTime: wake || '07:15' });
        if (wake) {
          var tk = E.toLocalDateKey(Date.now());
          S.addEntry({ type: 'wake', startMs: E.timeStringToMs(tk, wake) });
        }
        if (!S.load().settings.tourDone) {
          ui.modal = { mode: 'guide', step: 0 };
          ui.guideAutoChecked = true;
        }
        render();
        return;
      }

      if (ev.target && ev.target.id === 'settings-form') {
        ev.preventDefault();
        var nVal = document.getElementById('set-name').value.trim();
        var bVal = document.getElementById('set-birth').value;
        var wVal = document.getElementById('set-wake').value || '07:15';
        var bedVal = document.getElementById('set-bed').value || '20:00';
        var napsRaw = document.getElementById('set-naps').value;
        S.updateProfile({
          name: nVal,
          birthDate: bVal,
          defaultWakeTime: wVal,
          targetBedtime: bedVal,
          targetNaps: napsRaw === 'auto' ? null : parseInt(napsRaw, 10)
        });
        showToast(tr('toast_settings_saved'), false);
        render();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        syncTodayRollover();
        updateLiveCounters();
        if (Y) {
          if (typeof Y.reconnectRealtime === 'function' && typeof Y.isRealtimeConnected === 'function' && !Y.isRealtimeConnected()) {
            Y.reconnectRealtime();
          }
          Y.syncNow().then(function (m) {
            if (m) {
              notifyLocalPartnerChange(ui.lastActiveSig, m);
              if (!ui.modal && !isEditingText()) render();
            }
          });
        }
        if (!ui.modal && !isEditingText()) {
          render();
        }
      }
    });

    global.addEventListener('pageshow', function () {
      if (syncTodayRollover() && !ui.modal && !isEditingText()) render();
    });

    global.addEventListener('focus', function () {
      if (syncTodayRollover() && !ui.modal && !isEditingText()) render();
    });

    // Live 1s ticker (DOM text only, never wipes inputs)
    setInterval(updateLiveCounters, 1000);

    // Periodic 60s full refresh when idle
    setInterval(function () {
      syncTodayRollover();
      if (ui.tab === 'hoy' && !ui.modal && !isEditingText()) {
        render();
      }
      checkReminders();
    }, 60000);
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    var isSecure = global.location.protocol === 'https:' || global.location.hostname === 'localhost' || global.location.hostname === '127.0.0.1';
    if (!isSecure) return;
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  function handleIncomingHash() {
    var h = global.location.hash || '';
    if (!h || !Y) return;
    try {
      if (h.indexOf('#sync=') === 0) {
        var cfg = Y.decodePairingConfig(h.slice(6));
        S.updateSync({
          enabled: true,
          supabaseUrl: cfg.supabaseUrl,
          supabaseKey: cfg.supabaseKey,
          familyCode: cfg.familyCode
        });
        if (global.history && global.history.replaceState) {
          global.history.replaceState(null, '', global.location.pathname + global.location.search);
        }
        if (typeof Y.reconnectRealtime === 'function') Y.reconnectRealtime();
        Y.syncNow().then(function () {
          showToast('Sincronización con tu pareja activada', false);
          render();
        });
      } else if (h.indexOf('#share=') === 0) {
        var snap = Y.decodeSnapshotLink(h.slice(7));
        var merged = Y.mergeStates(S.load(), snap);
        S.save(merged, { skipSync: true, keepBabiesMap: true });
        if (global.history && global.history.replaceState) {
          global.history.replaceState(null, '', global.location.pathname + global.location.search);
        }
        showToast('Estado recibido y combinado', false);
      }
    } catch (e) {}
  }

  function boot() {
    var search = global.location.search || '';
    if (search.indexOf('demo=1') !== -1) {
      var st = S.load();
      if (!st.profile.birthDate) {
        S.loadDemoData(Date.now());
      }
    }
    if (search.indexOf('theme=oled') !== -1) {
      S.updateSettings({ theme: 'oled' });
    }
    if (search.indexOf('lang=en') !== -1) {
      S.updateSettings({ lang: 'en' });
    } else if (search.indexOf('lang=es') !== -1) {
      S.updateSettings({ lang: 'es' });
    }
    if (search.indexOf('tab=resumen') !== -1) ui.tab = 'resumen';
    else if (search.indexOf('tab=ajustes') !== -1) ui.tab = 'ajustes';
    if (search.indexOf('modal=import-bdb') !== -1) {
      ui.modal = {
        mode: 'import-bdb',
        daysBack: 30,
        rawText: 'Type,Start,End,Notes\nSleep,' + E.toLocalDateKey(Date.now() - E.DAY_MS) + ' 09:15,' + E.toLocalDateKey(Date.now() - E.DAY_MS) + ' 10:35,Cuna\nDiaper,' + E.toLocalDateKey(Date.now() - E.DAY_MS) + ' 11:00,' + E.toLocalDateKey(Date.now() - E.DAY_MS) + ' 11:05,\nSleep,' + E.toLocalDateKey(Date.now() - E.DAY_MS) + ' 20:10,' + E.toLocalDateKey(Date.now()) + ' 07:05,Noche',
        dbBuffer: null,
        dbError: '',
        fileName: '',
        forcedTypeFilter: null,
        birthDate: ''
      };
    }
    if (search.indexOf('guide=1') !== -1) {
      ui.modal = { mode: 'guide', step: 0 };
      ui.guideAutoChecked = true;
    } else if (search.indexOf('demo=1') !== -1) {
      ui.guideAutoChecked = true;
    }

    ui.lastActiveSig = getActiveSignature(S.load().activeSession);
    handleIncomingHash();
    initEvents();
    if (global.SiestaNative && typeof global.SiestaNative.consumePendingStartMs === 'function') {
      try {
        var pendingStartMs = Number(global.SiestaNative.consumePendingStartMs());
        if (pendingStartMs > 0 && !S.load().activeSession) {
          startNapFromNative(pendingStartMs);
        }
      } catch (e) {}
    }
    if (global.SiestaNative && typeof global.SiestaNative.consumePendingStopMs === 'function') {
      try {
        var pendingStopMs = Number(global.SiestaNative.consumePendingStopMs());
        if (pendingStopMs > 0 && S.load().activeSession) {
          stopActiveFromNative(pendingStopMs);
        }
      } catch (e) {}
    }
    var stBoot = S.load();
    if (!ui.guideAutoChecked && !ui.modal && stBoot.profile.birthDate && !stBoot.settings.tourDone) {
      ui.modal = { mode: 'guide', step: 0 };
      ui.guideAutoChecked = true;
    }
    render();
    registerSW();
    if (Y) {
      if (global.SiestaNative && typeof Y.refreshPushRegistration === 'function') {
        Y.refreshPushRegistration();
      }
      Y.getPushSubscription().then(function (sub) {
        ui.pushSubscribed = Boolean(sub);
        if (ui.pushSubscribed) Y.refreshPushRegistration();
        if (ui.tab === 'ajustes') render();
      });
      Y.syncNow().then(function (merged) {
        if (merged) {
          notifyLocalPartnerChange(ui.lastActiveSig, merged);
          if (!ui.modal && !isEditingText()) render();
        }
      });
      Y.startPolling(function (status) {
        if (status && status.state === 'ok') {
          notifyLocalPartnerChange(ui.lastActiveSig, S.load());
          if (!ui.modal && !isEditingText()) {
            render();
          }
        }
      });
    }
  }

  function onNativeFcmToken(token) {
    if (Y && typeof Y.registerNativeFcmToken === 'function' && token) {
      Y.registerNativeFcmToken(token).then(function () {
        if (ui.tab === 'ajustes') render();
      });
    }
  }

  global.SiestaApp = {
    render: render,
    startNapFromNative: startNapFromNative,
    stopActiveFromNative: stopActiveFromNative,
    onNativeFcmToken: onNativeFcmToken
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
