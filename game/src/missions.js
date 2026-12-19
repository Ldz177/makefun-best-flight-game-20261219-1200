// missions.js — sortie rules and scoring: the ring sequence with combo
// timing, cargo drops, landmark photography, fuel and damage pressure, and
// a graded runway landing (alignment, sink rate, touchdown speed, centreline).

import { clamp, angleWrap } from "./random.js";
import { isOverRunway } from "./world.js";

export function createMission(world) {
  return {
    phase: "rings", // rings -> objectives -> landing -> done
    nextRing: 0,
    ringsPassed: 0,
    combo: 0,
    bestCombo: 0,
    score: 0,
    elapsed: 0,
    cargoAboard: world.dropZones.length,
    dropsDelivered: 0,
    photosTaken: 0,
    messages: [],
    landingGrade: null,
    finished: false,
    crashed: false,
    finishReason: "",
  };
}

function announce(mission, text, tone = "info") {
  mission.messages.push({ text, tone, age: 0 });
  if (mission.messages.length > 4) mission.messages.shift();
}

// Advance objectives for one frame; returns event names for sound cues.
export function stepMission(mission, world, flight, dt, actions) {
  const events = [];
  if (mission.finished) return events;
  mission.elapsed += dt;
  for (const message of mission.messages) message.age += dt;
  mission.messages = mission.messages.filter((m) => m.age < 4.5);

  // Ring threading: crossing the ring plane inside its radius scores,
  // centre hits pay more, and quick successive rings build the combo.
  if (mission.phase === "rings" && mission.nextRing < world.rings.length) {
    const ring = world.rings[mission.nextRing];
    const dx = flight.x - ring.x, dy = flight.y - ring.y, dz = flight.z - ring.z;
    const dist = Math.hypot(dx, dy, dz);
    const planeDist = dx * Math.sin(ring.heading) + dz * Math.cos(ring.heading);
    if (Math.abs(planeDist) < Math.max(26, flight.speed * dt * 1.6) && dist < ring.radius + 30) {
      const centre = clamp(1 - dist / ring.radius, 0, 1);
      ring.passed = true;
      mission.ringsPassed++;
      mission.combo++;
      mission.bestCombo = Math.max(mission.bestCombo, mission.combo);
      const points = Math.round(400 + centre * 600 + mission.combo * 90);
      mission.score += points;
      announce(mission, `Ring ${ring.index + 1}/${world.rings.length}  +${points}${centre > 0.72 ? "  CENTRE!" : ""}`, "good");
      events.push("ring");
      mission.nextRing++;
      if (mission.nextRing >= world.rings.length) {
        mission.phase = "objectives";
        announce(mission, "Course clear — deliver cargo, photograph landmarks, then land", "info");
      }
    } else if (planeDist > ring.radius * 2.6 && dist > ring.radius * 3.2) {
      ring.missed = true;
      mission.combo = 0;
      announce(mission, `Ring ${ring.index + 1} missed — combo lost`, "bad");
      events.push("miss");
      mission.nextRing++;
      if (mission.nextRing >= world.rings.length) mission.phase = "objectives";
    }
  }

  // Cargo: press X over a drop zone; the crate falls with the wind.
  if (actions.dropCargo && mission.cargoAboard > 0) {
    mission.cargoAboard--;
    const zone = world.dropZones.find((z) => !z.delivered);
    const drift = 90;
    const landX = flight.x + Math.sin(flight.heading) * drift + Math.sin(world.wind.direction) * world.wind.knots * 4;
    const landZ = flight.z + Math.cos(flight.heading) * drift + Math.cos(world.wind.direction) * world.wind.knots * 4;
    if (zone && Math.hypot(landX - zone.x, landZ - zone.z) < zone.radius) {
      zone.delivered = true;
      mission.dropsDelivered++;
      mission.score += 900;
      announce(mission, `Cargo delivered to zone ${zone.index + 1}  +900`, "good");
      events.push("cargo");
    } else {
      announce(mission, "Cargo splashed wide of the zone", "bad");
      events.push("miss");
    }
  }

  // Photography: press F near a landmark for a framed shot.
  if (actions.takePhoto) {
    const point = world.photoPoints.find((p) => !p.taken
      && Math.hypot(flight.x - p.x, flight.y - p.y, flight.z - p.z) < 1500);
    if (point) {
      point.taken = true;
      mission.photosTaken++;
      mission.score += 650;
      announce(mission, `Photographed ${point.name}  +650`, "good");
      events.push("photo");
    } else {
      announce(mission, "No landmark in frame", "info");
    }
  }

  if (mission.phase === "objectives"
    && mission.dropsDelivered >= world.dropZones.length
    && mission.photosTaken >= world.photoPoints.length) {
    mission.phase = "landing";
    announce(mission, `All objectives done — land on ${world.runway.name}`, "info");
  } else if (mission.phase === "objectives" && mission.cargoAboard === 0
    && mission.photosTaken >= world.photoPoints.length) {
    mission.phase = "landing";
  }

  // Landing judgement the moment the wheels settle on the strip slowly.
  const strip = isOverRunway(world, flight.x, flight.z);
  if (flight.onGround && strip.onStrip && flight.speed < 16 && mission.phase !== "rings") {
    gradeLanding(mission, world, flight, strip);
    events.push("landed");
  }

  if (flight.damage >= 100) {
    mission.finished = true;
    mission.crashed = true;
    mission.finishReason = "Airframe written off";
    events.push("crash");
  } else if (flight.fuel <= 0 && flight.onGround && flight.speed < 4 && !strip.onStrip) {
    mission.finished = true;
    mission.crashed = true;
    mission.finishReason = "Out of fuel, down in the archipelago";
    events.push("crash");
  }
  return events;
}

