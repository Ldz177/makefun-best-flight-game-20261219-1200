// aircraft-view.js — the aircraft the pilot actually sees: a built-up chase
// view model (fuselage, canopy, wing with control surfaces, tail, spinning
// prop or jet exhaust, nav lights, gear, contrails) and the cockpit frame
// with glareshield when the camera moves inside.

import { clamp } from "./random.js";

// Chase view: the aircraft sits low-centre, banking and pitching with the
// flight model so every control input is visible on the airframe.
export function drawChaseAircraft(ctx, view, aircraft) {
  const { width, height, flight, time } = view;
  const cx = width / 2 + flight.roll * -width * 0.012;
  const cy = height * 0.7 + flight.pitch * height * 0.1;
  const size = Math.min(width, height) * 0.375;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.roll * 0.82);
  const squash = 1 - Math.abs(flight.pitch) * 0.35;
  ctx.scale(1, squash);

  drawContrails(ctx, view, size);
  drawWing(ctx, aircraft, size, flight);
  drawTail(ctx, aircraft, size, flight);
  drawFuselage(ctx, aircraft, size, flight, time);
  drawCanopy(ctx, aircraft, size);
  if (aircraft.kind === "prop") drawPropeller(ctx, size, flight);
  else drawJetExhaust(ctx, size, flight, time);
  drawNavLights(ctx, size, time);
  if (flight.gearDown) drawLandingGear(ctx, size);
  ctx.restore();
}

function drawWing(ctx, aircraft, size, flight) {
  const span = size * 1.28;
  const rootY = size * 0.02;
  const tipY = -size * 0.1 - Math.abs(flight.roll) * size * 0.05;
  const gradient = ctx.createLinearGradient(-span / 2, 0, span / 2, 0);
  gradient.addColorStop(0, shade(aircraft.paint, 0.72));
  gradient.addColorStop(0.5, aircraft.paint);
  gradient.addColorStop(1, shade(aircraft.paint, 0.72));
  ctx.beginPath();
  ctx.moveTo(-span / 2, tipY);
  ctx.quadraticCurveTo(-span * 0.22, rootY - size * 0.13, -size * 0.09, rootY - size * 0.1);
  ctx.lineTo(size * 0.09, rootY - size * 0.1);
  ctx.quadraticCurveTo(span * 0.22, rootY - size * 0.13, span / 2, tipY);
  ctx.lineTo(span / 2 - size * 0.035, tipY + size * 0.075);
  ctx.quadraticCurveTo(span * 0.2, rootY + size * 0.1, size * 0.1, rootY + size * 0.09);
  ctx.lineTo(-size * 0.1, rootY + size * 0.09);
  ctx.quadraticCurveTo(-span * 0.2, rootY + size * 0.1, -span / 2 + size * 0.035, tipY + size * 0.075);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = "rgba(10,20,34,0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Accent stripes and ailerons that deflect against the roll.
  ctx.fillStyle = aircraft.accent;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * span * 0.3, tipY + size * 0.028);
    ctx.lineTo(side * span * 0.44, tipY + size * 0.012);
    ctx.lineTo(side * span * 0.44, tipY + size * 0.062);
    ctx.lineTo(side * span * 0.3, tipY + size * 0.082);
    ctx.closePath();
    ctx.fill();
    const deflect = flight.roll * side * size * 0.035;
    ctx.fillStyle = shade(aircraft.paint, 0.55);
    ctx.beginPath();
    ctx.moveTo(side * span * 0.34, tipY + size * 0.085);
    ctx.lineTo(side * span * 0.485, tipY + size * 0.07 + deflect);
    ctx.lineTo(side * span * 0.485, tipY + size * 0.105 + deflect);
    ctx.lineTo(side * span * 0.34, tipY + size * 0.115);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = aircraft.accent;
  }
  // Flaps droop visibly when selected.
  if (flight.flaps > 0) {
    ctx.fillStyle = shade(aircraft.paint, 0.5);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * size * 0.12, rootY + size * 0.085);
      ctx.lineTo(side * span * 0.3, tipY + size * 0.1);
      ctx.lineTo(side * span * 0.3, tipY + size * 0.1 + flight.flaps * size * 0.07);
      ctx.lineTo(side * size * 0.12, rootY + size * 0.085 + flight.flaps * size * 0.07);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawTail(ctx, aircraft, size, flight) {
  // Horizontal stabiliser behind the wing, elevator deflecting with pitch.
  const span = size * 0.52;
  const y = size * 0.3;
  ctx.beginPath();
  ctx.moveTo(-span / 2, y);
  ctx.lineTo(-size * 0.05, y - size * 0.045);
  ctx.lineTo(size * 0.05, y - size * 0.045);
  ctx.lineTo(span / 2, y);
  ctx.lineTo(span / 2, y + size * 0.05 + flight.pitch * size * 0.05);
  ctx.lineTo(-span / 2, y + size * 0.05 + flight.pitch * size * 0.05);
  ctx.closePath();
  ctx.fillStyle = shade(aircraft.paint, 0.82);
  ctx.fill();
  ctx.strokeStyle = "rgba(10,20,34,0.4)";
  ctx.stroke();
  // Vertical fin rising toward the camera, rudder stripe in accent paint.
  ctx.beginPath();
  ctx.moveTo(-size * 0.035, y + size * 0.02);
  ctx.quadraticCurveTo(-size * 0.02, y - size * 0.3, size * 0.015, y - size * 0.34);
  ctx.quadraticCurveTo(size * 0.075, y - size * 0.16, size * 0.05, y + size * 0.03);
  ctx.closePath();
  ctx.fillStyle = aircraft.accent;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size * 0.012, y - size * 0.3);
  ctx.quadraticCurveTo(size * 0.055, y - size * 0.15, size * 0.038, y);
  ctx.lineTo(size * 0.005, y);
  ctx.closePath();
  ctx.fillStyle = aircraft.paint;
  ctx.fill();
}

