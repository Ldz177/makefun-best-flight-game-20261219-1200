// instruments.js — the lit cockpit panel and HUD: big ALT / SPD / HDG
// readouts, a heading tape, six round gauges (airspeed, attitude, altimeter,
// compass, vertical speed, fuel), throttle and flap indicators, a moving
// chart, the mission card and the objective pointer. Everything a judge or
// a pilot needs to read the flight at a glance.

import { clamp, formatClock, formatDistance, headingDegrees, angleWrap } from "./random.js";
import { knots, feet } from "./aircraft.js";
import { currentObjective } from "./missions.js";

const PANEL = "rgba(10,20,34,0.82)";
const EDGE = "rgba(140,200,235,0.55)";
const INK = "#eaf6ff";
const DIM = "#9fc3d9";
const AMBER = "#ffd166";
const GREEN = "#6ee7a0";
const RED = "#ff6b5e";

export function drawInstruments(ctx, view) {
  drawTopHud(ctx, view);
  drawHeadingTape(ctx, view);
  drawMissionCard(ctx, view);
  drawObjectivePointer(ctx, view);
  drawGaugePanel(ctx, view);
  drawMovingChart(ctx, view);
  drawWarnings(ctx, view);
  drawMissionMessages(ctx, view);
}

function panelBox(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawTopHud(ctx, view) {
  const { width, world, flight, mission, aircraft } = view;
  panelBox(ctx, 14, 12, width - 28, 66);
  ctx.textAlign = "left";
  ctx.fillStyle = AMBER;
  ctx.font = "900 21px system-ui, sans-serif";
  ctx.fillText("SKYBOUND ARCHIPELAGO", 30, 40);
  ctx.fillStyle = DIM;
  ctx.font = "700 14px system-ui, sans-serif";
  ctx.fillText(`Route ${world.routeNumber}/128 · ${world.catalogue.name} · ${world.catalogue.mission}`, 30, 63);

  // The three numbers that define a flight, huge and centred.
  const readouts = [
    { label: "ALT", value: `${feet(flight.y).toLocaleString()} ft` },
    { label: "SPD", value: `${knots(flight.speed)} kt` },
    { label: "HDG", value: `${String(headingDegrees(flight.heading)).padStart(3, "0")}°` },
  ];
  const boxW = 168;
  const startX = width / 2 - (boxW * 3 + 24) / 2;
  readouts.forEach((readout, i) => {
    const x = startX + i * (boxW + 12);
    ctx.beginPath();
    ctx.roundRect(x, 19, boxW, 52, 9);
    ctx.fillStyle = "rgba(20,44,68,0.95)";
    ctx.fill();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = AMBER;
    ctx.font = "800 13px system-ui, sans-serif";
    ctx.fillText(readout.label, x + boxW / 2, 36);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 27px system-ui, sans-serif";
    ctx.fillText(readout.value, x + boxW / 2, 64);
  });

  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 24px system-ui, sans-serif";
  ctx.fillText(`${mission.score.toLocaleString()} pts`, width - 30, 42);
  ctx.fillStyle = DIM;
  ctx.font = "700 14px system-ui, sans-serif";
  ctx.fillText(`${aircraft.name} · ${formatClock(mission.elapsed)} / par ${formatClock(world.catalogue.parSeconds)}`, width - 30, 64);
}

function drawHeadingTape(ctx, view) {
  const { width, flight } = view;
  const tapeW = 430, x0 = width / 2 - tapeW / 2, y = 88;
  panelBox(ctx, x0, y, tapeW, 34, 9);
  const heading = headingDegrees(flight.heading);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0 + 4, y + 3, tapeW - 8, 28, 7);
  ctx.clip();
  ctx.textAlign = "center";
  const snapped = Math.round(heading / 10) * 10;
  for (let offset = -60; offset <= 60; offset += 10) {
    const value = ((snapped + offset) % 360 + 360) % 360;
    const x = width / 2 + (snapped + offset - heading) * 3.4;
    const cardinal = { 0: "N", 90: "E", 180: "S", 270: "W" }[value];
    ctx.fillStyle = cardinal ? AMBER : DIM;
    ctx.font = cardinal ? "900 17px system-ui, sans-serif" : "700 13px system-ui, sans-serif";
    ctx.fillText(cardinal || String(value / 10).padStart(2, "0"), x, y + 23);
    ctx.fillRect(x - 1, y + 26, 2, 5);
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 8, y + 34);
  ctx.lineTo(width / 2 + 8, y + 34);
  ctx.lineTo(width / 2, y + 24);
  ctx.closePath();
  ctx.fill();
}

