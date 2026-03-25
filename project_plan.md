# Sa Ta Na Ma Kirtan Kriya PWA — Implementation Plan

## Overview

A single-purpose, installable PWA that guides the user through Kirtan Kriya (Sa Ta Na Ma) meditation. It runs a phase-aware countdown timer and plays a bell/chime at each phase transition. No backend, no accounts, no dependencies beyond what ships in the browser.

**Target platform:** iOS Safari (primary), desktop/Android (secondary)
**Hosting:** Static files — GitHub Pages, Netlify, or Cloudflare Pages

---

## Session Structure

Kirtan Kriya has 5 sequential phases. The time allocation scales proportionally with total session duration.

| Phase | Label        | Fraction of total |
|-------|-------------|-------------------|
| 1     | Out Loud    | 1/6               |
| 2     | Whisper     | 1/6               |
| 3     | Silent      | 2/6               |
| 4     | Whisper     | 1/6               |
| 5     | Out Loud    | 1/6               |

**Preset durations:** 6, 12, 24, 30 minutes. Also allow custom input (in minutes).

Example: a 30-minute session → 5 / 5 / 10 / 5 / 5 minutes.

---

## Tech Stack

- **No framework.** Vanilla HTML + CSS + JS. Single `index.html` with inline or co-located CSS/JS is fine. Keep it simple — this is a one-screen app.
- **Web Audio API** for generating bell/chime sounds (no audio files to load/cache).
- **Service Worker** for offline caching.
- **Web App Manifest** (`manifest.json`) for installability.
- **Screen Wake Lock API** for keeping the screen awake during sessions.

### Project Structure

```
/
├── index.html          # The entire app UI
├── style.css           # Styles
├── app.js              # Timer logic, audio, UI controller
├── sw.js               # Service worker for offline caching
├── manifest.json       # PWA manifest
├── icons/
│   ├── icon-192.png    # PWA icon
│   └── icon-512.png    # PWA icon
└── README.md
```

---

## Implementation Phases

### Phase 1: Core Timer Logic (`app.js`)

Build the timer engine as a standalone module/object before wiring up UI.

**Requirements:**
- Accept a total duration in seconds.
- Compute phase durations from the fractions table above (round to whole seconds; give any leftover seconds to the silent phase).
- Track state: `idle`, `running`, `paused`, `complete`.
- On each tick (1-second interval), update:
  - `currentPhase` (index 0–4)
  - `phaseTimeRemaining` (seconds left in current phase)
  - `totalTimeRemaining` (seconds left in entire session)
- Expose a callback/event when a phase transition occurs (used later for audio).
- Expose a callback/event on each tick (used for UI updates).
- Expose `start()`, `pause()`, `resume()`, `reset()` methods.
- Use `setInterval` at 1 second. Don't trust the interval for accuracy — on each tick, compare against a stored `startTime` / elapsed calculation using `Date.now()` so the timer stays accurate even if the JS thread is delayed.

### Phase 2: UI (`index.html`, `style.css`)

A single screen with a calm, minimal design.

**Layout (top to bottom):**
1. **Phase indicator** — the current phase label (e.g. "Whisper") displayed prominently. Use a calm, large font.
2. **Phase time remaining** — countdown for the current phase, displayed as `M:SS`.
3. **Total time remaining** — smaller, secondary display, also `M:SS`.
4. **Phase progress bar or step indicator** — a simple 5-segment indicator showing which phase you're in and progress through it. Keep it minimal.
5. **Controls:**
   - Before session: duration picker (preset buttons for 6/12/24/30 min, plus custom input).
   - During session: Pause / Resume button, Reset button.
   - After session: a "Done" or "Reset" button to return to the start screen.

**Design guidelines:**
- Dark, muted color palette (think: dark background, soft text). Avoid bright colors — this is a meditation app.
- Large, readable typography. The phase label and countdown should be visible at arm's length.
- Minimal UI chrome. No unnecessary borders, shadows, or decoration.
- Use system fonts (`-apple-system, BlinkMacSystemFont, sans-serif`) — no font loading.
- Mobile-first. Design for a phone screen held in portrait.
- Use CSS custom properties for colors so theming is easy later.
- Add `<meta name="viewport" content="width=device-width, initial-scale=1">` and `<meta name="apple-mobile-web-app-capable" content="yes">`.

### Phase 3: Audio (Web Audio API)

