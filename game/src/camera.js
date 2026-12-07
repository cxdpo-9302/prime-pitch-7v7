// Broadcast TV camera: exponential ball tracking with velocity look-ahead,
// dynamic zoom (wide at midfield, closer near penalty boxes), and stadium-edge clamping.
import { CAMERA, PITCH } from './config.js';

export function createCamera() {
  const state = {
    x: 0,
    y: 0,
    zoom: 1.04,
    shake: 0,
    viewWidth: 1280,
    viewHeight: 800,
  };

  function pixelsPerMeter() {
    const scaleX = state.viewWidth / 1280;
    const scaleY = state.viewHeight / 760;
    const base = CAMERA.basePixelsPerMeter * Math.min(scaleX, scaleY);
    return base * state.zoom;
  }

  function clampPosition(x, y, zoom) {
    const scaleX = state.viewWidth / 1280;
    const scaleY = state.viewHeight / 760;
    const ppm = CAMERA.basePixelsPerMeter * Math.min(scaleX, scaleY) * zoom;
    const halfViewW = (state.viewWidth * 0.5) / ppm;
    const halfViewH = (state.viewHeight * 0.5) / ppm;

    // Never expose empty space beyond the stadium stands perimeter
    const maxX = Math.max(0, PITCH.stadiumHalfX - halfViewW);
    const maxY = Math.max(0, PITCH.stadiumHalfY - halfViewH);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }

  function reset(x = 0, y = 0, zoom = 1.04) {
    state.zoom = zoom;
    const clamped = clampPosition(x, y, zoom);
    state.x = clamped.x;
    state.y = clamped.y;
    state.shake = 0;
  }

  function setViewport(width, height) {
    state.viewWidth = Math.max(320, width);
    state.viewHeight = Math.max(240, height);
  }

  function computeTarget(worldState) {
    const ball = worldState.ball;
    const phase = worldState.phase;

    if (phase === 'countdown' || phase === 'title') {
      // Panoramic midfield kickoff view
      return { x: ball.x * 0.35, y: ball.y * 0.35, zoom: 1.02 };
    }

    if (phase === 'goal') {
      // Push in slightly toward the scoring goalmouth
      const goalX = worldState.lastGoalTeam === 0 ? PITCH.halfLength - 6 : -PITCH.halfLength + 6;
      return { x: goalX, y: ball.y * 0.35, zoom: 1.32 };
    }

    if (phase === 'halftime' || phase === 'fulltime') {
      return { x: 0, y: 0, zoom: 1.02 };
    }

    // Active play: smooth ball follow + velocity look-ahead
    const lookX = Math.max(-CAMERA.maxLookAhead, Math.min(CAMERA.maxLookAhead, ball.vx * CAMERA.lookAheadTime));
    const lookY = Math.max(-CAMERA.maxLookAhead * 0.6, Math.min(CAMERA.maxLookAhead * 0.6, ball.vy * CAMERA.lookAheadTime));
    const tx = ball.x + lookX;
    const ty = ball.y * 0.86 + lookY * 0.6;

    // Zoom in near penalty areas, pull wide in midfield
    const absX = Math.abs(ball.x);
    const boxStart = PITCH.halfLength - PITCH.penaltyAreaDepth - 6; // 17m from center
    const attackFactor = Math.max(0, Math.min(1, (absX - boxStart) / (PITCH.halfLength - boxStart)));
    const targetZoom = CAMERA.minZoom + attackFactor * (CAMERA.maxZoom - CAMERA.minZoom);

    return { x: tx, y: ty, zoom: targetZoom };
  }

  function update(dt, worldState) {
    const target = computeTarget(worldState);
    const followAlpha = 1 - Math.exp(-CAMERA.followLerp * dt);
    const zoomAlpha = 1 - Math.exp(-CAMERA.zoomLerp * dt);

    state.zoom += (target.zoom - state.zoom) * zoomAlpha;
    const nextX = state.x + (target.x - state.x) * followAlpha;
    const nextY = state.y + (target.y - state.y) * followAlpha;
    const clamped = clampPosition(nextX, nextY, state.zoom);
    state.x = clamped.x;
    state.y = clamped.y;

    if (state.shake > 0) {
      state.shake = Math.max(0, state.shake - dt * 2.4);
    }
  }

  function snapTo(worldState) {
    const target = computeTarget(worldState);
    state.zoom = target.zoom;
    const clamped = clampPosition(target.x, target.y, state.zoom);
    state.x = clamped.x;
    state.y = clamped.y;
  }

  function triggerShake(amount = 0.6) {
    state.shake = Math.max(state.shake, amount);
  }

  function worldToScreen(wx, wy) {
    const ppm = pixelsPerMeter();
    return {
      x: state.viewWidth * 0.5 + (wx - state.x) * ppm,
      y: state.viewHeight * 0.5 + (wy - state.y) * ppm,
    };
  }

  function screenToWorld(sx, sy) {
    const ppm = pixelsPerMeter();
    return {
      x: state.x + (sx - state.viewWidth * 0.5) / ppm,
      y: state.y + (sy - state.viewHeight * 0.5) / ppm,
    };
  }

  return {
    state,
    reset,
    setViewport,
    update,
    snapTo,
    triggerShake,
    pixelsPerMeter,
    worldToScreen,
    screenToWorld,
  };
}
