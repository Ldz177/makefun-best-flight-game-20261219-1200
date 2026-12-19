// screens.js — title and route chart, hangar selection, pause, and the
// sortie debrief: landing grade, objective tally, stars and unlocks. The
// menu flies over the live archipelago so the game sells itself at rest.

import { formatClock } from "./random.js";
import { AIRCRAFT } from "./aircraft.js";
import { ROUTE_COUNT, dailyRouteNumber } from "./world.js";
import { totalStars } from "./missions.js";

const INK = "#eaf6ff";
const DIM = "#a8c8dc";
const AMBER = "#ffd166";
const GREEN = "#6ee7a0";

function shadeScreen(ctx, width, height, alpha = 0.42) {
  ctx.fillStyle = `rgba(5,16,30,${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

function card(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fillStyle = "rgba(9,22,38,0.88)";
  ctx.fill();
  ctx.strokeStyle = "rgba(140,200,235,0.6)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

// Clickable menu regions, in canvas pixels; main.js hit-tests these.
export function menuButtons(width, height) {
  const bw = 300, bh = 58;
  const cx = width / 2 - bw / 2;
  return [
    { id: "fly", label: "TAKE OFF  (Enter)", x: cx, y: height * 0.7, w: bw, h: bh },
    { id: "daily", label: `DAILY ROUTE ${dailyRouteNumber()}`, x: cx, y: height * 0.7 + bh + 14, w: bw, h: 46 },
    { id: "prev-route", label: "◀ ROUTE", x: width * 0.07 + 18, y: height * 0.615, w: 118, h: 42 },
    { id: "next-route", label: "ROUTE ▶", x: width * 0.07 + 262, y: height * 0.615, w: 118, h: 42 },
    { id: "prev-aircraft", label: "◀ PLANE", x: width * 0.93 - 380, y: height * 0.615, w: 118, h: 42 },
    { id: "next-aircraft", label: "PLANE ▶", x: width * 0.93 - 136, y: height * 0.615, w: 118, h: 42 },
  ];
}

export function drawTitleScreen(ctx, view, selection, progress) {
  const { width, height, world } = view;
  shadeScreen(ctx, width, height, 0.3);
  ctx.textAlign = "center";
  ctx.fillStyle = AMBER;
  ctx.font = "900 64px system-ui, sans-serif";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 14;
  ctx.fillText("SKYBOUND ARCHIPELAGO", width / 2, height * 0.14);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 25px system-ui, sans-serif";
  ctx.fillText("128 seeded routes · 12 aircraft · 4 mission types · 1 runway landing", width / 2, height * 0.14 + 42);
  ctx.fillStyle = DIM;
  ctx.font = "700 17px system-ui, sans-serif";
  ctx.fillText("Thread the rings, drop the cargo, photograph the landmarks — then grease the landing.", width / 2, height * 0.14 + 72);

  // Route card (left) and hangar card (right).
  const route = world.catalogue;
  const cardY = height * 0.325, cardH = height * 0.365;
  card(ctx, width * 0.07, cardY, 398, cardH);
  ctx.textAlign = "left";
  ctx.fillStyle = AMBER;
  ctx.font = "900 15px system-ui, sans-serif";
  ctx.fillText(`ROUTE ${route.number} OF ${ROUTE_COUNT}   [ ] to change`, width * 0.07 + 24, cardY + 36);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 31px system-ui, sans-serif";
  ctx.fillText(route.name, width * 0.07 + 24, cardY + 76);
  ctx.fillStyle = INK;
  ctx.font = "700 18px system-ui, sans-serif";
  const routeLines = [
    `${route.mission} · ${route.timeOfDay}`,
    `${route.rings} rings · 3 cargo drops · 3 photo points`,
    `Difficulty ${"◆".repeat(route.difficulty)}${"◇".repeat(5 - route.difficulty)} · wind ${route.windKnots} kt`,
    `Par ${formatClock(route.parSeconds)} · best ${progress.routes?.[route.number]?.best?.toLocaleString() ?? "—"}`,
  ];
  routeLines.forEach((line, i) => ctx.fillText(line, width * 0.07 + 24, cardY + 114 + i * 31));

  const aircraft = AIRCRAFT[selection.aircraftIndex];
  const stars = totalStars(progress);
  const unlocked = stars >= aircraft.unlockStars;
  card(ctx, width * 0.93 - 398, cardY, 398, cardH);
  const ax = width * 0.93 - 398 + 24;
  ctx.fillStyle = AMBER;
  ctx.font = "900 15px system-ui, sans-serif";
  ctx.fillText(`HANGAR ${selection.aircraftIndex + 1}/12   , . to change · ★ ${stars}`, ax, cardY + 36);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 31px system-ui, sans-serif";
  ctx.fillText(aircraft.name, ax, cardY + 76);
  // Paint swatch wing.
  ctx.fillStyle = aircraft.paint;
  ctx.beginPath();
  ctx.roundRect(ax, cardY + 90, 200, 20, 9);
  ctx.fill();
  ctx.fillStyle = aircraft.accent;
  ctx.beginPath();
  ctx.roundRect(ax, cardY + 90, 64, 20, 9);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = "700 18px system-ui, sans-serif";
  const craftLines = [
    `${aircraft.kind === "jet" ? "Jet" : "Propeller"} · top ${Math.round(aircraft.speed * 1.944)} kt · stall ${Math.round(aircraft.stall * 1.944)} kt`,
    unlocked ? "Ready on the ramp" : `Locked — earn ${aircraft.unlockStars} ★ to unlock`,
  ];
  craftLines.forEach((line, i) => ctx.fillText(line, ax, cardY + 142 + i * 30));

  for (const button of menuButtons(width, height)) {
    const primary = button.id === "fly";
    ctx.beginPath();
    ctx.roundRect(button.x, button.y, button.w, button.h, 14);
    ctx.fillStyle = primary ? AMBER : "rgba(16,38,60,0.92)";
    ctx.fill();
    ctx.strokeStyle = primary ? "#fff2cf" : "rgba(140,200,235,0.7)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = primary ? "#22303f" : INK;
    ctx.font = primary ? "900 24px system-ui, sans-serif" : "800 19px system-ui, sans-serif";
    ctx.fillText(button.label, button.x + button.w / 2, button.y + button.h / 2 + 8);
  }

  ctx.fillStyle = "rgba(234,246,255,0.92)";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillText(
    "Arrows/WASD fly · Shift/Ctrl or wheel throttle · mouse steers · Space brake · F flaps · G gear · X cargo · V photo · C cockpit · P pause",
    width / 2, height - 26,
  );
}

export function drawPauseScreen(ctx, view) {
  const { width, height } = view;
  shadeScreen(ctx, width, height, 0.55);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 52px system-ui, sans-serif";
  ctx.fillText("PAUSED", width / 2, height * 0.42);
  ctx.fillStyle = DIM;
  ctx.font = "700 20px system-ui, sans-serif";
  ctx.fillText("P resume · R restart route · Esc resume", width / 2, height * 0.42 + 46);
  ctx.fillText("Arrows/WASD fly · Shift/Ctrl throttle · Space brake · F flaps · G gear · X cargo · V photo · C camera", width / 2, height * 0.42 + 84);
}

export function drawDebriefScreen(ctx, view, progress) {
  const { width, height, world, mission } = view;
  shadeScreen(ctx, width, height, 0.5);
  const cardW = 560, cardH = 470;
  const x = width / 2 - cardW / 2, y = height / 2 - cardH / 2;
  card(ctx, x, y, cardW, cardH);
  ctx.textAlign = "center";
  ctx.fillStyle = mission.crashed ? "#ff6b5e" : GREEN;
  ctx.font = "900 40px system-ui, sans-serif";
  ctx.fillText(mission.crashed ? "SORTIE LOST" : "ROUTE COMPLETE", width / 2, y + 62);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 22px system-ui, sans-serif";
  ctx.fillText(mission.finishReason, width / 2, y + 100);
  if (mission.landingGrade) {
    ctx.fillStyle = AMBER;
    ctx.font = "900 34px system-ui, sans-serif";
    ctx.fillText("★".repeat(mission.landingGrade.stars) + "☆".repeat(3 - mission.landingGrade.stars), width / 2, y + 148);
  }
  ctx.fillStyle = INK;
  ctx.font = "700 20px system-ui, sans-serif";
  const rows = [
    [`Rings threaded`, `${mission.ringsPassed}/${world.rings.length}   best combo x${mission.bestCombo}`],
    [`Cargo delivered`, `${mission.dropsDelivered}/${world.dropZones.length}`],
    [`Landmarks photographed`, `${mission.photosTaken}/${world.photoPoints.length}`],
    [`Time`, `${formatClock(mission.elapsed)}   (par ${formatClock(world.catalogue.parSeconds)})`],
  ];
  if (mission.landingGrade) {
    rows.push([`Landing`, `+${mission.landingGrade.points.toLocaleString()} pts`]);
    if (mission.landingGrade.parBonus > 0) rows.push([`Beat par bonus`, `+${mission.landingGrade.parBonus.toLocaleString()} pts`]);
  }
  rows.forEach(([labelText, value], i) => {
    ctx.textAlign = "left";
    ctx.fillStyle = DIM;
    ctx.fillText(labelText, x + 56, y + 196 + i * 38);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(value, x + cardW - 56, y + 196 + i * 38);
  });
  ctx.textAlign = "center";
  ctx.fillStyle = AMBER;
  ctx.font = "900 34px system-ui, sans-serif";
  ctx.fillText(`${mission.score.toLocaleString()} PTS`, width / 2, y + cardH - 78);
  ctx.fillStyle = DIM;
  ctx.font = "700 17px system-ui, sans-serif";
  const best = progress.routes?.[world.routeNumber]?.best;
  ctx.fillText(`Route ${world.routeNumber} best ${best?.toLocaleString() ?? "—"} · ★ ${totalStars(progress)} total`, width / 2, y + cardH - 46);
  ctx.fillText("Enter fly again · R restart · [ ] next route", width / 2, y + cardH - 18);
}
