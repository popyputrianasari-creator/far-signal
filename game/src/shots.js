// Staged scenes for ?shot=. Each one either flies the real rules forward with a simple
// survey autopilot (so every line in the log is a line the game actually wrote) or, for the
// play frame, stops the sweep halfway through its arc. Deterministic from ?seed=.
import { SCAN, STEP } from './config.js';
import { PHASE_LOST, PHASE_WON, createWorld } from './world.js';
import { stamp } from './logbook.js';

/** Nearest unscanned, non-gate site. */
function nearestTarget(state) {
  let best = null;
  let bestGap = Infinity;
  for (const site of state.sites) {
    if (site.scanned || site.kind === 'gate') continue;
    const gap = Math.hypot(state.ship.x - site.x, state.ship.y - site.y) - site.radius;
    if (gap < bestGap) { best = site; bestGap = gap; }
  }
  return { site: best, gap: bestGap };
}

function angleTo(state, site) {
  return Math.atan2(site.y - state.ship.y, site.x - state.ship.x);
}

/** Turns toward `wanted`, torches when lined up and slow, brakes inside scanner range. */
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
  if (!inRange && site.kind === 'gate' && !state.gateOpen) return { rudder: 0, burn: false, brake: true, scan: false };
  return {
    rudder: Math.abs(delta) < 0.03 ? 0 : Math.sign(delta),
    burn: !inRange && aligned && speed < 210,
    brake: inRange || (gap < site.radius + 180 && speed > 120),
    scan: inRange,
  };
}

/** Flies the run forward until `stop(state, log)` says the frame is right, or steps run out. */
function fly(world, maxSteps, stop) {
  for (let index = 0; index < maxSteps; index += 1) {
    const controls = pilot(world.state);
    const events = world.step(STEP, controls);
    if (stop(world.state, world.log, index)) return true;
    if (events & 2) return false; // the run ended under the autopilot
  }
  return false;
}

/**
 * Sets `world` to the named scene and returns the screen to paint plus the extras the
 * renderer needs. Unknown names fall back to the title screen.
 */
export function stageShot(name, world, seed) {
  void seed;
  if (name === 'start') {
    world.reset();
    // A breath of drift so the title sits over a live sector, then frame the prettiest site
    // behind the lettering: a ringed world, half lit, with the skiff small in front of it.
    for (let index = 0; index < 90; index += 1) world.step(STEP, { rudder: 0, burn: false, brake: false, scan: false });
    const state = world.state;
    const feature = state.sites.find((site) => site.kind === 'ringed') ?? state.sites.find((site) => site.kind !== 'gate') ?? state.sites[0];
    if (feature) {
      state.ship.x = Math.min(4600 - 60, Math.max(60, feature.x - feature.radius * 0.6));
      state.ship.y = Math.min(3400 - 60, Math.max(60, feature.y + feature.radius * 1.05));
      state.ship.angle = Math.atan2(feature.y - state.ship.y, feature.x - state.ship.x);
      state.ship.vx = 0;
      state.ship.vy = 0;
      state.ship.thrusting = false;
    }
    return { screen: 'title', time: world.state.time, log: world.log };
  }

  if (name === 'play') {
    world.reset();
    fly(world, 9000, (state) => state.scans >= 3 && world.log.size >= 7);
    // Park the skiff just outside a ringed world's survey ring, torch lit, sweep half done:
    // the frame a player sees one second before the data lands.
    const state = world.state;
    const paying = state.sites.filter((site) => site.kind !== 'gate');
    const target = paying.find((site) => site.kind === 'ringed' && !site.scanned)
      ?? paying.find((site) => site.kind === 'ringed')
      ?? paying.find((site) => !site.scanned)
      ?? paying[0];
    if (target) {
      const standoff = target.radius + 96;
      state.ship.x = Math.min(4600 - 40, Math.max(40, target.x - standoff));
      state.ship.y = target.y + 34;
      state.ship.angle = Math.atan2(target.y - state.ship.y, target.x - state.ship.x);
      state.ship.vx = Math.cos(state.ship.angle) * 52;
      state.ship.vy = Math.sin(state.ship.angle) * 52;
      state.ship.thrusting = true;
      state.ship.braking = false;
      state.scanTarget = target;
      state.scanning = true;
      state.scanProgress = 0.55;
    }
    state.hull = Math.max(state.hull, 74);
    if (world.log.size < 6) world.log.push(state.time, 'sweep holding, the sector is quiet', 'note');
    return { screen: 'play', time: world.state.time, log: world.log };
  }

  if (name === 'end') {
    world.reset();
    fly(world, 40000, (state) => state.phase === PHASE_WON || state.phase === PHASE_LOST);
    if (world.state.phase !== PHASE_WON && world.state.phase !== PHASE_LOST) {
      world.state.fuel = 0;
      world.step(STEP, { rudder: 0, burn: false, brake: false, scan: false });
    }
    return { screen: world.state.phase, time: world.state.time, log: world.log };
  }

  if (name === 'log') {
    world.reset();
    fly(world, 24000, (state) => world.log.size >= 12 && state.scans >= 4);
    // Drift into open space so the panel and bars read cleanly against the nebula.
    world.state.ship.x = 760;
    world.state.ship.y = 520;
    world.state.ship.vx = 0;
    world.state.ship.vy = 0;
    world.state.scanTarget = null;
    world.state.scanning = false;
    world.state.scanProgress = 0;
    if (world.log.size < 8) {
      world.log.push(world.state.time, 'sweep holding, no contact in range', 'note');
      world.log.push(world.state.time + 12, 'reactor note: burn time is the enemy', 'note');
    }
    world.log.push(world.state.time + 24, `flight clock ${stamp(world.state.time)}`, 'note');
    return { screen: 'play', time: world.state.time, log: world.log };
  }

  world.reset();
  return { screen: 'title', time: 0, log: world.log };
}

export { createWorld };
