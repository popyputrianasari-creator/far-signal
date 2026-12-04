// Boot and the single loop. The world advances in fixed 1/60 s slices, the renderer paints what
// is there, and a run moves through four screens: title, play, paused, result.
//
// ?seed=N makes the sector repeatable. ?shot=start|play|end|log stages one frame, then keeps
// repainting that same frame on every animation frame — headless Chrome needs a live loop, not
// a one-shot paint, or the capture comes out blank.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './rng.js';
import { createWorld, PHASE_LOST, PHASE_WON } from './world.js';
import { KEY_FIRE, KEY_PAUSE, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function writeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Private windows keep the best score for this visit only.
  }
}

/** A staged frame: build the state once, then keep painting it on every frame. */
function runShot(name) {
  const scene = stageShot(name, world, seed);
  const extras = { seed, log: scene.log, time: scene.time };
  const paint = () => {
    renderer.draw(world.state, scene.screen, extras);
    window.__shotReady = true;
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = 'title';
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let clock = 0;          // wall time for menu animations only

  function announce(message) {
    status.textContent = message;
  }

  function launch() {
    world.reset();
    accumulator = 0;
    screen = 'play';
    announce('Launched. Hold E near a site to survey it.');
  }

  function finish() {
    screen = world.state.phase;
    if (world.state.salvage > best) {
      best = world.state.salvage;
      writeBest(best);
    }
    announce(`${world.state.phase === PHASE_WON ? 'Home' : 'Lost'}. Rank ${world.state.rank}. Salvage ${world.state.salvage}.`);
  }

  function handlePresses() {
    const presses = input.takePresses();
    if (presses & KEY_FIRE) {
      if (screen === 'title' || screen === PHASE_WON || screen === PHASE_LOST) launch();
      else if (screen === 'paused') screen = 'play';
    }
    if (presses & KEY_PAUSE) {
      if (screen === 'play') { screen = 'paused'; announce('Paused.'); }
      else if (screen === 'paused') { screen = 'play'; announce('Running.'); }
    }
    if (screen === PHASE_WON || screen === PHASE_LOST) {
      // R relaunches from the result screen.
      if (window.__relaunch) { launch(); window.__relaunch = false; }
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyR' && (screen === PHASE_WON || screen === PHASE_LOST)) {
      event.preventDefault();
      launch();
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const delta = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    clock += delta;
    handlePresses();

    if (screen === 'play') {
      accumulator += delta;
      while (accumulator >= STEP && screen === 'play') {
        const controls = { rudder: input.rudder(), burn: input.burn(), brake: input.brake(), scan: input.scan() };
        const events = world.step(STEP, controls);
        accumulator -= STEP;
        if (events & 2) { finish(); break; }
      }
    } else if (screen === 'title') {
      // Keep the sector alive behind the title so the starfield drifts.
      accumulator += delta;
      while (accumulator >= STEP) { world.step(STEP, { rudder: 0, burn: false, brake: false, scan: false }); accumulator -= STEP; }
      if (world.state.phase !== 'title' && world.state.phase !== 'play') world.state.phase = 'title';
    } else {
      accumulator = 0;
    }

    renderer.draw(world.state, screen, { seed, log: world.log, time: screen === 'title' ? clock : world.state.time });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') {
      screen = 'paused';
      announce('Paused.');
    }
  });

  announce('Far Signal. Press Enter to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
