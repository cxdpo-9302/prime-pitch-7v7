// Prime Pitch 7v7 — Core match simulation (fixed 1/60 s step, fully deterministic via seeded RNG).
// Manages 14 players (7v7), 3D ball physics with crossbar/post collisions, dribbling, passing,
// through-balls, charged shooting, slide tackles, goalkeeper diving saves, simplified restarts,
// match clock (2 x 150s = 90:00), statistics, and deterministic particles (confetti, puffs, trails).
import { FORMATION_HOME, MATCH, PHYSICS, PITCH, ROLE_STATS, TEAMS } from './config.js';
import { assignDefenders, attackDir, decidePlayerAI, pickBestPassTarget } from './ai.js';

// Simulation event bitmask returned from world.step() for audio & accessibility hooks
export const EVENT_WHISTLE = 1;
export const EVENT_KICK = 2;
export const EVENT_GOAL = 4;
export const EVENT_POST = 8;
export const EVENT_TACKLE = 16;
export const EVENT_HALFTIME = 32;
export const EVENT_FULLTIME = 64;
export const EVENT_RESTART = 128;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function createPlayers() {
  const players = [];
  let id = 0;
  for (let team = 0; team < 2; team += 1) {
    const roster = TEAMS[team].roster;
    for (let slot = 0; slot < roster.length; slot += 1) {
      const info = roster[slot];
      const stats = ROLE_STATS[info.role];
      players.push({
        id,
        team,
        slot,
        num: info.num,
        name: info.name,
        role: info.role,
        skin: info.skin,
        baseSpeed: stats.speed,
        sprintSpeed: stats.sprint,
        reach: stats.reach,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        facingX: team === 0 ? 1 : -1,
        facingY: 0,
        stamina: 1.0,
        stridePhase: 0,
        lean: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        pickupCooldown: 0,
        diveTimer: 0,
        diveCooldown: 0,
        diveDir: 0,
        gkHoldTimer: 0,
        aiDecisionCooldown: 0,
      });
      id += 1;
    }
  }
  return players;
}

