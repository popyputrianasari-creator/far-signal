// The sector and its rules. A run is one skiff, one dead sector, a fuel clock and a quota of
// sites to survey before the gate will open. Everything is seeded, so a run replays exactly.
import { FUEL, HULL, SALVAGE, SCAN, SECTOR, SHIP, WORLD } from './config.js';
import { createLog, stamp } from './logbook.js';
import { dist } from './rng.js';

export const EVENT_NONE = 0;
export const EVENT_LOG = 1;      // something new was written to the ship's log
export const EVENT_OVER = 2;     // the run ended, won or lost
export const EVENT_HIT = 4;      // the hull took a strike

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_WON = 'won';
export const PHASE_LOST = 'lost';

/** Site archetypes: what they are, what they pay, and how big they are on the map. */
const KINDS = {
  derelict: { radius: 54, label: 'DERELICT HULK', salvage: SALVAGE.derelict, line: 'salvage cut free' },
  ringed: { radius: 96, label: 'RINGED WORLD', salvage: SALVAGE.ringed, line: 'survey data logged' },
  ice: { radius: 62, label: 'ICE MOON', salvage: SALVAGE.ice, line: 'fuel siphoned' },
  anomaly: { radius: 74, label: 'ANOMALY RIFT', salvage: SALVAGE.anomaly, line: 'fragment recorded' },
  gate: { radius: 112, label: 'THE GATE', salvage: SALVAGE.gate, line: 'gate transit' },
};

/** How the roster is built: one gate, then a spread of paying sites. */
const ROSTER = ['derelict', 'ringed', 'ice', 'anomaly'];

const LORE = [
  'carrier wave repeats a name we do not know',
  'hull plating stamped with a yard that closed',
  'a survey beacon still counting to nowhere',
  'gravity shear, then a voice on the old band',
  'the rift answers in our own voice, delayed',
  'ice core holds a season that never came',
];

function makeSite(random, kind, x, y, index) {
  const spec = KINDS[kind];
  const spin = random() * Math.PI * 2;
  return {
    id: index,
    kind,
    x,
    y,
    radius: spec.radius,
    label: spec.label,
    scanned: false,
    locked: kind === 'gate',
    spin,
    seed: random(),
    ringTilt: random.between(0.24, 0.42),
    hitCooldown: 0,
    scanProgress: 0,
    salvage: 0,
  };
}

/** Finds a free spot at least SECTOR.minGap from every placed site, or gives up and returns null. */
function findSpot(random, placed, margin) {
  for (let attempt = 0; attempt < 220; attempt += 1) {
    const x = random.between(margin, WORLD.width - margin);
    const y = random.between(margin, WORLD.height - margin);
    let clear = true;
    for (const site of placed) {
      if (dist(x, y, site.x, site.y) < SECTOR.minGap) { clear = false; break; }
    }
    if (clear) return { x, y };
  }
  return null;
}

