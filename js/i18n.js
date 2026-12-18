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
      lang_en: 'English',
      help_btn_label: 'Ayuda y guía rápida',
      open_guide_btn: '❓ ¿Cómo funciona Siesta? Ver guía rápida',
      settings_guide_btn: '📖 Abrir guía rápida / asistente',
      guide_header: 'Guía rápida de Siesta',
      guide_skip: 'Saltar',
      guide_prev: 'Anterior',
      guide_next: 'Siguiente',
      guide_done: '¡Entendido, empezar!',
      guide_s1_title: 'Anillo y SweetSpot',
      guide_s1_sub: 'Calcula la ventana óptima para que se duerma sin sobrecansancio.',
      guide_s1_b1: '⏱️ El anillo muestra cuánto tiempo lleva despierto y en qué fase está.',
      guide_s1_b2: '✨ La franja SweetSpot (±15 min) marca el momento ideal para iniciar la siesta.',
      guide_s1_b3: '💡 Toca «¿Por qué?» para ver qué peso tuvo su edad, deuda de sueño o siesta previa.',
      guide_s2_title: 'Registro en 1 toque y sin estrés',
      guide_s2_sub: 'Pensada para usar con una mano o medio dormido.',
      guide_s2_b1: '💤 Pulsa «Iniciar siesta» o «Acostar noche» para arrancar el cronómetro al instante.',
      guide_s2_b2: '⏱️ Si se te pasó, abre «⏱ Olvidé» (o toca una hora vacía de la escala) para añadirlo luego.',
      guide_s2_b3: '↩️ Si detienes una sesión por error, tienes 6 segundos de «Deshacer» para reanudarla.',
      guide_s3_title: 'Aprende de tu bebé',
      guide_s3_sub: 'Cuanto más registras, más precisas son sus ventanas reales.',
      guide_s3_b1: '😌 Al terminar una siesta, marca si fue Tranquila, Corta o Inquieta para afinar el motor.',
      guide_s3_b2: '🏷️ Usa «Día atípico» si está malito o de viaje para no contaminar el aprendizaje.',
      guide_s3_b3: '🔊 Incluye «🔮 Simular», «Ruido blanco» con temporizador y modo oscuro «🕯️ Cuna OLED».',
      guide_s4_title: 'En pareja y sin olvidar nada',
      guide_s4_sub: 'Todo sincronizado y listo para cualquier móvil.',
      guide_s4_b1: '👨‍👩‍👦 Conecta el mismo código de familia en Ajustes para compartir contador e historial.',
      guide_s4_b2: '🔔 Activa recordatorios SweetSpot y notificaciones Push (con widget y barra en Android).',
      guide_s4_b3: '📄 En «Resumen» puedes generar el Informe para pediatra en PDF o HTML.'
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
      lang_en: 'English',
      help_btn_label: 'Help & quick guide',
      open_guide_btn: '❓ How does Siesta work? Quick guide',
      settings_guide_btn: '📖 Open quick guide / assistant',
      guide_header: 'Siesta Quick Guide',
      guide_skip: 'Skip',
      guide_prev: 'Back',
      guide_next: 'Next',
      guide_done: 'Got it, let’s go!',
      guide_s1_title: 'Wake ring & SweetSpot',
      guide_s1_sub: 'Finds the ideal sleep window before overtiredness sets in.',
      guide_s1_b1: '⏱️ The ring tracks how long your baby has been awake and their current sleep pressure.',
      guide_s1_b2: '✨ The SweetSpot band (±15 min) highlights the best moment to put them down.',
      guide_s1_b3: '💡 Tap «Why?» to inspect how age, sleep debt, and the last nap shaped the prediction.',
      guide_s2_title: '1-tap logging, zero stress',
      guide_s2_sub: 'Designed for one-handed, half-asleep nights.',
      guide_s2_b1: '💤 Tap «Start nap» or «Bedtime» to launch the live sleep timer in one tap.',
      guide_s2_b2: '⏱️ Missed the timer? Use «⏱ Forgot» or tap any empty hour slot on the day scale.',
      guide_s2_b3: '↩️ Stopped a nap by mistake? Tap «Undo» within 6 seconds to resume it seamlessly.',
      guide_s3_title: 'Adapts to your baby',
      guide_s3_sub: 'Learns real wake windows as days go by.',
      guide_s3_b1: '😌 Rate finished naps (Calm, Short, Restless) so predictions favor rested outcomes.',
      guide_s3_b2: '🏷️ Mark «Special day» (sick, travel, daycare) to exclude unusual days from learning.',
      guide_s3_b3: '🔊 Includes «🔮 Simulate», built-in «White noise» timer, and ultra-dark «🕯️ OLED» mode.',
      guide_s4_title: 'Synced for caregivers',
      guide_s4_sub: 'Stay on the same page across both parents’ phones.',
      guide_s4_b1: '👨‍👩‍👦 Share your Family Code in Settings to sync live timers and full history in real time.',
      guide_s4_b2: '🔔 Enable SweetSpot alerts & Push notifications (plus Android ongoing timer & widget).',
      guide_s4_b3: '📄 Generate a clean Pediatrician Report (PDF / HTML) anytime from «Summary».'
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
