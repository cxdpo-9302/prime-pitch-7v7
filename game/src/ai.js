// Team & individual soccer AI for Prime Pitch 7v7.
// Handles dynamic 1-2-3-1 formation shifting, off-ball support/forward runs,
// primary pressing + secondary cover defense, goalkeeper positioning & shot-prediction dives,
// and structured opponent attacking build-up.
import { FORMATION_HOME, PHYSICS, PITCH } from './config.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Attacking direction (+1 = right goal +34, -1 = left goal -34). */
export function attackDir(team, half) {
  const homeDir = half === 1 ? 1 : -1;
  return team === 0 ? homeDir : -homeDir;
}

/** Compute dynamic formation anchor for a player based on ball position and team possession. */
export function formationAnchor(player, state) {
  const dir = attackDir(player.team, state.half);
  const base = FORMATION_HOME[player.slot];
  const bx = base.x * dir;
  const by = base.y * (dir === 1 ? 1 : -1);

  if (player.role === 'GK') {
    const goalX = -dir * PITCH.halfLength;
    const toBallX = state.ball.x - goalX;
    const toBallY = state.ball.y;
    const len = Math.hypot(toBallX, toBallY) || 1;
    // Stay on the bisector between ball and goal center, stepping out conservatively
    const distFromLine = clamp(2.1 + Math.max(0, (len - 10) * 0.06), 1.9, 4.2);
    const gx = goalX + (toBallX / len) * distFromLine;
    const gy = clamp((toBallY / len) * distFromLine * 1.15, -PITCH.goalHalfWidth * 0.92, PITCH.goalHalfWidth * 0.92);
    return { x: gx, y: gy };
  }

  const owner = state.ball.ownerId !== null ? state.players[state.ball.ownerId] : null;
  const hasPossession = owner !== null && owner.team === player.team;
  const oppPossession = owner !== null && owner.team !== player.team;

  // Shift formation horizontally with the ball and team state
  const ballShiftX = state.ball.x * 0.44;
  const phaseShift = hasPossession ? dir * 5.8 : oppPossession ? -dir * 4.8 : 0;
  const ballShiftY = state.ball.y * 0.34;

  let tx = bx + ballShiftX + phaseShift;
  let ty = by + ballShiftY;

  // Attacking support: wingers & striker surge ahead into open forward channels
  if (hasPossession && owner && owner.id !== player.id) {
    if (player.role === 'ST') {
      const runLead = Math.max(state.ball.x * dir + 11.5, 16) * dir;
      tx = clamp(runLead, -PITCH.halfLength + 5.5, PITCH.halfLength - 5.5);
      ty = clamp(-Math.sign(state.ball.y || 1) * 5.2 + Math.sin(state.elapsed * 0.9) * 2.5, -14, 14);
    } else if (player.role === 'LM' || player.role === 'RM') {
      const side = player.role === 'LM' ? -dir : dir;
      // Surge forward ahead of the carrier along the flanks for passing/through-ball lanes
      tx = clamp(state.ball.x + dir * 11.5, -PITCH.halfLength + 5.5, PITCH.halfLength - 5.5);
      ty = clamp(side * 12.2, -PITCH.halfWidth + 2.5, PITCH.halfWidth - 2.5);
    } else if (player.role === 'CM') {
      tx = clamp(state.ball.x + dir * 2.5, -PITCH.halfLength + 8, PITCH.halfLength - 8);
      ty = clamp(-Math.sign(state.ball.y || 1) * 6.5, -11, 11);
    }
  }

  // Keep outfield players inside playable bounds
  tx = clamp(tx, -PITCH.halfLength + 3.0, PITCH.halfLength - 3.0);
  ty = clamp(ty, -PITCH.halfWidth + 2.2, PITCH.halfWidth - 2.2);
  return { x: tx, y: ty };
}

/** Find the primary presser and secondary cover defender for `team`. */
export function assignDefenders(team, state) {
  const ball = state.ball;
  const candidates = [];
  for (const p of state.players) {
    if (p.team !== team || p.role === 'GK') continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    candidates.push({ id: p.id, d });
  }
  candidates.sort((a, b) => a.d - b.d);
  return {
    presserId: candidates[0]?.id ?? -1,
    coverId: candidates[1]?.id ?? -1,
  };
}

