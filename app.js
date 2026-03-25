// Sa Ta Na Ma — Kirtan Kriya Timer
// ============================================================

// --- Timer Engine ---

const PHASES = [
  { label: 'Out Loud', fraction: 1 / 6 },
  { label: 'Whisper',  fraction: 1 / 6 },
  { label: 'Silent',   fraction: 2 / 6 },
  { label: 'Whisper',  fraction: 1 / 6 },
  { label: 'Out Loud', fraction: 1 / 6 },
];

function computePhaseDurations(totalSeconds) {
  const durations = PHASES.map(p => Math.floor(p.fraction * totalSeconds));
  // Give leftover seconds to the silent phase (index 2)
  const assigned = durations.reduce((a, b) => a + b, 0);
  durations[2] += totalSeconds - assigned;
  return durations;
}

function createTimer() {
  let state = 'idle'; // idle | running | paused | complete
  let totalDuration = 0;
  let phaseDurations = [];
  let phaseStartTimes = []; // cumulative start offsets in seconds
  let startWallTime = 0;
  let pausedElapsed = 0;
  let intervalId = null;

  let onTick = null;
  let onPhaseChange = null;
  let onComplete = null;

  let lastPhaseIndex = -1;

  function elapsed() {
    if (state === 'running') {
      return pausedElapsed + (Date.now() - startWallTime) / 1000;
    }
    return pausedElapsed;
  }

  function currentSnapshot() {
    const el = Math.min(elapsed(), totalDuration);
    let currentPhase = 0;
    let phaseElapsed = el;

    for (let i = 0; i < phaseDurations.length; i++) {
      if (phaseElapsed < phaseDurations[i]) {
        currentPhase = i;
        break;
      }
      phaseElapsed -= phaseDurations[i];
      if (i === phaseDurations.length - 1) {
        currentPhase = i;
        phaseElapsed = phaseDurations[i];
      }
    }

    const phaseTimeRemaining = Math.max(0, Math.ceil(phaseDurations[currentPhase] - phaseElapsed));
    const totalTimeRemaining = Math.max(0, Math.ceil(totalDuration - el));

    return { currentPhase, phaseTimeRemaining, totalTimeRemaining, phaseLabel: PHASES[currentPhase].label };
  }

  function tick() {
    const snap = currentSnapshot();

    if (snap.currentPhase !== lastPhaseIndex) {
      // Don't fire phase change for the initial phase (0) at start
      if (lastPhaseIndex !== -1 && onPhaseChange) {
        onPhaseChange(snap);
      }
      lastPhaseIndex = snap.currentPhase;
    }

    if (onTick) onTick(snap);

    if (snap.totalTimeRemaining <= 0) {
      complete();
    }
  }

  function complete() {
    clearInterval(intervalId);
    intervalId = null;
    state = 'complete';
    if (onComplete) onComplete();
  }

  return {
    get state() { return state; },

    configure(totalSeconds) {
      totalDuration = totalSeconds;
      phaseDurations = computePhaseDurations(totalSeconds);
    },

    start() {
      if (state !== 'idle') return;
      state = 'running';
      pausedElapsed = 0;
      lastPhaseIndex = -1;
      startWallTime = Date.now();
      tick(); // immediate first tick
      intervalId = setInterval(tick, 250); // tick 4x/sec for responsiveness
    },

    pause() {
      if (state !== 'running') return;
      pausedElapsed = elapsed();
      clearInterval(intervalId);
      intervalId = null;
      state = 'paused';
      startWallTime = 0;
    },

    resume() {
      if (state !== 'paused') return;
      state = 'running';
      startWallTime = Date.now();
      intervalId = setInterval(tick, 250);
      tick();
    },

    reset() {
      clearInterval(intervalId);
      intervalId = null;
      state = 'idle';
      pausedElapsed = 0;
      startWallTime = 0;
      lastPhaseIndex = -1;
    },

    onTick(fn) { onTick = fn; },
    onPhaseChange(fn) { onPhaseChange = fn; },
    onComplete(fn) { onComplete = fn; },

    get phaseDurations() { return phaseDurations; },
    get totalDuration() { return totalDuration; },
  };
}

// --- Audio Engine ---

// Pre-load the bell sound and unlock audio on first user gesture
let bellAudio = null;

