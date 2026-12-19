// aircraft.js — the hangar of 12 unlockable aircraft and the flight model:
// throttle, lift, stall, banked turns, flaps, gear drag, fuel burn, wind
// drift and turbulence. Controls answer at every speed; slow flight gets
// heavy and honest instead of arcade-sticky.

import { clamp, lerp, angleWrap } from "./random.js";
import { terrainHeight } from "./world.js";

// Twelve original aircraft. Later hangar slots unlock with route stars;
// each trades speed, agility, stall margin and paint.
export const AIRCRAFT = [
  { id: "sparrow",  name: "Sparrow Trainer",   kind: "prop", speed: 62,  agility: 1.0,  stall: 24, fuel: 100, paint: "#e4572e", accent: "#f7f3e9", unlockStars: 0 },
  { id: "kestrel",  name: "Kestrel Scout",     kind: "prop", speed: 74,  agility: 1.15, stall: 26, fuel: 95,  paint: "#2a9d8f", accent: "#f4f1de", unlockStars: 0 },
  { id: "albatross",name: "Albatross Courier", kind: "prop", speed: 82,  agility: 0.9,  stall: 28, fuel: 140, paint: "#e9c46a", accent: "#264653", unlockStars: 3 },
  { id: "osprey",   name: "Osprey Seaplane",   kind: "prop", speed: 78,  agility: 0.95, stall: 25, fuel: 120, paint: "#457b9d", accent: "#f1faee", unlockStars: 6 },
  { id: "falcon",   name: "Falcon Racer",      kind: "prop", speed: 104, agility: 1.3,  stall: 34, fuel: 80,  paint: "#c1121f", accent: "#fdf0d5", unlockStars: 10 },
  { id: "heron",    name: "Heron Surveyor",    kind: "prop", speed: 70,  agility: 1.05, stall: 22, fuel: 130, paint: "#606c38", accent: "#fefae0", unlockStars: 14 },
  { id: "swift",    name: "Swift Jet",         kind: "jet",  speed: 138, agility: 1.1,  stall: 42, fuel: 110, paint: "#4361ee", accent: "#e0fbfc", unlockStars: 18 },
  { id: "comet",    name: "Comet Mailplane",   kind: "prop", speed: 92,  agility: 1.0,  stall: 30, fuel: 150, paint: "#7f5539", accent: "#ede0d4", unlockStars: 22 },
  { id: "vortex",   name: "Vortex Stunter",    kind: "prop", speed: 98,  agility: 1.55, stall: 27, fuel: 75,  paint: "#9d4edd", accent: "#ffe5ec", unlockStars: 27 },
  { id: "aurora",   name: "Aurora Nightliner", kind: "jet",  speed: 152, agility: 0.95, stall: 46, fuel: 170, paint: "#14213d", accent: "#fca311", unlockStars: 33 },
  { id: "tempest",  name: "Tempest Stormrider",kind: "jet",  speed: 146, agility: 1.25, stall: 40, fuel: 125, paint: "#3a506b", accent: "#5bc0be", unlockStars: 40 },
  { id: "zenith",   name: "Zenith One",        kind: "jet",  speed: 172, agility: 1.4,  stall: 44, fuel: 160, paint: "#f8f9fa", accent: "#d90429", unlockStars: 50 },
];

export function createFlightState(world, aircraft) {
  return {
    x: world.start.x, y: world.start.y, z: world.start.z,
    heading: world.start.heading,
    pitch: 0, roll: 0,
    speed: aircraft.speed * 0.72, // metres per second
    throttle: 0.72,
    verticalSpeed: 0,
    fuel: aircraft.fuel,
    damage: 0,
    flaps: 0, gearDown: false, braking: false,
    stalled: false, onGround: false,
    turbulence: 0, gustPhase: 0,
    propAngle: 0,
    trail: [],
  };
}

