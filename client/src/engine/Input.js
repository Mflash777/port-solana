// Keyboard + mouse input with pointer lock and per-frame edge detection.

const PREVENT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight', 'F1']);

export class Input {
  constructor(el) {
    this.el = el;
    this.down = new Set();
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.mdx = 0; this.mdy = 0;
    this.wheel = 0;
    this.buttons = [false, false, false];
    this.btnPressed = [false, false, false];
    this.btnReleased = [false, false, false];
    this.locked = false;
    this.onUnlock = null;
    this.blockGame = false; // true while typing in chat etc.

    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    };
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressedSet.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.releasedSet.add(e.code);
    });
    window.addEventListener('blur', () => { this.down.clear(); this.buttons = [false, false, false]; });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Guard against occasional huge spikes some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mdx += e.movementX;
      this.mdy += e.movementY;
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.buttons[e.button] = true;
      this.btnPressed[e.button] = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (this.buttons[e.button]) this.btnReleased[e.button] = true;
      this.buttons[e.button] = false;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (was && !this.locked) {
        this.buttons = [false, false, false];
        if (this.onUnlock) this.onUnlock();
      }
    });
  }
  requestLock() {
    if (this.locked) return;
    try {
      const p = this.el.requestPointerLock && this.el.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  isDown(code) { return !this.blockGame && this.down.has(code); }
  pressed(code) { return !this.blockGame && this.pressedSet.has(code); }
  released(code) { return this.releasedSet.has(code); }
  axis(neg, pos) { return (this.isDown(pos) ? 1 : 0) - (this.isDown(neg) ? 1 : 0); }
  consumeMouse() {
    const d = [this.mdx, this.mdy];
    this.mdx = 0; this.mdy = 0;
    return d;
  }
  endFrame() {
    this.pressedSet.clear();
    this.releasedSet.clear();
    this.wheel = 0;
    this.btnPressed = [false, false, false];
    this.btnReleased = [false, false, false];
  }
}
