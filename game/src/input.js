// Flight controls. Held keys are polled every frame; one-shot presses (launch, relaunch) are
// queued as bit flags so a fast tap between two frames is never lost.

export const KEY_FIRE = 1;    // Enter / Space: launch or relaunch
export const KEY_PAUSE = 2;   // P / Escape

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const BURN = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const SCANNER = new Set(['KeyE', 'ShiftLeft', 'ShiftRight']);
const FIRE = new Set(['Enter', 'Space']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  const held = { left: false, right: false, burn: false, brake: false, scan: false };
  let presses = 0;

  const press = (event) => {
    if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (BURN.has(event.code)) held.burn = true;
    else if (BRAKE.has(event.code)) held.brake = true;
    else if (SCANNER.has(event.code)) held.scan = true;
    else if (FIRE.has(event.code)) { if (!event.repeat) presses |= KEY_FIRE; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) presses |= KEY_PAUSE; }
    else return;
    event.preventDefault();
  };

  const release = (event) => {
    if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (BURN.has(event.code)) held.burn = false;
    else if (BRAKE.has(event.code)) held.brake = false;
    else if (SCANNER.has(event.code)) held.scan = false;
  };

  window.addEventListener('keydown', press);
  window.addEventListener('keyup', release);
  // A key let go while the tab is hidden never reports keyup: drop everything on blur.
  window.addEventListener('blur', () => {
    held.left = held.right = held.burn = held.brake = held.scan = false;
  });
  target.addEventListener('pointerdown', () => { presses |= KEY_FIRE; });

  return {
    /** -1 hard aport, 1 to starboard, 0 otherwise. */
    rudder: () => (held.right ? 1 : 0) - (held.left ? 1 : 0),
    burn: () => held.burn,
    brake: () => held.brake,
    scan: () => held.scan,
    takePresses() {
      const taken = presses;
      presses = 0;
      return taken;
    },
  };
}