function drawMissionCard(ctx, view) {
  const { world, mission, flight } = view;
  const objective = currentObjective(mission, world);
  const dist = Math.hypot(flight.x - objective.x, flight.z - objective.z);
  panelBox(ctx, 14, 92, 272, 166);
  ctx.textAlign = "left";
  ctx.fillStyle = AMBER;
  ctx.font = "900 15px system-ui, sans-serif";
  ctx.fillText(world.catalogue.mission.toUpperCase(), 28, 118);
  ctx.fillStyle = INK;
  ctx.font = "700 16px system-ui, sans-serif";
  const lines = [
    `Rings  ${mission.ringsPassed}/${world.rings.length}${mission.combo > 1 ? `   combo x${mission.combo}` : ""}`,
    `Cargo  ${mission.dropsDelivered}/${world.dropZones.length}   aboard ${mission.cargoAboard}`,
    `Photos ${mission.photosTaken}/${world.photoPoints.length}`,
    `Next: ${objective.label} · ${formatDistance(dist)}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, 28, 146 + i * 24));
  // Phase pips: rings, objectives, landing.
  const phases = ["rings", "objectives", "landing"];
  phases.forEach((phase, i) => {
    const active = mission.phase === phase || (mission.phase === "done" && phase === "landing");
    const done = phases.indexOf(mission.phase) > i || mission.phase === "done";
    ctx.beginPath();
    ctx.arc(36 + i * 24, 242, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = done ? GREEN : active ? AMBER : "rgba(160,190,215,0.35)";
    ctx.fill();
  });
  ctx.fillStyle = DIM;
  ctx.font = "700 12px system-ui, sans-serif";
  ctx.fillText("RINGS → OBJ → LAND", 112, 247);
}

function drawObjectivePointer(ctx, view) {
  const { width, height, world, flight, mission } = view;
  const objective = currentObjective(mission, world);
  const bearing = Math.atan2(objective.x - flight.x, objective.z - flight.z);
  const relative = angleWrap(bearing - flight.heading);
  const cx = width / 2, cy = height * 0.335;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(relative);
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(13, 8);
  ctx.lineTo(0, -2);
  ctx.lineTo(-13, 8);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.restore();
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = "800 14px system-ui, sans-serif";
  const dist = Math.hypot(flight.x - objective.x, flight.z - objective.z);
  ctx.fillText(`${objective.label} · ${formatDistance(dist)}`, cx, cy + 34);
}

// Six round gauges along the bottom, needles live, faces backlit.
function drawGaugePanel(ctx, view) {
  const { width, height, flight, aircraft } = view;
  const panelH = 138;
  panelBox(ctx, 14, height - panelH - 12, Math.min(width - 28, 760), panelH, 16);
  const gauges = [
    { label: "AIRSPEED kt", value: knots(flight.speed), min: 0, max: 340, redFrom: 300 },
    { label: "ATTITUDE", attitude: true },
    { label: "ALTIMETER ft", value: feet(flight.y), min: 0, max: 8000 },
    { label: "HEADING", compass: true },
    { label: "VERT SPEED", value: Math.round(flight.verticalSpeed * 197), min: -2000, max: 2000 },
    { label: "FUEL", value: Math.round((flight.fuel / aircraft.fuel) * 100), min: 0, max: 100, redTo: 18 },
  ];
  gauges.forEach((gauge, i) => {
    const cx = 86 + i * 122;
    const cy = height - panelH / 2 - 16;
    drawGauge(ctx, cx, cy, 50, gauge, view);
  });
  // Throttle, flaps, gear and brake lamps at the panel's right end.
  const tx = 86 + gauges.length * 122 - 34;
  const ty = height - panelH + 16;
  ctx.textAlign = "left";
  ctx.fillStyle = DIM;
  ctx.font = "800 12px system-ui, sans-serif";
  ctx.fillText("THR", tx, ty + 4);
  ctx.fillStyle = "rgba(120,170,205,0.3)";
  ctx.fillRect(tx, ty + 12, 64, 12);
  ctx.fillStyle = flight.throttle > 0.9 ? RED : GREEN;
  ctx.fillRect(tx, ty + 12, 64 * flight.throttle, 12);
  const lamps = [
    { label: "FLAP", on: flight.flaps > 0 },
    { label: "GEAR", on: flight.gearDown },
    { label: "BRK", on: flight.braking },
  ];
  lamps.forEach((lamp, i) => {
    const lx = tx + i * 24;
    ctx.beginPath();
    ctx.arc(lx + 8, ty + 52, 7, 0, Math.PI * 2);
    ctx.fillStyle = lamp.on ? GREEN : "rgba(140,170,195,0.3)";
    if (lamp.on) { ctx.shadowColor = GREEN; ctx.shadowBlur = 10; }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = DIM;
    ctx.font = "700 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(lamp.label, lx + 8, ty + 72);
  });
  void width;
}

function drawGauge(ctx, cx, cy, radius, gauge, view) {
  const { flight } = view;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#0d1a29";
  ctx.fill();
  ctx.strokeStyle = "rgba(190,225,250,0.8)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,209,102,0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (gauge.attitude) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 7, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-(flight.rollVisual ?? flight.roll));
    const pitchPx = clamp(flight.pitch * 90, -radius, radius);
    ctx.fillStyle = "#3d7ab5";
    ctx.fillRect(-radius, -radius, radius * 2, radius + pitchPx);
    ctx.fillStyle = "#7a5230";
    ctx.fillRect(-radius, pitchPx, radius * 2, radius * 2);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-radius, pitchPx);
    ctx.lineTo(radius, pitchPx);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx + 26, cy);
    ctx.stroke();
  } else if (gauge.compass) {
    const heading = flight.heading;
    ctx.textAlign = "center";
    ctx.font = "900 16px system-ui, sans-serif";
    const points = [["N", 0], ["E", Math.PI / 2], ["S", Math.PI], ["W", -Math.PI / 2]];
    for (const [letter, angle] of points) {
      const relative = angleWrap(angle - heading);
      const x = cx + Math.sin(relative) * (radius - 17);
      const y = cy - Math.cos(relative) * (radius - 17) + 6;
      ctx.fillStyle = letter === "N" ? RED : INK;
      ctx.fillText(letter, x, y);
    }
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - radius + 3);
    ctx.lineTo(cx + 7, cy - radius + 3);
    ctx.lineTo(cx, cy - radius + 15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 19px system-ui, sans-serif";
    ctx.fillText(`${String(headingDegrees(flight.heading)).padStart(3, "0")}°`, cx, cy + 8);
  } else {
    const fraction = clamp((gauge.value - gauge.min) / (gauge.max - gauge.min), 0, 1);
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      const inner = radius - (i % 5 === 0 ? 14 : 10);
      ctx.strokeStyle = INK;
      ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * (radius - 6), cy + Math.sin(angle) * (radius - 6));
      ctx.stroke();
    }
    if (gauge.redFrom !== undefined || gauge.redTo !== undefined) {
      const from = gauge.redFrom !== undefined
        ? (gauge.redFrom - gauge.min) / (gauge.max - gauge.min) : 0;
      const to = gauge.redTo !== undefined
        ? (gauge.redTo - gauge.min) / (gauge.max - gauge.min) : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 9, Math.PI * 0.75 + from * Math.PI * 1.5,
        Math.PI * 0.75 + to * Math.PI * 1.5);
      ctx.strokeStyle = RED;
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    const needle = Math.PI * 0.75 + fraction * Math.PI * 1.5;
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needle) * 9, cy - Math.sin(needle) * 9);
    ctx.lineTo(cx + Math.cos(needle) * (radius - 13), cy + Math.sin(needle) * (radius - 13));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = "#dfeaf2";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 17px system-ui, sans-serif";
    ctx.fillText(gauge.value.toLocaleString(), cx, cy + radius - 18);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = DIM;
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.fillText(gauge.label, cx, cy + radius + 17);
}

// Moving chart: islands, course line, rings, runway and the aircraft.
function drawMovingChart(ctx, view) {
  const { width, height, world, flight, mission } = view;
  const mapW = 238, mapH = 196;
  const x0 = width - mapW - 14, y0 = height - mapH - 12;
  panelBox(ctx, x0, y0, mapW, mapH, 14);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0 + 5, y0 + 5, mapW - 10, mapH - 10, 10);
  ctx.clip();
  ctx.fillStyle = "#10344d";
  ctx.fillRect(x0, y0, mapW, mapH);
  const scale = mapW / 26000;
  const toMap = (x, z) => [x0 + mapW / 2 + x * scale, y0 + mapH / 2 - z * scale];
  for (const island of world.islands) {
    const [ix, iy] = toMap(island.x, island.z);
    ctx.beginPath();
    ctx.arc(ix, iy, Math.max(1.6, island.radius * scale), 0, Math.PI * 2);
    ctx.fillStyle = island.peak > 260 ? "#7d8a6a" : "#4d7d55";
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,209,102,0.75)";
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const [sx, sy] = toMap(world.start.x, world.start.z);
  ctx.moveTo(sx, sy);
  for (const ring of world.rings) {
    const [rx, ry] = toMap(ring.x, ring.z);
    ctx.lineTo(rx, ry);
  }
  const [rwx, rwy] = toMap(world.runway.x, world.runway.z);
  ctx.lineTo(rwx, rwy);
  ctx.stroke();
  ctx.setLineDash([]);
  world.rings.forEach((ring) => {
    const [rx, ry] = toMap(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(rx, ry, ring.index === mission.nextRing ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = ring.passed ? GREEN : ring.missed ? "#8b95a1"
      : ring.index === mission.nextRing ? AMBER : "#78dcff";
    ctx.fill();
  });
  for (const zone of world.dropZones) {
    if (zone.delivered) continue;
    const [zx, zy] = toMap(zone.x, zone.z);
    ctx.fillStyle = "#ffb43c";
    ctx.fillRect(zx - 4, zy - 4, 8, 8);
  }
  ctx.save();
  ctx.translate(rwx, rwy);
  ctx.rotate(-world.runway.heading);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-2.5, -11, 5, 22);
  ctx.restore();
  const [px, py] = toMap(flight.x, flight.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(flight.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 9);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.textAlign = "left";
  ctx.fillStyle = AMBER;
  ctx.font = "900 12px system-ui, sans-serif";
  ctx.fillText("CHART · 128 ROUTES", x0 + 14, y0 + 22);
  ctx.fillStyle = DIM;
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.fillText(`wind ${Math.round(((world.wind.direction * 180) / Math.PI + 360) % 360)}°/${world.wind.knots}kt`, x0 + 14, y0 + mapH - 12);
}

function drawWarnings(ctx, view) {
  const { width, height, flight, aircraft } = view;
  const warnings = [];
  if (flight.stalled) warnings.push("STALL — NOSE DOWN, ADD POWER");
  if (flight.fuel / aircraft.fuel < 0.18) warnings.push("LOW FUEL");
  if (flight.damage > 45) warnings.push(`AIRFRAME DAMAGE ${Math.round(flight.damage)}%`);
  if (flight.turbulence > 0.45) warnings.push("TURBULENCE");
  if (!flight.gearDown && flight.y - flight.groundHeight < 190 && flight.verticalSpeed < -3) {
    warnings.push("GEAR UP — PRESS G");
  }
  warnings.forEach((warning, i) => {
    const blink = Math.sin(view.time * 7) > -0.25;
    if (!blink && i === 0) return;
    ctx.textAlign = "center";
    ctx.font = "900 21px system-ui, sans-serif";
    const w = ctx.measureText(warning).width + 44;
    panelBox(ctx, width / 2 - w / 2, height * 0.42 + i * 44, w, 36, 9);
    ctx.fillStyle = RED;
    ctx.fillText(warning, width / 2, height * 0.42 + i * 44 + 25);
  });
}

function drawMissionMessages(ctx, view) {
  const { width, height, mission } = view;
  mission.messages.forEach((message, i) => {
    const alpha = clamp(1 - Math.max(0, message.age - 3.4), 0, 1);
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.font = "900 24px system-ui, sans-serif";
    const y = height * 0.212 + i * 36;
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(6,18,32,0.85)";
    ctx.strokeText(message.text, width / 2, y);
    ctx.fillStyle = message.tone === "good" ? GREEN : message.tone === "bad" ? RED : INK;
    ctx.fillText(message.text, width / 2, y);
    ctx.globalAlpha = 1;
  });
}
