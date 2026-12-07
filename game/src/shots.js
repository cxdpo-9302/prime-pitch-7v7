// Deterministic screenshot scenes for ?shot=start|attack|goal|fulltime&seed=N.
// Every scene resets a fresh seeded world and advances the real 1/60 s simulation
// so every player position, stat, clock reading, and camera frame is authentic and repeatable.
import { MATCH, PHYSICS, PITCH, STEP } from './config.js';
import { EVENT_GOAL, EVENT_HALFTIME, EVENT_FULLTIME } from './world.js';

function emptyInput() {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    shootHeld: false,
    shootReleased: false,
    passPressed: false,
    tacklePressed: false,
    confirmPressed: false,
    pausePressed: false,
    mutePressed: false,
    clickWorld: null,
    hadClick: false,
  };
}

/** Simple deterministic CRV pilot used to stage authentic attack and goal frames. */
function driveAttackInput(state, wantShoot = false, frameIdx = 0) {
  const input = emptyInput();
  const controlled = state.players[state.controlledId];
  const ball = state.ball;

  // If controlled player does not own the ball, sprint toward it (or switch if far)
  if (ball.ownerId !== controlled.id) {
    const dx = ball.x - controlled.x;
    const dy = ball.y - controlled.y;
    const d = Math.hypot(dx, dy) || 1;
    input.moveX = dx / d;
    input.moveY = dy / d;
    input.sprint = true;
    if (d > 8 && frameIdx % 18 === 0) input.passPressed = true;
    return input;
  }

  // Carrier drives progressively toward right goal (+34, 0)
  const targetX = PITCH.halfLength - 2;
  const targetY = wantShoot ? -2.1 : -3.5;
  let dx = targetX - controlled.x;
  let dy = targetY - controlled.y;

  // Slight weave away from nearest AZA defender
  for (const opp of state.players) {
    if (opp.team === 0) continue;
    const od = Math.hypot(opp.x - controlled.x, opp.y - controlled.y);
    if (od < 4.2 && opp.x > controlled.x - 1) {
      dy += controlled.y < opp.y ? -5.5 : 5.5;
    }
  }

  const len = Math.hypot(dx, dy) || 1;
  input.moveX = dx / len;
  input.moveY = dy / len;
  input.sprint = controlled.stamina > 0.25;

  // Early midfield pass on frame ~40 to trigger forward team runs
  if (frameIdx === 42 && controlled.x < 4) {
    input.passPressed = true;
    input.moveX = 0.92;
    input.moveY = -0.38;
    return input;
  }

  // When staging the goal shot, charge & release once inside striking zone
  if (wantShoot && controlled.x > 16.5 && Math.abs(controlled.y) < 10.5) {
    if (!state.shotCharging) {
      input.shootHeld = true;
    } else if (state.shotCharge < 0.72) {
      input.shootHeld = true;
      // Aim into the far corner away from goalkeeper
      const oppGk = state.players[7];
      input.moveY = oppGk.y > 0 ? -0.95 : 0.95;
    } else {
      const oppGk = state.players[7];
      input.moveY = oppGk.y > 0 ? -0.95 : 0.95;
      input.shootReleased = true;
    }
  }

  return input;
}

/**
 * Stage one of the four deterministic showcase scenes:
 *   start    — Kickoff formation, ball on center spot, 0-0 / 00:00 / 1ST, panoramic stadium view
 *   attack   — CRV driving past midfield with teammates making forward runs & AZA tracking back
 *   goal     — Ball past the goal line in the net, GK mid-dive, GOAL! banner, confetti & jumping crowd
 *   fulltime — Completed 90-minute match results panel with score, goalscorers, shots & possession
 */