function drawFuselage(ctx, aircraft, size, flight, time) {
  const gradient = ctx.createLinearGradient(-size * 0.14, 0, size * 0.14, 0);
  gradient.addColorStop(0, shade(aircraft.paint, 0.62));
  gradient.addColorStop(0.42, shade(aircraft.paint, 1.12));
  gradient.addColorStop(0.58, aircraft.paint);
  gradient.addColorStop(1, shade(aircraft.paint, 0.58));
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.34); // nose, far ahead
  ctx.quadraticCurveTo(size * 0.085, -size * 0.2, size * 0.105, -size * 0.02);
  ctx.quadraticCurveTo(size * 0.12, size * 0.16, size * 0.055, size * 0.32);
  ctx.quadraticCurveTo(size * 0.03, size * 0.4, 0, size * 0.41);
  ctx.quadraticCurveTo(-size * 0.03, size * 0.4, -size * 0.055, size * 0.32);
  ctx.quadraticCurveTo(-size * 0.12, size * 0.16, -size * 0.105, -size * 0.02);
  ctx.quadraticCurveTo(-size * 0.085, -size * 0.2, 0, -size * 0.34);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = "rgba(10,20,34,0.5)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Cheatline stripe running the length of the hull.
  ctx.strokeStyle = aircraft.accent;
  ctx.lineWidth = size * 0.028;
  ctx.beginPath();
  ctx.moveTo(-size * 0.075, -size * 0.16);
  ctx.quadraticCurveTo(-size * 0.1, size * 0.1, -size * 0.04, size * 0.34);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(size * 0.075, -size * 0.16);
  ctx.quadraticCurveTo(size * 0.1, size * 0.1, size * 0.04, size * 0.34);
  ctx.stroke();
  // Exhaust shimmer and heat haze behind the cowling at high throttle.
  if (flight.throttle > 0.75) {
    ctx.fillStyle = `rgba(255,180,90,${0.1 + 0.08 * Math.sin(time * 31)})`;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.44, size * 0.07, size * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCanopy(ctx, aircraft, size) {
  const gradient = ctx.createLinearGradient(-size * 0.07, -size * 0.2, size * 0.07, size * 0.08);
  gradient.addColorStop(0, "#bfe6f5");
  gradient.addColorStop(0.45, "#2c5f7c");
  gradient.addColorStop(1, "#12283a");
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.21);
  ctx.quadraticCurveTo(size * 0.075, -size * 0.12, size * 0.068, size * 0.02);
  ctx.quadraticCurveTo(size * 0.05, size * 0.1, 0, size * 0.11);
  ctx.quadraticCurveTo(-size * 0.05, size * 0.1, -size * 0.068, size * 0.02);
  ctx.quadraticCurveTo(-size * 0.075, -size * 0.12, 0, -size * 0.21);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = shade(aircraft.paint, 0.5);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-size * 0.032, -size * 0.15);
  ctx.quadraticCurveTo(-size * 0.045, -size * 0.02, -size * 0.03, size * 0.06);
  ctx.stroke();
}

