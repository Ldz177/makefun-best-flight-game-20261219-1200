// render.js — the 3D view on a 2D canvas: a true perspective projection of
// the generated archipelago. Sky and sun, distant island silhouettes, a
// heightfield terrain mesh with beaches, forest, rock and snow, lit towns,
// lighthouses, wind turbines, boats, a cloud deck, glowing course rings,
// cargo zones and the runway with edge and approach lights.

import { clamp, lerp, mulberry32 } from "./random.js";
import { terrainHeight, skyPalette } from "./world.js";

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
function css(rgb, alpha = 1) {
  return `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${alpha})`;
}
// Deterministic 0..1 hash of a world cell, for terrain mottling that is
// stable frame to frame (no shimmer) and identical for every pilot.
function cellHash(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

// Camera basis from heading/pitch/roll; project() maps world metres to
// screen pixels and reports depth so painters can sort far-to-near.
export function makeCamera(flight, width, height, mode) {
  const back = mode === "cockpit" ? 0 : 36;
  const lift = mode === "cockpit" ? 3.2 : 12.5;
  const camX = flight.x - Math.sin(flight.heading) * back;
  const camZ = flight.z - Math.cos(flight.heading) * back;
  const camY = flight.y + lift;
  const pitch = flight.pitch * 0.55 - 0.045;
  const sinH = Math.sin(flight.heading), cosH = Math.cos(flight.heading);
  const fwd = [sinH * Math.cos(pitch), Math.sin(pitch), cosH * Math.cos(pitch)];
  const right = [cosH, 0, -sinH];
  const up = [
    fwd[1] * right[2] - fwd[2] * right[1],
    fwd[2] * right[0] - fwd[0] * right[2],
    fwd[0] * right[1] - fwd[1] * right[0],
  ];
  const focal = height * 1.02;
  const roll = flight.rollVisual ?? flight.roll;
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  function project(x, y, z) {
    const dx = x - camX, dy = y - camY, dz = z - camZ;
    const depth = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    if (depth < 4) return null;
    let sx = (dx * right[0] + dy * right[1] + dz * right[2]) / depth;
    let sy = (dx * up[0] + dy * up[1] + dz * up[2]) / depth;
    const rx = sx * cosR - sy * sinR;
    const ry = sx * sinR + sy * cosR;
    sx = rx; sy = ry;
    return {
      x: width / 2 + sx * focal,
      y: height * 0.52 - sy * focal,
      depth,
      scale: focal / depth,
    };
  }
  return { project, camX, camY, camZ, focal };
}

export function drawWorldView(ctx, view) {
  const { width, height, world, flight, mission, time, cameraMode } = view;
  const palette = skyPalette(world.timeOfDay);
  const camera = makeCamera(flight, width, height, cameraMode);
  drawSkyAndSun(ctx, view, palette, camera);
  drawDistantIslands(ctx, view, palette, camera);
  drawSea(ctx, view, palette, camera);
  drawTerrainMesh(ctx, view, palette, camera);
  drawRunway(ctx, view, palette, camera);
  drawAircraftShadow(ctx, view, palette, camera);
  drawGroundObjects(ctx, view, palette, camera);
  drawCloudDeck(ctx, view, palette, camera);
  drawCourseMarkers(ctx, view, palette, camera);
  return camera;
}

function drawSkyAndSun(ctx, view, palette, camera) {
  const { width, height, world, flight, time } = view;
  const gradient = ctx.createLinearGradient(0, 0, 0, height * 0.72);
  gradient.addColorStop(0, palette.top);
  gradient.addColorStop(0.55, palette.mid);
  gradient.addColorStop(1, palette.horizon);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Sun (or moon) placed by time of day, with a wide warm glow.
  const sunAzimuth = 2.25;
  const sunDist = 26000;
  const sun = camera.project(
    flight.x + Math.sin(sunAzimuth) * sunDist,
    900 + palette.sunAngle * 9000,
    flight.z + Math.cos(sunAzimuth) * sunDist,
  );
  if (sun) {
    // Layered halo: a tight hot core inside a wide warm wash, plus a thin
    // horizontal flare streak so low sun reads as dusk light, not a disc.
    const glow = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, height * 0.72);
    glow.addColorStop(0, palette.sun);
    glow.addColorStop(0.1, "rgba(255,205,130,0.62)");
    glow.addColorStop(0.34, "rgba(255,170,95,0.28)");
    glow.addColorStop(1, "rgba(255,170,95,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    if (world.timeOfDay !== "Moonlit") {
      const streak = ctx.createLinearGradient(sun.x - width * 0.42, sun.y, sun.x + width * 0.42, sun.y);
      streak.addColorStop(0, "rgba(255,190,110,0)");
      streak.addColorStop(0.5, "rgba(255,214,150,0.4)");
      streak.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = streak;
      ctx.fillRect(sun.x - width * 0.42, sun.y - 3, width * 0.84, 6);
    }
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, world.timeOfDay === "Moonlit" ? 26 : 34, 0, Math.PI * 2);
    ctx.fillStyle = palette.sun;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, world.timeOfDay === "Moonlit" ? 15 : 19, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,252,240,0.55)";
    ctx.fill();
    if (world.timeOfDay === "Moonlit") {
      ctx.beginPath();
      ctx.arc(sun.x + 11, sun.y - 6, 22, 0, Math.PI * 2);
      ctx.fillStyle = palette.top;
      ctx.fill();
    }
  }
  drawCirrus(ctx, view, palette);
  // Stars fade in at dusk and night.
  if (palette.ambient < 0.75) {
    const rng = mulberry32(4242);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    for (let i = 0; i < 150; i++) {
      const sx = rng() * width, sy = rng() * height * 0.45;
      const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.4 + i));
      ctx.globalAlpha = (0.75 - palette.ambient) * twinkle;
      ctx.fillRect(sx, sy, 1.8, 1.8);
    }
    ctx.globalAlpha = 1;
  }
}

