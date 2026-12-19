// main.js — Skybound Archipelago: 128 Routes, 12 Aircraft, 4 Mission Types.
// Game loop and state machine (title chart, flying, pause, debrief), the
// autopilot backdrop behind the menu, and deterministic ?shot= scenes used
// to take the entry screenshots from the real game.

import { clamp } from "./random.js";
import { generateWorld, dailyRouteNumber, ROUTE_COUNT } from "./world.js";
import { AIRCRAFT, createFlightState, stepFlight } from "./aircraft.js";
import { createMission, stepMission, loadProgress, saveProgress, totalStars } from "./missions.js";
import { createInput } from "./input.js";
import { createAudio } from "./audio.js";
import { drawWorldView } from "./render.js";
import { drawChaseAircraft, drawCockpitFrame } from "./aircraft-view.js";
import { drawInstruments } from "./instruments.js";
import { drawTitleScreen, drawPauseScreen, drawDebriefScreen, menuButtons } from "./screens.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusLine = document.getElementById("status");
const input = createInput(canvas);
const audio = createAudio();
const progress = loadProgress();
progress.routes = progress.routes || {};

const params = new URLSearchParams(location.search);
const shotName = params.get("shot");

const game = {
  mode: "menu", // menu | flying | paused | debrief
  routeNumber: clamp(Number(params.get("route")) || dailyRouteNumber(), 1, ROUTE_COUNT),
  aircraftIndex: 0,
  cameraMode: "chase",
  world: null,
  flight: null,
  mission: null,
  time: 0,
  debriefTimer: 0,
  progressSaved: false,
};

function selectedAircraft() {
  return AIRCRAFT[game.aircraftIndex];
}

function loadRouteBackdrop() {
  game.world = generateWorld(game.routeNumber);
  game.flight = createFlightState(game.world, selectedAircraft());
  game.flight.y = 660;
  game.flight.speed = 74;
  game.mission = createMission(game.world);
}

function startSortie() {
  if (totalStars(progress) < selectedAircraft().unlockStars) {
    game.aircraftIndex = 0; // locked hangar slot: fall back to the trainer
  }
  game.world = generateWorld(game.routeNumber);
  game.flight = createFlightState(game.world, selectedAircraft());
  game.mission = createMission(game.world);
  game.cameraMode = "chase";
  game.mode = "flying";
  game.progressSaved = false;
  statusLine.textContent = `Route ${game.routeNumber}: ${game.world.catalogue.mission}. Fly through ring 1.`;
}

function changeRoute(delta) {
  game.routeNumber = ((game.routeNumber - 1 + delta + ROUTE_COUNT) % ROUTE_COUNT) + 1;
  loadRouteBackdrop();
}

function changeAircraft(delta) {
  game.aircraftIndex = (game.aircraftIndex + delta + AIRCRAFT.length) % AIRCRAFT.length;
  if (game.flight) game.flight.fuel = selectedAircraft().fuel;
}

