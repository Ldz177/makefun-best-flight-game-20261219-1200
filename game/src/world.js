// world.js — the generated archipelago: 128 seeded routes, each with its own
// island chain, towns, lighthouses, wind turbines, boats, cloud deck, ring
// course, cargo drop zones, photo landmarks and a final runway to land on.

import { mulberry32, hashSeed, clamp, lerp, makeValueNoise, fractalNoise } from "./random.js";

export const ROUTE_COUNT = 128;
export const WORLD_RADIUS = 15000; // metres from origin to the chart edge

const ISLAND_NAMES = [
  "Kestrel", "Alder", "Brine", "Cinder", "Dunlin", "Ember", "Fennel", "Gannet",
  "Hallow", "Ivo", "Juniper", "Kittiwake", "Larch", "Murre", "Nettle", "Osprey",
  "Plover", "Quill", "Rowan", "Sorrel", "Tern", "Umber", "Vetch", "Whelk",
  "Yarrow", "Zephyr", "Amber", "Basalt", "Cobble", "Drift", "Estuary", "Flint",
];
const TOWN_SUFFIX = ["Harbour", "Landing", "Port", "Village", "Reach", "Haven", "Quay", "Shore"];
export const MISSION_TYPES = ["Ring Run", "Cargo Courier", "Photo Survey", "Storm Delivery"];
export const TIMES_OF_DAY = ["Dawn", "Morning", "Golden Hour", "Dusk", "Moonlit"];

// The catalogue of all 128 routes shown on the chart screen: difficulty,
// mission type, time of day and par time all derive from the route number.
export function routeCatalogue() {
  const routes = [];
  for (let i = 0; i < ROUTE_COUNT; i++) {
    const rng = mulberry32(hashSeed(`skybound-route-${i + 1}`));
    routes.push({
      number: i + 1,
      name: `${ISLAND_NAMES[Math.floor(rng() * ISLAND_NAMES.length)]} ${TOWN_SUFFIX[Math.floor(rng() * TOWN_SUFFIX.length)]}`,
      mission: MISSION_TYPES[i % MISSION_TYPES.length],
      timeOfDay: TIMES_OF_DAY[Math.floor(rng() * TIMES_OF_DAY.length)],
      rings: 8 + Math.floor(rng() * 7),
      difficulty: 1 + Math.floor(rng() * 5),
      parSeconds: 150 + Math.floor(rng() * 180),
      windKnots: Math.floor(rng() * 26),
    });
  }
  return routes;
}

export function dailyRouteNumber(date = new Date()) {
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  return (hashSeed(`skybound-daily-${key}`) % ROUTE_COUNT) + 1;
}