function gradeLanding(mission, world, flight, strip) {
  const headingError = Math.abs(angleWrap(flight.heading - world.runway.heading));
  const centreline = clamp(1 - Math.abs(strip.across) / (world.runway.width / 2), 0, 1);
  const alignment = clamp(1 - headingError / 0.5, 0, 1);
  const gentle = clamp(1 - Math.max(0, -flight.verticalSpeed) / 8, 0, 1);
  const gearBonus = flight.gearDown ? 1 : 0.55;
  const quality = (centreline * 0.35 + alignment * 0.35 + gentle * 0.3) * gearBonus;
  const points = Math.round(600 + quality * 2400);
  mission.score += points;
  const parBonus = Math.max(0, Math.round((world.catalogue.parSeconds - mission.elapsed) * 6));
  mission.score += parBonus;
  mission.landingGrade = {
    quality,
    label: quality > 0.88 ? "GREASED IT" : quality > 0.7 ? "Smooth landing"
      : quality > 0.5 ? "Firm arrival" : "Any landing you walk away from",
    centreline, alignment, gentle, points, parBonus,
    stars: quality > 0.8 && mission.ringsPassed >= world.rings.length * 0.8 ? 3
      : quality > 0.55 ? 2 : 1,
  };
  mission.phase = "done";
  mission.finished = true;
  mission.finishReason = mission.landingGrade.label;
}

// The next thing the pilot should fly toward, for the HUD arrow and map.
export function currentObjective(mission, world) {
  if (mission.phase === "rings" && mission.nextRing < world.rings.length) {
    const ring = world.rings[mission.nextRing];
    return { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${ring.index + 1}` };
  }
  const zone = world.dropZones.find((z) => !z.delivered);
  if (mission.phase === "objectives" && zone && mission.cargoAboard > 0) {
    return { x: zone.x, y: 120, z: zone.z, label: `Drop zone ${zone.index + 1}` };
  }
  const photo = world.photoPoints.find((p) => !p.taken);
  if (mission.phase === "objectives" && photo) {
    return { x: photo.x, y: photo.y, z: photo.z, label: photo.name };
  }
  return { x: world.runway.x, y: world.runway.elevation + 60, z: world.runway.z, label: world.runway.name };
}

// Persistent progress: stars unlock aircraft, best score per route is kept.
export function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem("skybound-archipelago") || "{}");
  } catch {
    return {};
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem("skybound-archipelago", JSON.stringify(progress));
  } catch {
    // Private mode: progress simply does not persist.
  }
}

export function totalStars(progress) {
  return Object.values(progress.routes || {}).reduce((sum, r) => sum + (r.stars || 0), 0);
}
