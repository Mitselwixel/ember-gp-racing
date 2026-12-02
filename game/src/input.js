// Keyboard + mouse state, in canvas coordinates (letterbox-corrected).
import { W, H } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    up: false, down: false, left: false, right: false, space: false,
    mouseX: W / 2, mouseY: H / 2, mouseDown: false, clicked: false,
  };
  const pressed = new Set(); // edge-triggered, consumed once per frame

  function sync() {
    state.up = keys.has('ArrowUp') || keys.has('KeyW');
    state.down = keys.has('ArrowDown') || keys.has('KeyS');
    state.left = keys.has('ArrowLeft') || keys.has('KeyA');
    state.right = keys.has('ArrowRight') || keys.has('KeyD');
    state.space = keys.has('Space');
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    sync();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    sync();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    sync();
  });

  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    state.mouseX = ((e.clientX - r.left) / r.width) * W;
    state.mouseY = ((e.clientY - r.top) / r.height) * H;
  }
  canvas.addEventListener('mousemove', toCanvas);
  canvas.addEventListener('mousedown', (e) => {
    toCanvas(e);
    state.mouseDown = true;
    state.clicked = true;
  });
  window.addEventListener('mouseup', () => {
    state.mouseDown = false;
  });

  return {
    state,
    // True once, on the frame the key went down.
    wasPressed(code) {
      return pressed.has(code);
    },
    endFrame() {
      pressed.clear();
      state.clicked = false;
    },
  };
}