// One physics step. `controls` carries pitch/roll axes in [-1,1] plus
// throttle delta; returns events (stall, scrape) for sound and scoring.
export function stepFlight(state, aircraft, world, controls, dt) {
  const events = [];
  const authority = clamp(state.speed / (aircraft.stall * 1.9), 0.25, 1.15) * aircraft.agility;

  // Attitude: stick moves pitch and roll toward the commanded bank, with
  // gentle self-levelling so the camera never fights the pilot.
  const targetRoll = controls.roll * 1.05;
  state.roll += (targetRoll - state.roll) * Math.min(1, dt * 3.4 * authority);
  if (Math.abs(controls.roll) < 0.05) state.roll *= Math.pow(0.55, dt);
  const targetPitch = controls.pitch * 0.34;
  state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 2.6 * authority);

  // Banked turn: heading rate follows tan(roll), the honest way.
  const turnRate = (Math.tan(clamp(state.roll, -1.1, 1.1)) * 9.81) / Math.max(28, state.speed);
  state.heading = angleWrap(state.heading + turnRate * dt * 0.9);

  // Throttle and energy: climbing trades speed, diving buys it back.
  state.throttle = clamp(state.throttle + controls.throttleDelta * dt, 0, 1);
  const drag = 0.16 + state.flaps * 0.1 + (state.gearDown ? 0.05 : 0) + (state.braking ? 0.22 : 0)
    + Math.abs(state.roll) * 0.05;
  const thrust = state.fuel > 0 ? state.throttle * aircraft.speed * 0.4 : 0;
  const gravityAlongPath = -Math.sin(state.pitch) * 17;
  state.speed += (thrust - drag * state.speed + gravityAlongPath) * dt;
  state.speed = clamp(state.speed, 0, aircraft.speed * 1.45);

  // Lift and stall: below stall speed the nose drops and the wing shakes.
  const stallSpeed = aircraft.stall * (1 - state.flaps * 0.16);
  state.stalled = state.speed < stallSpeed && !state.onGround;
  if (state.stalled) {
    state.pitch -= dt * 0.55;
    state.roll += Math.sin(state.gustPhase * 13) * dt * 0.5;
    if (!state.wasStalled) events.push("stall");
  }
  state.wasStalled = state.stalled;

  // Wind drift and turbulence zones push the airframe around.
  const windMs = world.wind.knots * 0.514;
  let turb = 0;
  for (const zone of world.turbulenceZones) {
    const dx = state.x - zone.x, dz = state.z - zone.z;
    const dist = Math.hypot(dx, dz);
    if (dist < zone.radius) turb = Math.max(turb, zone.strength * (1 - dist / zone.radius));
  }
  state.turbulence = lerp(state.turbulence, turb, Math.min(1, dt * 2));
  state.gustPhase += dt * (2 + state.turbulence * 6);
  const gustY = Math.sin(state.gustPhase * 3.1) * state.turbulence * 7;
  const gustRoll = Math.sin(state.gustPhase * 2.3 + 1.7) * state.turbulence * 0.22;

  const forwardX = Math.sin(state.heading), forwardZ = Math.cos(state.heading);
  const climb = Math.sin(state.pitch) * state.speed * (state.stalled ? 0.25 : 1);
  const sink = state.stalled ? 13 : 1.6;
  state.verticalSpeed = climb - sink + gustY;
  state.x += (forwardX * state.speed + Math.sin(world.wind.direction) * windMs * 0.55) * dt;
  state.z += (forwardZ * state.speed + Math.cos(world.wind.direction) * windMs * 0.55) * dt;
  state.y += state.verticalSpeed * dt;
  state.rollVisual = state.roll + gustRoll;
  state.propAngle += dt * (6 + state.throttle * 46);

  // Fuel burn makes throttle a decision on the long routes.
  if (state.fuel > 0) state.fuel = Math.max(0, state.fuel - dt * (0.32 + state.throttle * 1.15));

  // Ground contact: gentle on the strip is a landing, anything else hurts.
  const ground = Math.max(0, terrainHeight(world, state.x, state.z));
  state.groundHeight = ground;
  state.onGround = false;
  if (state.y <= ground + 3) {
    state.y = ground + 3;
    state.onGround = true;
    if (state.verticalSpeed < -9 || Math.abs(state.roll) > 0.55) {
      state.damage += clamp((-state.verticalSpeed - 6) * 6, 8, 70);
      events.push("hard-impact");
    } else if (state.speed > 6 && ground <= 1) {
      state.damage += dt * 14; // ditching in the sea
      events.push("ditching");
    }
    state.speed *= Math.pow(state.braking ? 0.25 : 0.72, dt);
    state.pitch = lerp(state.pitch, 0, Math.min(1, dt * 4));
    state.roll = lerp(state.roll, 0, Math.min(1, dt * 4));
    if (state.verticalSpeed < 0) state.verticalSpeed = 0;
  }
  state.y = Math.min(state.y, 2600);

  // Wingtip contrail history for the chase camera.
  state.trail.push({ x: state.x, y: state.y, z: state.z, t: 0 });
  if (state.trail.length > 90) state.trail.shift();
  for (const point of state.trail) point.t += dt;
  return events;
}

export function knots(speedMs) {
  return Math.round(speedMs * 1.944);
}

export function feet(metres) {
  return Math.round(metres * 3.281);
}
