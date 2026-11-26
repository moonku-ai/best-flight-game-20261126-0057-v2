// input.js — keyboard + mouse input for Senja Express.
// Tracks held keys in a Set (blur clears it, so a lost keyup can never stick
// a key down), maps mouse movement to gentle pitch/roll, and reports the
// drop key as an edge so one press releases exactly one crate.

export function buildInput(onFirstGesture) {
  const keys = new Set();
  let mousePitch = 0, mouseRoll = 0;
  let dropQueued = false;
  let gestured = false;

  function gesture() {
    if (gestured) return;
    gestured = true;
    if (onFirstGesture) onFirstGesture();
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    gesture();
    if (e.code === 'KeyX' && !keys.has('KeyX')) dropQueued = true;
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear(); });
  window.addEventListener('mousedown', gesture);
  window.addEventListener('mousemove', (e) => {
    gesture();
    // Mouse position steers gently: centre = level, edges = full deflection.
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    mouseRoll = Math.max(-1, Math.min(1, nx * 0.9));
    mousePitch = Math.max(-1, Math.min(1, -ny * 0.7));
  });

  function axis(neg, pos) {
    return (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);
  }

  return {
    // Returns the frame's control input. `drop` is true for exactly one frame.
    poll() {
      const keyPitch = axis('ArrowDown', 'ArrowUp');
      const keyRoll = axis('ArrowLeft', 'ArrowRight');
      // Keys win over the mouse; the mouse only steers when no arrow is held.
      const pitch = keyPitch !== 0 ? keyPitch : mousePitch * 0.55;
      const roll = keyRoll !== 0 ? keyRoll : mouseRoll * 0.55;
      const throttle = axis('KeyS', 'KeyW');
      const drop = dropQueued;
      dropQueued = false;
      return {
        pitch, roll, throttle,
        brake: keys.has('Space'),
        drop,
        pause: keys.has('KeyP'),
        restart: keys.has('KeyR'),
        mute: keys.has('KeyM'),
        camera: keys.has('KeyC'),
      };
    },
    clearDrop() { dropQueued = false; },
  };
}