Generate a meditation bell sound using Web Audio API — no audio files.

**Bell sound design:**
- Use an `OscillatorNode` with a sine wave.
- Frequency: ~440 Hz (A4) or ~528 Hz for a bowl-like tone.
- Apply a `GainNode` envelope: quick attack (~10ms), long decay (~2–3 seconds), fading to silence.
- Optionally layer 2–3 oscillators at harmonic intervals (e.g., fundamental + octave + fifth) for a richer bell tone.
- Play the bell sound once at each phase transition and once at session end.

**iOS audio unlock pattern (critical):**
- Create the `AudioContext` on first user tap (the "Start" button).
- On iOS Safari, audio will not play unless the `AudioContext` is created or resumed inside a user gesture event handler.
- Pattern: in the `start()` button click handler, call `audioCtx.resume()` before starting the timer. This unlocks audio for the rest of the session.
- Test this on an actual iOS device — it's the most common failure point.

**End-of-session sound:**
- Play the bell 3 times in quick succession (e.g., at 0s, 1.5s, and 3s) to distinguish it from a phase transition.

### Phase 4: PWA Setup

**`manifest.json`:**
```json
{
  "name": "Sa Ta Na Ma Timer",
  "short_name": "SaTaNaMa",
  "description": "Kirtan Kriya meditation timer",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#1a1a2e",
  "theme_color": "#1a1a2e",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

Link it in `index.html`:
```html
<link rel="manifest" href="/manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="apple-touch-icon" href="/icons/icon-192.png">
```

**`sw.js` (Service Worker):**
- On `install`, cache all app files (`index.html`, `style.css`, `app.js`, `manifest.json`, icons).
- On `fetch`, serve from cache first, fall back to network (cache-first strategy).
- On `activate`, delete old caches if the cache version has changed.
- Use a versioned cache name (e.g., `satanama-v1`) so you can bust the cache on updates.

Register the service worker in `app.js` or a `<script>` in `index.html`:
```js
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}
```

**Icons:**
- Generate simple PNG icons at 192×192 and 512×512. A minimal design — e.g., a circle with "Sa" text or a simple lotus/om symbol in the app's color scheme. Can use an SVG rendered to canvas and exported, or just create simple icons with a tool.

### Phase 5: Screen Wake Lock

**Implementation:**
```js
let wakeLock = null;

async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock.request('screen');
  } catch (err) {
    // Wake lock not supported or failed — not critical
    console.log('Wake lock not available:', err);
  }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release();
    wakeLock = null;
  }
}
```

- Request wake lock when the timer starts.
- Release it when the timer completes or resets.
- Re-acquire it on `visibilitychange` if the document becomes visible again while the timer is running (wake lock is automatically released when the tab is hidden).

**iOS fallback:** If Wake Lock API isn't supported (older iOS versions), use the hidden video trick — play a tiny looping silent video to prevent sleep. Only add this if needed.

### Phase 6: Polish & Edge Cases

- **Pause/resume:** Ensure the timer recalculates elapsed time correctly after resume (use wall-clock comparison, not accumulated intervals).
- **Tab hidden / app backgrounded:** The timer should catch up correctly when the tab becomes visible again. On each tick, compute where we should be based on elapsed wall-clock time, not just decrementing a counter.
- **Phase display transitions:** Add a subtle CSS transition/animation when the phase changes (e.g., a gentle fade on the phase label).
- **Accessibility:** Ensure controls are keyboard-navigable, add `aria-live="polite"` to the timer display so screen readers announce updates, and label all buttons properly.
- **Responsive:** Test on small screens (iPhone SE) through tablets.

---

## iOS-Specific Testing Checklist

Before considering it done, test these on a real iPhone:

- [ ] Audio plays on first session start (audio unlock works)
- [ ] Bell sounds at every phase transition
- [ ] Timer stays accurate after locking and unlocking the phone
- [ ] Screen doesn't sleep during a session
- [ ] App is installable via "Add to Home Screen"
- [ ] App launches in standalone mode (no Safari chrome) after install
- [ ] App works fully offline after first load
- [ ] Timer catches up correctly if the app was backgrounded briefly

---

## Out of Scope (for now)

These are intentionally excluded from the MVP. They can be added later if wanted:

- Session history / streak tracking
- Background audio / ambient sounds
- Customizable bell sounds
- Haptic feedback on phase transitions
- Multiple meditation types
- User accounts or cloud sync