// High cirrus bands: long, thin, warm-lit streaks drifting very slowly,
// anchored to the world so they slide with the heading instead of the screen.
function drawCirrus(ctx, view, palette) {
  const { width, height, flight, world } = view;
  const warm = mixColor(hexRgb(palette.horizon), [255, 255, 255], 0.35);
  const rng = mulberry32(9182);
  for (let i = 0; i < 16; i++) {
    const bandY = height * (0.05 + rng() * 0.34);
    const drift = ((flight.x * 0.004 + flight.z * 0.002 + i * 173) % (width * 1.6)) - width * 0.3;
    const cx = (rng() * width * 0.9 + drift) % (width * 1.3) - width * 0.15;
    const w = width * (0.22 + rng() * 0.4);
    const h = 5 + rng() * 13;
    const alpha = (world.timeOfDay === "Moonlit" ? 0.05 : 0.21) * (0.5 + rng() * 0.8);
    const grad = ctx.createRadialGradient(cx, bandY, 0, cx, bandY, w / 2);
    grad.addColorStop(0, css(warm, alpha));
    grad.addColorStop(0.7, css(warm, alpha * 0.45));
    grad.addColorStop(1, css(warm, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, bandY, w / 2, h, -0.03, 0, Math.PI * 2);
    ctx.fill();
    // A brighter lit underside line, the classic sunset cirrus edge.
    ctx.fillStyle = css(mixColor(warm, [255, 190, 120], 0.5), alpha * 0.8);
    ctx.beginPath();
    ctx.ellipse(cx, bandY + h * 0.55, w * 0.36, h * 0.28, -0.03, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Far islands as layered jagged silhouettes so the horizon is never empty:
// a pale back ridge and a darker front ridge, both fogged by distance.
function drawDistantIslands(ctx, view, palette, camera) {
  const { world, flight } = view;
  const fog = hexRgb(palette.fog);
  const rock = mixColor(hexRgb("#33506b"), fog, 0.45);
  const sorted = world.islands
    .map((island) => ({ island, dist: Math.hypot(island.x - flight.x, island.z - flight.z) }))
    .filter((entry) => entry.dist > 3000 && entry.dist < 30000)
    .sort((a, b) => b.dist - a.dist);
  for (const { island, dist } of sorted) {
    const fade = clamp((dist - 3000) / 15000, 0, 0.88);
    for (const layer of [1, 0]) {
      const lift = layer ? 1.14 : 1;
      const rng = mulberry32(island.seed ^ (layer ? 0x51ab : 0x2c7d));
      const points = [];
      const segments = 9;
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const profile = Math.pow(Math.sin(t * Math.PI), 0.75) * (0.62 + rng() * 0.5);
        const px = island.x + (t - 0.5) * island.radius * 2.1;
        const py = island.peak * 0.92 * profile * lift;
        points.push(camera.project(px, py, island.z + (layer ? -island.radius * 0.22 : 0)));
      }
      const baseL = camera.project(island.x - island.radius * 1.05, -4, island.z);
      const baseR = camera.project(island.x + island.radius * 1.05, -4, island.z);
      if (!baseL || !baseR || points.some((p) => !p)) continue;
      ctx.beginPath();
      ctx.moveTo(baseL.x, baseL.y);
      for (const point of points) ctx.lineTo(point.x, point.y);
      ctx.lineTo(baseR.x, baseR.y);
      ctx.closePath();
      const tone = layer ? mixColor(rock, fog, 0.45) : rock;
      ctx.fillStyle = css(mixColor(tone, fog, fade), layer ? 0.75 : 0.94);
      ctx.fill();
    }
  }
}

function drawSea(ctx, view, palette, camera) {
  const { width, height, flight } = view;
  const far = 30000;
  const corners = [
    camera.project(flight.x - far, 0, flight.z - far),
    camera.project(flight.x + far, 0, flight.z - far),
    camera.project(flight.x + far, 0, flight.z + far),
    camera.project(flight.x - far, 0, flight.z + far),
  ].filter(Boolean);
  if (corners.length < 3) return;
  const gradient = ctx.createLinearGradient(0, height * 0.42, 0, height);
  gradient.addColorStop(0, palette.fog);
  gradient.addColorStop(0.18, palette.sea);
  gradient.addColorStop(0.62, css(mixColor(hexRgb(palette.sea), hexRgb("#0a2e44"), 0.55)));
  gradient.addColorStop(1, "#082840");
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (const corner of corners.slice(1)) ctx.lineTo(corner.x, corner.y);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  // Sun glitter: short bright dashes scattered on the far water, denser and
  // longer toward the horizon; terrain drawn later covers any on land.
  const rng = mulberry32(7331);
  ctx.strokeStyle = "rgba(255,226,175,0.5)";
  ctx.lineCap = "round";
  for (let i = 0; i < 130; i++) {
    const t = Math.pow(rng(), 1.6);
    const y = height * (0.455 + t * 0.5);
    const x = rng() * width;
    const len = 6 + (1 - t) * 26 * rng();
    ctx.globalAlpha = 0.1 + (1 - t) * 0.4 * rng();
    ctx.lineWidth = 1 + (1 - t) * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// Continuous altitude palette: sand, meadow, forest, moor, rock, snow.
// Interpolating between stops (instead of hard bands) is what stops the
// mesh reading as flat checkerboard tiles.
const TERRAIN_STOPS = [
  [1.5, "#ecd29b"], [8, "#d9bd7f"], [16, "#7fae5c"], [46, "#57975a"],
  [95, "#3f7d4b"], [160, "#356e44"], [225, "#4d6d49"], [300, "#6f6a58"],
  [390, "#8d877b"], [500, "#c3ccd2"], [620, "#f2f6f8"],
].map(([h, hex]) => [h, hexRgb(hex)]);
function terrainColor(height) {
  if (height <= TERRAIN_STOPS[0][0]) return TERRAIN_STOPS[0][1];
  for (let i = 1; i < TERRAIN_STOPS.length; i++) {
    if (height <= TERRAIN_STOPS[i][0]) {
      const [h0, c0] = TERRAIN_STOPS[i - 1];
      const [h1, c1] = TERRAIN_STOPS[i];
      return mixColor(c0, c1, (height - h0) / (h1 - h0));
    }
  }
  return TERRAIN_STOPS[TERRAIN_STOPS.length - 1][1];
}

// The heightfield mesh: finer quads coloured by continuous altitude, slope
// and sun-facing direction, mottled per cell so no two neighbours match
// exactly, and stroked in their own colour to seal the antialiasing seams
// that used to draw a pale grid over the whole island. Underwater quads
// become depth-graded sea with wave stripes, sparkle and shore foam.
function drawTerrainMesh(ctx, view, palette, camera) {
  const { world, flight, time } = view;
  const fog = hexRgb(palette.fog);
  const sea = hexRgb(palette.sea);
  const step = clamp(flight.y * 0.24, 85, 225);
  const half = 35;
  const originX = Math.round(flight.x / step) * step;
  const originZ = Math.round(flight.z / step) * step;
  const heights = [];
  for (let j = -half; j <= half; j++) {
    const row = [];
    for (let i = -half; i <= half; i++) {
      row.push(terrainHeight(world, originX + i * step, originZ + j * step));
    }
    heights.push(row);
  }
  const quads = [];
  for (let j = 0; j < half * 2; j++) {
    for (let i = 0; i < half * 2; i++) {
      const x0 = originX + (i - half) * step, z0 = originZ + (j - half) * step;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const midH = (h00 + h10 + h01 + h11) / 4;
      const cx = x0 + step / 2, cz = z0 + step / 2;
      const dist = Math.hypot(cx - flight.x, cz - flight.z);
      quads.push({ x0, z0, h00, h10, h01, h11, midH, dist, i, j });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  // Sun direction (matches drawSkyAndSun's azimuth) for slope lighting.
  const sunX = Math.sin(2.25), sunZ = Math.cos(2.25);
  ctx.lineJoin = "round";
  for (const quad of quads) {
    const p00 = camera.project(quad.x0, Math.max(quad.h00, -2), quad.z0);
    const p10 = camera.project(quad.x0 + step, Math.max(quad.h10, -2), quad.z0);
    const p11 = camera.project(quad.x0 + step, Math.max(quad.h11, -2), quad.z0 + step);
    const p01 = camera.project(quad.x0, Math.max(quad.h01, -2), quad.z0 + step);
    if (!p00 || !p10 || !p11 || !p01) continue;
    if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80 || Math.min(p00.x, p10.x, p11.x, p01.x) > view.width + 80) continue;
    if (Math.max(p00.y, p10.y, p11.y, p01.y) < -80 || Math.min(p00.y, p10.y, p11.y, p01.y) > view.height + 80) continue;
    const gradX = ((quad.h10 + quad.h11) - (quad.h00 + quad.h01)) / (2 * step);
    const gradZ = ((quad.h01 + quad.h11) - (quad.h00 + quad.h10)) / (2 * step);
    const slope = clamp(Math.hypot(gradX, gradZ) * 1.15, 0, 1);
    const cellIx = Math.round(quad.x0 / step), cellIz = Math.round(quad.z0 / step);
    const mottle = cellHash(cellIx, cellIz);
    let color;
    if (quad.midH < 1.5) {
      // Depth-graded water: pale turquoise shallows to deep blue, with
      // travelling wave stripes and hash sparkle on the sun side.
      const depthT = clamp(-quad.midH / 40, 0, 1);
      color = mixColor(hexRgb("#3d9db4"), sea, clamp(depthT * 1.6, 0, 1));
      color = mixColor(color, hexRgb("#082840"), clamp((depthT - 0.45) * 1.4, 0, 0.8));
      const wave = Math.sin((quad.x0 * 0.9 + quad.z0 * 0.45) * 0.011 - time * 1.15 + mottle * 2.2);
      color = mixColor(color, [210, 240, 245], clamp(Math.pow(Math.max(0, wave), 6) * 0.34, 0, 0.34));
      const sparkle = cellHash(cellIx * 3 + Math.floor(time * 2), cellIz * 3);
      if (sparkle > 0.93) color = mixColor(color, [255, 232, 190], 0.5);
      // Shore foam: a bright broken band where the seabed meets the beach.
      if (quad.midH > -8) {
        const foamBand = 1 - Math.abs(quad.midH + 1.5) / 6.5;
        const foam = clamp(foamBand, 0, 1) * (0.35 + 0.65 * mottle);
        color = mixColor(color, [240, 250, 246], foam * 0.75);
      }
    } else {
      color = terrainColor(quad.midH);
      // Steep ground breaks into bare rock whatever the altitude.
      if (slope > 0.3) color = mixColor(color, hexRgb("#6e675c"), clamp((slope - 0.3) * 1.5, 0, 0.85));
      // Low flat land becomes patchwork fields, one tone per large cell.
      if (quad.midH > 10 && quad.midH < 62 && slope < 0.16) {
        const field = cellHash(Math.floor(quad.x0 / 430), Math.floor(quad.z0 / 430));
        const fieldTone = field < 0.3 ? hexRgb("#8fae4e") : field < 0.55 ? hexRgb("#c2b06a")
          : field < 0.8 ? hexRgb("#4d8a4e") : hexRgb("#6d9c52");
        color = mixColor(color, fieldTone, 0.42);
      }
      // Moisture drift: broad yellow-green / deep-green weather across hills.
      const moist = Math.sin(quad.x0 * 0.0009 + Math.sin(quad.z0 * 0.0006) * 2.4)
        * Math.cos(quad.z0 * 0.0008 + Math.sin(quad.x0 * 0.0005) * 2.1);
      color = mixColor(color, moist > 0 ? hexRgb("#86b45e") : hexRgb("#2c5e3c"), Math.abs(moist) * 0.22);
    }
    // Directional light: slopes facing the sun lift, away slopes fall off.
    const facing = clamp(-(gradX * sunX + gradZ * sunZ) * 2.4, -1, 1);
    const shade = palette.ambient * (0.88 + facing * 0.2) * (0.95 + mottle * 0.09);
    color = [color[0] * shade, color[1] * shade, color[2] * shade];
    const fogT = clamp((quad.dist - 2400) / 6200, 0, 0.9);
    color = mixColor(color, fog, fogT);
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fillStyle = css(color);
    ctx.fill();
    ctx.strokeStyle = css(color);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}

// Soft aircraft shadow on the ground or water below, offset away from the
// sun and fading with height above ground — the cue that sells altitude.
function drawAircraftShadow(ctx, view, palette, camera) {
  const { world, flight } = view;
  const ground = Math.max(terrainHeight(world, flight.x, flight.z), 0);
  const agl = flight.y - ground;
  if (agl < 4 || agl > 1100) return;
  const offset = agl * 0.32;
  const point = camera.project(
    flight.x - Math.sin(2.25) * offset,
    ground + 1.5,
    flight.z - Math.cos(2.25) * offset,
  );
  if (!point) return;
  const alpha = clamp(0.46 - agl / 1400, 0.07, 0.42);
  const rx = clamp(34 * point.scale, 8, 120);
  const ry = rx * 0.34;
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, `rgba(8,20,30,${alpha})`);
  grad.addColorStop(0.65, `rgba(8,20,30,${alpha * 0.55})`);
  grad.addColorStop(1, "rgba(8,20,30,0)");
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(-(flight.rollVisual ?? flight.roll) * 0.6);
  ctx.scale(1, ry / rx);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  // Wing bar across the blob so it reads as an aircraft, not a stain.
  ctx.fillStyle = `rgba(8,20,30,${alpha * 0.8})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.92, rx * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  void palette;
}

// Towns with lit windows, lighthouses with rotating beams, wind turbines,
// pine scatter and boats with wakes — sorted into one painter pass.
function drawGroundObjects(ctx, view, palette, camera) {
  const { world, flight, time } = view;
  const items = [];
  for (const town of world.towns) {
    const dist = Math.hypot(town.x - flight.x, town.z - flight.z);
    if (dist < 5200) items.push({ kind: "town", town, dist });
  }
  for (const island of world.islands) {
    const dist = Math.hypot(island.x - flight.x, island.z - flight.z);
    if (dist > 5600) continue;
    if (island.hasLighthouse) items.push({ kind: "lighthouse", island, dist });
    if (island.turbines > 0) items.push({ kind: "turbines", island, dist });
    if (dist < 3400 && island.peak > 60) items.push({ kind: "trees", island, dist });
  }
  for (const boat of world.boats) {
    const dist = Math.hypot(boat.x - flight.x, boat.z - flight.z);
    if (dist < 6000) items.push({ kind: "boat", boat, dist });
  }
  items.sort((a, b) => b.dist - a.dist);
  for (const item of items) {
    if (item.kind === "town") drawTown(ctx, view, palette, camera, item.town);
    else if (item.kind === "lighthouse") drawLighthouse(ctx, view, palette, camera, item.island);
    else if (item.kind === "turbines") drawTurbines(ctx, view, palette, camera, item.island);
    else if (item.kind === "trees") drawTreeScatter(ctx, view, palette, camera, item.island);
    else if (item.kind === "boat") drawBoat(ctx, view, palette, camera, item.boat);
  }
  void time;
}

function drawTown(ctx, view, palette, camera, town) {
  const dusk = palette.ambient < 0.95;
  const sorted = [...town.buildings].sort((a, b) =>
    Math.hypot(town.x + b.dx - view.flight.x, town.z + b.dz - view.flight.z)
    - Math.hypot(town.x + a.dx - view.flight.x, town.z + a.dz - view.flight.z));
  for (const building of sorted) {
    const bx = town.x + building.dx, bz = town.z + building.dz;
    const ground = Math.max(2, terrainHeight(view.world, bx, bz));
    const base = camera.project(bx, ground, bz);
    const top = camera.project(bx, ground + building.h, bz);
    if (!base || !top) continue;
    const w = Math.max(1.5, building.w * base.scale);
    const wall = building.lit > 0.5 ? "#cbb9a0" : "#9aa7b4";
    ctx.fillStyle = wall;
    ctx.globalAlpha = 0.96;
    ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
    ctx.fillStyle = building.lit > 0.72 ? "#8a4b38" : "#5d6b7a";
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, top.y);
    ctx.lineTo(base.x, top.y - w * 0.34);
    ctx.lineTo(base.x + w * 0.62, top.y);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    if (dusk && w > 5) {
      ctx.fillStyle = "rgba(255,205,110,0.95)";
      const rows = Math.min(6, Math.floor(building.h / 22));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 3; c++) {
          if ((r * 3 + c + Math.floor(building.lit * 10)) % 3 === 0) continue;
          ctx.fillRect(base.x - w / 2 + 2 + c * (w / 3), top.y + 3 + r * ((base.y - top.y) / Math.max(1, rows)), 2.2, 2.8);
        }
      }
    }
  }
}

function drawLighthouse(ctx, view, palette, camera, island) {
  const ground = Math.max(4, terrainHeight(view.world, island.x, island.z));
  const base = camera.project(island.x, ground, island.z);
  const top = camera.project(island.x, ground + 74, island.z);
  if (!base || !top) return;
  const w = Math.max(2, 15 * base.scale);
  for (let band = 0; band < 4; band++) {
    const y0 = lerp(base.y, top.y, band / 4);
    const y1 = lerp(base.y, top.y, (band + 1) / 4);
    ctx.fillStyle = band % 2 ? "#d64541" : "#f4f1ea";
    ctx.fillRect(base.x - w / 2, y1, w, y0 - y1);
  }
  ctx.fillStyle = "#26313d";
  ctx.fillRect(base.x - w * 0.7, top.y - w * 0.5, w * 1.4, w * 0.55);
  if (palette.ambient < 0.95) {
    const sweep = view.time * 0.7 + island.seed;
    const beamX = top.x + Math.cos(sweep) * Math.min(260, 900 * top.scale);
    const beam = ctx.createLinearGradient(top.x, top.y, beamX, top.y + 26);
    beam.addColorStop(0, "rgba(255,240,180,0.55)");
    beam.addColorStop(1, "rgba(255,240,180,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(beamX, top.y - 9);
    ctx.lineTo(beamX, top.y + 24);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(top.x, top.y - 2, Math.max(2.5, w * 0.42), 0, Math.PI * 2);
    ctx.fillStyle = "#fff3b0";
    ctx.fill();
  }
}

function drawTurbines(ctx, view, palette, camera, island) {
  const rng = mulberry32(island.seed ^ 0x7e57);
  for (let i = 0; i < island.turbines; i++) {
    const tx = island.x + (rng() - 0.5) * island.radius * 0.9;
    const tz = island.z + (rng() - 0.5) * island.radius * 0.9;
    const ground = terrainHeight(view.world, tx, tz);
    if (ground < 12) continue;
    const base = camera.project(tx, ground, tz);
    const hub = camera.project(tx, ground + 86, tz);
    if (!base || !hub) continue;
    ctx.strokeStyle = "rgba(240,246,250,0.95)";
    ctx.lineWidth = Math.max(1.2, 3.4 * base.scale);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(hub.x, hub.y);
    ctx.stroke();
    const blade = 44 * hub.scale;
    ctx.lineWidth = Math.max(1, 2.6 * hub.scale);
    for (let b = 0; b < 3; b++) {
      const angle = view.time * 1.9 + (b * Math.PI * 2) / 3 + i;
      ctx.beginPath();
      ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(hub.x + Math.cos(angle) * blade, hub.y + Math.sin(angle) * blade);
      ctx.stroke();
    }
    void palette;
  }
}

function drawTreeScatter(ctx, view, palette, camera, island) {
  const rng = mulberry32(island.seed ^ 0x7ee5);
  ctx.fillStyle = palette.ambient < 0.8 ? "#1d4530" : "#256b3c";
  for (let i = 0; i < 46; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * island.radius * 0.82;
    const tx = island.x + Math.cos(angle) * dist;
    const tz = island.z + Math.sin(angle) * dist;
    const ground = terrainHeight(view.world, tx, tz);
    if (ground < 9 || ground > 240) continue;
    const base = camera.project(tx, ground, tz);
    if (!base) continue;
    const h = clamp(26 * base.scale, 2, 30);
    const w = h * 0.42;
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y);
    ctx.lineTo(base.x, base.y - h);
    ctx.lineTo(base.x + w, base.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBoat(ctx, view, palette, camera, boat) {
  const bow = camera.project(boat.x + Math.sin(boat.heading) * 42, 4, boat.z + Math.cos(boat.heading) * 42);
  const stern = camera.project(boat.x - Math.sin(boat.heading) * 42, 4, boat.z - Math.cos(boat.heading) * 42);
  if (!bow || !stern) return;
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = Math.max(1, 5 * stern.scale);
  ctx.beginPath();
  ctx.moveTo(stern.x, stern.y);
  ctx.lineTo(stern.x + (stern.x - bow.x) * 2.6, stern.y + (stern.y - bow.y) * 2.6);
  ctx.stroke();
  ctx.strokeStyle = boat.hue > 0.5 ? "#e8e3d8" : "#b8574a";
  ctx.lineWidth = Math.max(1.4, 11 * bow.scale);
  ctx.beginPath();
  ctx.moveTo(stern.x, stern.y);
  ctx.lineTo(bow.x, bow.y);
  ctx.stroke();
  void palette;
}

// Rings, drop zones and photo markers: the course itself, readable from far.
function drawCourseMarkers(ctx, view, palette, camera) {
  const { world, mission, time } = view;
  for (const zone of world.dropZones) {
    if (zone.delivered) continue;
    drawGroundCircle(ctx, camera, zone.x, zone.z, zone.radius, "rgba(255,180,60,0.9)", 3);
    const post = camera.project(zone.x, 190, zone.z);
    const base = camera.project(zone.x, 4, zone.z);
    if (post && base) {
      const smoke = ctx.createLinearGradient(base.x, base.y, post.x, post.y);
      smoke.addColorStop(0, "rgba(255,150,50,0.65)");
      smoke.addColorStop(1, "rgba(255,150,50,0)");
      ctx.strokeStyle = smoke;
      ctx.lineWidth = Math.max(2, 9 * base.scale);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(post.x, post.y);
      ctx.stroke();
      if (Math.hypot(zone.x - view.flight.x, zone.z - view.flight.z) < 3000) label(ctx, post.x, post.y - 12, `DROP ${zone.index + 1}`, "#ffb43c");
    }
  }
  for (const point of world.photoPoints) {
    if (point.taken) continue;
    const marker = camera.project(point.x, point.y, point.z);
    if (!marker) continue;
    const s = clamp(26 * marker.scale, 7, 26);
    ctx.save();
    ctx.translate(marker.x, marker.y + Math.sin(time * 2.4) * 4);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = "#7bf1d3";
    ctx.lineWidth = 3;
    ctx.strokeRect(-s / 2, -s / 2, s, s);
    ctx.restore();
    label(ctx, marker.x, marker.y - s - 8, `PHOTO ${point.index + 1}`, "#7bf1d3");
  }

  const rings = [...world.rings].sort((a, b) =>
    Math.hypot(b.x - view.flight.x, b.z - view.flight.z)
    - Math.hypot(a.x - view.flight.x, a.z - view.flight.z));
  for (const ring of rings) {
    const isNext = mission.phase === "rings" && ring.index === mission.nextRing;
    drawRing(ctx, view, camera, ring, isNext);
  }
  void palette;
}

function drawRing(ctx, view, camera, ring, isNext) {
  const rightX = Math.cos(ring.heading), rightZ = -Math.sin(ring.heading);
  const pulse = isNext ? 1 + Math.sin(view.time * 5) * 0.045 : 1;
  const centre = camera.project(ring.x, ring.y, ring.z);
  if (!centre) return;
  const screenRadius = ring.radius * centre.scale;
  // Far, non-target rings shrink to a small diamond marker with a hairline
  // circle — readable course breadcrumbs, not soap bubbles.
  if (!isNext && screenRadius < 44) {
    const colour = ring.passed ? "rgba(110,230,150,0.6)"
      : ring.missed ? "rgba(160,160,170,0.45)" : "rgba(120,220,255,0.75)";
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, Math.max(5, screenRadius), 0, Math.PI * 2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const s = clamp(screenRadius * 0.42, 3.5, 9);
    ctx.beginPath();
    ctx.moveTo(centre.x, centre.y - s);
    ctx.lineTo(centre.x + s, centre.y);
    ctx.lineTo(centre.x, centre.y + s);
    ctx.lineTo(centre.x - s, centre.y);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    return;
  }
  const points = [];
  for (let i = 0; i <= 40; i++) {
    const angle = (i / 40) * Math.PI * 2;
    const px = ring.x + rightX * Math.cos(angle) * ring.radius * pulse;
    const pz = ring.z + rightZ * Math.cos(angle) * ring.radius * pulse;
    const py = ring.y + Math.sin(angle) * ring.radius * pulse;
    points.push(camera.project(px, py, pz));
  }
  if (points.some((p) => !p)) return;
  const colour = ring.passed ? "rgba(110,230,150,0.55)"
    : ring.missed ? "rgba(160,160,170,0.4)"
    : isNext ? "#ffd166" : "rgba(120,220,255,0.85)";
  if (!ring.passed) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.fillStyle = isNext ? "rgba(255,209,102,0.13)" : "rgba(120,220,255,0.05)";
    ctx.fill();
  }
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  };
  // Wide soft halo under the bright core, breathing on the target ring.
  if (isNext) {
    trace();
    ctx.strokeStyle = `rgba(255,190,80,${0.22 + Math.sin(view.time * 5) * 0.09})`;
    ctx.lineWidth = clamp(34 * centre.scale, 7, 34);
    ctx.stroke();
  }
  trace();
  ctx.strokeStyle = colour;
  ctx.lineWidth = clamp((isNext ? 15 : 10) * centre.scale, 2.5, 15);
  ctx.shadowColor = colour;
  ctx.shadowBlur = isNext ? 22 : 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Inner tick ring on the target: twelve tick marks that rotate slowly,
  // so the gate reads as an instrument, not a plain hoop.
  if (isNext && screenRadius > 34) {
    ctx.strokeStyle = "rgba(255,240,200,0.9)";
    ctx.lineWidth = clamp(5 * centre.scale, 1.6, 5);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + view.time * 0.35;
      const inner = 0.8, outer = i % 3 === 0 ? 0.94 : 0.885;
      const a = camera.project(
        ring.x + rightX * Math.cos(angle) * ring.radius * inner,
        ring.y + Math.sin(angle) * ring.radius * inner,
        ring.z + rightZ * Math.cos(angle) * ring.radius * inner,
      );
      const b = camera.project(
        ring.x + rightX * Math.cos(angle) * ring.radius * outer,
        ring.y + Math.sin(angle) * ring.radius * outer,
        ring.z + rightZ * Math.cos(angle) * ring.radius * outer,
      );
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  // Beacon pillar and number on the next ring so the course reads at a glance.
  if (isNext) {
    const foot = camera.project(ring.x, 0, ring.z);
    if (foot) {
      const beam = ctx.createLinearGradient(centre.x, centre.y, foot.x, foot.y);
      beam.addColorStop(0, "rgba(255,209,102,0.5)");
      beam.addColorStop(1, "rgba(255,209,102,0)");
      ctx.strokeStyle = beam;
      ctx.lineWidth = clamp(20 * centre.scale, 3, 18);
      ctx.beginPath();
      ctx.moveTo(centre.x, centre.y + ring.radius * centre.scale);
      ctx.lineTo(foot.x, foot.y);
      ctx.stroke();
    }
    label(ctx, centre.x, centre.y - ring.radius * centre.scale - 16,
      `RING ${ring.index + 1}`, "#ffd166", 19);
  }
}

function drawGroundCircle(ctx, camera, x, z, radius, colour, width) {
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 40; i++) {
    const angle = (i / 40) * Math.PI * 2;
    const point = camera.project(x + Math.cos(angle) * radius, 5, z + Math.sin(angle) * radius);
    if (!point) { started = false; continue; }
    if (!started) { ctx.moveTo(point.x, point.y); started = true; }
    else ctx.lineTo(point.x, point.y);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash([10, 7]);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function label(ctx, x, y, text, colour, size = 15) {
  ctx.font = `800 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(6,18,32,0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

// The runway: asphalt, threshold bars, centreline, designator, edge lights,
// PAPI boxes and a sequenced approach-light line to fly down.
function drawRunway(ctx, view, palette, camera) {
  const { world, time } = view;
  const r = world.runway;
  const fwdX = Math.sin(r.heading), fwdZ = Math.cos(r.heading);
  const rightX = Math.cos(r.heading), rightZ = -Math.sin(r.heading);
  const corner = (along, across, lift = 0) => camera.project(
    r.x + fwdX * along + rightX * across,
    r.elevation + 1.2 + lift,
    r.z + fwdZ * along + rightZ * across,
  );
  const half = r.length / 2, halfW = r.width / 2;
  const corners = [corner(-half, -halfW), corner(half, -halfW), corner(half, halfW), corner(-half, halfW)];
  if (corners.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (const point of corners.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fillStyle = "#232a33";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Threshold piano keys and centreline dashes.
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  for (const endSign of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const a = corner(endSign * (half - 26), i * 11 - 3.4);
      const b = corner(endSign * (half - 96), i * 11 + 3.4);
      if (!a || !b) continue;
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y),
        Math.max(1.6, Math.abs(b.x - a.x)), Math.max(1.6, Math.abs(b.y - a.y)));
    }
  }
  for (let along = -half + 140; along < half - 120; along += 120) {
    const a = corner(along, -2.2), b = corner(along + 62, 2.2);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = clamp(7 * a.scale, 2, 10);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.stroke();
  }
  const numbers = corner(-half + 190, 0);
  if (numbers) label(ctx, numbers.x, numbers.y, r.designator, "#ffffff", clamp(64 * numbers.scale, 10, 44));

  // Edge lights with halos, threshold greens, and the approach sequencer:
  // a lead-in line of sequenced flashers with crossbar rows, bright enough
  // that the whole light ladder reads in a still frame.
  const lamp = (point, radius, colour, haloAlpha) => {
    if (!point) return;
    if (haloAlpha > 0) {
      const halo = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 3.4);
      halo.addColorStop(0, colour);
      halo.addColorStop(1, "rgba(255,240,200,0)");
      ctx.globalAlpha = haloAlpha;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(point.x, point.y, radius * 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  for (let along = -half; along <= half; along += 110) {
    for (const side of [-1, 1]) {
      const light = corner(along, side * (halfW + 7), 2);
      if (light) lamp(light, clamp(6 * light.scale, 2, 7), palette.ambient < 0.95 ? "#ffe9a8" : "#fff7d6", 0.35);
    }
  }
  // Green threshold bar across the near end, red at the far end.
  for (let across = -halfW; across <= halfW; across += 18) {
    const near = corner(-half + 4, across, 2);
    if (near) lamp(near, clamp(5.5 * near.scale, 1.8, 6), "#3dff7a", 0.4);
    const far = corner(half - 4, across, 2);
    if (far) lamp(far, clamp(5.5 * far.scale, 1.8, 6), "#ff5040", 0.3);
  }
  // Lead-in centreline the sequencer runs down, toward the threshold.
  const leadA = corner(-half - 9 * 95, 0, 2);
  const leadB = corner(-half, 0, 2);
  if (leadA && leadB) {
    ctx.strokeStyle = "rgba(255,244,205,0.35)";
    ctx.lineWidth = clamp(3 * leadB.scale, 1, 3);
    ctx.setLineDash([7, 9]);
    ctx.beginPath();
    ctx.moveTo(leadA.x, leadA.y);
    ctx.lineTo(leadB.x, leadB.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (let i = 1; i <= 9; i++) {
    const flash = (Math.floor(time * 3.2) % 9) === (9 - i);
    const centre = corner(-half - i * 95, 0, 3);
    if (centre) {
      lamp(centre, clamp((flash ? 8.5 : 5) * centre.scale, 2, 9),
        flash ? "#ffffff" : "rgba(255,240,200,0.92)", flash ? 0.85 : 0.4);
    }
    // Crossbar rows partway down the approach, like a real ALSF array.
    if (i === 3 || i === 6) {
      for (const across of [-42, -21, 21, 42]) {
        const bar = corner(-half - i * 95, across, 3);
        if (bar) lamp(bar, clamp(4.5 * bar.scale, 1.6, 5.5), "rgba(255,240,200,0.9)", 0.35);
      }
    }
  }
  // PAPI: two red, two white when on the glidepath.
  for (let i = 0; i < 4; i++) {
    const papi = corner(-half + 240, -halfW - 26 - i * 15, 3);
    if (!papi) continue;
    ctx.fillStyle = i < 2 ? "#ff4d4d" : "#ffffff";
    const s = clamp(9 * papi.scale, 2.5, 9);
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 8;
    ctx.fillRect(papi.x - s / 2, papi.y - s / 2, s, s);
    ctx.shadowBlur = 0;
  }
}

// Billowing cloud billboards above and below the flight path: a shaded
// belly, a bright body and a warm-lit crown, dense enough to actually read
// against a dusk sky instead of vanishing into it.
function drawCloudDeck(ctx, view, palette, camera) {
  const { world, flight } = view;
  const clouds = world.clouds
    .map((cloud) => ({ cloud, dist: Math.hypot(cloud.x - flight.x, cloud.z - flight.z) }))
    .filter((entry) => entry.dist < 15000)
    .sort((a, b) => b.dist - a.dist);
  const warm = hexRgb(palette.horizon);
  for (const { cloud, dist } of clouds) {
    const centre = camera.project(cloud.x, cloud.y, cloud.z);
    if (!centre) continue;
    const w = cloud.size * centre.scale;
    if (w < 8 || centre.x < -w || centre.x > view.width + w) continue;
    const alpha = clamp(0.46 - dist / 34000, 0.12, 0.4) * clamp(dist / 1500, 0.22, 1);
    const shade = palette.ambient * (0.85 + cloud.shade * 0.3);
    const body = mixColor([255 * shade, 250 * shade, 244 * shade], warm, palette.ambient < 0.95 ? 0.46 : 0.1);
    const belly = mixColor(body, hexRgb(palette.top), 0.42);
    const crown = mixColor(body, [255, 255, 255], 0.2);
    const rng = mulberry32(Math.floor(cloud.x * 7 + cloud.z * 13) >>> 0);
    const puffs = [];
    for (let puff = 0; puff < 9; puff++) {
      puffs.push({
        px: centre.x + (rng() - 0.5) * w * 0.95,
        py: centre.y + (rng() - 0.5) * w * 0.3,
        pr: w * (0.14 + rng() * 0.18),
      });
    }
    const layer = (colour, dy, a) => {
      for (const { px, py, pr } of puffs) {
        const grad = ctx.createRadialGradient(px, py + dy, 0, px, py + dy, pr);
        grad.addColorStop(0, css(colour, a));
        grad.addColorStop(0.62, css(colour, a * 0.55));
        grad.addColorStop(1, css(colour, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(px, py + dy, pr, pr * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    layer(belly, w * 0.045, alpha * 0.85);
    layer(body, 0, alpha);
    layer(crown, -w * 0.04, alpha * 0.6);
  }
}