function unlockAudio() {
  if (!bellAudio) {
    bellAudio = new Audio('freesound_community-bell-meditation-75335.mp3');
    bellAudio.preload = 'auto';
    bellAudio.load();
  }
  // Play and immediately pause to unlock audio on iOS/Android
  bellAudio.play().then(() => {
    // Audio is unlocked
  }).catch(() => {});
}

function playBell() {
  if (!bellAudio) return;
  bellAudio.currentTime = 0;
  bellAudio.play().catch(() => {});
}

function stopBell() {
  if (!bellAudio) return;
  bellAudio.pause();
  bellAudio.currentTime = 0;
}

function playTransitionBell() {
  playBell();
}

let completionTimeouts = [];

function playCompletionBells() {
  playBell();
  completionTimeouts.push(setTimeout(() => playBell(), 1500));
  completionTimeouts.push(setTimeout(() => playBell(), 3000));
}

function stopAllAudio() {
  stopBell();
  completionTimeouts.forEach(clearTimeout);
  completionTimeouts = [];
}

// --- Wake Lock ---

let wakeLock = null;

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch (err) {
    console.log('Wake lock not available:', err);
  }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release();
    wakeLock = null;
  }
}

// --- UI Controller ---

const timer = createTimer();

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function $(sel) { return document.querySelector(sel); }

function showView(view) {
  document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
  $(`.view--${view}`).classList.add('active');
}

function updateTimerDisplay(snap) {
  $('.phase-label').textContent = snap.phaseLabel;
  $('.phase-time').textContent = formatTime(snap.phaseTimeRemaining);
  $('.total-time').textContent = formatTime(snap.totalTimeRemaining);

  // Update phase segments
  const segments = document.querySelectorAll('.phase-segment');
  const durations = timer.phaseDurations;
  segments.forEach((seg, i) => {
    seg.classList.toggle('past', i < snap.currentPhase);
    seg.classList.toggle('current', i === snap.currentPhase);
    seg.classList.toggle('future', i > snap.currentPhase);

    // Progress fill for current phase
    let progress = 0;
    if (i < snap.currentPhase) {
      progress = 100;
    } else if (i === snap.currentPhase) {
      const phaseTotal = durations[i];
      const phaseElapsed = phaseTotal - snap.phaseTimeRemaining;
      progress = phaseTotal > 0 ? (phaseElapsed / phaseTotal) * 100 : 0;
    }
    seg.querySelector('.phase-segment__fill').style.width = `${progress}%`;
  });
}

function initUI() {
  // Duration picker
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const minutes = parseInt(btn.dataset.minutes, 10);
      startSession(minutes * 60);
    });
  });

  $('.custom-start-btn').addEventListener('click', () => {
    const val = parseInt($('.custom-input').value, 10);
    if (val > 0 && val <= 120) {
      startSession(val * 60);
    }
  });

  // Allow Enter key on custom input
  $('.custom-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      $('.custom-start-btn').click();
    }
  });

  // Session controls
  $('.btn-pause').addEventListener('click', () => {
    if (timer.state === 'running') {
      timer.pause();
      stopAllAudio();
      $('.btn-pause').textContent = 'Resume';
    } else if (timer.state === 'paused') {
      timer.resume();
      requestWakeLock();
      $('.btn-pause').textContent = 'Pause';
    }
  });

  $('.btn-reset').addEventListener('click', resetSession);
  $('.btn-done').addEventListener('click', resetSession);

  // Timer callbacks
  timer.onTick(updateTimerDisplay);

  timer.onPhaseChange((snap) => {
    playTransitionBell();
    // Trigger fade animation
    const label = $('.phase-label');
    label.classList.remove('fade-in');
    void label.offsetWidth; // reflow
    label.classList.add('fade-in');
  });

  timer.onComplete(() => {
    playCompletionBells();
    releaseWakeLock();
    showView('complete');
  });

  // Re-acquire wake lock when tab becomes visible
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && timer.state === 'running') {
      requestWakeLock();
    }
  });
}

function startSession(totalSeconds) {
  unlockAudio(); // Unlock + play bell on user gesture
  timer.configure(totalSeconds);
  timer.start();
  requestWakeLock();
  showView('session');
  $('.btn-pause').textContent = 'Pause';
}

function resetSession() {
  timer.reset();
  stopAllAudio();
  releaseWakeLock();
  showView('setup');
}

// --- Init ---

document.addEventListener('DOMContentLoaded', initUI);

// Service Worker Registration
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
