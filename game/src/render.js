// Everything the pilot sees: a deep nebula, three parallax star layers, spheres and wrecks,
// the skiff, and the instrument panel. One accent palette (ice-cyan, warm amber for warnings),
// thin lines, and save/restore around every rotated or composited group.
import { FONT, FUEL, HULL, MONO, PALETTE, SECTOR, SHIP, WORLD } from './config.js';
import { PHASE_LOST, PHASE_WON } from './world.js';
import { createRandom } from './rng.js';
import { stamp } from './logbook.js';

const STAR_LAYERS = [
  { count: 260, depth: 0.18, size: [0.6, 1.1], alpha: 0.34 },
  { count: 150, depth: 0.42, size: [0.9, 1.6], alpha: 0.55 },
  { count: 70, depth: 0.82, size: [1.3, 2.3], alpha: 0.8 },
];

/** Draws text with manual letter spacing: the title and section headers use it. */
function tracked(ctx, text, x, y, spacing) {
  let cursor = x;
  for (const char of text) {
    ctx.fillText(char, cursor, y);
    cursor += ctx.measureText(char).width + spacing;
  }
  return cursor - x - spacing;
}

function widthOfTracked(ctx, text, spacing) {
  let total = 0;
  for (const char of text) total += ctx.measureText(char).width + spacing;
  return total - spacing;
}