/** Evaluate whether a teammate is a good pass target for `carrier`. */
export function pickBestPassTarget(carrier, state, preferredDirX = 0, preferredDirY = 0) {
  const dir = attackDir(carrier.team, state.half);
  let best = null;
  let bestScore = -1e9;
  const hasPref = Math.hypot(preferredDirX, preferredDirY) > 0.25;

  for (const mate of state.players) {
    if (mate.team !== carrier.team || mate.id === carrier.id) continue;
    if (mate.role === 'GK' && Math.abs(carrier.x) < 16) continue;
    const dx = mate.x - carrier.x;
    const dy = mate.y - carrier.y;
    const d = Math.hypot(dx, dy);
    if (d < 3.2 || d > 34) continue;

    const nx = dx / d;
    const ny = dy / d;

    let score = 0;
    if (hasPref) {
      const align = nx * preferredDirX + ny * preferredDirY;
      if (align < 0.15) continue;
      score += align * 42;
      score -= Math.abs(d - 14) * 0.7;
    } else {
      // AI preference: progressive forward passes to open teammates
      const forwardGain = (mate.x - carrier.x) * dir;
      score += forwardGain * 1.45;
      score -= Math.abs(d - 14) * 0.65;
      if (mate.role === 'ST') score += 6;
      if (mate.role === 'LM' || mate.role === 'RM') score += 3.5;
    }

    // Penalize opponents near the passing lane or tightly marking the receiver
    for (const opp of state.players) {
      if (opp.team === carrier.team) continue;
      const distToMate = dist(opp.x, opp.y, mate.x, mate.y);
      if (distToMate < 3.5) score -= (3.5 - distToMate) * 5.2;

      // Project opponent onto pass segment
      const t = clamp(((opp.x - carrier.x) * dx + (opp.y - carrier.y) * dy) / (d * d), 0.1, 0.9);
      const px = carrier.x + dx * t;
      const py = carrier.y + dy * t;
      const laneClear = dist(opp.x, opp.y, px, py);
      if (laneClear < 2.2) score -= (2.2 - laneClear) * 9.5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }

  return best ? { target: best, score: bestScore } : null;
}

/**
 * Compute AI decision for a single player.
 * Returns { moveX, moveY, sprint, action: null | 'pass' | 'through' | 'shoot' | 'tackle' | 'dive',
 *           targetX, targetY, power, diveDir }
 */
export function decidePlayerAI(player, state, defenders, rng) {
  const ball = state.ball;
  const dir = attackDir(player.team, state.half);
  const oppGoalX = dir * PITCH.halfLength;
  const ownGoalX = -dir * PITCH.halfLength;
  const out = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    action: null,
    targetX: oppGoalX,
    targetY: 0,
    power: 0.6,
    diveDir: 0,
  };

  // --- Goalkeeper AI ---
  if (player.role === 'GK') {
    // If GK holds the ball, distribute after a brief beat
    if (ball.ownerId === player.id) {
      if (player.gkHoldTimer <= 0) {
        const passChoice = pickBestPassTarget(player, state);
        if (passChoice) {
          out.action = 'pass';
          out.targetX = passChoice.target.x;
          out.targetY = passChoice.target.y;
        } else {
          out.action = 'through';
          out.targetX = dir * 8;
          out.targetY = (rng() - 0.5) * 18;
        }
      }
      return out;
    }

    // Check if an incoming shot requires a lateral dive
    const ballMovingTowardGoal = ball.ownerId === null && (ball.vx * -dir > 5.5);
    if (ballMovingTowardGoal && player.diveCooldown <= 0 && player.diveTimer <= 0) {
      const distX = (player.x - ball.x) * -dir; // positive if ball is in front of GK
      if (distX > 0.3 && distX < 19) {
        const timeToLine = Math.abs((player.x - ball.x) / (ball.vx || 0.001));
        if (timeToLine > 0.04 && timeToLine < 0.85) {
          const predY = ball.y + ball.vy * timeToLine;
          const predZ = Math.max(0, ball.z + ball.vz * timeToLine - 0.5 * PHYSICS.gravity * timeToLine * timeToLine);
          if (Math.abs(predY) < PITCH.goalHalfWidth + 1.2 && predZ < PITCH.crossbarHeight + 0.5) {
            const deltaY = predY - player.y;
            if (Math.abs(deltaY) > 0.7 && Math.abs(deltaY) < 4.8) {
              out.action = 'dive';
              out.diveDir = Math.sign(deltaY);
              return out;
            }
          }
        }
      }
    }

    // Conservative rush-out if loose ball is inside 6-yard goal area
    const inGoalArea = Math.abs(ball.x - ownGoalX) < PITCH.goalAreaDepth + 1.8 && Math.abs(ball.y) < PITCH.goalAreaWidth * 0.6;
    if (ball.ownerId === null && inGoalArea && Math.hypot(ball.vx, ball.vy) < 11) {
      const dx = ball.x - player.x;
      const dy = ball.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      out.moveX = dx / d;
      out.moveY = dy / d;
      out.sprint = true;
      return out;
    }

    const anchor = formationAnchor(player, state);
    const dx = anchor.x - player.x;
    const dy = anchor.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.25) {
      out.moveX = dx / d;
      out.moveY = dy / d;
      out.sprint = d > 2.2;
    }
    return out;
  }

  // --- Outfield player WITH ball (AI-controlled team or demo mode) ---
  if (ball.ownerId === player.id) {
    const distToGoal = dist(player.x, player.y, oppGoalX, 0);

    // Check pressure from nearest opponent
    let nearestOppDist = Infinity;
    let nearestOpp = null;
    for (const opp of state.players) {
      if (opp.team === player.team) continue;
      const d = dist(player.x, player.y, opp.x, opp.y);
      if (d < nearestOppDist) {
        nearestOppDist = d;
        nearestOpp = opp;
      }
    }

    // Shoot when within striking range of the penalty box
    const inShootZone = distToGoal < 16.5 && Math.abs(player.y) < 12.5 && (oppGoalX - player.x) * dir > 3.5;
    if (inShootZone && player.aiDecisionCooldown <= 0) {
      const shootChance = distToGoal < 10.5 ? 0.14 : 0.055;
      if (rng() < shootChance) {
        out.action = 'shoot';
        // Realistic shot dispersion: challenging corners, occasional wide/saved strikes
        const aimCorner = (rng() - 0.5) * (PITCH.goalHalfWidth * 2.55);
        out.targetX = oppGoalX;
        out.targetY = aimCorner;
        out.power = clamp(0.42 + (distToGoal / 24) * 0.42 + (rng() - 0.5) * 0.18, 0.32, 0.88);
        return out;
      }
    }

    // Consider passing or through-ball if pressured or good forward option exists
    if (player.aiDecisionCooldown <= 0) {
      const passChoice = pickBestPassTarget(player, state);
      const underPressure = nearestOppDist < 4.5;
      const crossZone = distToGoal < 19 && Math.abs(player.y) > 9.5;
      if (passChoice && (underPressure || crossZone || (passChoice.score > 11 && rng() < 0.22))) {
        const mate = passChoice.target;
        const forwardGain = (mate.x - player.x) * dir;
        if (forwardGain > 5.5 && (mate.role === 'ST' || mate.role === 'LM' || mate.role === 'RM')) {
          out.action = 'through';
          out.targetX = clamp(mate.x + dir * 5.2, -PITCH.halfLength + 3, PITCH.halfLength - 3);
          out.targetY = clamp(mate.y + mate.vy * 0.35, -PITCH.halfWidth + 2, PITCH.halfWidth - 2);
        } else {
          out.action = 'pass';
          out.targetX = mate.x;
          out.targetY = mate.y;
        }
        return out;
      }
    }

    // Otherwise dribble progressively toward goal, steering slightly away from nearest defender
    let gx = oppGoalX - player.x;
    let gy = (player.role === 'LM' || player.role === 'RM' ? Math.sign(player.y || 1) * 9 - player.y : -player.y * 0.65);
    const glen = Math.hypot(gx, gy) || 1;
    gx /= glen;
    gy /= glen;

    if (nearestOpp && nearestOppDist < 5.0) {
      const ax = player.x - nearestOpp.x;
      const ay = player.y - nearestOpp.y;
      const alen = Math.hypot(ax, ay) || 1;
      gx += (ax / alen) * 0.55;
      gy += (ay / alen) * 0.55;
    }
    const len = Math.hypot(gx, gy) || 1;
    out.moveX = gx / len;
    out.moveY = gy / len;
    out.sprint = distToGoal < 28 && player.stamina > 0.32;
    return out;
  }

  // --- Outfield player WITHOUT ball ---

  // If this player is the designated pass receiver, actively move to meet the ball
  if (ball.ownerId === null && ball.passTargetId === player.id) {
    const meetX = ball.x + ball.vx * 0.24;
    const meetY = ball.y + ball.vy * 0.24;
    const dx = meetX - player.x;
    const dy = meetY - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.2) {
      out.moveX = dx / d;
      out.moveY = dy / d;
      out.sprint = d > 2.5;
    }
    return out;
  }

  const owner = ball.ownerId !== null ? state.players[ball.ownerId] : null;
  const isPresser = defenders.presserId === player.id;
  const isCover = defenders.coverId === player.id;

  // Chase loose ball or press opponent carrier
  if (isPresser && (owner === null || owner.team !== player.team)) {
    const chaseX = ball.x + ball.vx * 0.16;
    const chaseY = ball.y + ball.vy * 0.16;
    const dx = chaseX - player.x;
    const dy = chaseY - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.2) {
      out.moveX = dx / d;
      out.moveY = dy / d;
      out.sprint = d > 2.2 && player.stamina > 0.22;
    }
    // Attempt smart slide tackle if close to opponent carrier from good angle
    if (owner && owner.team !== player.team && d < 2.4 && player.tackleCooldown <= 0 && player.aiDecisionCooldown <= 0) {
      if (rng() < 0.085) {
        out.action = 'tackle';
      }
    }
    return out;
  }

  // Secondary defender: cover goal-side passing channel
  if (isCover && owner !== null && owner.team !== player.team) {
    const coverX = ball.x + (ownGoalX - ball.x) * 0.28;
    const coverY = ball.y * 0.72;
    const dx = coverX - player.x;
    const dy = coverY - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.6) {
      out.moveX = dx / d;
      out.moveY = dy / d;
      out.sprint = d > 6.5 && player.stamina > 0.35;
    }
    return out;
  }

  // Default: glide to dynamic formation anchor (sprint on attacking runs when team has possession)
  const anchor = formationAnchor(player, state);
  const dx = anchor.x - player.x;
  const dy = anchor.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.65) {
    out.moveX = dx / d;
    out.moveY = dy / d;
    const teamAttacking = owner !== null && owner.team === player.team && (player.role === 'ST' || player.role === 'LM' || player.role === 'RM');
    out.sprint = (teamAttacking ? d > 3.2 : d > 7.5) && player.stamina > 0.22;
  }
  return out;
}