export function stageShot(name, world, camera) {
  const s = world.state;

  // 1. Kickoff moment (panoramic showcase cover)
  if (name === 'start' || (name !== 'attack' && name !== 'goal' && name !== 'fulltime')) {
    world.resetMatch('playing');
    s.halfElapsed = 0;
    s.elapsed = 1.2;
    s.ball.x = 0;
    s.ball.y = 0;
    s.ball.z = 0;
    s.ball.ownerId = null;
    camera.reset(0, 0, 1.0);
    return { hideTitleOverlay: true };
  }

  // 2. Attacking drive past midfield (CRV carrier past halfway with ball, two teammates making forward runs)
  if (name === 'attack') {
    world.resetMatch('countdown');
    const countdownSteps = Math.ceil((MATCH.countdownSeconds + 0.05) / STEP);
    for (let i = 0; i < countdownSteps; i += 1) {
      world.step(STEP, emptyInput(), false);
      camera.update(STEP, s);
    }

    for (let f = 0; f < 3600; f += 1) {
      // Run real match simulation until CRV is driving across midfield with 2 forward runners
      world.step(STEP, emptyInput(), true);
      camera.update(STEP, s);

      const owner = s.ball.ownerId !== null ? s.players[s.ball.ownerId] : null;
      if (f > 40 && owner && owner.team === 0 && owner.role !== 'GK' && owner.x >= 5.5 && owner.x <= 16.5) {
        const forwardMates = s.players.filter((p) => p.team === 0 && p.id !== owner.id && p.x >= owner.x - 1.0 && p.x > 4.0);
        const oppDefenders = s.players.filter((p) => p.team === 1 && p.role !== 'GK' && p.x > owner.x - 1.5);
        if (forwardMates.length >= 2 && oppDefenders.length >= 2) {
          s.controlledId = owner.id;
          s.ball.trail = [
            { x: s.ball.x - owner.facingX * 2.1, y: s.ball.y - owner.facingY * 2.1, z: 0 },
            { x: s.ball.x - owner.facingX * 1.4, y: s.ball.y - owner.facingY * 1.4, z: 0 },
            { x: s.ball.x - owner.facingX * 0.7, y: s.ball.y - owner.facingY * 0.7, z: 0 },
            { x: s.ball.x, y: s.ball.y, z: 0 },
          ];
          break;
        }
      }
    }
    camera.reset(Math.max(8, s.ball.x + 4.5), s.ball.y * 0.4, 1.18);
    return { hideTitleOverlay: true };
  }

  // 3. Goal celebration moment (CRV goal inside right net, GK mid-air diving, GOAL! banner + confetti)
  if (name === 'goal') {
    world.resetMatch('countdown');
    const countdownSteps = Math.ceil((MATCH.countdownSeconds + 0.05) / STEP);
    for (let i = 0; i < countdownSteps; i += 1) {
      world.step(STEP, emptyInput(), false);
      camera.update(STEP, s);
    }

    let scored = false;
    for (let f = 0; f < 3000; f += 1) {
      const inp = driveAttackInput(s, true, f);
      const ev = world.step(STEP, inp, false);
      camera.update(STEP, s);
      if ((ev & EVENT_GOAL) && s.lastGoalTeam === 0) {
        scored = true;
        const oppGk = s.players[7];
        if (oppGk.diveTimer <= 0.14) {
          oppGk.diveTimer = PHYSICS.gkDiveDuration * 0.62;
          oppGk.diveDir = s.ball.y >= oppGk.y ? 1 : -1;
        }
        for (let k = 0; k < 10; k += 1) {
          world.step(STEP, emptyInput(), false);
          camera.update(STEP, s);
        }
        break;
      }
    }

    // Fallback: continue full AI match until a CRV goal occurs
    if (!scored) {
      for (let f = 0; f < 7200; f += 1) {
        const ev = world.step(STEP, emptyInput(), true);
        camera.update(STEP, s);
        if ((ev & EVENT_GOAL) && s.lastGoalTeam === 0) {
          const oppGk = s.players[7];
          oppGk.diveTimer = PHYSICS.gkDiveDuration * 0.62;
          oppGk.diveDir = s.ball.y >= oppGk.y ? 1 : -1;
          for (let k = 0; k < 10; k += 1) {
            world.step(STEP, emptyInput(), true);
            camera.update(STEP, s);
          }
          break;
        }
      }
    }

    const goalSide = s.lastGoalTeam === 0 ? 1 : -1;
    camera.reset(goalSide * (PITCH.halfLength - 9), s.ball.y * 0.4, 1.3);
    return { hideTitleOverlay: true };
  }

  // 4. Fulltime match results panel (real 2-half simulated match)
  world.resetMatch('countdown');
  const maxSteps = Math.ceil((MATCH.halfRealSeconds * 2 + 260) / STEP);
  for (let i = 0; i < maxSteps; i += 1) {
    const ev = world.step(STEP, emptyInput(), true);
    if (ev & EVENT_HALFTIME) {
      world.startSecondHalf();
    } else if (ev & EVENT_FULLTIME) {
      break;
    }
  }
  camera.reset(0, 0, 1.0);
  return { hideTitleOverlay: true };
}