// Build one route's whole world. Pure function of the route number: the same
// islands, rings and runway appear for every pilot who flies it.
export function generateWorld(routeNumber) {
  const seed = hashSeed(`skybound-route-${routeNumber}`);
  const rng = mulberry32(seed);
  const catalogue = routeCatalogue()[routeNumber - 1];
  const noise = makeValueNoise(seed);

  // Island chain: a loose arc of volcanic islands the course threads between.
  const islands = [];
  const islandCount = 46;
  for (let i = 0; i < islandCount; i++) {
    const t = i / (islandCount - 1);
    const along = lerp(-10500, 10500, t);
    const sway = Math.sin(t * Math.PI * 2.2 + seed % 7) * 2600;
    const x = along + (rng() - 0.5) * 3400;
    const z = sway + (rng() - 0.5) * 5200;
    const radius = 800 + rng() * 1750;
    const peak = 170 + rng() * 500;
    islands.push({
      x, z, radius, peak,
      name: ISLAND_NAMES[Math.floor(rng() * ISLAND_NAMES.length)],
      seed: Math.floor(rng() * 1e9),
      hasTown: rng() < 0.55,
      hasLighthouse: rng() < 0.3,
      turbines: rng() < 0.4 ? 2 + Math.floor(rng() * 4) : 0,
    });
  }
  // Scatter islets so no heading ever faces empty ocean.
  for (let i = 0; i < 70; i++) {
    islands.push({
      x: (rng() - 0.5) * 27000, z: (rng() - 0.5) * 27000,
      radius: 320 + rng() * 850, peak: 60 + rng() * 240,
      name: ISLAND_NAMES[Math.floor(rng() * ISLAND_NAMES.length)],
      seed: Math.floor(rng() * 1e9), hasTown: rng() < 0.18,
      hasLighthouse: rng() < 0.12, turbines: 0,
    });
  }

  const world = {
    routeNumber, seed, catalogue, islands, noise,
    timeOfDay: catalogue.timeOfDay,
    wind: { direction: rng() * Math.PI * 2, knots: catalogue.windKnots },
    turbulenceZones: [],
    clouds: [],
    boats: [],
    towns: [],
    landmarks: [],
  };

  // Towns sit on the low shore of their island, windows lit at dusk.
  for (const island of islands) {
    if (!island.hasTown) continue;
    const townRng = mulberry32(island.seed);
    const angle = townRng() * Math.PI * 2;
    const dist = island.radius * (0.42 + townRng() * 0.25);
    const tx = island.x + Math.cos(angle) * dist;
    const tz = island.z + Math.sin(angle) * dist;
    const buildings = [];
    const count = 14 + Math.floor(townRng() * 26);
    for (let i = 0; i < count; i++) {
      buildings.push({
        dx: (townRng() - 0.5) * 420, dz: (townRng() - 0.5) * 420,
        w: 22 + townRng() * 34, d: 22 + townRng() * 34,
        h: 18 + townRng() * (townRng() < 0.15 ? 130 : 55),
        lit: townRng(),
      });
    }
    world.towns.push({ x: tx, z: tz, name: `${island.name} ${TOWN_SUFFIX[Math.floor(townRng() * TOWN_SUFFIX.length)]}`, buildings });
    if (world.landmarks.length < 8 && townRng() < 0.5) {
      world.landmarks.push({ x: tx, z: tz, y: 260 + townRng() * 160, name: `${island.name} harbour` });
    }
  }
  for (const island of islands) {
    if (island.hasLighthouse && world.landmarks.length < 10) {
      world.landmarks.push({ x: island.x, z: island.z, y: island.peak + 190, name: `${island.name} lighthouse` });
    }
  }

  // Cloud deck: soft billboards the pilot can climb through.
  for (let i = 0; i < 130; i++) {
    world.clouds.push({
      x: (rng() - 0.5) * 26000, z: (rng() - 0.5) * 26000,
      y: 520 + rng() * 900, size: 420 + rng() * 1100, shade: rng(),
    });
  }
  for (let i = 0; i < 26; i++) {
    world.boats.push({
      x: (rng() - 0.5) * 24000, z: (rng() - 0.5) * 24000,
      heading: rng() * Math.PI * 2, speed: 4 + rng() * 7, hue: rng(),
    });
  }
  const zoneCount = catalogue.mission === "Storm Delivery" ? 6 : 3;
  for (let i = 0; i < zoneCount; i++) {
    world.turbulenceZones.push({
      x: (rng() - 0.5) * 16000, z: (rng() - 0.5) * 16000,
      radius: 900 + rng() * 900, strength: 0.5 + rng(),
    });
  }

  buildCourse(world, rng);
  return world;
}

// The course: start over open water, thread the ring sequence between
// islands, serve cargo and photo objectives, finish on the runway island.
function buildCourse(world, rng) {
  const start = { x: -9200, z: -2600 + rng() * 2000, y: 620, heading: Math.PI / 2 };
  world.start = start;
  const rings = [];
  let x = start.x, z = start.z, heading = start.heading;
  const ringCount = world.catalogue.rings;
  for (let i = 0; i < ringCount; i++) {
    heading += (rng() - 0.5) * 0.85;
    heading = clamp(heading, Math.PI / 2 - 0.95, Math.PI / 2 + 0.95);
    const leg = 1350 + rng() * 750;
    x += Math.sin(heading) * leg;
    z += Math.cos(heading) * leg;
    const y = clamp(580 + Math.sin(i * 1.35) * 260 + (rng() - 0.5) * 180, 360, 1080);
    rings.push({
      x, z, y, heading, radius: 95 - world.catalogue.difficulty * 6,
      index: i, passed: false, missed: false,
    });
  }
  world.rings = rings;
  // A named island stands beside every ring so the course always flies over
  // recognisable terrain, never empty ocean.
  rings.forEach((ring, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 950 + rng() * 650;
    world.islands.push({
      x: ring.x + Math.cos(ring.heading) * offset * side,
      z: ring.z - Math.sin(ring.heading) * offset * side,
      radius: 900 + rng() * 900, peak: 260 + rng() * 380,
      name: ISLAND_NAMES[Math.floor(rng() * ISLAND_NAMES.length)],
      seed: Math.floor(rng() * 1e9), hasTown: rng() < 0.7,
      hasLighthouse: rng() < 0.4, turbines: rng() < 0.5 ? 3 : 0,
    });
  });

  // Cargo drop zones and photo points sit just off the ring line.
  world.dropZones = [];
  world.photoPoints = world.landmarks.slice(0, 3).map((mark, i) => ({
    x: mark.x, z: mark.z, y: mark.y, name: mark.name, index: i, taken: false,
  }));
  for (let i = 0; i < 3; i++) {
    const ring = rings[Math.min(rings.length - 1, 2 + i * 3)];
    const side = i % 2 === 0 ? 1 : -1;
    world.dropZones.push({
      x: ring.x + Math.cos(ring.heading) * 520 * side,
      z: ring.z - Math.sin(ring.heading) * 520 * side,
      radius: 210, index: i, delivered: false,
    });
  }

  // Runway island beyond the last ring, flattened in the heightfield.
  const last = rings[rings.length - 1];
  const runwayHeading = last.heading;
  const rx = last.x + Math.sin(runwayHeading) * 2600;
  const rz = last.z + Math.cos(runwayHeading) * 2600;
  world.runway = {
    x: rx, z: rz, heading: runwayHeading, length: 1600, width: 124,
    elevation: 26, name: `${world.catalogue.name} strip`,
    designator: String(Math.round(((runwayHeading * 180) / Math.PI + 360) % 360 / 10) || 36).padStart(2, "0"),
  };
  world.islands.push({
    x: rx, z: rz, radius: 1750, peak: 150, name: world.catalogue.name,
    seed: world.seed ^ 0x5eed, hasTown: true, hasLighthouse: true, turbines: 3,
  });
}

