// FAR SIGNAL — tuning numbers, world size and the one accent palette, in one place.
// Everything downstream reads from here, so the feel of the skiff can be changed without
// hunting through the renderer.

/** The sector is a rectangle of space; the camera follows the skiff inside it. */
export const WORLD = { width: 4600, height: 3400 };

/** Fixed simulation step: the world advances in 60 slices a second whatever the display does. */
export const STEP = 1 / 60;

export const SHIP = {
  length: 22,
  turnRate: 2.35,        // radians per second at full rudder
  thrust: 205,           // px per second squared, along the heading
  retro: 130,            // braking thrust, weaker than the main torch
  drag: 0.22,            // fraction of velocity lost per second — the drift
  maxSpeed: 305,
  radius: 13,            // collision radius against a site's edge
};

export const FUEL = {
  max: 100,
  idle: 0.11,            // tonnes a second just keeping the reactor lit
  thrust: 0.78,          // extra while the torch is open
  scan: 1.55,            // extra while a scan is running
  cache: 17,             // what an ice moon gives back
};

export const HULL = {
  max: 100,
  impact: 11,            // per strike on a site's edge
  cooldown: 0.9,         // seconds of immunity after a strike, per site
};

export const SCAN = {
  range: 104,            // how far outside a site's edge the scanner reaches
  seconds: 1.2,          // a full sweep takes this long at rest
  fuelPerSecond: 1.55,
};

export const SECTOR = {
  sites: [10, 13],       // inclusive range of sites placed per run
  quota: 5,              // sites that must be scanned before the gate opens
  minGap: 430,           // minimum spacing between two site centres
};

/** Salvage paid by each kind of site, as [min, max] before rounding. */
export const SALVAGE = {
  derelict: [42, 118],
  ringed: [26, 46],
  ice: [12, 24],
  anomaly: [16, 30],
  gate: [0, 0],
};

export const PALETTE = {
  void: '#04060c',
  voidDeep: '#010205',
  nebulaLow: '#0a1a2a',
  nebulaMid: '#102438',
  nebulaHigh: '#08131f',
  grid: 'rgba(120, 190, 220, 0.055)',
  ice: '#9fe9ff',
  iceDim: 'rgba(159, 233, 255, 0.42)',
  iceFaint: 'rgba(159, 233, 255, 0.14)',
  amber: '#ffb45c',
  amberDim: 'rgba(255, 180, 92, 0.5)',
  rust: '#c9734a',
  panel: 'rgba(6, 12, 20, 0.62)',
  panelEdge: 'rgba(159, 233, 255, 0.18)',
  text: '#dbeef7',
  muted: 'rgba(198, 222, 235, 0.55)',
  danger: '#ff6f61',
  win: '#8affc1',
};

export const FONT = 'ui-sans-serif, "Inter", "Segoe UI", system-ui, sans-serif';
export const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Courier New", monospace';

export const BEST_KEY = 'far-signal.best';