function drawPropeller(ctx, size, flight) {
  const radius = size * 0.34;
  const cy = -size * 0.33;
  // Layered blur disc: a translucent swept disc, concentric speed rings,
  // a bright tip arc, and ghost blades at several angles fading with
  // throttle — a spinning prop, not a static cross.
  const discAlpha = 0.08 + flight.throttle * 0.16;
  ctx.beginPath();
  ctx.ellipse(0, cy, radius, radius * 0.32, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(214,228,238,${discAlpha})`;
  ctx.fill();
  for (const ringT of [0.55, 0.78, 0.97]) {
    ctx.beginPath();
    ctx.ellipse(0, cy, radius * ringT, radius * 0.32 * ringT, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(240,248,252,${0.1 + flight.throttle * 0.22 * ringT})`;
    ctx.lineWidth = ringT > 0.9 ? 3 : 1.6;
    ctx.stroke();
  }
  for (let ghost = 3; ghost >= 0; ghost--) {
    const fade = ghost === 0 ? 0.78 : 0.3 - ghost * 0.07;
    for (const offset of [0, Math.PI]) {
      const angle = flight.propAngle + offset - ghost * 0.42;
      const bx = Math.cos(angle) * radius;
      const by = cy + Math.sin(angle) * radius * 0.32;
      ctx.strokeStyle = `rgba(24,30,38,${fade})`;
      ctx.lineWidth = size * 0.026;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(bx, by);
      ctx.stroke();
      if (ghost === 0) {
        ctx.strokeStyle = "#f4c542";
        ctx.lineWidth = size * 0.028;
        ctx.beginPath();
        ctx.moveTo(bx * 0.86, cy + (by - cy) * 0.86);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
  }
  ctx.beginPath();
  ctx.arc(0, cy, size * 0.035, 0, Math.PI * 2);
  ctx.fillStyle = "#39434e";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-size * 0.012, cy - size * 0.012, size * 0.013, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.fill();
}

function drawJetExhaust(ctx, size, flight, time) {
  const flame = size * (0.12 + flight.throttle * 0.34) * (0.9 + Math.sin(time * 47) * 0.12);
  const gradient = ctx.createLinearGradient(0, size * 0.38, 0, size * 0.38 + flame);
  gradient.addColorStop(0, "rgba(190,230,255,0.95)");
  gradient.addColorStop(0.4, "rgba(90,170,255,0.75)");
  gradient.addColorStop(1, "rgba(90,170,255,0)");
  ctx.beginPath();
  ctx.moveTo(-size * 0.045, size * 0.38);
  ctx.lineTo(0, size * 0.38 + flame);
  ctx.lineTo(size * 0.045, size * 0.38);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, size * 0.39, size * 0.05, size * 0.028, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#1b2430";
  ctx.fill();
}

function drawNavLights(ctx, size, time) {
  const span = size * 1.28;
  const tipY = -size * 0.1;
  const lights = [
    { x: -span / 2, y: tipY + size * 0.03, colour: "#ff3b30" },
    { x: span / 2, y: tipY + size * 0.03, colour: "#30d158" },
  ];
  for (const light of lights) {
    ctx.beginPath();
    ctx.arc(light.x, light.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = light.colour;
    ctx.shadowColor = light.colour;
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  if (Math.sin(time * 5.2) > 0.72) {
    ctx.beginPath();
    ctx.arc(0, size * 0.41, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 22;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function drawLandingGear(ctx, size) {
  ctx.strokeStyle = "#2b333d";
  ctx.lineWidth = size * 0.018;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * size * 0.16, size * 0.08);
    ctx.lineTo(side * size * 0.2, size * 0.24);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(side * size * 0.2, size * 0.27, size * 0.032, size * 0.045, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#14181d";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * size * 0.2, size * 0.27, size * 0.014, 0, Math.PI * 2);
    ctx.fillStyle = "#aeb8c2";
    ctx.fill();
  }
}

function drawContrails(ctx, view, size) {
  const { flight, time } = view;
  const span = size * 1.28;
  // Wingtip vortices: always faintly present at speed, curling and
  // brightening hard in a bank or a pull, like real tip trails in damp air.
  const bank = Math.abs(flight.roll);
  const strength = clamp((flight.speed - 30) / 85, 0, 1) * (0.45 + bank * 1.0)
    + (flight.y > 420 ? 0.22 : 0);
  if (strength < 0.05) return;
  for (const side of [-1, 1]) {
    for (const strand of [0, 1]) {
      const curl = Math.sin(time * 7 + side * 2 + strand * 2.4) * size * 0.02 * (0.4 + bank);
      const gradient = ctx.createLinearGradient(side * span * 0.48, 0, side * span * 0.34, size * 0.9);
      gradient.addColorStop(0, `rgba(255,255,255,${clamp(strength * (strand ? 0.34 : 0.62), 0, 0.75)})`);
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = gradient;
      ctx.lineWidth = size * (strand ? 0.016 : 0.03);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(side * span * 0.48, -size * 0.045 + strand * size * 0.02);
      ctx.bezierCurveTo(
        side * span * 0.47 + curl, size * 0.3,
        side * span * 0.4 - curl, size * 0.62,
        side * span * 0.34 + curl * 1.6, size * 0.9,
      );
      ctx.stroke();
    }
  }
}

// Cockpit view: pillars, glareshield and a yoke that moves with the stick.
export function drawCockpitFrame(ctx, view, aircraft) {
  const { width, height, flight } = view;
  ctx.fillStyle = "#161d26";
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.52);
  ctx.quadraticCurveTo(width * 0.14, height * 0.66, width * 0.3, height * 0.74);
  ctx.lineTo(width * 0.7, height * 0.72);
  ctx.quadraticCurveTo(width * 0.86, height * 0.66, width, height * 0.52);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(140,200,235,0.5)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(width * 0.3, height * 0.72);
  ctx.lineTo(width * 0.7, height * 0.72);
  ctx.stroke();
  // Windscreen pillars and centre post.
  ctx.strokeStyle = "#10161f";
  ctx.lineWidth = width * 0.011;
  ctx.beginPath();
  ctx.moveTo(width * 0.045, height * 0.56);
  ctx.lineTo(width * 0.24, 0);
  ctx.moveTo(width * 0.955, height * 0.56);
  ctx.lineTo(width * 0.76, 0);
  ctx.stroke();
  // Yoke, turning with roll and pushing with pitch.
  const yokeX = width / 2;
  const yokeY = height * 0.86 + flight.pitch * height * 0.05;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(flight.roll * 0.85);
  ctx.strokeStyle = "#0c1118";
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.052, Math.PI * 0.12, Math.PI * 0.88);
  ctx.stroke();
  ctx.fillStyle = aircraft.accent;
  ctx.beginPath();
  ctx.arc(0, width * 0.012, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  void clamp;
}

export function shade(hex, factor) {
  const r = clamp(parseInt(hex.slice(1, 3), 16) * factor, 0, 255);
  const g = clamp(parseInt(hex.slice(3, 5), 16) * factor, 0, 255);
  const b = clamp(parseInt(hex.slice(5, 7), 16) * factor, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
