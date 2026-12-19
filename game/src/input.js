// input.js — keyboard and mouse flight controls. Arrow keys / WASD pitch and
// roll, Shift/Ctrl or mouse wheel work the throttle, moving the mouse steers
// gently, Space brakes, F flaps, G gear, X drops cargo, C camera, P pause.

import { clamp } from "./random.js";

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, wheel: 0, clicked: null };
  let mouseSteer = false;

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    if (!event.repeat) pressed.add(key);
    keys.add(key);
  });
  window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    if (Math.abs(mouse.x) > 0.12 || Math.abs(mouse.y) > 0.12) mouseSteer = true;
  });
  canvas.addEventListener("mousedown", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.down = true;
    mouse.clicked = {
      x: ((event.clientX - rect.left) / rect.width),
      y: ((event.clientY - rect.top) / rect.height),
    };
  });
  window.addEventListener("mouseup", () => { mouse.down = false; });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    mouse.wheel += event.deltaY < 0 ? 0.09 : -0.09;
  }, { passive: false });

  // Read the axes once per frame; edge-triggered keys are consumed here.
  function readControls() {
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (keys.has("arrowup") || keys.has("w")) pitch += 1;
    if (keys.has("arrowdown") || keys.has("s")) pitch -= 1;
    if (keys.has("arrowleft") || keys.has("a")) roll -= 1;
    if (keys.has("arrowright") || keys.has("d")) roll += 1;
    if (keys.has("shift")) throttleDelta += 0.55;
    if (keys.has("control")) throttleDelta -= 0.55;
    if (keys.has("e")) throttleDelta += 0.55;
    if (keys.has("q")) throttleDelta -= 0.55;
    // Mouse steering blends in only when the keys are quiet.
    if (mouseSteer && pitch === 0 && roll === 0) {
      roll = clamp(mouse.x * 1.5, -1, 1);
      pitch = clamp(-mouse.y * 1.3, -1, 1);
      if (Math.abs(roll) < 0.1) roll = 0;
      if (Math.abs(pitch) < 0.1) pitch = 0;
    }
    throttleDelta += mouse.wheel * 8;
    mouse.wheel = 0;
    const actions = {
      dropCargo: pressed.has("x"),
      takePhoto: pressed.has("f") && keys.has("shift") ? false : pressed.has("v"),
      toggleFlaps: pressed.has("f"),
      toggleGear: pressed.has("g"),
      toggleCamera: pressed.has("c"),
      togglePause: pressed.has("p") || pressed.has("escape"),
      restart: pressed.has("r"),
      confirm: pressed.has("enter") || pressed.has(" "),
      nextRoute: pressed.has("]") || pressed.has("arrowright"),
      prevRoute: pressed.has("[") || pressed.has("arrowleft"),
      nextAircraft: pressed.has("."),
      prevAircraft: pressed.has(","),
      braking: keys.has(" "),
    };
    pressed.clear();
    const click = mouse.clicked;
    mouse.clicked = null;
    return { pitch, roll, throttleDelta, actions, click };
  }

  return { readControls, keys };
}
