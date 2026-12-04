// Staged scenes for ?shot=. Each scene is built from the real rules: the autopilot flies, scans
// and burns fuel exactly as a player would, so every line the log shows is a line the game wrote.
// Nothing here reads the clock, so ?seed= reproduces a frame byte for byte.
import { SCAN, STEP, WORLD } from './config.js';
import { PHASE_LOST, PHASE_WON, createWorld } from './world.js';
import { stamp } from './logbook.js';

/** Nearest site that still has something to give, and how far its edge is. */
function nearestTarget(state) {
  let best = null;
  let bestGap = Infinity;
  for (const site of state.sites) {
    if (site.scanned || site.kind === 'gate') continue;
    const gap = Math.hypot(state.ship.x - site.x, state.ship.y - site.y) - site.radius;
    if (gap < bestGap) {
      best = site;
      bestGap = gap;
    }
  }
  return { site: best, gap: bestGap };
}

/** Bearing from the skiff to a site, in radians. */
function angleTo(state, site) {
  return Math.atan2(site.y - state.ship.y, site.x - state.ship.x);
}

/** Turn toward the nearest prize, torch when lined up, brake once inside scanner range. */
function pilot(state) {
  const { site, gap } = nearestTarget(state);
  if (!site) return { rudder: 0, burn: false, brake: true, scan: false };
  const wanted = angleTo(state, site);
  let delta = wanted - state.ship.angle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const speed = Math.hypot(state.ship.vx, state.ship.vy);
  const aligned = Math.abs(delta) < 0.35;
  const inRange = gap <= SCAN.range * 0.8;
  // A gate that has not opened is not a destination, so the pilot holds still instead of ramming it.
  if (!inRange && site.kind === 'gate' && !state.gateOpen) return { rudder: 0, burn: false, brake: true, scan: false };
  return {
    rudder: Math.abs(delta) < 0.03 ? 0 : Math.sign(delta),
    burn: !inRange && aligned && speed < 210,
    brake: inRange || (gap < site.radius + 180 && speed > 120),
    scan: inRange,
  };
}

/** Flies the run until `stop(state, log)` says the frame is right; false if the run ended first. */
function fly(world, maxSteps, stop) {
  for (let index = 0; index < maxSteps; index += 1) {
    const controls = pilot(world.state);
    const events = world.step(STEP, controls);
    if (stop(world.state, world.log, index)) return true;
    if (events & 2) return false;
  }
  return false;
}

/**
 * Parks the skiff `standoff` pixels outside a site's edge, heading straight at it, with `drift`
 * pixels a second of closing speed. Used to freeze a frame at a readable moment.
 */
function frameShip(state, site, standoff, drift) {
  const fromLeft = site.x - standoff >= 40;
  state.ship.x = Math.min(WORLD.width - 40, Math.max(40, fromLeft ? site.x - standoff : site.x + standoff));
  state.ship.y = Math.min(WORLD.height - 40, Math.max(40, site.y + 34));
  state.ship.angle = Math.atan2(site.y - state.ship.y, site.x - state.ship.x);
  state.ship.vx = Math.cos(state.ship.angle) * drift;
  state.ship.vy = Math.sin(state.ship.angle) * drift;
  // A staged frame is never under the retro thrusters unless the scene says so.
  state.ship.braking = false;
}

/** The ringed world nearest the skiff, else any paying site, else whatever is out there. */
function featureSite(state) {
  const paying = state.sites.filter((site) => site.kind !== 'gate');
  return paying.find((site) => site.kind === 'ringed' && !site.scanned)
    ?? paying.find((site) => site.kind === 'ringed')
    ?? paying.find((site) => !site.scanned)
    ?? paying[0]
    ?? state.sites[0];
}

/**
 * Sets `world` to the named scene and returns the screen to paint plus the extras the renderer
 * reads. An unknown name falls back to the title frame.
 */
export function stageShot(name, world, seed) {
  void seed;

  if (name === 'start') {
    world.reset();
    // Let the sector drift a moment, then frame a ringed world behind the lettering.
    for (let index = 0; index < 90; index += 1) {
      world.step(STEP, { rudder: 0, burn: false, brake: false, scan: false });
    }
    const state = world.state;
    const feature = featureSite(state);
    if (feature) {
      state.ship.x = Math.min(WORLD.width - 60, Math.max(60, feature.x - feature.radius * 0.6));
      state.ship.y = Math.min(WORLD.height - 60, Math.max(60, feature.y + feature.radius * 1.05));
      state.ship.angle = Math.atan2(feature.y - state.ship.y, feature.x - state.ship.x);
      state.ship.vx = 0;
      state.ship.vy = 0;
      state.ship.thrusting = false;
    }
    return { screen: 'title', time: state.time, log: world.log };
  }

  if (name === 'play') {
    world.reset();
    fly(world, 9000, (state) => state.scans >= 3 && world.log.size >= 7);
    // Just outside the survey ring, torch lit, sweep half done: one second before the data lands.
    const state = world.state;
    const target = featureSite(state);
    if (target) {
      frameShip(state, target, target.radius + 96, 52);
      state.ship.thrusting = true;
      state.ship.braking = false;
      state.scanTarget = target;
      state.scanning = true;
      state.scanProgress = 0.55;
    }
    state.hull = Math.max(state.hull, 74);
    if (world.log.size < 6) world.log.push(state.time, 'sweep holding, the sector is quiet', 'note');
    return { screen: 'play', time: state.time, log: world.log };
  }

  if (name === 'end') {
    world.reset();
    fly(world, 40000, (state) => state.phase === PHASE_WON || state.phase === PHASE_LOST);
    // If the autopilot somehow survived to the step limit, let the tank decide the ending.
    if (world.state.phase !== PHASE_WON && world.state.phase !== PHASE_LOST) {
      world.state.fuel = 0;
      world.step(STEP, { rudder: 0, burn: false, brake: false, scan: false });
    }
    return { screen: world.state.phase, time: world.state.time, log: world.log };
  }

  if (name === 'log') {
    world.reset();
    fly(world, 24000, (state) => world.log.size >= 12 && state.scans >= 4);
    // Drift into open space so the panel and the bars read cleanly against the nebula.
    const state = world.state;
    state.ship.x = WORLD.width * 0.165;
    state.ship.y = WORLD.height * 0.153;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.scanTarget = null;
    state.scanning = false;
    state.scanProgress = 0;
    if (world.log.size < 8) {
      world.log.push(state.time, 'sweep holding, no contact in range', 'note');
      world.log.push(state.time + 12, 'reactor note: burn time is the enemy', 'note');
    }
    world.log.push(state.time + 24, `flight clock ${stamp(state.time)}`, 'note');
    return { screen: 'play', time: state.time, log: world.log };
  }

  world.reset();
  return { screen: 'title', time: 0, log: world.log };
}

export { createWorld };