export function createWorld(random) {
  const log = createLog(48);
  const state = {
    phase: PHASE_TITLE,
    time: 0,
    ship: { x: 0, y: 0, angle: -Math.PI / 2, vx: 0, vy: 0, thrusting: false, braking: false },
    sites: [],
    fuel: FUEL.max,
    hull: HULL.max,
    salvage: 0,
    scans: 0,
    quota: SECTOR.quota,
    gateOpen: false,
    scanTarget: null,     // site currently inside scanner range
    scanning: false,
    scanProgress: 0,
    rank: 'C',
    cause: '',
  };

  function build() {
    state.sites.length = 0;
    const placed = [];
    const total = random.int(SECTOR.sites[0], SECTOR.sites[1]);
    // The gate sits in a far quarter so a run always means travel.
    let gate = null;
    for (let attempt = 0; attempt < 80 && gate === null; attempt += 1) {
      const x = random.between(WORLD.width * 0.54, WORLD.width - 320);
      const y = random.between(300, WORLD.height - 300);
      if (placed.every((site) => dist(x, y, site.x, site.y) > SECTOR.minGap * 0.8)) gate = { x, y };
    }
    const gateSite = makeSite(random, 'gate', gate?.x ?? WORLD.width - 420, gate?.y ?? 420, 0);
    placed.push(gateSite);
    state.sites.push(gateSite);

    for (let index = 0; index < total - 1; index += 1) {
      const spot = findSpot(random, placed, 300);
      if (spot === null) break;
      const kind = ROSTER[index % ROSTER.length];
      const site = makeSite(random, kind, spot.x, spot.y, index + 1);
      placed.push(site);
      state.sites.push(site);
    }
    state.sites.sort((a, b) => a.id - b.id);
  }

  function reset() {
    state.phase = PHASE_PLAY;
    state.time = 0;
    state.ship = { x: WORLD.width * 0.16, y: WORLD.height * 0.62, angle: -Math.PI / 2, vx: 0, vy: 0, thrusting: false, braking: false };
    state.fuel = FUEL.max;
    state.hull = HULL.max;
    state.salvage = 0;
    state.scans = 0;
    state.gateOpen = false;
    state.scanTarget = null;
    state.scanning = false;
    state.scanProgress = 0;
    state.rank = 'C';
    state.cause = '';
    log.clear();
    build();
    log.push(0, 'torch lit, skiff clear of the tender', 'note');
    log.push(0, `sector sweep: ${state.sites.length - 1} contacts, quota ${state.quota} surveys`, 'note');
    log.push(0, 'fuel is the clock, pilot', 'warn');
  }

  function rankFor(salvage) {
    if (salvage >= 330) return 'S';
    if (salvage >= 245) return 'A';
    if (salvage >= 155) return 'B';
    return 'C';
  }

  function endRun(won, cause) {
    state.phase = won ? PHASE_WON : PHASE_LOST;
    state.rank = rankFor(state.salvage);
    state.cause = cause;
    log.push(state.time, won ? 'gate transit confirmed, skiff is home' : cause, won ? 'good' : 'warn');
  }

  /** The site inside scanner range, nearest first, that is still worth a sweep. */
  function siteInRange() {
    let best = null;
    let bestGap = Infinity;
    for (const site of state.sites) {
      if (site.kind === 'gate') continue;
      const gap = dist(state.ship.x, state.ship.y, site.x, site.y) - site.radius;
      if (gap <= SCAN.range && gap < bestGap) { best = site; bestGap = gap; }
    }
    return best;
  }

  function apply(site) {
    const spec = KINDS[site.kind];
    const low = spec.salvage[0];
    const high = spec.salvage[1];
    const paid = low === high ? low : Math.round(low + site.seed * (high - low));
    site.scanned = true;
    site.salvage = paid;
    state.salvage += paid;
    state.scans += 1;
    if (site.kind === 'ice') {
      state.fuel = Math.min(FUEL.max, state.fuel + FUEL.cache);
      log.push(state.time, `${site.label}: ${spec.line}, +${paid} scrap, fuel topped`, 'good');
    } else if (site.kind === 'anomaly') {
      const lore = LORE[(site.id + Math.floor(site.seed * LORE.length)) % LORE.length];
      log.push(state.time, `ANOMALY RIFT: ${lore}`, 'lore');
    } else {
      log.push(state.time, `${site.label}: ${spec.line}, +${paid} scrap`, 'good');
    }
    if (!state.gateOpen && state.scans >= state.quota) {
      state.gateOpen = true;
      const gate = state.sites.find((entry) => entry.kind === 'gate');
      if (gate) gate.locked = false;
      log.push(state.time, 'quota met, the gate is holding open', 'good');
    }
  }

  /** One fixed step. `controls` carries rudder/burn/brake/scan booleans. */
  function step(dt, controls) {
    state.time += dt;
    const ship = state.ship;
    const rudder = controls.rudder ?? 0;
    const burn = Boolean(controls.burn);
    const brake = Boolean(controls.brake);
    const wantsScan = Boolean(controls.scan);

    ship.angle += rudder * SHIP.turnRate * dt;

    let accel = 0;
    if (burn) accel += SHIP.thrust;
    if (brake) accel -= SHIP.retro;
    ship.thrusting = burn;
    ship.braking = brake;
    ship.vx += Math.cos(ship.angle) * accel * dt;
    ship.vy += Math.sin(ship.angle) * accel * dt;

    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;

    // The sector has walls: bounce off them and lose a little hull.
    const margin = 24;
    let bounce = 0;
    if (ship.x < margin) { ship.x = margin; ship.vx = Math.abs(ship.vx) * 0.4; bounce = 1; }
    if (ship.x > WORLD.width - margin) { ship.x = WORLD.width - margin; ship.vx = -Math.abs(ship.vx) * 0.4; bounce = 1; }
    if (ship.y < margin) { ship.y = margin; ship.vy = Math.abs(ship.vy) * 0.4; bounce = 1; }
    if (ship.y > WORLD.height - margin) { ship.y = WORLD.height - margin; ship.vy = -Math.abs(ship.vy) * 0.4; bounce = 1; }
    let events = EVENT_NONE;
    if (bounce) {
      state.hull = Math.max(0, state.hull - HULL.impact * 0.5);
      events |= EVENT_HIT;
    }

    // Contact with a site's edge costs hull and throws the skiff back out.
    for (const site of state.sites) {
      site.hitCooldown = Math.max(0, site.hitCooldown - dt);
      const gap = dist(ship.x, ship.y, site.x, site.y);
      const edge = site.radius + SHIP.radius;
      if (gap >= edge) continue;
      const nx = (ship.x - site.x) / (gap || 1);
      const ny = (ship.y - site.y) / (gap || 1);
      ship.x = site.x + nx * edge;
      ship.y = site.y + ny * edge;
      const into = ship.vx * -nx + ship.vy * -ny;
      if (into > 0) {
        ship.vx = (ship.vx + 1.6 * into * -nx) * -0.35;
        ship.vy = (ship.vy + 1.6 * into * -ny) * -0.35;
      }
      if (site.hitCooldown <= 0 && site.kind !== 'gate') {
        site.hitCooldown = HULL.cooldown;
        state.hull = Math.max(0, state.hull - HULL.impact);
        log.push(state.time, `hull strike on ${site.label.toLowerCase()} edge, -${HULL.impact} integrity`, 'warn');
        events |= EVENT_HIT | EVENT_LOG;
      }
    }

    // The scanner: hold E inside range and it sweeps the site in one and a bit seconds.
    const target = siteInRange();
    state.scanTarget = target;
    if (target && wantsScan) {
      state.scanning = true;
      state.scanProgress = Math.min(1, state.scanProgress + dt / SCAN.seconds);
      if (state.scanProgress >= 1) {
        apply(target);
        state.scanProgress = 0;
        state.scanTarget = null;
        events |= EVENT_LOG;
      }
    } else if (state.scanning) {
      state.scanning = false;
      state.scanProgress = Math.max(0, state.scanProgress - dt * 1.6);
    }

    // Fuel: the reactor hums, the torch and the scanner gulp.
    let draw = FUEL.idle;
    if (burn) draw += FUEL.thrust;
    if (state.scanning) draw += FUEL.scan;
    state.fuel = Math.max(0, state.fuel - draw * dt);

    // The gate only takes a skiff that has done its survey work.
    const gate = state.sites.find((site) => site.kind === 'gate');
    if (gate && state.gateOpen && dist(ship.x, ship.y, gate.x, gate.y) < gate.radius * 0.75) {
      endRun(true, 'gate transit confirmed');
      return events | EVENT_OVER | EVENT_LOG;
    }

    if (state.fuel <= 0) {
      endRun(false, 'fuel exhausted, the sector keeps the skiff');
      return events | EVENT_OVER | EVENT_LOG;
    }
    if (state.hull <= 0) {
      endRun(false, 'hull gone, the skiff is a debris field');
      return events | EVENT_OVER | EVENT_LOG;
    }
    return events;
  }

  /** What the mission clock reads, for the result screen. */
  const elapsed = () => stamp(state.time);

  return { state, log, reset, step, siteInRange, elapsed, rankFor };
}