// Terrain height in metres. Island cones shaped by fractal noise, a seabed
// below, and the runway plateau flattened so a landing strip can sit on it.
export function terrainHeight(world, x, z) {
  let height = -38 + fractalNoise(world.noise, x * 0.00035, z * 0.00035, 3) * 26;
  for (const island of world.islands) {
    const dx = x - island.x, dz = z - island.z;
    const distSq = dx * dx + dz * dz;
    const reach = island.radius * 1.45;
    if (distSq > reach * reach) continue;
    const dist = Math.sqrt(distSq);
    const cone = Math.pow(clamp(1 - dist / island.radius, 0, 1), 1.22);
    const ridges = 0.62 + fractalNoise(world.noise, (x + island.seed % 977) * 0.0011, (z - island.seed % 613) * 0.0011, 4) * 0.85;
    height = Math.max(height, -26 + cone * island.peak * ridges + cone * 30);
  }
  const r = world.runway;
  if (r) {
    const dx = x - r.x, dz = z - r.z;
    const along = dx * Math.sin(r.heading) + dz * Math.cos(r.heading);
    const across = dx * Math.cos(r.heading) - dz * Math.sin(r.heading);
    const flat = clamp(1 - Math.max(Math.abs(along) / (r.length * 0.72), Math.abs(across) / 330), 0, 1);
    if (flat > 0) {
      const blend = flat * flat * (3 - 2 * flat);
      height = lerp(height, r.elevation, blend);
    }
  }
  return height;
}

export function isOverRunway(world, x, z) {
  const r = world.runway;
  const dx = x - r.x, dz = z - r.z;
  const along = dx * Math.sin(r.heading) + dz * Math.cos(r.heading);
  const across = dx * Math.cos(r.heading) - dz * Math.sin(r.heading);
  return { along, across, onStrip: Math.abs(along) <= r.length / 2 && Math.abs(across) <= r.width / 2 };
}

// Sky and light palette per time of day; the renderer shades everything
// from this one table so terrain, sea and cockpit agree.
export function skyPalette(timeOfDay) {
  const palettes = {
    "Dawn":        { top: "#2c4a7c", mid: "#7fa8c9", horizon: "#f6c177", sun: "#ffd9a0", fog: "#e8b98d", sea: "#1d5f7a", ambient: 0.82, sunAngle: 0.32 },
    "Morning":     { top: "#2f6fb4", mid: "#79b5dd", horizon: "#dff2f7", sun: "#fff6d8", fog: "#cfe6ef", sea: "#17708e", ambient: 1.0, sunAngle: 0.85 },
    "Golden Hour": { top: "#3a4f8a", mid: "#c97b5a", horizon: "#ffb35c", sun: "#ffcf87", fog: "#eda26b", sea: "#275f7d", ambient: 0.9, sunAngle: 0.22 },
    "Dusk":        { top: "#1d2a52", mid: "#5a4a7d", horizon: "#e2703a", sun: "#ff9e57", fog: "#9a6a72", sea: "#173f5c", ambient: 0.68, sunAngle: 0.1 },
    "Moonlit":     { top: "#060d24", mid: "#14264d", horizon: "#33507e", sun: "#e8efff", fog: "#22385e", sea: "#0d2c47", ambient: 0.5, sunAngle: 0.7 },
  };
  return palettes[timeOfDay] || palettes["Golden Hour"];
}