// Deterministic scenes for screenshots: fixed route, pose and clock, flown
// by the same renderer and instruments as the live game.
function setupShotScene(name) {
  game.routeNumber = 7;
  game.aircraftIndex = 4; // Falcon Racer, red paint reads at thumbnail size
  game.world = generateWorld(game.routeNumber);
  game.world.timeOfDay = "Golden Hour";
  game.world.catalogue.timeOfDay = "Golden Hour";
  game.flight = createFlightState(game.world, selectedAircraft());
  game.mission = createMission(game.world);
  game.time = 14.25;
  const flight = game.flight;
  const mission = game.mission;
  if (name === "cover" || name === "ring") {
    const ringIndex = name === "cover" ? 3 : 5;
    const ring = game.world.rings[ringIndex];
    const back = name === "cover" ? 720 : 430;
    flight.x = ring.x - Math.sin(ring.heading) * back;
    flight.z = ring.z - Math.cos(ring.heading) * back;
    flight.y = ring.y + (name === "cover" ? 42 : 6);
    flight.heading = ring.heading;
    flight.roll = name === "cover" ? -0.2 : 0.14;
    flight.rollVisual = flight.roll;
    flight.pitch = 0.03;
    flight.speed = 88;
    flight.throttle = 0.82;
    flight.verticalSpeed = 2.4;
    mission.nextRing = ringIndex;
    mission.ringsPassed = ringIndex;
    mission.combo = 3;
    mission.bestCombo = 3;
    mission.score = 6840;
    mission.elapsed = 96;
    game.world.rings.forEach((r, i) => { r.passed = i < ringIndex; });
    mission.messages = [{ text: `Ring ${ringIndex}/${game.world.rings.length}  +1,090  CENTRE!`, tone: "good", age: 0.6 }];
    game.cameraMode = name === "cover" ? "chase" : "cockpit";
    game.mode = "flying";
  } else if (name === "landing") {
    const runway = game.world.runway;
    flight.x = runway.x - Math.sin(runway.heading) * (runway.length / 2 + 760)
      - Math.cos(runway.heading) * 265;
    flight.z = runway.z - Math.cos(runway.heading) * (runway.length / 2 + 760)
      + Math.sin(runway.heading) * 265;
    flight.y = runway.elevation + 118;
    flight.heading = runway.heading + 0.09;
    flight.roll = 0.05;
    flight.rollVisual = 0.05;
    flight.pitch = -0.06;
    flight.speed = 46;
    flight.throttle = 0.34;
    flight.verticalSpeed = -3.1;
    flight.gearDown = true;
    flight.flaps = 1;
    mission.phase = "landing";
    mission.nextRing = game.world.rings.length;
    mission.ringsPassed = game.world.rings.length;
    mission.dropsDelivered = game.world.dropZones.length;
    mission.photosTaken = game.world.photoPoints.length;
    mission.cargoAboard = 0;
    mission.score = 18240;
    mission.elapsed = 238;
    game.world.rings.forEach((r) => { r.passed = true; });
    game.world.dropZones.forEach((z) => { z.delivered = true; });
    game.world.photoPoints.forEach((p) => { p.taken = true; });
    mission.messages = [{ text: `Final approach — ${runway.name}, gear down, full flap`, tone: "info", age: 0.4 }];
    game.cameraMode = "chase";
    game.mode = "flying";
  } else if (name === "chart") {
    game.aircraftIndex = 1; // Kestrel Scout, unlocked from the start
    const ring = game.world.rings[2];
    flight.x = ring.x - Math.sin(ring.heading) * 900;
    flight.z = ring.z - Math.cos(ring.heading) * 900;
    flight.y = ring.y + 120;
    flight.heading = ring.heading;
    flight.roll = -0.16;
    flight.rollVisual = -0.16;
    flight.speed = 82;
    flight.throttle = 0.78;
    game.mode = "menu";
  }
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function viewState() {
  return {
    width: canvas.clientWidth,
    height: canvas.clientHeight,
    world: game.world,
    flight: game.flight,
    mission: game.mission,
    aircraft: selectedAircraft(),
    time: game.time,
    cameraMode: game.cameraMode,
  };
}

function renderFrame() {
  const view = viewState();
  drawWorldView(ctx, view);
  if (game.cameraMode === "cockpit" && game.mode !== "menu") {
    drawCockpitFrame(ctx, view, selectedAircraft());
  } else {
    drawChaseAircraft(ctx, view, selectedAircraft());
  }
  if (game.mode === "menu") {
    drawTitleScreen(ctx, view, game, progress);
  } else {
    drawInstruments(ctx, view);
    if (game.mode === "paused") drawPauseScreen(ctx, view);
    if (game.mode === "debrief") drawDebriefScreen(ctx, view, progress);
  }
}

function handleMenuInput(controls) {
  if (controls.actions.prevRoute) changeRoute(-1);
  if (controls.actions.nextRoute) changeRoute(1);
  if (controls.actions.prevAircraft) changeAircraft(-1);
  if (controls.actions.nextAircraft) changeAircraft(1);
  if (controls.actions.confirm) startSortie();
  if (controls.click) {
    const px = controls.click.x * canvas.clientWidth;
    const py = controls.click.y * canvas.clientHeight;
    for (const button of menuButtons(canvas.clientWidth, canvas.clientHeight)) {
      if (px < button.x || px > button.x + button.w || py < button.y || py > button.y + button.h) continue;
      if (button.id === "fly") startSortie();
      else if (button.id === "daily") { game.routeNumber = dailyRouteNumber(); loadRouteBackdrop(); }
      else if (button.id === "prev-route") changeRoute(-1);
      else if (button.id === "next-route") changeRoute(1);
      else if (button.id === "prev-aircraft") changeAircraft(-1);
      else if (button.id === "next-aircraft") changeAircraft(1);
    }
  }
}

function updateFlying(controls, dt) {
  const flight = game.flight;
  if (controls.actions.togglePause) { game.mode = "paused"; return; }
  if (controls.actions.restart) { startSortie(); return; }
  if (controls.actions.toggleCamera) {
    game.cameraMode = game.cameraMode === "chase" ? "cockpit" : "chase";
  }
  if (controls.actions.toggleFlaps) {
    flight.flaps = flight.flaps >= 1 ? 0 : flight.flaps + 0.5;
  }
  if (controls.actions.toggleGear) flight.gearDown = !flight.gearDown;
  flight.braking = controls.actions.braking;

  const events = stepFlight(flight, selectedAircraft(), game.world, controls, dt);
  const missionEvents = stepMission(game.mission, game.world, flight, dt, controls.actions);
  for (const event of [...events, ...missionEvents]) audio.playEvent(event);
  audio.updateEngine(flight.throttle, flight.speed, selectedAircraft().kind, true);

  if (game.mission.finished) {
    game.debriefTimer += dt;
    if (game.debriefTimer > 1.4 && !game.progressSaved) {
      game.progressSaved = true;
      const record = progress.routes[game.routeNumber] || { best: 0, stars: 0 };
      record.best = Math.max(record.best, game.mission.score);
      if (game.mission.landingGrade) {
        record.stars = Math.max(record.stars, game.mission.landingGrade.stars);
      }
      progress.routes[game.routeNumber] = record;
      saveProgress(progress);
      game.mode = "debrief";
      statusLine.textContent = `${game.mission.finishReason}. Score ${game.mission.score}.`;
    }
  } else {
    game.debriefTimer = 0;
  }
}

function updateMenuBackdrop(dt) {
  // Gentle autopilot so the title screen shows the living archipelago.
  const flight = game.flight;
  flight.heading = Math.PI / 2 + Math.sin(game.time * 0.11) * 0.34;
  flight.roll = Math.cos(game.time * 0.11) * 0.24;
  flight.rollVisual = flight.roll;
  flight.pitch = Math.sin(game.time * 0.23) * 0.05;
  flight.x += Math.sin(flight.heading) * flight.speed * dt;
  flight.z += Math.cos(flight.heading) * flight.speed * dt;
  flight.y = 660 + Math.sin(game.time * 0.17) * 90;
  flight.propAngle += dt * 30;
  if (flight.x > 9800 || Math.abs(flight.z) > 9800) loadRouteBackdrop();
  audio.updateEngine(0, 0, "prop", false);
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  const controls = input.readControls();
  if (controls.click || controls.actions.confirm) audio.ensureStarted();

  if (shotName) {
    renderFrame(); // frozen deterministic scene
    requestAnimationFrame(frame);
    return;
  }
  game.time += dt;
  if (game.mode === "menu") {
    handleMenuInput(controls);
    if (game.mode === "menu") updateMenuBackdrop(dt);
  } else if (game.mode === "flying") {
    updateFlying(controls, dt);
  } else if (game.mode === "paused") {
    if (controls.actions.togglePause) game.mode = "flying";
    if (controls.actions.restart) startSortie();
  } else if (game.mode === "debrief") {
    if (controls.actions.confirm || controls.actions.restart) startSortie();
    if (controls.actions.nextRoute) { changeRoute(1); game.mode = "menu"; }
    if (controls.actions.prevRoute) { changeRoute(-1); game.mode = "menu"; }
  }
  renderFrame();
  requestAnimationFrame(frame);
}

if (shotName) setupShotScene(shotName);
else loadRouteBackdrop();

// Probe for automated play-testing: read-only view of the live state.
window.__skybound = {
  get mode() { return game.mode; },
  get flight() { return game.flight; },
  get mission() { return game.mission; },
  get world() { return game.world; },
  start: startSortie,
};
requestAnimationFrame(frame);
