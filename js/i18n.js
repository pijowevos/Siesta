(function (global) {
  'use strict';

  var currentLang = 'es';

  var DICT = {
    es: {
      nav_today: 'Hoy',
      nav_summary: 'Resumen',
      nav_settings: 'Ajustes',
      awake_for: 'Despierto hace',
      nap_in_progress: 'Siesta en curso',
      night_sleep: 'Sueño nocturno',
      start_label: 'Inicio {time}',
      window_est: 'Ventana ~{dur}',
      start_nap: '💤 Iniciar siesta',
      stop_nap: '☀️ Despertó · Terminar siesta',
      stop_night: '☀️ Despertó por la mañana',
      past_nap: '+ Siesta pasada',
      start_night: '🌙 Acostar noche',
      white_noise: '🔊 Ruido blanco',
      good_night: 'Buenas noches',
      day_done: 'Día completado',
      add_nap_btn: '+ Registrar siesta',
      why_btn: '¿Por qué?',
      hide_btn: 'Ocultar',
      final_window: 'Ventana final',
      est_duration: 'Duración estimada',
      day_plan: 'Plan del día',
      day_view: 'Vista del día',
      scale: 'Escala',
      list: 'Lista',
      quick_forgot: '⏱ Olvidé',
      quick_day: '🏷️ Día atípico',
      quick_sim: '🔮 Simular',
      forgot_title: '⏱ ¿Se olvidó el cronómetro?',
      sleep_patterns: 'Patrones de sueño',
      detected_insights: '💡 Patrones detectados',
      guidance_title: '🧭 Guía según edad y racha',
      pediatric_report_btn: '📄 Informe para pediatra (PDF / HTML)',
      sec_profile: 'Perfil del bebé',
      sec_appearance: 'Apariencia y habitación oscura',
      sec_language: 'Idioma / Language',
      sec_notifications: '🔔 Notificaciones y avisos',
      sec_sync: 'Sincronización en pareja (2 móviles)',
      sec_backup: 'Datos y copia de seguridad',
      sec_privacy: 'Privacidad y aviso informativo',
      manage_babies_btn: '👶 Gestionar bebés / Añadir hermano',
      undo_btn: 'Deshacer',
      nap_saved: 'Siesta guardada ({dur})',
      night_saved: 'Buenos días ☀️ Sueño nocturno guardado',
      session_resumed: 'Sesión reanudada ✓',
      naps_done: 'Siestas hechas',
      day_sleep: 'Sueño diurno',
      predicted_total: 'Total previsto',
      lang_auto: 'Auto',
      lang_es: 'Español',
      lang_en: 'English'
    },
    en: {
      nav_today: 'Today',
      nav_summary: 'Summary',
      nav_settings: 'Settings',
      awake_for: 'Awake for',
      nap_in_progress: 'Nap in progress',
      night_sleep: 'Night sleep',
      start_label: 'Started {time}',
      window_est: 'Window ~{dur}',
      start_nap: '💤 Start nap',
      stop_nap: '☀️ Woke up · End nap',
      stop_night: '☀️ Woke up for the day',
      past_nap: '+ Past nap',
      start_night: '🌙 Bedtime',
      white_noise: '🔊 White noise',
      good_night: 'Good night',
      day_done: 'Day complete',
      add_nap_btn: '+ Log nap',
      why_btn: 'Why?',
      hide_btn: 'Hide',
      final_window: 'Final window',
      est_duration: 'Estimated duration',
      day_plan: 'Today’s plan',
      day_view: 'Day view',
      scale: 'Scale',
      list: 'List',
      quick_forgot: '⏱ Forgot',
      quick_day: '🏷️ Special day',
      quick_sim: '🔮 Simulate',
      forgot_title: '⏱ Forgot to start the timer?',
      sleep_patterns: 'Sleep patterns',
      detected_insights: '💡 Detected insights',
      guidance_title: '🧭 Age & streak guidance',
      pediatric_report_btn: '📄 Pediatrician report (PDF / HTML)',
      sec_profile: 'Baby profile',
      sec_appearance: 'Appearance & dark nursery',
      sec_language: 'Language / Idioma',
      sec_notifications: '🔔 Notifications & alerts',
      sec_sync: 'Partner sync (2 phones)',
      sec_backup: 'Data & backup',
      sec_privacy: 'Privacy & disclaimer',
      manage_babies_btn: '👶 Manage babies / Add sibling',
      undo_btn: 'Undo',
      nap_saved: 'Nap saved ({dur})',
      night_saved: 'Good morning ☀️ Night sleep saved',
      session_resumed: 'Session resumed ✓',
      naps_done: 'Naps done',
      day_sleep: 'Day sleep',
      predicted_total: 'Planned total',
      lang_auto: 'Auto',
      lang_es: 'Español',
      lang_en: 'English'
    }
  };

  function resolveLang(pref) {
    if (pref === 'en' || pref === 'es') return pref;
    var navLang = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language.toLowerCase() : 'es';
    return navLang.indexOf('en') === 0 ? 'en' : 'es';
  }

  function setLang(pref) {
    currentLang = resolveLang(pref);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('lang', currentLang);
    }
    return currentLang;
  }

  function getLang() {
    return currentLang;
  }

  function t(key, vars) {
    var table = DICT[currentLang] || DICT.es;
    var str = table[key] !== undefined ? table[key] : (DICT.es[key] !== undefined ? DICT.es[key] : key);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return str;
  }

  global.SiestaI18n = {
    resolveLang: resolveLang,
    setLang: setLang,
    getLang: getLang,
    t: t
  };
})(window);
