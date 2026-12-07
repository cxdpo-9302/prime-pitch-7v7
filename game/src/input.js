// Keyboard & mouse input manager for Prime Pitch 7v7.
// Controls:
//   Arrows / WASD : Move
//   Shift         : Sprint
//   J / Z         : Short pass (on ball) / Switch player to nearest ball (off ball)
//   K / X         : Shoot (hold to charge power, release to kick)
//   L / C         : Slide tackle / Press
//   Mouse Click   : Through-ball to clicked pitch spot (on ball) / Switch nearest player (off ball)
//   P / Escape    : Pause
//   M             : Mute audio
//   Enter         : Confirm / Start / Continue

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_PASS = 8;
export const ACTION_TACKLE = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const PASS = new Set(['KeyJ', 'KeyZ']);
const SHOOT = new Set(['KeyK', 'KeyX']);
const TACKLE = new Set(['KeyL', 'KeyC']);
const CONFIRM = new Set(['Enter', 'Space']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas, onUserGesture) {
  const held = {
    up: false,
    down: false,
    left: false,
    right: false,
    sprint: false,
    shoot: false,
  };

  let actions = 0;
  let shootReleased = false;
  let pointerClick = null; // { clientX, clientY }

  function notifyGesture() {
    if (onUserGesture) onUserGesture();
  }

  window.addEventListener('keydown', (event) => {
    notifyGesture();
    const { code } = event;
    if (UP.has(code)) held.up = true;
    else if (DOWN.has(code)) held.down = true;
    else if (LEFT.has(code)) held.left = true;
    else if (RIGHT.has(code)) held.right = true;
    else if (SPRINT.has(code)) held.sprint = true;
    else if (SHOOT.has(code)) held.shoot = true;
    else if (PASS.has(code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (TACKLE.has(code)) {
      if (!event.repeat) actions |= ACTION_TACKLE;
    } else if (CONFIRM.has(code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;

    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    const { code } = event;
    if (UP.has(code)) held.up = false;
    else if (DOWN.has(code)) held.down = false;
    else if (LEFT.has(code)) held.left = false;
    else if (RIGHT.has(code)) held.right = false;
    else if (SPRINT.has(code)) held.sprint = false;
    else if (SHOOT.has(code)) {
      if (held.shoot) shootReleased = true;
      held.shoot = false;
    }
  });

  window.addEventListener('blur', () => {
    held.up = false;
    held.down = false;
    held.left = false;
    held.right = false;
    held.sprint = false;
    held.shoot = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    notifyGesture();
    const rect = canvas.getBoundingClientRect();
    pointerClick = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  });

  return {
    /** Normalized movement vector { x, y } and sprint/shoot hold flags. */
    sample(camera) {
      let mx = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      let my = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }

      const takenActions = actions;
      actions = 0;

      const released = shootReleased;
      shootReleased = false;

      let clickWorld = null;
      if (pointerClick && camera) {
        clickWorld = camera.screenToWorld(pointerClick.x, pointerClick.y);
      }
      const hadClick = pointerClick !== null;
      pointerClick = null;

      return {
        moveX: mx,
        moveY: my,
        sprint: held.sprint,
        shootHeld: held.shoot,
        shootReleased: released,
        passPressed: Boolean(takenActions & ACTION_PASS),
        tacklePressed: Boolean(takenActions & ACTION_TACKLE),
        confirmPressed: Boolean(takenActions & ACTION_CONFIRM),
        pausePressed: Boolean(takenActions & ACTION_PAUSE),
        mutePressed: Boolean(takenActions & ACTION_MUTE),
        clickWorld,
        hadClick,
      };
    },
  };
}