export function createWorld(rng) {
  const state = {
    phase: 'title', // 'title' | 'countdown' | 'playing' | 'goal' | 'halftime' | 'fulltime'
    half: 1,
    halfElapsed: 0, // real seconds in current half [0..150]
    elapsed: 0, // total simulation seconds (for animations & LED cycling)
    phaseTimer: 0,
    kickoffTeam: 0,
    score: [0, 0],
    goals: [], // { team, scorer, num, minute }
    stats: [
      { shots: 0, onTarget: 0, possessionTicks: 1 },
      { shots: 0, onTarget: 0, possessionTicks: 1 },
    ],
    controlledId: 6, // CRV striker (R. Delgado) by default
    shotCharge: 0,
    shotCharging: false,
    lastGoalTeam: 0,
    lastGoalScorer: '',
    lastGoalMinute: 0,
    scoreboardPopTimer: 0,
    crowdJumpTimer: 0,
    netRippleLeft: 0,
    netRippleRight: 0,
    restartBanner: '',
    restartBannerTimer: 0,
    players: createPlayers(),
    ball: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ownerId: null,
      lastTouchTeam: 0,
      lastTouchPlayerId: 6,
      passTargetId: null,
      passTimer: 0,
      rollAngle: 0,
      trail: [], // { x, y, z, alpha }
    },
    particles: [], // confetti & turf kick puffs
  };

  function matchMinute() {
    const halfFrac = clamp(state.halfElapsed / MATCH.halfRealSeconds, 0, 1);
    const totalMinutes = (state.half - 1) * MATCH.halfMatchMinutes + halfFrac * MATCH.halfMatchMinutes;
    return Math.max(1, Math.min(90, Math.ceil(totalMinutes)));
  }

  function formattedClock() {
    const halfFrac = clamp(state.halfElapsed / MATCH.halfRealSeconds, 0, 1);
    const matchTotalSec = Math.floor(((state.half - 1) * MATCH.halfMatchMinutes + halfFrac * MATCH.halfMatchMinutes) * 60);
    const mm = Math.floor(matchTotalSec / 60);
    const ss = matchTotalSec % 60;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  function placeKickoffFormation(kickoffTeam) {
    state.kickoffTeam = kickoffTeam;
    for (const p of state.players) {
      const dir = attackDir(p.team, state.half);
      const base = FORMATION_HOME[p.slot];
      let kx = base.kickoffX * dir;
      let ky = base.kickoffY * (dir === 1 ? 1 : -1);

      // Receiving team's striker stands outside the center circle
      if (p.role === 'ST' && p.team !== kickoffTeam) {
        kx = -dir * (PITCH.centerCircleRadius + 1.4);
      }

      p.x = kx;
      p.y = ky;
      p.vx = 0;
      p.vy = 0;
      p.facingX = dir;
      p.facingY = 0;
      p.tackleTimer = 0;
      p.tackleCooldown = 0;
      p.stunTimer = 0;
      p.pickupCooldown = 0;
      p.diveTimer = 0;
      p.diveCooldown = 0;
      p.diveDir = 0;
      p.gkHoldTimer = 0;
      p.aiDecisionCooldown = 0.2;
    }

    state.ball.x = 0;
    state.ball.y = 0;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.ball.ownerId = null;
    state.ball.passTargetId = null;
    state.ball.passTimer = 0;
    state.ball.trail.length = 0;
    state.shotCharge = 0;
    state.shotCharging = false;

    // Default control to CRV striker on kickoff
    state.controlledId = 6;
  }

  function resetMatch(startPhase = 'countdown') {
    state.phase = startPhase;
    state.half = 1;
    state.halfElapsed = 0;
    state.phaseTimer = startPhase === 'countdown' ? MATCH.countdownSeconds : 0;
    state.score[0] = 0;
    state.score[1] = 0;
    state.goals.length = 0;
    state.stats[0] = { shots: 0, onTarget: 0, possessionTicks: 1 };
    state.stats[1] = { shots: 0, onTarget: 0, possessionTicks: 1 };
    state.lastGoalTeam = 0;
    state.lastGoalScorer = '';
    state.lastGoalMinute = 0;
    state.scoreboardPopTimer = 0;
    state.crowdJumpTimer = 0;
    state.netRippleLeft = 0;
    state.netRippleRight = 0;
    state.restartBanner = '';
    state.restartBannerTimer = 0;
    state.particles.length = 0;
    for (const p of state.players) {
      p.stamina = 1.0;
      p.stridePhase = 0;
    }
    placeKickoffFormation(0);
  }

  function startSecondHalf() {
    state.half = 2;
    state.halfElapsed = 0;
    state.phase = 'countdown';
    state.phaseTimer = MATCH.countdownSeconds;
    state.restartBanner = '';
    state.restartBannerTimer = 0;
    // Slight halftime stamina recovery (not full, so fatigue is felt in 2nd half)
    for (const p of state.players) {
      p.stamina = clamp(p.stamina + 0.25, 0.45, 0.92);
    }
    placeKickoffFormation(1);
  }

  function spawnTurfPuffs(x, y, count = 5) {
    for (let i = 0; i < count; i += 1) {
      const ang = rng() * Math.PI * 2;
      const spd = 1.2 + rng() * 3.0;
      state.particles.push({
        kind: 'puff',
        x,
        y,
        z: 0.1,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 1.5 + rng() * 2.2,
        life: 0.35 + rng() * 0.22,
        maxLife: 0.55,
        size: 0.18 + rng() * 0.16,
        color: rng() < 0.5 ? '#4ade80' : '#d6f5d6',
      });
    }
  }

  function spawnGoalConfetti(team) {
    const palette = team === 0
      ? ['#ef4444', '#ffffff', '#fbbf24', '#fca5a5']
      : ['#38bdf8', '#ffffff', '#fbbf24', '#1d4ed8'];
    const goalX = (attackDir(team, state.half)) * PITCH.halfLength;
    for (let i = 0; i < 95; i += 1) {
      state.particles.push({
        kind: 'confetti',
        x: goalX + (rng() - 0.5) * 26,
        y: (rng() - 0.5) * 24,
        z: 3.5 + rng() * 7.5,
        vx: (rng() - 0.5) * 7.5,
        vy: (rng() - 0.5) * 7.5,
        vz: 2.0 + rng() * 5.0,
        rot: rng() * Math.PI * 2,
        vrot: (rng() - 0.5) * 12,
        life: 2.2 + rng() * 1.4,
        maxLife: 3.6,
        size: 0.22 + rng() * 0.18,
        color: palette[Math.floor(rng() * palette.length)],
      });
    }
  }

  function kickBall(player, vx, vy, vz, passTargetId = null) {
    const b = state.ball;
    b.ownerId = null;
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.lastTouchTeam = player.team;
    b.lastTouchPlayerId = player.id;
    b.passTargetId = passTargetId;
    b.passTimer = passTargetId !== null ? 1.4 : 0;
    player.pickupCooldown = 0.24;
    player.aiDecisionCooldown = 0.36;
    const len = Math.hypot(vx, vy);
    if (len > 0.1) {
      player.facingX = vx / len;
      player.facingY = vy / len;
    }
    spawnTurfPuffs(b.x, b.y, 4);
  }

  function executeShortPass(player, prefX, prefY) {
    const chosen = pickBestPassTarget(player, state, prefX, prefY);
    let tx;
    let ty;
    let targetId = null;
    if (chosen) {
      const mate = chosen.target;
      const d = dist(player.x, player.y, mate.x, mate.y);
      const lead = clamp(d / 20, 0.08, 0.38);
      tx = mate.x + mate.vx * lead;
      ty = mate.y + mate.vy * lead;
      targetId = mate.id;
    } else {
      const dirX = Math.hypot(prefX, prefY) > 0.2 ? prefX : player.facingX;
      const dirY = Math.hypot(prefX, prefY) > 0.2 ? prefY : player.facingY;
      tx = player.x + dirX * 12;
      ty = player.y + dirY * 12;
    }
    const dx = tx - state.ball.x;
    const dy = ty - state.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = clamp(10.5 + d * 0.58, PHYSICS.shortPassMinSpeed, PHYSICS.shortPassMaxSpeed);
    kickBall(player, (dx / d) * speed, (dy / d) * speed, 0.65, targetId);

    // If CRV human passes to a CRV outfield teammate, smoothly switch control to receiver
    if (player.team === 0 && targetId !== null && state.players[targetId].role !== 'GK') {
      state.controlledId = targetId;
    }
  }

  function executeThroughBall(player, worldX, worldY) {
    const dx = worldX - state.ball.x;
    const dy = worldY - state.ball.y;
    const d = Math.hypot(dx, dy) || 1;

    // Pick closest forward teammate near the target spot to make the run onto it
    let runnerId = null;
    let bestD = 14;
    for (const mate of state.players) {
      if (mate.team !== player.team || mate.id === player.id || mate.role === 'GK') continue;
      const md = dist(mate.x, mate.y, worldX, worldY);
      if (md < bestD) {
        bestD = md;
        runnerId = mate.id;
      }
    }

    const speed = clamp(12.5 + d * 0.56, 14.5, PHYSICS.throughPassSpeed + 4.5);
    const loft = clamp(1.1 + d * 0.08, 1.0, 3.8);
    kickBall(player, (dx / d) * speed, (dy / d) * speed, loft, runnerId);

    if (player.team === 0 && runnerId !== null) {
      state.controlledId = runnerId;
    }
  }

  function executeShot(player, aimX, aimY, charge) {
    const c = clamp(charge, 0.12, 1.0);
    const dx = aimX - state.ball.x;
    const dy = aimY - state.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = PHYSICS.shotMinSpeed + c * (PHYSICS.shotMaxSpeed - PHYSICS.shotMinSpeed);
    const loft = 1.9 + c * (PHYSICS.shotMaxLoft - 1.9);

    kickBall(player, (dx / d) * speed, (dy / d) * speed, loft, null);

    // Record shot statistics
    state.stats[player.team].shots += 1;
    const dir = attackDir(player.team, state.half);
    const goalX = dir * PITCH.halfLength;
    const tGoal = (goalX - state.ball.x) / (state.ball.vx || 0.001);
    if (tGoal > 0 && tGoal < 3.0) {
      const yAtGoal = state.ball.y + state.ball.vy * tGoal;
      const zAtGoal = Math.max(0, state.ball.z + state.ball.vz * tGoal - 0.5 * PHYSICS.gravity * tGoal * tGoal);
      if (Math.abs(yAtGoal) < PITCH.goalHalfWidth + 0.2 && zAtGoal < PITCH.crossbarHeight + 0.3) {
        state.stats[player.team].onTarget += 1;
      }
    }
  }

  function switchControlNearest(pointX, pointY, excludeCurrent = false) {
    let bestId = state.controlledId;
    let bestDist = Infinity;
    for (const p of state.players) {
      if (p.team !== 0 || p.role === 'GK') continue;
      if (excludeCurrent && p.id === state.controlledId) continue;
      const d = dist(p.x, p.y, pointX, pointY);
      if (d < bestDist) {
        bestDist = d;
        bestId = p.id;
      }
    }
    state.controlledId = bestId;
  }

  function triggerSlideTackle(player, dirX, dirY) {
    if (player.tackleCooldown > 0 || player.tackleTimer > 0 || player.stunTimer > 0) return false;
    const len = Math.hypot(dirX, dirY);
    if (len > 0.15) {
      player.facingX = dirX / len;
      player.facingY = dirY / len;
    }
    player.tackleTimer = PHYSICS.tackleDuration;
    player.tackleCooldown = PHYSICS.tackleCooldown;
    const burst = player.sprintSpeed * PHYSICS.tackleSpeedBoost;
    player.vx = player.facingX * burst;
    player.vy = player.facingY * burst;
    player.stamina = Math.max(0, player.stamina - 0.08);
    spawnTurfPuffs(player.x, player.y, 6);
    return true;
  }

  function triggerQuickRestart(kind, team, x, y) {
    const teamShort = TEAMS[team].short;
    state.restartBanner = `${kind} · ${teamShort}`;
    state.restartBannerTimer = MATCH.restartBannerSeconds;

    const b = state.ball;
    b.ownerId = null;
    b.z = 0;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.trail.length = 0;

    let taker = null;
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== team) continue;
      if (kind === 'GOAL KICK') {
        if (p.role === 'GK') {
          taker = p;
          break;
        }
      } else if (p.role !== 'GK') {
        const d = dist(p.x, p.y, x, y);
        if (d < bestD) {
          bestD = d;
          taker = p;
        }
      }
    }

    if (!taker) taker = state.players[team * 7 + 4];
    taker.x = clamp(x, -PITCH.halfLength + 1.2, PITCH.halfLength - 1.2);
    taker.y = clamp(y, -PITCH.halfWidth + 0.9, PITCH.halfWidth - 0.9);
    taker.vx = 0;
    taker.vy = 0;
    taker.stunTimer = 0;
    b.x = taker.x;
    b.y = taker.y;

    // Immediately play the ball cleanly to the nearest open teammate
    const dir = attackDir(team, state.half);
    if (kind === 'CORNER KICK') {
      // Driven corner cross into the penalty area
      const targetX = dir * (PITCH.halfLength - 7.5);
      const targetY = (rng() - 0.5) * 8.0;
      const dx = targetX - b.x;
      const dy = targetY - b.y;
      const d = Math.hypot(dx, dy) || 1;
      kickBall(taker, (dx / d) * 17.5, (dy / d) * 17.5, 5.8, null);
    } else {
      executeShortPass(taker, dir, -Math.sign(y) * 0.4);
    }

    if (team === 0 && taker.role !== 'GK') {
      state.controlledId = b.passTargetId ?? taker.id;
    }
  }

  function updatePlayerMovement(player, dt, moveX, moveY, wantSprint) {
    if (player.tackleCooldown > 0) player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
    if (player.stunTimer > 0) player.stunTimer = Math.max(0, player.stunTimer - dt);
    if (player.pickupCooldown > 0) player.pickupCooldown = Math.max(0, player.pickupCooldown - dt);
    if (player.diveCooldown > 0) player.diveCooldown = Math.max(0, player.diveCooldown - dt);
    if (player.gkHoldTimer > 0) player.gkHoldTimer = Math.max(0, player.gkHoldTimer - dt);
    if (player.aiDecisionCooldown > 0) player.aiDecisionCooldown = Math.max(0, player.aiDecisionCooldown - dt);

    // Goalkeeper lateral dive animation
    if (player.diveTimer > 0) {
      player.diveTimer = Math.max(0, player.diveTimer - dt);
      const decay = 0.5 + 0.5 * (player.diveTimer / PHYSICS.gkDiveDuration);
      player.vx = 0;
      player.vy = player.diveDir * PHYSICS.gkDiveSpeed * decay;
      player.x = clamp(player.x + player.vx * dt, -PITCH.halfLength - 0.5, PITCH.halfLength + 0.5);
      player.y = clamp(player.y + player.vy * dt, -PITCH.halfWidth + 0.5, PITCH.halfWidth - 0.5);
      return;
    }

    // Active slide tackle deceleration
    if (player.tackleTimer > 0) {
      player.tackleTimer = Math.max(0, player.tackleTimer - dt);
      const drag = Math.exp(-3.4 * dt);
      player.vx *= drag;
      player.vy *= drag;
      player.x = clamp(player.x + player.vx * dt, -PITCH.halfLength - 1.2, PITCH.halfLength + 1.2);
      player.y = clamp(player.y + player.vy * dt, -PITCH.halfWidth - 1.2, PITCH.halfWidth + 1.2);
      return;
    }

    // Stunned briefly after a missed slide tackle
    if (player.stunTimer > 0) {
      const drag = Math.exp(-9.0 * dt);
      player.vx *= drag;
      player.vy *= drag;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      return;
    }

    const moving = Math.hypot(moveX, moveY) > 0.08;
    const isSecondHalf = state.half === 2;
    const drainMul = isSecondHalf ? PHYSICS.secondHalfDrainMul : 1.0;
    const recMul = isSecondHalf ? PHYSICS.secondHalfRecoverMul : 1.0;

    const sprinting = moving && wantSprint && player.stamina > 0.04;
    if (sprinting) {
      player.stamina = Math.max(0, player.stamina - PHYSICS.staminaDrainPerSec * drainMul * dt);
    } else {
      const recRate = moving ? PHYSICS.staminaRecoverPerSec * 0.45 : PHYSICS.staminaRecoverPerSec;
      player.stamina = Math.min(1, player.stamina + recRate * recMul * dt);
    }

    // Top speed drops noticeably when stamina is low (more pronounced in 2nd half)
    let maxSpeed = sprinting ? player.sprintSpeed : player.baseSpeed;
    if (player.stamina < PHYSICS.lowStaminaThreshold) {
      const fatigueT = player.stamina / PHYSICS.lowStaminaThreshold;
      const minMul = isSecondHalf ? PHYSICS.lowStaminaSpeedFactor - 0.08 : PHYSICS.lowStaminaSpeedFactor;
      maxSpeed *= minMul + (1 - minMul) * fatigueT;
    }

    // Slight dribble drag when carrying the ball, plus crisp cut agility
    const isCarrier = state.ball.ownerId === player.id;
    if (isCarrier) maxSpeed *= 0.93;

    const targetVx = moving ? moveX * maxSpeed : 0;
    const targetVy = moving ? moveY * maxSpeed : 0;

    // Inertia with responsive acceleration & deceleration
    const accel = moving ? (isCarrier ? PHYSICS.playerAccel * 1.15 : PHYSICS.playerAccel) : PHYSICS.playerDecel;
    const dvx = targetVx - player.vx;
    const dvy = targetVy - player.vy;
    const dlen = Math.hypot(dvx, dvy);
    const maxDelta = accel * dt;
    if (dlen <= maxDelta) {
      player.vx = targetVx;
      player.vy = targetVy;
    } else if (dlen > 0.0001) {
      player.vx += (dvx / dlen) * maxDelta;
      player.vy += (dvy / dlen) * maxDelta;
    }

    player.x = clamp(player.x + player.vx * dt, -PITCH.halfLength - 1.5, PITCH.halfLength + 1.5);
    player.y = clamp(player.y + player.vy * dt, -PITCH.halfWidth - 1.5, PITCH.halfWidth + 1.5);

    const speed = Math.hypot(player.vx, player.vy);
    if (speed > 0.35) {
      // Smoothly turn facing direction toward movement
      const nx = player.vx / speed;
      const ny = player.vy / speed;
      const turnAlpha = 1 - Math.exp(-16 * dt);
      player.facingX += (nx - player.facingX) * turnAlpha;
      player.facingY += (ny - player.facingY) * turnAlpha;
      const fl = Math.hypot(player.facingX, player.facingY) || 1;
      player.facingX /= fl;
      player.facingY /= fl;

      player.stridePhase += speed * dt * 2.4;
      player.lean = clamp(speed / player.sprintSpeed, 0, 1);
    } else {
      player.lean *= Math.exp(-10 * dt);
    }
  }

  function resolvePlayerCollisions() {
    const minSep = PHYSICS.playerRadius * 1.85;
    for (let i = 0; i < state.players.length; i += 1) {
      const a = state.players[i];
      for (let j = i + 1; j < state.players.length; j += 1) {
        const b = state.players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < minSep) {
          const push = (minSep - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  function checkTacklesAndSteals() {
    let events = 0;
    const b = state.ball;
    const carrier = b.ownerId !== null ? state.players[b.ownerId] : null;
    if (!carrier) return events;

    for (const p of state.players) {
      if (p.team === carrier.team || p.stunTimer > 0 || p.pickupCooldown > 0) continue;
      const d = dist(p.x, p.y, carrier.x, carrier.y);

      // Active slide tackle
      if (p.tackleTimer > 0 && d < PHYSICS.tackleReach) {
        const toCarrierX = (carrier.x - p.x) / (d || 1);
        const toCarrierY = (carrier.y - p.y) / (d || 1);
        const facingAlign = p.facingX * toCarrierX + p.facingY * toCarrierY;
        const successProb = clamp(0.45 + facingAlign * 0.35 + (1 - d / PHYSICS.tackleReach) * 0.25, 0.2, 0.94);

        if (rng() < successProb) {
          // Clean dispossession!
          carrier.pickupCooldown = 0.55;
          carrier.stunTimer = 0.28;
          b.ownerId = null;
          b.vx = p.facingX * 8.5 + (rng() - 0.5) * 2.0;
          b.vy = p.facingY * 8.5 + (rng() - 0.5) * 2.0;
          b.vz = 0.9;
          b.lastTouchTeam = p.team;
          b.lastTouchPlayerId = p.id;
          p.tackleTimer = 0.08;
          if (p.team === 0 && p.role !== 'GK') state.controlledId = p.id;
          events |= EVENT_TACKLE;
          spawnTurfPuffs(b.x, b.y, 7);
          return events;
        } else {
          // Missed tackle -> brief recovery stun
          p.tackleTimer = 0;
          p.stunTimer = PHYSICS.tackleStun;
        }
      }

      // Standing dispossession when closing tightly onto carrier's ball
      const ballDist = dist(p.x, p.y, b.x, b.y);
      if (p.tackleTimer <= 0 && ballDist < PHYSICS.playerRadius * 1.32 && carrier.role !== 'GK') {
        if (rng() < 0.08) {
          carrier.pickupCooldown = 0.45;
          b.ownerId = p.id;
          b.lastTouchTeam = p.team;
          b.lastTouchPlayerId = p.id;
          b.passTargetId = null;
          if (p.team === 0 && p.role !== 'GK') state.controlledId = p.id;
          events |= EVENT_KICK;
          return events;
        }
      }
    }
    return events;
  }

  function updateBall(dt) {
    let events = 0;
    const b = state.ball;

    if (b.passTimer > 0) {
      b.passTimer = Math.max(0, b.passTimer - dt);
      if (b.passTimer === 0) b.passTargetId = null;
    }

    // Dribble attachment
    if (b.ownerId !== null) {
      const carrier = state.players[b.ownerId];
      const strideBob = Math.sin(carrier.stridePhase) * 0.14 * carrier.lean;
      const targetX = carrier.x + carrier.facingX * (PHYSICS.dribbleDist + strideBob);
      const targetY = carrier.y + carrier.facingY * (PHYSICS.dribbleDist + strideBob);
      const attachAlpha = 1 - Math.exp(-24 * dt);
      b.x += (targetX - b.x) * attachAlpha;
      b.y += (targetY - b.y) * attachAlpha;
      b.z = 0;
      b.vx = carrier.vx;
      b.vy = carrier.vy;
      b.vz = 0;
      b.rollAngle += Math.hypot(carrier.vx, carrier.vy) * dt * 2.2;
      b.trail.length = 0;
      state.stats[carrier.team].possessionTicks += 1;
      return events;
    }

    // Free ball 3D integration
    const prevX = b.x;
    const prevY = b.y;
    const prevZ = b.z;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    if (b.z > 0 || b.vz > 0) {
      b.vz -= PHYSICS.gravity * dt;
      const airDrag = Math.pow(PHYSICS.ballAirDrag, dt * 60);
      b.vx *= airDrag;
      b.vy *= airDrag;
      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 1.6) {
          b.vz = -b.vz * PHYSICS.ballBounce;
          spawnTurfPuffs(b.x, b.y, 3);
        } else {
          b.vz = 0;
        }
      }
    } else {
      const groundDrag = Math.pow(PHYSICS.ballGroundDrag, dt * 60);
      b.vx *= groundDrag;
      b.vy *= groundDrag;
      if (Math.hypot(b.vx, b.vy) < 0.08) {
        b.vx = 0;
        b.vy = 0;
      }
    }

    const speed = Math.hypot(b.vx, b.vy);
    b.rollAngle += speed * dt * 2.5;

    // Motion trail when ball travels briskly
    if (speed > 9.5) {
      b.trail.push({ x: b.x, y: b.y, z: b.z });
      if (b.trail.length > 10) b.trail.shift();
    } else if (b.trail.length > 0) {
      b.trail.shift();
    }

    // --- Goalposts, crossbar & goal line detection ---
    for (const side of [-1, 1]) {
      const goalLineX = side * PITCH.halfLength;
      const crossedLine = (side === 1 && prevX <= goalLineX && b.x >= goalLineX)
        || (side === -1 && prevX >= goalLineX && b.x <= goalLineX);

      // Post cylinders at (goalLineX, +-goalHalfWidth)
      for (const postSign of [-1, 1]) {
        const py = postSign * PITCH.goalHalfWidth;
        const pd = dist(b.x, b.y, goalLineX, py);
        if (pd < PHYSICS.ballRadius + PITCH.postRadius && b.z < PITCH.crossbarHeight + PHYSICS.ballRadius) {
          const nx = (b.x - goalLineX) / (pd || 1);
          const ny = (b.y - py) / (pd || 1);
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) {
            b.vx = (b.vx - 2 * dot * nx) * PHYSICS.ballPostRestitution;
            b.vy = (b.vy - 2 * dot * ny) * PHYSICS.ballPostRestitution;
            b.x = goalLineX + nx * (PHYSICS.ballRadius + PITCH.postRadius + 0.04);
            b.y = py + ny * (PHYSICS.ballRadius + PITCH.postRadius + 0.04);
            events |= EVENT_POST;
          }
        }
      }

      // Crossbar collision
      if (crossedLine && Math.abs(b.y) < PITCH.goalHalfWidth) {
        if (Math.abs(b.z - PITCH.crossbarHeight) < PHYSICS.ballRadius + 0.16) {
          b.vx = -b.vx * PHYSICS.ballPostRestitution;
          b.vz = Math.abs(b.vz) * 0.5 + 2.2;
          b.x = goalLineX - side * (PHYSICS.ballRadius + 0.08);
          events |= EVENT_POST;
        }
      }

      // Goal scored!
      if (state.phase === 'playing' && side * b.x > PITCH.halfLength + PHYSICS.ballRadius * 0.55) {
        if (Math.abs(b.y) < PITCH.goalHalfWidth - PHYSICS.ballRadius * 0.25 && b.z < PITCH.crossbarHeight - PHYSICS.ballRadius * 0.15) {
          const scoringTeam = attackDir(0, state.half) === side ? 0 : 1;
          state.score[scoringTeam] += 1;
          state.lastGoalTeam = scoringTeam;

          // Attribute goal to last touching player on scoring team (or fallback striker)
          let scorerPlayer = state.players[b.lastTouchPlayerId];
          if (!scorerPlayer || scorerPlayer.team !== scoringTeam) {
            scorerPlayer = state.players[scoringTeam * 7 + 6];
          }
          const minute = matchMinute();
          state.lastGoalScorer = scorerPlayer.name;
          state.lastGoalMinute = minute;
          state.goals.push({
            team: scoringTeam,
            scorer: scorerPlayer.name,
            num: scorerPlayer.num,
            minute,
          });

          state.phase = 'goal';
          state.phaseTimer = MATCH.goalCelebrationSeconds;
          state.scoreboardPopTimer = 1.6;
          state.crowdJumpTimer = 2.8;
          if (side === -1) state.netRippleLeft = 1.0;
          else state.netRippleRight = 1.0;

          // Dampen ball inside the net
          b.vx *= 0.28;
          b.vy *= 0.28;
          b.vz *= 0.25;
          spawnGoalConfetti(scoringTeam);
          events |= EVENT_GOAL;
          return events;
        }
      }

      // Contain ball inside goal net after crossing line during celebration
      if (side * b.x > PITCH.halfLength && Math.abs(b.y) < PITCH.goalHalfWidth) {
        const backX = side * (PITCH.halfLength + PITCH.goalDepth - PHYSICS.ballRadius);
        if (side * b.x > side * backX) {
          b.x = backX;
          b.vx = -b.vx * 0.22;
          if (side === -1) state.netRippleLeft = Math.max(state.netRippleLeft, 0.9);
          else state.netRippleRight = Math.max(state.netRippleRight, 0.9);
        }
        if (Math.abs(b.y) > PITCH.goalHalfWidth - PHYSICS.ballRadius) {
          b.y = Math.sign(b.y) * (PITCH.goalHalfWidth - PHYSICS.ballRadius);
          b.vy *= -0.25;
        }
      }
    }

    // --- Ball interception / goalkeeper saves / pickup ---
    if (state.phase === 'playing') {
      let catcher = null;
      let bestDist = Infinity;

      for (const p of state.players) {
        if (p.pickupCooldown > 0 || p.stunTimer > 0) continue;
        const d = dist(p.x, p.y, b.x, b.y);

        // Goalkeeper extended diving save reach
        if (p.role === 'GK') {
          const reach = p.diveTimer > 0 ? PHYSICS.gkReach * 1.25 : PHYSICS.gkReach;
          if (d < reach && b.z < PITCH.crossbarHeight + 0.15) {
            if (speed > PHYSICS.gkCatchSpeedLimit) {
              // Dramatic parry / deflection!
              const dir = attackDir(p.team, state.half);
              b.vx = dir * (8.5 + rng() * 4.5);
              b.vy = (Math.sign(b.y - p.y) || (rng() < 0.5 ? -1 : 1)) * (6.5 + rng() * 4.5);
              b.vz = 2.6 + rng() * 1.8;
              b.lastTouchTeam = p.team;
              b.lastTouchPlayerId = p.id;
              p.pickupCooldown = 0.45;
              spawnTurfPuffs(b.x, b.y, 6);
              events |= EVENT_KICK;
              return events;
            }
            catcher = p;
            bestDist = 0;
            break;
          }
          continue;
        }

        const captureDist = p.tackleTimer > 0 ? PHYSICS.tackleReach * 0.92 : PHYSICS.dribbleCaptureDist;
        if (d < captureDist && b.z <= PHYSICS.dribbleCaptureZ && d < bestDist) {
          bestDist = d;
          catcher = p;
        }
      }

      if (catcher) {
        b.ownerId = catcher.id;
        b.lastTouchTeam = catcher.team;
        b.lastTouchPlayerId = catcher.id;
        b.passTargetId = null;
        b.z = 0;
        b.vz = 0;
        if (catcher.role === 'GK') {
          catcher.gkHoldTimer = 0.65;
        } else if (catcher.team === 0) {
          state.controlledId = catcher.id;
        }
        return events;
      }

      // --- Out of bounds simplified restarts ---
      if (Math.abs(b.y) > PITCH.halfWidth + 0.45) {
        const restartTeam = 1 - b.lastTouchTeam;
        const rx = clamp(b.x, -PITCH.halfLength + 2.5, PITCH.halfLength - 2.5);
        const ry = Math.sign(b.y) * (PITCH.halfWidth - 0.6);
        triggerQuickRestart('THROW-IN', restartTeam, rx, ry);
        events |= EVENT_RESTART | EVENT_KICK;
        return events;
      }

      if (Math.abs(b.x) > PITCH.halfLength + 0.55 && (Math.abs(b.y) >= PITCH.goalHalfWidth || b.z >= PITCH.crossbarHeight)) {
        const side = Math.sign(b.x);
        const defendingTeam = attackDir(0, state.half) === side ? 1 : 0;
        if (b.lastTouchTeam === defendingTeam) {
          // Corner kick for attacking team
          const cornerTeam = 1 - defendingTeam;
          const cx = side * (PITCH.halfLength - 0.9);
          const cy = (Math.sign(prevY) || 1) * (PITCH.halfWidth - 0.9);
          triggerQuickRestart('CORNER KICK', cornerTeam, cx, cy);
        } else {
          // Goal kick for defending team
          const gx = side * (PITCH.halfLength - 3.6);
          const gy = Math.sign(prevY) * 2.5;
          triggerQuickRestart('GOAL KICK', defendingTeam, gx, gy);
        }
        events |= EVENT_RESTART | EVENT_KICK;
        return events;
      }
    }

    return events;
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const pt = state.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z = Math.max(0, pt.z + pt.vz * dt);
      if (pt.kind === 'confetti') {
        pt.vz -= 6.5 * dt;
        pt.vx *= Math.exp(-0.9 * dt);
        pt.vy *= Math.exp(-0.9 * dt);
        pt.rot += pt.vrot * dt;
      } else {
        pt.vz -= 12 * dt;
        pt.vx *= Math.exp(-3.5 * dt);
        pt.vy *= Math.exp(-3.5 * dt);
      }
    }
  }

  /** Advance simulation by fixed dt (1/60s). `demoMode` lets AI control both teams (for title & shots). */
  function step(dt, inputSample, demoMode = false) {
    let events = 0;
    state.elapsed += dt;
    if (state.scoreboardPopTimer > 0) state.scoreboardPopTimer = Math.max(0, state.scoreboardPopTimer - dt);
    if (state.crowdJumpTimer > 0) state.crowdJumpTimer = Math.max(0, state.crowdJumpTimer - dt);
    if (state.restartBannerTimer > 0) state.restartBannerTimer = Math.max(0, state.restartBannerTimer - dt);
    if (state.netRippleLeft > 0) state.netRippleLeft = Math.max(0, state.netRippleLeft - dt * 1.1);
    if (state.netRippleRight > 0) state.netRippleRight = Math.max(0, state.netRippleRight - dt * 1.1);

    updateParticles(dt);

    // Countdown before kickoff
    if (state.phase === 'countdown') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = 'playing';
        state.phaseTimer = 0;
        // Kickoff touch to striker
        const stId = state.kickoffTeam * 7 + 6;
        state.ball.ownerId = stId;
        state.ball.lastTouchTeam = state.kickoffTeam;
        state.ball.lastTouchPlayerId = stId;
        events |= EVENT_WHISTLE;
      }
      return events;
    }

    // Goal celebration pause before resetting to center circle
    if (state.phase === 'goal') {
      state.phaseTimer -= dt;
      updateBall(dt);
      // Let players gently jog / celebrate
      for (const p of state.players) {
        p.vx *= Math.exp(-3 * dt);
        p.vy *= Math.exp(-3 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (state.phaseTimer <= 0) {
        placeKickoffFormation(1 - state.lastGoalTeam);
        state.phase = 'countdown';
        state.phaseTimer = 1.1;
      }
      return events;
    }

    if (state.phase === 'halftime' || state.phase === 'fulltime') {
      return events;
    }

    // --- Active match play (or attract-mode live match on title screen) ---
    if (state.phase === 'playing') {
      state.halfElapsed += dt;
      if (state.halfElapsed >= MATCH.halfRealSeconds) {
        state.halfElapsed = MATCH.halfRealSeconds;
        state.shotCharging = false;
        state.shotCharge = 0;
        if (state.half === 1) {
          state.phase = 'halftime';
          events |= EVENT_HALFTIME | EVENT_WHISTLE;
        } else {
          state.phase = 'fulltime';
          events |= EVENT_FULLTIME | EVENT_WHISTLE;
        }
        return events;
      }
    }

    // Defenders assignment for both teams
    const defHome = assignDefenders(0, state);
    const defAway = assignDefenders(1, state);

    // Handle mouse click for human player (through-ball if possessing, switch player if defending)
    const controlled = state.players[state.controlledId];
    const humanHasBall = !demoMode && state.phase === 'playing' && state.ball.ownerId === controlled.id;

    if (!demoMode && state.phase === 'playing' && inputSample) {
      if (inputSample.clickWorld) {
        if (humanHasBall) {
          executeThroughBall(controlled, inputSample.clickWorld.x, inputSample.clickWorld.y);
          state.shotCharging = false;
          state.shotCharge = 0;
          events |= EVENT_KICK;
        } else {
          switchControlNearest(inputSample.clickWorld.x, inputSample.clickWorld.y, false);
        }
      }

      if (inputSample.passPressed) {
        if (state.ball.ownerId === state.controlledId) {
          executeShortPass(controlled, inputSample.moveX, inputSample.moveY);
          state.shotCharging = false;
          state.shotCharge = 0;
          events |= EVENT_KICK;
        } else {
          switchControlNearest(state.ball.x, state.ball.y, false);
        }
      }

      if (inputSample.tacklePressed && state.ball.ownerId !== state.controlledId) {
        const p = state.players[state.controlledId];
        const dx = Math.hypot(inputSample.moveX, inputSample.moveY) > 0.1 ? inputSample.moveX : (state.ball.x - p.x);
        const dy = Math.hypot(inputSample.moveX, inputSample.moveY) > 0.1 ? inputSample.moveY : (state.ball.y - p.y);
        if (triggerSlideTackle(p, dx, dy)) events |= EVENT_TACKLE;
      }

      // Shot charge & release
      if (state.ball.ownerId === state.controlledId) {
        if (inputSample.shootHeld) {
          state.shotCharging = true;
          state.shotCharge = Math.min(1, state.shotCharge + dt / PHYSICS.maxChargeSeconds);
        }
        if ((inputSample.shootReleased || state.shotCharge >= 1) && state.shotCharging) {
          const dir = attackDir(0, state.half);
          const goalX = dir * PITCH.halfLength;
          // Aim corner with vertical input; default subtly toward far post
          const aimY = Math.abs(inputSample.moveY) > 0.15
            ? inputSample.moveY * (PITCH.goalHalfWidth * 0.88)
            : -Math.sign(controlled.y || 1) * (PITCH.goalHalfWidth * 0.45);
          executeShot(controlled, goalX, aimY, state.shotCharge);
          state.shotCharging = false;
          state.shotCharge = 0;
          events |= EVENT_KICK;
        }
      } else {
        state.shotCharging = false;
        state.shotCharge = 0;
      }
    }

    // Update all 14 players
    for (const p of state.players) {
      if (!demoMode && state.phase === 'playing' && p.id === state.controlledId && inputSample) {
        updatePlayerMovement(p, dt, inputSample.moveX, inputSample.moveY, inputSample.sprint);
        continue;
      }

      const defs = p.team === 0 ? defHome : defAway;
      const decision = decidePlayerAI(p, state, defs, rng);

      if (decision.action === 'pass' && state.ball.ownerId === p.id) {
        const dx = decision.targetX - p.x;
        const dy = decision.targetY - p.y;
        const d = Math.hypot(dx, dy) || 1;
        executeShortPass(p, dx / d, dy / d);
        events |= EVENT_KICK;
      } else if (decision.action === 'through' && state.ball.ownerId === p.id) {
        executeThroughBall(p, decision.targetX, decision.targetY);
        events |= EVENT_KICK;
      } else if (decision.action === 'shoot' && state.ball.ownerId === p.id) {
        executeShot(p, decision.targetX, decision.targetY, decision.power);
        events |= EVENT_KICK;
      } else if (decision.action === 'tackle') {
        const dx = state.ball.x - p.x;
        const dy = state.ball.y - p.y;
        if (triggerSlideTackle(p, dx, dy)) events |= EVENT_TACKLE;
      } else if (decision.action === 'dive') {
        p.diveTimer = PHYSICS.gkDiveDuration;
        p.diveCooldown = PHYSICS.gkDiveCooldown;
        p.diveDir = decision.diveDir;
      }

      updatePlayerMovement(p, dt, decision.moveX, decision.moveY, decision.sprint);
    }

    resolvePlayerCollisions();
    events |= checkTacklesAndSteals();
    events |= updateBall(dt);

    return events;
  }

  resetMatch('title');

  return {
    state,
    resetMatch,
    startSecondHalf,
    placeKickoffFormation,
    spawnGoalConfetti,
    formattedClock,
    matchMinute,
    step,
  };
}
