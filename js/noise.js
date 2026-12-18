(function (global) {
  'use strict';

  var ctx = null;
  var sourceNode = null;
  var filterNode = null;
  var gainNode = null;
  var lfoNode = null;
  var lfoGain = null;
  var stopTimeout = null;
  var autoTimerId = null;
  var onAutoStopCb = null;

  var state = {
    playing: false,
    type: 'pink', // 'pink' | 'brown' | 'shush'
    volume: 0.45,
    timerMinutes: 0,
    timerEndMs: null
  };

  function getAudioCtxClass() {
    return global.AudioContext || global.webkitAudioContext || null;
  }

  function isSupported() {
    return Boolean(getAudioCtxClass());
  }

  function createNoiseBuffer(audioCtx, mode) {
    var bufferSize = audioCtx.sampleRate * 3;
    var buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    var out = buffer.getChannelData(0);

    if (mode === 'brown') {
      var lastOut = 0.0;
      for (var i = 0; i < bufferSize; i++) {
        var white = Math.random() * 2 - 1;
        out[i] = (lastOut + (0.02 * white)) / 1.02;
        lastOut = out[i];
        out[i] *= 3.2;
      }
    } else {
      // Paul Kellet pink noise filter
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (var j = 0; j < bufferSize; j++) {
        var w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        out[j] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    }
    return buffer;
  }

  function teardownNodes() {
    if (sourceNode) {
      try { sourceNode.stop(); } catch (e) {}
      try { sourceNode.disconnect(); } catch (e) {}
      sourceNode = null;
    }
    if (lfoNode) {
      try { lfoNode.stop(); } catch (e) {}
      try { lfoNode.disconnect(); } catch (e) {}
      lfoNode = null;
    }
    if (lfoGain) {
      try { lfoGain.disconnect(); } catch (e) {}
      lfoGain = null;
    }
    if (filterNode) {
      try { filterNode.disconnect(); } catch (e) {}
      filterNode = null;
    }
    if (gainNode) {
      try { gainNode.disconnect(); } catch (e) {}
      gainNode = null;
    }
  }

  function buildGraph() {
    var AudioCtx = getAudioCtxClass();
    if (!AudioCtx) return false;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }

    if (stopTimeout) {
      clearTimeout(stopTimeout);
      stopTimeout = null;
    }
    teardownNodes();

    sourceNode = ctx.createBufferSource();
    sourceNode.buffer = createNoiseBuffer(ctx, state.type);
    sourceNode.loop = true;

    filterNode = ctx.createBiquadFilter();
    if (state.type === 'shush') {
      filterNode.type = 'bandpass';
      filterNode.frequency.value = 1050;
      filterNode.Q.value = 0.85;
    } else if (state.type === 'brown') {
      filterNode.type = 'lowpass';
      filterNode.frequency.value = 520;
    } else {
      filterNode.type = 'lowpass';
      filterNode.frequency.value = 2600;
    }

    gainNode = ctx.createGain();
    var targetVol = Math.max(0.02, Math.min(1, state.volume)) * 0.45;
    gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 0.6);

    sourceNode.connect(filterNode);
    filterNode.connect(gainNode);
    gainNode.connect(ctx.destination);

    // Subtle rhythmic breathing modulation for shush mode
    if (state.type === 'shush') {
      lfoNode = ctx.createOscillator();
      lfoNode.type = 'sine';
      lfoNode.frequency.value = 0.28; // gentle ~3.5s cadence
      lfoGain = ctx.createGain();
      lfoGain.gain.value = targetVol * 0.28;
      lfoNode.connect(lfoGain);
      lfoGain.connect(gainNode.gain);
      lfoNode.start();
    }

    sourceNode.start();
    return true;
  }

  function scheduleAutoTimer() {
    if (autoTimerId) {
      clearTimeout(autoTimerId);
      autoTimerId = null;
    }
    if (!state.playing || !state.timerMinutes || state.timerMinutes <= 0) {
      state.timerEndMs = null;
      return;
    }
    var ms = state.timerMinutes * 60000;
    state.timerEndMs = Date.now() + ms;
    autoTimerId = setTimeout(function () {
      autoTimerId = null;
      stop(3.0);
      if (typeof onAutoStopCb === 'function') {
        try { onAutoStopCb(); } catch (e) {}
      }
    }, ms);
  }

  function start(type, volume, timerMin, onAutoStop) {
    if (type === 'pink' || type === 'brown' || type === 'shush') {
      state.type = type;
    }
    if (typeof volume === 'number' && isFinite(volume)) {
      state.volume = Math.max(0.05, Math.min(1, volume));
    }
    if (typeof timerMin === 'number' && isFinite(timerMin)) {
      state.timerMinutes = Math.max(0, Math.round(timerMin));
    }
    if (typeof onAutoStop === 'function') {
      onAutoStopCb = onAutoStop;
    }
    state.playing = true;
    try {
      buildGraph();
    } catch (e) {}
    scheduleAutoTimer();
    return getState();
  }

  function stop(fadeSec) {
    state.playing = false;
    state.timerEndMs = null;
    if (autoTimerId) {
      clearTimeout(autoTimerId);
      autoTimerId = null;
    }
    var ramp = typeof fadeSec === 'number' && fadeSec > 0 ? fadeSec : 0.55;
    if (ctx && gainNode) {
      try {
        gainNode.gain.cancelScheduledValues(ctx.currentTime);
        gainNode.gain.setValueAtTime(gainNode.gain.value, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + ramp);
      } catch (e) {}
      stopTimeout = setTimeout(function () {
        teardownNodes();
      }, Math.round((ramp + 0.1) * 1000));
    } else {
      teardownNodes();
    }
    return getState();
  }

  function toggle(type, volume, timerMin, onAutoStop) {
    if (state.playing) return stop();
    return start(type, volume, timerMin, onAutoStop);
  }

  function setTimer(minutes, onAutoStop) {
    var m = Math.max(0, Math.round(Number(minutes) || 0));
    state.timerMinutes = m;
    if (typeof onAutoStop === 'function') {
      onAutoStopCb = onAutoStop;
    }
    if (state.playing) {
      scheduleAutoTimer();
    } else {
      state.timerEndMs = null;
    }
    return getState();
  }

  function setType(type) {
    if (type !== 'pink' && type !== 'brown' && type !== 'shush') return getState();
    state.type = type;
    if (state.playing) {
      try { buildGraph(); } catch (e) {}
    }
    return getState();
  }

  function setVolume(vol) {
    if (typeof vol !== 'number' || !isFinite(vol)) return getState();
    state.volume = Math.max(0.05, Math.min(1, vol));
    if (state.playing && ctx && gainNode) {
      var targetVol = state.volume * 0.45;
      try {
        gainNode.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.08);
        if (lfoGain) lfoGain.gain.setTargetAtTime(targetVol * 0.28, ctx.currentTime, 0.08);
      } catch (e) {}
    }
    return getState();
  }

  function getState() {
    var remainingMin = null;
    if (state.playing && state.timerEndMs) {
      remainingMin = Math.max(0, Math.ceil((state.timerEndMs - Date.now()) / 60000));
    }
    return {
      playing: state.playing,
      type: state.type,
      volume: state.volume,
      timerMinutes: state.timerMinutes,
      timerEndMs: state.timerEndMs,
      remainingMin: remainingMin
    };
  }

  global.SiestaNoise = {
    isSupported: isSupported,
    start: start,
    stop: stop,
    toggle: toggle,
    setType: setType,
    setVolume: setVolume,
    setTimer: setTimer,
    getState: getState
  };
})(window);