function panel(ctx, x, y, w, h, radius = 6) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function bar(ctx, x, y, w, h, value, max, colour, label, readout) {
  ctx.save();
  ctx.fillStyle = 'rgba(159, 233, 255, 0.09)';
  ctx.fillRect(x, y, w, h);
  const ratio = Math.max(0, Math.min(1, value / max));
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w * ratio, h);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.font = `10px ${MONO}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.muted;
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 5);
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'right';
  ctx.fillText(readout, x + w, y - 5);
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let seeded = 0;

  function seedStars(seed) {
    if (seeded === seed) return;
    seeded = seed;
    const random = createRandom((seed ^ 0x5f5f3a) >>> 0);
    stars = STAR_LAYERS.map((layer) => {
      const field = [];
      for (let index = 0; index < layer.count; index += 1) {
        field.push({
          x: random(),
          y: random(),
          size: random.between(layer.size[0], layer.size[1]),
          tone: random(),
          twinkle: random() * Math.PI * 2,
        });
      }
      return { ...layer, field };
    });
  }

  /** Sizes the backing store to the window once (and on resize while playing). */
  function measure() {
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextWidth = Math.max(320, Math.floor(canvas.clientWidth || window.innerWidth));
    const nextHeight = Math.max(240, Math.floor(canvas.clientHeight || window.innerHeight));
    if (nextWidth === width && nextHeight === height && nextDpr === dpr) return false;
    width = nextWidth;
    height = nextHeight;
    dpr = nextDpr;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    return true;
  }

  function cameraFor(state) {
    const halfW = width / 2;
    const halfH = height / 2;
    const cx = WORLD.width > width ? Math.min(WORLD.width - halfW, Math.max(halfW, state.ship.x)) : WORLD.width / 2;
    const cy = WORLD.height > height ? Math.min(WORLD.height - halfH, Math.max(halfH, state.ship.y)) : WORLD.height / 2;
    return { x: cx - halfW, y: cy - halfH };
  }

  function drawSky(camera, time) {
    ctx.fillStyle = PALETTE.void;
    ctx.fillRect(0, 0, width, height);

    // Three vertical bands, drifting at slightly different rates against the camera.
    const bands = [
      { y: -0.25 + (camera.y / WORLD.height) * 0.05, h: 0.5, colour: PALETTE.nebulaMid, a: 0.5 },
      { y: 0.18 - (camera.y / WORLD.height) * 0.08, h: 0.62, colour: PALETTE.nebulaLow, a: 0.45 },
      { y: 0.52 + (camera.x / WORLD.width) * 0.06, h: 0.4, colour: PALETTE.nebulaHigh, a: 0.55 },
    ];
    for (const band of bands) {
      const gradient = ctx.createLinearGradient(0, band.y * height, 0, (band.y + band.h) * height);
      gradient.addColorStop(0, 'rgba(4, 6, 12, 0)');
      gradient.addColorStop(0.5, band.colour);
      gradient.addColorStop(1, 'rgba(4, 6, 12, 0)');
      ctx.globalAlpha = band.a;
      ctx.fillStyle = gradient;
      ctx.fillRect(0, band.y * height, width, band.h * height);
    }

    // Two soft glows: a cold core and one warm ember of an old star.
    const glowShift = (camera.x / WORLD.width) * 90;
    const glows = [
      { x: width * 0.28 - glowShift, y: height * 0.34, r: Math.max(width, height) * 0.5, colour: 'rgba(38, 120, 160, 0.16)' },
      { x: width * 0.82 - glowShift * 0.6, y: height * 0.72, r: Math.max(width, height) * 0.36, colour: 'rgba(180, 96, 48, 0.09)' },
    ];
    for (const glow of glows) {
      const radial = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.r);
      radial.addColorStop(0, glow.colour);
      radial.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalAlpha = 1;

    for (const layer of stars) {
      ctx.globalAlpha = 1;
      for (const star of layer.field) {
        const sx = ((star.x * width - camera.x * layer.depth) % width + width) % width;
        const sy = ((star.y * height - camera.y * layer.depth) % height + height) % height;
        const flicker = 0.72 + 0.28 * Math.sin(time * 0.6 + star.twinkle);
        ctx.globalAlpha = layer.alpha * flicker;
        ctx.fillStyle = star.tone > 0.72 ? PALETTE.ice : star.tone > 0.4 ? '#cfe6f5' : '#8fa9bd';
        ctx.fillRect(sx, sy, star.size, star.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawGrid(camera) {
    const step = 200;
    ctx.save();
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const startX = -((camera.x % step) + step) % step;
    for (let x = startX; x < width; x += step) {
      ctx.moveTo(Math.floor(x) + 0.5, 0);
      ctx.lineTo(Math.floor(x) + 0.5, height);
    }
    const startY = -((camera.y % step) + step) % step;
    for (let y = startY; y < height; y += step) {
      ctx.moveTo(0, Math.floor(y) + 0.5);
      ctx.lineTo(width, Math.floor(y) + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  function ringedWorld(site, sx, sy, time) {
    const r = site.radius;
    ctx.save();
    // The ring, behind and in front, drawn as one tilted ellipse.
    ctx.translate(sx, sy);
    ctx.rotate(-0.42);
    ctx.scale(1, site.ringTilt * 1.8);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(159, 233, 255, 0.2)';
    ctx.lineWidth = r * 0.16;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.34, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(214, 236, 245, 0.1)';
    ctx.lineWidth = r * 0.05;
    ctx.stroke();
    ctx.restore();

    const light = ctx.createRadialGradient(sx - r * 0.4, sy - r * 0.45, r * 0.12, sx, sy, r);
    light.addColorStop(0, '#4d7f96');
    light.addColorStop(0.45, '#254a5e');
    light.addColorStop(0.82, '#0d2130');
    light.addColorStop(1, '#050c14');
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = light;
    ctx.fill();

    // Crescent: a dark disc nudged across, plus one band of weather.
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(sx + r * 0.5, sy + r * 0.28, r * 0.96, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 5, 10, 0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(159, 233, 255, 0.13)';
    ctx.lineWidth = 2;
    for (let band = -2; band <= 2; band += 1) {
      const y = sy + band * r * 0.28;
      ctx.beginPath();
      ctx.moveTo(sx - r, y);
      ctx.bezierCurveTo(sx - r * 0.3, y - r * 0.14, sx + r * 0.3, y + r * 0.14, sx + r, y);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.strokeStyle = PALETTE.iceDim;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function iceMoon(site, sx, sy) {
    const r = site.radius;
    const shell = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r);
    shell.addColorStop(0, '#cfeef8');
    shell.addColorStop(0.4, '#7fb9cd');
    shell.addColorStop(0.85, '#284f61');
    shell.addColorStop(1, '#0b1c26');
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = shell;
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(6, 20, 30, 0.42)';
    ctx.lineWidth = 1.6;
    for (let crack = 0; crack < 7; crack += 1) {
      const a = site.seed * 6 + crack * 1.7;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * r * 0.1, sy + Math.sin(a) * r * 0.1);
      ctx.lineTo(sx + Math.cos(a + 0.4) * r * 0.6, sy + Math.sin(a + 0.4) * r * 0.6);
      ctx.lineTo(sx + Math.cos(a + 0.1) * r * 1.05, sy + Math.sin(a + 0.1) * r * 1.05);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(221, 247, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function derelict(site, sx, sy, time) {
    const r = site.radius;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(site.spin);
    ctx.beginPath();
    const points = 9;
    for (let index = 0; index < points; index += 1) {
      const a = (index / points) * Math.PI * 2;
      const dent = 0.62 + 0.38 * ((index * 7 + Math.floor(site.seed * 20)) % 5) / 4;
      const px = Math.cos(a) * r * dent;
      const py = Math.sin(a) * r * dent * 0.86;
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 27, 34, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 115, 74, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Broken ribs and a torn spine.
    ctx.strokeStyle = 'rgba(159, 233, 255, 0.18)';
    ctx.lineWidth = 1;
    for (let rib = -2; rib <= 2; rib += 1) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, rib * r * 0.26);
      ctx.lineTo(r * 0.5, rib * r * 0.22 + r * 0.06);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, 0);
    ctx.lineTo(r * 0.86, r * 0.1);
    ctx.strokeStyle = 'rgba(201, 115, 74, 0.4)';
    ctx.stroke();
    ctx.restore();

    // A beacon that blinks on a two-second cycle.
    const blink = (time % 2) < 0.5 ? 1 : 0.18;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5 * blink;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(site.spin) * r * 0.5, sy + Math.sin(site.spin) * r * 0.5 - r * 0.4, 9, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.amber;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(sx + Math.cos(site.spin) * r * 0.5, sy + Math.sin(site.spin) * r * 0.5 - r * 0.4, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = blink > 0.5 ? PALETTE.amber : PALETTE.amberDim;
    ctx.fill();
  }

  function anomaly(site, sx, sy, time) {
    const r = site.radius;
    const spin = time * 0.34 + site.spin;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r * 1.5);
    glow.addColorStop(0, 'rgba(120, 200, 235, 0.16)');
    glow.addColorStop(1, 'rgba(120, 200, 235, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(spin);
    ctx.strokeStyle = PALETTE.ice;
    ctx.lineWidth = 1.6;
    for (let arc = 0; arc < 3; arc += 1) {
      const radius = r * (0.55 + arc * 0.24);
      const gap = 0.5 + arc * 0.35;
      ctx.beginPath();
      ctx.arc(0, 0, radius, gap, Math.PI * 2 - gap * 0.8);
      ctx.stroke();
    }
    // A torn notch in the ring.
    ctx.strokeStyle = 'rgba(4, 8, 14, 0.9)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0.1, 0.5);
    ctx.stroke();
    ctx.restore();
  }

  function gateSite(site, sx, sy, time, open) {
    const r = site.radius;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.4);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.globalCompositeOperation = 'lighter';
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    core.addColorStop(0, open ? `rgba(255, 200, 130, ${0.24 + pulse * 0.1})` : 'rgba(120, 140, 150, 0.1)');
    core.addColorStop(0.7, open ? 'rgba(255, 170, 90, 0.06)' : 'rgba(90, 110, 120, 0.03)');
    core.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(time * 0.12);
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.62 + ring * 0.17), ring * 1.1, ring * 1.1 + Math.PI * 1.55);
      ctx.strokeStyle = open ? `rgba(255, 190, 110, ${0.75 - ring * 0.16})` : 'rgba(140, 160, 170, 0.3)';
      ctx.lineWidth = 2.4 - ring * 0.5;
      ctx.stroke();
    }
    // Six pylons around the aperture.
    for (let pylon = 0; pylon < 6; pylon += 1) {
      const a = (pylon / 6) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = open ? 'rgba(255, 190, 110, 0.62)' : 'rgba(130, 150, 160, 0.28)';
      ctx.fillRect(r * 0.84, -3, r * 0.2, 6);
      ctx.restore();
    }
    ctx.restore();
  }

  function label(site, sx, sy, distance, open) {
    if (distance > site.radius + 620) return;
    const alpha = distance < site.radius + 320 ? 0.92 : 0.4;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `10px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = site.kind === 'gate' && !open ? PALETTE.muted : PALETTE.ice;
    ctx.fillText(site.label, sx, sy + site.radius + 20);
    if (site.scanned) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `9px ${MONO}`;
      ctx.fillText('SURVEYED', sx, sy + site.radius + 33);
    }
    ctx.restore();
  }

  function drawShip(state, time) {
    const ship = state.ship;
    const cam = cameraFor(state);
    const sx = ship.x - cam.x;
    const sy = ship.y - cam.y;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);

    // Torch plume, scaled by the input and by fuel still in the tanks.
    if (ship.thrusting && state.fuel > 0) {
      const flicker = 0.7 + 0.3 * Math.sin(time * 40);
      const length = 26 * flicker + 6;
      const plume = ctx.createLinearGradient(-SHIP.length * 0.5, 0, -SHIP.length * 0.5 - length, 0);
      plume.addColorStop(0, 'rgba(255, 220, 160, 0.85)');
      plume.addColorStop(0.4, 'rgba(255, 150, 80, 0.5)');
      plume.addColorStop(1, 'rgba(255, 110, 60, 0)');
      ctx.beginPath();
      ctx.moveTo(-SHIP.length * 0.45, -4.5);
      ctx.lineTo(-SHIP.length * 0.45 - length, 0);
      ctx.lineTo(-SHIP.length * 0.45, 4.5);
      ctx.closePath();
      ctx.fillStyle = plume;
      ctx.fill();
    }
    if (ship.braking) {
      ctx.beginPath();
      ctx.moveTo(SHIP.length * 0.4, -3);
      ctx.lineTo(SHIP.length * 0.4 + 10, 0);
      ctx.lineTo(SHIP.length * 0.4, 3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(159, 233, 255, 0.4)';
      ctx.fill();
    }

    // Hull: a delta with a spine and a cabin line.
    ctx.beginPath();
    ctx.moveTo(SHIP.length * 0.62, 0);
    ctx.lineTo(-SHIP.length * 0.42, -8.5);
    ctx.lineTo(-SHIP.length * 0.18, 0);
    ctx.lineTo(-SHIP.length * 0.42, 8.5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(228, 243, 250, 0.92)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.ice;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(SHIP.length * 0.34, 0);
    ctx.lineTo(-SHIP.length * 0.1, 0);
    ctx.strokeStyle = 'rgba(12, 26, 36, 0.8)';
    ctx.stroke();
    ctx.restore();

    // Scanner glow when the sweep is live.
    if (state.scanning && state.scanTarget) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 46);
      glow.addColorStop(0, 'rgba(159, 233, 255, 0.3)');
      glow.addColorStop(1, 'rgba(159, 233, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawScanRing(state, camera, time) {
    const site = state.scanTarget;
    if (!site) return;
    const sx = site.x - camera.x;
    const sy = site.y - camera.y;
    const radius = site.radius + 26;
    ctx.save();
    ctx.strokeStyle = PALETTE.iceFaint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.stroke();
    const progress = state.scanProgress;
    ctx.strokeStyle = PALETTE.ice;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();
    // Tick mark at the leading edge of the sweep.
    const angle = -Math.PI / 2 + progress * Math.PI * 2;
    const tickX = sx + Math.cos(angle) * radius;
    const tickY = sy + Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.arc(tickX, tickY, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.ice;
    ctx.fill();
    if (progress > 0.02) {
      ctx.font = `9px ${MONO}`;
      ctx.fillStyle = PALETTE.ice;
      ctx.textAlign = 'center';
      ctx.fillText(`SWEEP ${Math.round(progress * 100)}%`, sx, sy - radius - 12);
    }
    ctx.restore();
    void time;
  }

  function drawMinimap(state, open) {
    const w = 196;
    const h = 146;
    const x = width - w - 22;
    const y = 22;
    panel(ctx, x, y, w, h, 5);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    const pad = 10;
    const sx = (w - pad * 2) / WORLD.width;
    const sy = (h - pad * 2) / WORLD.height;
    for (const site of state.sites) {
      const px = x + pad + site.x * sx;
      const py = y + pad + site.y * sy;
      if (site.kind === 'gate') {
        ctx.fillStyle = open ? PALETTE.amber : PALETTE.muted;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, site.scanned ? 1.6 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = site.scanned ? 'rgba(159, 233, 255, 0.28)' : PALETTE.ice;
        ctx.fill();
      }
    }
    const shipX = x + pad + state.ship.x * sx;
    const shipY = y + pad + state.ship.y * sy;
    ctx.save();
    ctx.translate(shipX, shipY);
    ctx.rotate(state.ship.angle);
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-3, -3);
    ctx.lineTo(-3, 3);
    ctx.closePath();
    ctx.fillStyle = PALETTE.text;
    ctx.fill();
    ctx.restore();
    ctx.restore();
    ctx.font = `9px ${MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'right';
    ctx.fillText('SECTOR PLOT', x + w - 10, y + h - 8);
  }

  function drawHud(state, open) {
    const pad = 24;
    // Mission header.
    ctx.save();
    ctx.font = `11px ${MONO}`;
    ctx.fillStyle = PALETTE.iceDim;
    ctx.textAlign = 'left';
    ctx.fillText('FAR SIGNAL  /  SECTOR 14', pad, pad + 12);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('salvage skiff "ITHACA"', pad, pad + 28);

    const quota = state.scans >= state.quota
      ? `QUOTA MET  ·  ${state.scans} SURVEYED`
      : `SURVEYS  ${state.scans}/${state.quota}`;
    const scrap = `SALVAGE  ${String(state.salvage).padStart(3, '0')}`;
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = state.scans >= state.quota ? PALETTE.win : PALETTE.text;
    ctx.fillText(quota, pad, pad + 56);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(scrap, pad, pad + 74);

    // Bars, bottom left.
    const barW = 206;
    const barY = height - 74;
    const fuelLow = state.fuel / FUEL.max < 0.22;
    bar(ctx, pad, barY, barW, 7, state.fuel, FUEL.max, fuelLow ? PALETTE.danger : PALETTE.amber, 'FUEL', `${Math.ceil(state.fuel)}%`);
    bar(ctx, pad, barY + 32, barW, 7, state.hull, HULL.max, state.hull / HULL.max < 0.3 ? PALETTE.danger : PALETTE.ice, 'HULL', `${Math.ceil(state.hull)}%`);

    ctx.font = `10px ${MONO}`;
    ctx.fillStyle = PALETTE.muted;
    const hint = open ? 'E survey  ·  W/S torch  ·  A/D rudder  ·  gate open' : `E survey  ·  W/S torch  ·  A/D rudder  ·  ${state.quota - state.scans} to go`;
    ctx.fillText(hint, pad, height - 22);
    ctx.restore();
  }

  function drawLog(log) {
    const w = Math.min(456, width * 0.42);
    const h = 168;
    const x = width - w - 22;
    const y = height - h - 22;
    panel(ctx, x, y, w, h, 5);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.font = `10px ${MONO}`;
    ctx.fillStyle = PALETTE.iceDim;
    tracked(ctx, 'SHIP LOG', x + 14, y + 20, 2.2);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath();
    ctx.moveTo(x + 14, y + 28);
    ctx.lineTo(x + w - 14, y + 28);
    ctx.stroke();
    const lines = log.tail(8);
    lines.forEach((line, index) => {
      const ly = y + 46 + index * 15.5;
      ctx.fillStyle = line.tone === 'warn' ? PALETTE.amber
        : line.tone === 'good' ? PALETTE.ice
        : line.tone === 'lore' ? '#b6a4ff'
        : PALETTE.muted;
      ctx.font = `10px ${MONO}`;
      ctx.fillText(line.at, x + 14, ly);
      ctx.fillText(line.text.slice(0, 52), x + 66, ly);
    });
    ctx.restore();
  }

  function drawTitle(state, time) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 11, 0.72)';
    ctx.fillRect(0, 0, width, height);
    const cx = width / 2;
    const titleY = height * 0.34;
    ctx.textAlign = 'left';
    ctx.font = `600 ${Math.min(72, width * 0.062)}px ${FONT}`;
    const title = 'FAR SIGNAL';
    const totalWidth = widthOfTracked(ctx, title, Math.min(72, width * 0.062) * 0.34);
    ctx.fillStyle = PALETTE.text;
    tracked(ctx, title, cx - totalWidth / 2, titleY, Math.min(72, width * 0.062) * 0.34);

    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = PALETTE.iceDim;
    const subtitle = 'SECTOR 14  ·  SURVEY DERELICTS  ·  GET HOME ON FUMES';
    const subWidth = widthOfTracked(ctx, subtitle, 2.6);
    tracked(ctx, subtitle, cx - subWidth / 2, titleY + 34, 2.6);

    ctx.textAlign = 'center';
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('One skiff, one dead sector, fuel burning the whole way down.', cx, titleY + 92);

    const blink = 0.55 + 0.45 * Math.sin(time * 2.4);
    ctx.globalAlpha = blink;
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = PALETTE.ice;
    ctx.fillText('PRESS ENTER TO LAUNCH', cx, titleY + 150);
    ctx.globalAlpha = 1;

    ctx.font = `10px ${MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('W / S  torch  ·  A / D  rudder  ·  E  survey  ·  P  pause', cx, height - 60);
    ctx.restore();
    void state;
  }

  function drawResult(state, time) {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 11, 0.76)';
    ctx.fillRect(0, 0, width, height);
    const cx = width / 2;
    const won = state.phase === PHASE_WON;
    const top = height * 0.24;

    ctx.textAlign = 'center';
    ctx.font = `11px ${MONO}`;
    ctx.fillStyle = won ? PALETTE.win : PALETTE.danger;
    ctx.fillText(won ? 'GATE TRANSIT  ·  SKIFF RECOVERED' : 'SIGNAL LOST', cx, top - 44);

    ctx.font = `600 ${Math.min(140, width * 0.14)}px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(state.rank, cx, top + 78);

    ctx.font = `11px ${MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('SALVAGE', cx - 190, top + 118);
    ctx.fillText('SURVEYS', cx, top + 118);
    ctx.fillText('FLIGHT TIME', cx + 190, top + 118);
    ctx.font = `20px ${MONO}`;
    ctx.fillStyle = PALETTE.ice;
    ctx.fillText(String(state.salvage), cx - 190, top + 146);
    ctx.fillText(String(state.scans), cx, top + 146);
    ctx.fillText(stamp(state.time), cx + 190, top + 146);

    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(state.cause, cx, top + 196);

    const blink = 0.55 + 0.45 * Math.sin(time * 2.4);
    ctx.globalAlpha = blink;
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = PALETTE.ice;
    ctx.fillText('PRESS R TO RELAUNCH', cx, top + 244);
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 6, 11, 0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = PALETTE.iceDim;
    ctx.fillText('PAUSED', width / 2, height / 2);
    ctx.font = `10px ${MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('P to resume', width / 2, height / 2 + 22);
    ctx.restore();
  }

  function draw(state, screen, extras) {
    const resized = measure();
    if (screen === 'shot' && !resized && canvas.__shotDrawn) {
      // The staged frame still repaints every rAF tick; only the sizing is frozen.
    }
    seedStars(extras.seed ?? 1);
    const time = extras.time ?? state.time;
    const camera = cameraFor(state);
    const open = state.gateOpen;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky(camera, time);
    drawGrid(camera);

    // Sites, far ones first so near ones overlap them.
    const ordered = state.sites.slice().sort((a, b) => (b.y - a.y));
    for (const site of ordered) {
      const sx = site.x - camera.x;
      const sy = site.y - camera.y;
      if (sx < -420 || sx > width + 420 || sy < -420 || sy > height + 420) continue;
      const gap = Math.hypot(state.ship.x - site.x, state.ship.y - site.y);
      if (site.kind === 'ringed') ringedWorld(site, sx, sy, time);
      else if (site.kind === 'ice') iceMoon(site, sx, sy);
      else if (site.kind === 'derelict') derelict(site, sx, sy, time);
      else if (site.kind === 'anomaly') anomaly(site, sx, sy, time);
      else gateSite(site, sx, sy, time, open);
      label(site, sx, sy, gap, open);
    }

    drawScanRing(state, camera, time);
    drawShip(state, time);

    if (screen !== 'title' && screen !== 'shot-title') {
      drawMinimap(state, open);
      drawHud(state, open);
      drawLog(extras.log);
    }
    if (screen === 'title') drawTitle(state, time);
    else if (screen === PHASE_WON || screen === PHASE_LOST) drawResult(state, time);
    else if (screen === 'paused') drawPaused();
    canvas.__shotDrawn = true;
  }

  return { draw, measure };
}
