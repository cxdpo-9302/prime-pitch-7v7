// Prime Pitch 7v7 — Broadcast 2.5D Canvas 2D renderer.
// Renders the twilight stadium bowl (with optional Blender stands base + seeded procedural crowd),
// LED perimeter boards, 4 corner floodlight towers, proportioned 68x44m pitch, 3D goals with nets,
// expressive 7v7 players, lofted 3D ball with separated shadow, and TV broadcast HUD overlays.
import { FONT, FONT_MONO, PALETTE, PHYSICS, PITCH, SPONSORS, STADIUM_STANDS_ASSET, TEAMS } from './config.js';
import { createRandom } from './random.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Generate deterministic stadium crowd spectators once from seed (zero Math.random). */
function generateCrowd(seed) {
  const rng = createRandom((seed ^ 0x51a7d00d) | 0);
  const spectators = [];
  const homeCols = TEAMS[0].crowdColors;
  const awayCols = TEAMS[1].crowdColors;
  const neutralCols = ['#cbd5e1', '#94a3b8', '#e2e8f0', '#fcd34d', '#64748b'];

  function pickColor(homeBias) {
    const r = rng();
    if (r < homeBias) return homeCols[Math.floor(rng() * homeCols.length)];
    if (r < homeBias + (0.72 - homeBias)) return awayCols[Math.floor(rng() * awayCols.length)];
    return neutralCols[Math.floor(rng() * neutralCols.length)];
  }

  // North main stand (top, densest): rows from y = -27.2 to -36.5
  for (let row = 0; row < 8; row += 1) {
    const y = -27.4 - row * 1.12;
    const count = 88;
    for (let i = 0; i < count; i += 1) {
      const x = -43 + (i + 0.5) * (86 / count) + (rng() - 0.5) * 0.45;
      // Leave narrow concrete stairways
      if (Math.abs((x + 42) % 14) < 0.75) continue;
      if (rng() < 0.08) continue;
      const homeBias = x < 4 ? 0.58 : 0.22;
      spectators.push({
        x,
        y: y + (rng() - 0.5) * 0.25,
        color: pickColor(homeBias),
        phase: rng() * Math.PI * 2,
        size: 0.28 + rng() * 0.14,
        flashSeed: rng(),
      });
    }
  }

  // South stand (bottom): rows from y = +27.4 to +35.8
  for (let row = 0; row < 7; row += 1) {
    const y = 27.4 + row * 1.15;
    const count = 82;
    for (let i = 0; i < count; i += 1) {
      const x = -42 + (i + 0.5) * (84 / count) + (rng() - 0.5) * 0.45;
      if (Math.abs((x + 42) % 14) < 0.75) continue;
      if (rng() < 0.12) continue;
      const homeBias = x < 4 ? 0.55 : 0.25;
      spectators.push({
        x,
        y: y + (rng() - 0.5) * 0.25,
        color: pickColor(homeBias),
        phase: rng() * Math.PI * 2,
        size: 0.28 + rng() * 0.14,
        flashSeed: rng(),
      });
    }
  }

  // West end stand (left, home supporters)
  for (let col = 0; col < 6; col += 1) {
    const x = -41.0 - col * 1.25;
    const count = 42;
    for (let i = 0; i < count; i += 1) {
      const y = -23 + (i + 0.5) * (46 / count) + (rng() - 0.5) * 0.45;
      if (Math.abs(y) < 1.8) continue; // tunnel entrance
      if (rng() < 0.12) continue;
      spectators.push({
        x: x + (rng() - 0.5) * 0.25,
        y,
        color: pickColor(0.65),
        phase: rng() * Math.PI * 2,
        size: 0.28 + rng() * 0.14,
        flashSeed: rng(),
      });
    }
  }

  // East end stand (right, away supporters)
  for (let col = 0; col < 6; col += 1) {
    const x = 41.0 + col * 1.25;
    const count = 42;
    for (let i = 0; i < count; i += 1) {
      const y = -23 + (i + 0.5) * (46 / count) + (rng() - 0.5) * 0.45;
      if (Math.abs(y) < 1.8) continue;
      if (rng() < 0.12) continue;
      spectators.push({
        x: x + (rng() - 0.5) * 0.25,
        y,
        color: pickColor(0.14),
        phase: rng() * Math.PI * 2,
        size: 0.28 + rng() * 0.14,
        flashSeed: rng(),
      });
    }
  }

  return spectators;
}

export function createRenderer(canvas, seed = 1) {
  const ctx = canvas.getContext('2d');
  const crowd = generateCrowd(seed);

  // Optional Blender-rendered stadium stands image (gracefully falls back to procedural if absent)
  let standsImg = null;
  let standsReady = false;
  const standsPromise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      standsImg = img;
      standsReady = true;
      resolve(true);
    };
    img.onerror = () => {
      standsImg = null;
      standsReady = false;
      resolve(false);
    };
    img.src = STADIUM_STANDS_ASSET;
  });

  function resize(camera) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.floor(canvas.clientWidth || window.innerWidth || 1280));
    const h = Math.max(240, Math.floor(canvas.clientHeight || window.innerHeight || 800));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.setViewport(w, h);
    return { w, h };
  }

  // --- World Drawing Layers ---

  function drawSkyAndStadiumBackdrop(w, h) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyMid);
    grad.addColorStop(1, PALETTE.skyHorizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function drawProceduralStands() {
    const sx = PITCH.stadiumHalfX;
    const sy = PITCH.stadiumHalfY;

    // Outer stadium concrete bowl footprint
    ctx.fillStyle = PALETTE.standBase;
    ctx.fillRect(-sx, -sy, sx * 2, sy * 2);

    // Tiered seating decks (North, South, West, East)
    const tiers = [
      { inset: 0, color: '#131a2c' },
      { inset: 2.2, color: '#1b243b' },
      { inset: 4.5, color: '#222e4a' },
      { inset: 7.0, color: '#293758' },
      { inset: 9.4, color: '#202b46' },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.color;
      roundRectPath(ctx, -sx + t.inset, -sy + t.inset, (sx - t.inset) * 2, (sy - t.inset) * 2, 5.5);
      ctx.fill();
    }

    // Subtle concrete seating row lines on all four stands
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 0.14;
    for (let r = 0; r < 9; r += 1) {
      const yTop = -27.0 - r * 1.12;
      ctx.beginPath();
      ctx.moveTo(-44, yTop);
      ctx.lineTo(44, yTop);
      ctx.stroke();

      const yBot = 27.0 + r * 1.12;
      ctx.beginPath();
      ctx.moveTo(-44, yBot);
      ctx.lineTo(44, yBot);
      ctx.stroke();
    }
    for (let c = 0; c < 7; c += 1) {
      const xL = -40.5 - c * 1.25;
      ctx.beginPath();
      ctx.moveTo(xL, -24.5);
      ctx.lineTo(xL, 24.5);
      ctx.stroke();

      const xR = 40.5 + c * 1.25;
      ctx.beginPath();
      ctx.moveTo(xR, -24.5);
      ctx.lineTo(xR, 24.5);
      ctx.stroke();
    }

    // Concrete stair aisles on North & South stands
    ctx.fillStyle = 'rgba(100, 116, 139, 0.35)';
    for (let x = -42; x <= 42; x += 14) {
      ctx.fillRect(x - 0.55, -36.8, 1.1, 10.2);
      ctx.fillRect(x - 0.55, 26.6, 1.1, 10.2);
    }

    // North stand VIP broadcast gantry / glass box strip
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(-18, -37.2, 36, 1.4);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
    ctx.lineWidth = 0.14;
    ctx.strokeRect(-18, -37.2, 36, 1.4);

    // Team player tunnel recesses behind West & East stands
    ctx.fillStyle = '#090e1a';
    ctx.fillRect(-48.5, -1.9, 8.2, 3.8);
    ctx.fillRect(40.3, -1.9, 8.2, 3.8);

    // Outer canopy roof truss rim
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-sx + 0.6, -sy + 0.6, (sx - 0.6) * 2, (sy - 0.6) * 2);

    // Diagonal structural roof beams at outer corners
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
    ctx.lineWidth = 0.45;
    for (let x = -44; x <= 44; x += 11) {
      ctx.beginPath();
      ctx.moveTo(x, -sy);
      ctx.lineTo(x, -34.5);
      ctx.moveTo(x, sy);
      ctx.lineTo(x, 34.5);
      ctx.stroke();
    }
  }

  function drawStandsAndCrowd(worldState) {
    const sx = PITCH.stadiumHalfX;
    const sy = PITCH.stadiumHalfY;

    if (standsReady && standsImg) {
      ctx.drawImage(standsImg, -sx, -sy, sx * 2, sy * 2);
    } else {
      drawProceduralStands();
    }

    // Procedural seeded crowd overlaid on top of stands (jumps & flashes on goals!)
    const jumpIntensity = clamp(worldState.crowdJumpTimer / 2.2, 0, 1);
    const t = worldState.elapsed;

    for (let i = 0; i < crowd.length; i += 1) {
      const s = crowd[i];
      const wave = jumpIntensity > 0
        ? Math.abs(Math.sin(t * 11.5 + s.phase + s.x * 0.18)) * 0.62 * jumpIntensity
        : Math.sin(t * 2.2 + s.phase) * 0.04;

      const py = s.y - wave;
      // Subtle dark shoulder shadow
      ctx.fillStyle = 'rgba(8, 12, 24, 0.5)';
      ctx.fillRect(s.x - s.size * 0.6, py + s.size * 0.2, s.size * 1.2, s.size * 0.7);

      // Spectator jersey/scarf dot
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, py, s.size, 0, Math.PI * 2);
      ctx.fill();

      // Goal celebration bright pulse / camera flashes
      if (jumpIntensity > 0.15) {
        const flashCycle = Math.sin(t * 18 + s.flashSeed * 90);
        if (flashCycle > 0.94) {
          ctx.fillStyle = 'rgba(255, 255, 240, 0.95)';
          ctx.beginPath();
          ctx.arc(s.x, py - 0.15, s.size * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawApronAndLedBoards(worldState) {
    const ax = PITCH.halfLength + PITCH.apronMarginX;
    const ay = PITCH.halfWidth + PITCH.apronMarginY;

    // Athletics-track colored outer apron
    const apronGrad = ctx.createRadialGradient(0, 0, 16, 0, 0, ax + 6);
    apronGrad.addColorStop(0, PALETTE.apronInner);
    apronGrad.addColorStop(1, PALETTE.apronOuter);
    ctx.fillStyle = apronGrad;
    roundRectPath(ctx, -ax, -ay, ax * 2, ay * 2, 3.2);
    ctx.fill();

    // Subtle track lane lines on apron
    ctx.strokeStyle = PALETTE.apronLane;
    ctx.lineWidth = 0.12;
    roundRectPath(ctx, -ax + 1.1, -ay + 1.0, (ax - 1.1) * 2, (ay - 1.0) * 2, 2.5);
    ctx.stroke();
    roundRectPath(ctx, -ax + 2.3, -ay + 2.0, (ax - 2.3) * 2, (ay - 2.0) * 2, 1.9);
    ctx.stroke();

    // Team technical dugouts (north touchline)
    for (const side of [-1, 1]) {
      const dx = side * 12.5 - 4.2;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(dx, -PITCH.halfWidth - 3.65, 8.4, 1.35);
      ctx.fillStyle = side === -1 ? TEAMS[0].jersey : TEAMS[1].jersey;
      ctx.fillRect(dx, -PITCH.halfWidth - 3.65, 8.4, 0.25);
    }

    // Perimeter LED advertising boards (cycling original fictional brands)
    const cycleIndex = Math.floor(worldState.elapsed / 4.5);
    const boardH = 1.05;
    const segCount = 10;
    const segW = (PITCH.length + 2.4) / segCount;

    // Top & bottom touchline LED ribbons
    for (const edge of [-1, 1]) {
      const by = edge === -1 ? -PITCH.halfWidth - 1.95 : PITCH.halfWidth + 0.9;
      for (let i = 0; i < segCount; i += 1) {
        const sp = SPONSORS[(i + cycleIndex) % SPONSORS.length];
        const bx = -PITCH.halfLength - 1.2 + i * segW;

        // Soft LED glow cast onto apron
        ctx.fillStyle = sp.accent;
        ctx.globalAlpha = 0.14;
        ctx.fillRect(bx, by - 0.3, segW - 0.15, boardH + 0.6);
        ctx.globalAlpha = 1;

        // Board housing
        ctx.fillStyle = sp.bg;
        ctx.fillRect(bx, by, segW - 0.18, boardH);
        ctx.fillStyle = sp.accent;
        ctx.fillRect(bx, by, segW - 0.18, 0.14);

        // Brand text
        ctx.save();
        ctx.fillStyle = sp.fg;
        ctx.font = `800 0.62px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sp.name, bx + (segW - 0.18) * 0.5, by + boardH * 0.56);
        ctx.restore();
      }
    }

    // Endline LED boards flanking left & right goals
    const endBoardW = 1.05;
    for (const side of [-1, 1]) {
      const bx = side === -1 ? -PITCH.halfLength - 3.35 : PITCH.halfLength + 2.3;
      const sections = [
        { y0: -PITCH.halfWidth, y1: -PITCH.goalHalfWidth - 1.4, idx: 0 },
        { y0: PITCH.goalHalfWidth + 1.4, y1: PITCH.halfWidth, idx: 2 },
      ];
      for (const sec of sections) {
        const sp = SPONSORS[(sec.idx + cycleIndex + (side > 0 ? 1 : 0)) % SPONSORS.length];
        const h = sec.y1 - sec.y0;
        ctx.fillStyle = sp.bg;
        ctx.fillRect(bx, sec.y0, endBoardW, h);
        ctx.fillStyle = sp.accent;
        ctx.fillRect(side === -1 ? bx + endBoardW - 0.14 : bx, sec.y0, 0.14, h);

        ctx.save();
        ctx.translate(bx + endBoardW * 0.5, sec.y0 + h * 0.5);
        ctx.rotate(side === -1 ? -Math.PI * 0.5 : Math.PI * 0.5);
        ctx.fillStyle = sp.fg;
        ctx.font = `800 0.58px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sp.name, 0, 0);
        ctx.restore();
      }
    }
  }

  function drawPitch() {
    const hl = PITCH.halfLength;
    const hw = PITCH.halfWidth;

    // Slight turf overrun margin outside white touchlines
    ctx.fillStyle = '#236e33';
    ctx.fillRect(-hl - 0.8, -hw - 0.8, PITCH.length + 1.6, PITCH.width + 1.6);

    // Vertical mowed grass stripes (12 stripes >= 8)
    const stripeW = PITCH.length / PITCH.stripes;
    for (let i = 0; i < PITCH.stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassLight : PALETTE.grassDark;
      ctx.fillRect(-hl + i * stripeW, -hw, stripeW + 0.02, PITCH.width);
    }

    // Subtle horizontal cross-cut turf sheen bands for stadium broadcast realism
    for (let j = 0; j < 6; j += 1) {
      if (j % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
        ctx.fillRect(-hl, -hw + (j * PITCH.width) / 6, PITCH.length, PITCH.width / 6);
      }
    }

    // Subtle canopy shadow vignette around the pitch perimeter
    const edgeShade = ctx.createRadialGradient(0, 0, 14, 0, 0, hl + 6);
    edgeShade.addColorStop(0, 'rgba(255, 255, 230, 0.05)');
    edgeShade.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
    edgeShade.addColorStop(1, 'rgba(5, 10, 20, 0.22)');
    ctx.fillStyle = edgeShade;
    ctx.fillRect(-hl, -hw, PITCH.length, PITCH.width);

    // Crisp white pitch markings
    ctx.strokeStyle = PALETTE.grassLine;
    ctx.fillStyle = PALETTE.grassLine;
    ctx.lineWidth = 0.16;

    // Outer boundary
    ctx.strokeRect(-hl, -hw, PITCH.length, PITCH.width);

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(0, -hw);
    ctx.lineTo(0, hw);
    ctx.stroke();

    // Center circle (6m radius) & center spot
    ctx.beginPath();
    ctx.arc(0, 0, PITCH.centerCircleRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Left & right penalty boxes, goal areas, penalty spots & penalty arcs
    for (const side of [-1, 1]) {
      const goalX = side * hl;
      const boxX = side === -1 ? -hl : hl - PITCH.penaltyAreaDepth;
      const sixX = side === -1 ? -hl : hl - PITCH.goalAreaDepth;
      const spotX = side === -1 ? -hl + PITCH.penaltySpotDist : hl - PITCH.penaltySpotDist;

      // Large penalty area (26x11m)
      ctx.strokeRect(boxX, -PITCH.penaltyAreaWidth * 0.5, PITCH.penaltyAreaDepth, PITCH.penaltyAreaWidth);

      // Small goal area (12x4m)
      ctx.strokeRect(sixX, -PITCH.goalAreaWidth * 0.5, PITCH.goalAreaDepth, PITCH.goalAreaWidth);

      // Penalty spot (7.5m)
      ctx.beginPath();
      ctx.arc(spotX, 0, 0.24, 0, Math.PI * 2);
      ctx.fill();

      // Penalty arc outside the penalty area
      const dxToEdge = PITCH.penaltyAreaDepth - PITCH.penaltySpotDist; // 3.5m
      const arcAngle = Math.acos(clamp(dxToEdge / PITCH.penaltyArcRadius, -1, 1));
      ctx.beginPath();
      if (side === -1) {
        ctx.arc(spotX, 0, PITCH.penaltyArcRadius, -arcAngle, arcAngle);
      } else {
        ctx.arc(spotX, 0, PITCH.penaltyArcRadius, Math.PI - arcAngle, Math.PI + arcAngle);
      }
      ctx.stroke();
    }

    // 4 Corner quarter-arcs (0.7m) + corner flags
    const corners = [
      { x: -hl, y: -hw, a0: 0, a1: Math.PI * 0.5 },
      { x: hl, y: -hw, a0: Math.PI * 0.5, a1: Math.PI },
      { x: hl, y: hw, a0: Math.PI, a1: Math.PI * 1.5 },
      { x: -hl, y: hw, a0: Math.PI * 1.5, a1: Math.PI * 2 },
    ];
    for (const c of corners) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, PITCH.cornerRadius, c.a0, c.a1);
      ctx.stroke();

      // Tiny corner flag pole + bright pennant
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + (c.x < 0 ? -0.55 : 0.55), c.y - 0.35);
      ctx.lineTo(c.x, c.y - 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Draw goal floor shadow & rear net mesh before players/ball. */
  function drawGoalBack(side, ripple, elapsed) {
    const gx = side * PITCH.halfLength;
    const backX = side * (PITCH.halfLength + PITCH.goalDepth);
    const hw = PITCH.goalHalfWidth;
    const wave = ripple > 0 ? Math.sin(elapsed * 26) * 0.25 * ripple : 0;

    // Ground shadow under goal
    ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
    ctx.fillRect(Math.min(gx, backX), -hw, PITCH.goalDepth, hw * 2);

    // Interior turf behind goal line
    ctx.fillStyle = '#1f5e2c';
    ctx.fillRect(Math.min(gx, backX), -hw, PITCH.goalDepth, hw * 2);

    // Woven net grid lines
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.34)';
    ctx.lineWidth = 0.08;
    const cols = 6;
    for (let i = 1; i <= cols; i += 1) {
      const t = i / cols;
      const nx = gx + (backX - gx) * t + wave * t;
      ctx.beginPath();
      ctx.moveTo(nx, -hw);
      ctx.lineTo(nx, hw);
      ctx.stroke();
    }
    const rows = 10;
    for (let j = 0; j <= rows; j += 1) {
      const ny = -hw + (j / rows) * (hw * 2);
      ctx.beginPath();
      ctx.moveTo(gx, ny);
      ctx.quadraticCurveTo((gx + backX) * 0.5 + wave, ny, backX + wave, ny);
      ctx.stroke();
    }
  }

  /** Draw white goalposts, crossbar, and top roof net lip over players/ball for 2.5D depth. */
  function drawGoalFrame(side, ripple, elapsed) {
    const gx = side * PITCH.halfLength;
    const backX = side * (PITCH.halfLength + PITCH.goalDepth);
    const hw = PITCH.goalHalfWidth;
    const wave = ripple > 0 ? Math.sin(elapsed * 26) * 0.22 * ripple : 0;

    // Translucent top net roof
    ctx.fillStyle = 'rgba(248, 250, 252, 0.11)';
    ctx.beginPath();
    ctx.moveTo(gx, -hw);
    ctx.lineTo(backX + wave, -hw);
    ctx.lineTo(backX + wave, hw);
    ctx.lineTo(gx, hw);
    ctx.closePath();
    ctx.fill();

    // Outer net frame stanchions
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.moveTo(gx, -hw);
    ctx.lineTo(backX + wave, -hw);
    ctx.lineTo(backX + wave, hw);
    ctx.lineTo(gx, hw);
    ctx.stroke();

    // Bright white crossbar + posts on the goal line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx, -hw);
    ctx.lineTo(gx, hw);
    ctx.stroke();

    // Post endcaps
    ctx.fillStyle = '#ffffff';
    for (const py of [-hw, hw]) {
      ctx.beginPath();
      ctx.arc(gx, py, PITCH.postRadius * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayers(worldState) {
    const controlledId = worldState.controlledId;
    const showControlRing = worldState.phase !== 'title' && worldState.phase !== 'fulltime';

    // Sort by y so lower players overlap naturally in 2.5D
    const sorted = [...worldState.players].sort((a, b) => a.y - b.y);

    for (const p of sorted) {
      const team = TEAMS[p.team];
      const isControlled = showControlRing && p.id === controlledId;
      const isGK = p.role === 'GK';
      const jersey = isGK ? team.gkJersey : team.jersey;
      const jerseyDark = isGK ? team.gkDark : team.jerseyDark;
      const shorts = isGK ? team.gkShorts : team.shorts;
      const r = PHYSICS.playerRadius;

      // Controlled player ground halo + white directional triangle marker
      if (isControlled) {
        const pulse = 0.86 + Math.sin(worldState.elapsed * 6.5) * 0.14;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.82 * pulse})`;
        ctx.lineWidth = 0.16;
        ctx.beginPath();
        ctx.arc(p.x, p.y + 0.1, r * 1.55, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle cyan/white inner fill
        ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
        ctx.beginPath();
        ctx.arc(p.x, p.y + 0.1, r * 1.48, 0, Math.PI * 2);
        ctx.fill();

        // Crisp white floating triangle indicator below feet
        const triY = p.y + r * 2.15;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(p.x, triY - 0.52);
        ctx.lineTo(p.x - 0.44, triY + 0.14);
        ctx.lineTo(p.x + 0.44, triY + 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Ground elliptical shadow
      ctx.fillStyle = 'rgba(7, 14, 18, 0.38)';
      ctx.beginPath();
      const shadowScaleX = p.diveTimer > 0 ? 1.55 : p.tackleTimer > 0 ? 1.45 : 1.05;
      const shadowScaleY = p.diveTimer > 0 ? 0.8 : 0.65;
      ctx.ellipse(p.x + 0.1, p.y + 0.32, r * shadowScaleX, r * shadowScaleY, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(p.x, p.y);

      const angle = Math.atan2(p.facingY, p.facingX);

      // Goalkeeper mid-air diving stretch pose
      if (p.diveTimer > 0) {
        const diveProgress = Math.sin((p.diveTimer / PHYSICS.gkDiveDuration) * Math.PI);
        const liftY = -diveProgress * 0.65;
        ctx.translate(0, liftY);
        ctx.rotate(p.diveDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);

        // Air-dive motion streaks trailing behind boots
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 0.14;
        ctx.beginPath();
        ctx.moveTo(-r * 2.3, -r * 0.25);
        ctx.lineTo(-r * 1.4, -r * 0.25);
        ctx.moveTo(-r * 2.1, r * 0.25);
        ctx.lineTo(-r * 1.3, r * 0.25);
        ctx.stroke();

        // Extended boots & diving shorts
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(-r * 1.48, -r * 0.22, 0.2, 0, Math.PI * 2);
        ctx.arc(-r * 1.48, r * 0.22, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = shorts;
        roundRectPath(ctx, -r * 1.38, -r * 0.52, r * 1.15, r * 1.04, 0.35);
        ctx.fill();

        // Torso & outstretched arms
        ctx.fillStyle = jersey;
        roundRectPath(ctx, -r * 0.45, -r * 0.62, r * 1.48, r * 1.24, 0.45);
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.lineWidth = 0.1;
        ctx.stroke();

        // Outstretched forearms & bright keeper gloves
        ctx.strokeStyle = jersey;
        ctx.lineWidth = 0.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r * 0.8, -r * 0.36);
        ctx.lineTo(r * 1.55, -r * 0.32);
        ctx.moveTo(r * 0.8, r * 0.36);
        ctx.lineTo(r * 1.55, r * 0.32);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r * 1.62, -r * 0.32, 0.26, 0, Math.PI * 2);
        ctx.arc(r * 1.62, r * 0.32, 0.26, 0, Math.PI * 2);
        ctx.fill();

        // Head
        ctx.fillStyle = p.skin;
        ctx.beginPath();
        ctx.arc(r * 0.62, 0, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      // Slide tackle lunging posture
      if (p.tackleTimer > 0) {
        ctx.rotate(angle);
        // Skid streak
        ctx.strokeStyle = 'rgba(20, 48, 22, 0.55)';
        ctx.lineWidth = 0.45;
        ctx.beginPath();
        ctx.moveTo(-r * 2.2, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();

        // Lunging torso + extended leg/boot
        ctx.fillStyle = shorts;
        roundRectPath(ctx, -r * 0.4, -r * 0.48, r * 1.4, r * 0.96, 0.32);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(r * 1.15, 0.12, 0.24, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = jersey;
        ctx.beginPath();
        ctx.arc(-r * 0.32, 0, r * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.skin;
        ctx.beginPath();
        ctx.arc(-r * 0.48, 0, r * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      // Standard upright running / standing player
      const bob = Math.sin(p.stridePhase) * 0.1 * p.lean;
      const sway = Math.sin(p.stridePhase * 0.5) * 0.08 * p.lean;
      ctx.translate(0, -Math.abs(bob));
      ctx.rotate(sway);

      // Animated boots/stride ticks when running
      if (p.lean > 0.15) {
        const stride = Math.sin(p.stridePhase) * 0.45 * p.lean;
        const perpX = -p.facingY;
        const perpY = p.facingX;
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(p.facingX * stride + perpX * 0.28, p.facingY * stride + perpY * 0.28 + 0.15, 0.2, 0, Math.PI * 2);
        ctx.arc(-p.facingX * stride - perpX * 0.28, -p.facingY * stride - perpY * 0.28 + 0.15, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Circular jersey body with subtle 2.5D shading
      const bodyGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
      bodyGrad.addColorStop(0, jersey);
      bodyGrad.addColorStop(1, jerseyDark);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Shorts lower crescent arc
      ctx.fillStyle = shorts;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, Math.PI * 0.16, Math.PI * 0.84);
      ctx.closePath();
      ctx.fill();

      // Clean silhouette border
      ctx.strokeStyle = 'rgba(10, 15, 28, 0.65)';
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // Facing direction indicator tick
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 0.14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.facingX * r * 0.62, p.facingY * r * 0.62);
      ctx.lineTo(p.facingX * (r + 0.34), p.facingY * (r + 0.34));
      ctx.stroke();

      // Skin-toned head dot offset slightly forward in facing direction
      const headX = p.facingX * 0.16;
      const headY = p.facingY * 0.16 - 0.14;
      ctx.fillStyle = p.skin;
      ctx.beginPath();
      ctx.arc(headX, headY, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 0.08;
      ctx.stroke();

      // Hair crown tint on top edge of head
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(headX - p.facingX * 0.06, headY - 0.08, r * 0.28, Math.PI * 1.1, Math.PI * 1.9);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawBall(worldState) {
    const b = worldState.ball;
    const r = PHYSICS.ballRadius;

    // Velocity motion trail for driven shots & passes
    if (b.trail.length > 1) {
      for (let i = 0; i < b.trail.length; i += 1) {
        const pt = b.trail[i];
        const t = (i + 1) / b.trail.length;
        const visualY = pt.y - pt.z * 0.56;
        const scale = 1 + pt.z * 0.13;
        ctx.fillStyle = `rgba(255, 255, 255, ${t * 0.24})`;
        ctx.beginPath();
        ctx.arc(pt.x, visualY, r * scale * (0.45 + t * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ground shadow separates from lofted ball & softens with altitude
    const shadowAlpha = clamp(0.45 - b.z * 0.055, 0.14, 0.45);
    const shadowScale = clamp(1.05 - b.z * 0.06, 0.55, 1.05);
    ctx.fillStyle = `rgba(6, 12, 18, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(b.x + 0.08, b.y + 0.18, r * 1.2 * shadowScale, r * 0.85 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lofted ball visual position & altitude scale
    const visualY = b.y - b.z * 0.56;
    const scale = 1 + b.z * 0.13;
    const br = r * scale;

    ctx.save();
    ctx.translate(b.x, visualY);

    // Classic 3D shaded match ball
    const ballGrad = ctx.createRadialGradient(-br * 0.3, -br * 0.3, br * 0.08, 0, 0, br);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.72, '#e2e8f0');
    ballGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, Math.PI * 2);
    ctx.fill();

    // Rotating dark geometric patches
    ctx.rotate(b.rollAngle);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, br * 0.32, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 3; k += 1) {
      const a = (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * br * 0.78, Math.sin(a) * br * 0.78, br * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawParticles(worldState) {
    for (const pt of worldState.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      const vy = pt.y - pt.z * 0.56;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pt.x, vy);
      if (pt.kind === 'confetti') {
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size, -pt.size * 0.45, pt.size * 2, pt.size * 0.9);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(0, 0, pt.size * (0.6 + (1 - alpha) * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFloodlights() {
    const towers = [
      { x: -43.5, y: -29.5, tx: -18, ty: -10 },
      { x: 43.5, y: -29.5, tx: 18, ty: -10 },
      { x: -43.5, y: 29.5, tx: -18, ty: 10 },
      { x: 43.5, y: 29.5, tx: 18, ty: 10 },
    ];

    for (const tw of towers) {
      // Soft volumetric light cone sweeping onto the pitch
      ctx.save();
      const beamGrad = ctx.createRadialGradient(tw.x, tw.y, 1.0, tw.tx, tw.ty, 36);
      beamGrad.addColorStop(0, 'rgba(255, 250, 225, 0.24)');
      beamGrad.addColorStop(0.35, 'rgba(224, 242, 254, 0.08)');
      beamGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.arc(tw.tx, tw.ty, 36, 0, Math.PI * 2);
      ctx.fill();

      // Tower mast & cross-brace base
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(tw.x + (tw.x < 0 ? -2.2 : 2.2), tw.y + (tw.y < 0 ? -2.2 : 2.2));
      ctx.lineTo(tw.x, tw.y);
      ctx.stroke();

      // Angled floodlight housing panel
      const ang = Math.atan2(-tw.y, -tw.x);
      ctx.translate(tw.x, tw.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, -0.8, -2.3, 1.5, 4.6, 0.35);
      ctx.fill();

      // 2x4 glowing LED lamp bulbs
      ctx.fillStyle = '#fef9c3';
      for (let row = -1.5; row <= 1.5; row += 1.0) {
        ctx.beginPath();
        ctx.arc(0.25, row, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bright halo bloom around lamp bank
      const halo = ctx.createRadialGradient(0.3, 0, 0.2, 0.3, 0, 6.2);
      halo.addColorStop(0, 'rgba(255, 253, 232, 0.72)');
      halo.addColorStop(0.35, 'rgba(254, 240, 138, 0.22)');
      halo.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0.3, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawVignette(w, h) {
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.38, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(4, 8, 18, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // --- Screen-Space Broadcast HUD & Overlays ---

  function drawScoreboard(worldState, formattedClock, muted) {
    const pop = worldState.scoreboardPopTimer > 0
      ? 1 + Math.sin(clamp(worldState.scoreboardPopTimer / 1.6, 0, 1) * Math.PI) * 0.09
      : 1;

    ctx.save();
    ctx.translate(22, 20);
    ctx.scale(pop, pop);

    // Main broadcast scorebug bar
    const barW = 352;
    const barH = 44;
    ctx.fillStyle = PALETTE.hudBg;
    roundRectPath(ctx, 0, 0, barW, barH, 8);
    ctx.fill();
    ctx.strokeStyle = worldState.scoreboardPopTimer > 0 ? PALETTE.gold : PALETTE.hudBorder;
    ctx.lineWidth = worldState.scoreboardPopTimer > 0 ? 2 : 1;
    ctx.stroke();

    // Home team badge (CRV)
    ctx.fillStyle = TEAMS[0].jersey;
    roundRectPath(ctx, 4, 4, 6, barH - 8, 3);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(TEAMS[0].short, 17, barH * 0.5 + 1);

    // Score capsule
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    roundRectPath(ctx, 64, 6, 86, barH - 12, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 20px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${worldState.score[0]} – ${worldState.score[1]}`, 107, barH * 0.5 + 1);

    // Away team badge (AZA)
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 15px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(TEAMS[1].short, 198, barH * 0.5 + 1);
    ctx.fillStyle = TEAMS[1].jersey;
    roundRectPath(ctx, 205, 4, 6, barH - 8, 3);
    ctx.fill();

    // Divider
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(220, 9, 1, barH - 18);

    // Match clock MM:SS
    ctx.fillStyle = '#f8fafc';
    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(formattedClock, 260, barH * 0.5 + 1);

    // Half tag (1ST / 2ND)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    roundRectPath(ctx, 298, 10, 44, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.font = `800 12px ${FONT}`;
    ctx.fillText(worldState.half === 1 ? '1ST' : '2ND', 320, barH * 0.5 + 1);

    ctx.restore();

    // Controlled player stamina mini-bar directly below scoreboard
    if (worldState.phase === 'playing' || worldState.phase === 'countdown' || worldState.phase === 'goal') {
      const p = worldState.players[worldState.controlledId];
      if (p) {
        const sx = 22;
        const sy = 71;
        const sw = 212;
        const sh = 24;
        ctx.fillStyle = 'rgba(10, 15, 28, 0.78)';
        roundRectPath(ctx, sx, sy, sw, sh, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#e2e8f0';
        ctx.font = `700 11px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`#${p.num} ${p.name}`, sx + 8, sy + sh * 0.5 + 0.5);

        // Stamina bar fill
        const barX = sx + 124;
        const barY = sy + 8;
        const barWidth = 78;
        const barHeight = 8;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        roundRectPath(ctx, barX, barY, barWidth, barHeight, 4);
        ctx.fill();

        const st = clamp(p.stamina, 0, 1);
        ctx.fillStyle = st > 0.5 ? '#22c55e' : st > 0.28 ? '#f59e0b' : '#ef4444';
        roundRectPath(ctx, barX, barY, Math.max(3, barWidth * st), barHeight, 4);
        ctx.fill();
      }
    }

    // Contextual out-of-bounds restart ticker under stamina bar
    if (worldState.restartBannerTimer > 0 && worldState.restartBanner) {
      const alpha = clamp(worldState.restartBannerTimer / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      roundRectPath(ctx, 22, 101, 184, 24, 5);
      ctx.fill();
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(22, 101, 4, 24);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 11px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(worldState.restartBanner, 34, 113.5);
      ctx.restore();
    }

    // Subtle mute indicator if muted
    if (muted) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      roundRectPath(ctx, 382, 28, 66, 28, 6);
      ctx.fill();
      ctx.fillStyle = '#fca5a5';
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MUTED', 415, 42);
    }
  }

  function drawShotPowerBar(worldState, w, h) {
    if (!worldState.shotCharging && worldState.shotCharge <= 0.01) return;
    const barW = 240;
    const barH = 14;
    const x = (w - barW) * 0.5;
    const y = h - 48;

    ctx.fillStyle = 'rgba(10, 15, 28, 0.86)';
    roundRectPath(ctx, x - 12, y - 24, barW + 24, 48, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `800 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHOT POWER', w * 0.5, y - 11);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    roundRectPath(ctx, x, y, barW, barH, 6);
    ctx.fill();

    const fillW = Math.max(4, barW * clamp(worldState.shotCharge, 0, 1));
    const grad = ctx.createLinearGradient(x, 0, x + barW, 0);
    grad.addColorStop(0, '#22c55e');
    grad.addColorStop(0.58, '#facc15');
    grad.addColorStop(1, '#ef4444');
    ctx.fillStyle = grad;
    roundRectPath(ctx, x, y, fillW, barH, 6);
    ctx.fill();
  }

  function drawTacticalRadar(worldState, w, h) {
    if (worldState.phase === 'title' || worldState.phase === 'fulltime' || worldState.phase === 'halftime') return;
    const rw = 144;
    const rh = 94;
    const rx = w - rw - 20;
    const ry = h - rh - 18;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 18, 28, 0.74)';
    roundRectPath(ctx, rx, ry, rw, rh, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Pitch center line & circle inside radar
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(rx + rw * 0.5, ry + 4);
    ctx.lineTo(rx + rw * 0.5, ry + rh - 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx + rw * 0.5, ry + rh * 0.5, 11, 0, Math.PI * 2);
    ctx.stroke();

    const mapX = (wx) => rx + 6 + ((wx + PITCH.halfLength) / PITCH.length) * (rw - 12);
    const mapY = (wy) => ry + 6 + ((wy + PITCH.halfWidth) / PITCH.width) * (rh - 12);

    for (const p of worldState.players) {
      const px = mapX(p.x);
      const py = mapY(p.y);
      ctx.fillStyle = p.role === 'GK' ? '#facc15' : TEAMS[p.team].jersey;
      ctx.beginPath();
      ctx.arc(px, py, p.id === worldState.controlledId ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fill();
      if (p.id === worldState.controlledId) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // Ball dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mapX(worldState.ball.x), mapY(worldState.ball.y), 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGoalBanner(worldState, w, h) {
    if (worldState.phase !== 'goal') return;
    const team = TEAMS[worldState.lastGoalTeam];
    const bannerW = Math.min(640, w - 80);
    const bannerH = 104;
    const bx = (w - bannerW) * 0.5;
    const by = h * 0.72 - bannerH * 0.5;

    ctx.save();
    // Broadcast sweeping angled ribbon background
    ctx.fillStyle = 'rgba(8, 12, 24, 0.92)';
    roundRectPath(ctx, bx, by, bannerW, bannerH, 12);
    ctx.fill();

    // Scoring team bright accent bars
    ctx.fillStyle = team.jersey;
    roundRectPath(ctx, bx, by, 14, bannerH, 6);
    ctx.fill();
    ctx.fillRect(bx + 14, by, bannerW - 14, 5);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, bx, by, bannerW, bannerH, 12);
    ctx.stroke();

    // Big GOAL! typography
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 48px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOAL!', bx + 34, by + 44);

    // Team name & scorer with match minute
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 18px ${FONT}`;
    ctx.fillText(`${team.name.toUpperCase()}`, bx + 206, by + 35);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 18px ${FONT}`;
    ctx.fillText(`${worldState.lastGoalScorer}  ·  ${worldState.lastGoalMinute}'`, bx + 206, by + 66);

    // Live score pill on right side of banner
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    roundRectPath(ctx, bx + bannerW - 122, by + 24, 98, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 28px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${worldState.score[0]}–${worldState.score[1]}`, bx + bannerW - 73, by + 54);
    ctx.restore();
  }

  function drawCountdownOverlay(worldState, w, h) {
    if (worldState.phase !== 'countdown') return;
    const sec = Math.ceil(worldState.phaseTimer);
    const label = sec > 0 ? String(sec) : 'KICK OFF!';
    ctx.save();
    ctx.fillStyle = 'rgba(8, 12, 24, 0.72)';
    roundRectPath(ctx, w * 0.5 - 120, h * 0.5 - 48, 240, 96, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(worldState.half === 1 ? '1ST HALF KICKOFF' : '2ND HALF KICKOFF', w * 0.5, h * 0.5 - 24);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText(label, w * 0.5, h * 0.5 + 16);
    ctx.restore();
  }

  function drawTitleOverlay(w, h) {
    const cardW = Math.min(680, w - 64);
    const cardH = 420;
    const cx = (w - cardW) * 0.5;
    const cy = (h - cardH) * 0.5;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 22, 0.56)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(11, 17, 32, 0.94)';
    roundRectPath(ctx, cx, cy, cardW, cardH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Top accent bar
    const barGrad = ctx.createLinearGradient(cx, 0, cx + cardW, 0);
    barGrad.addColorStop(0, TEAMS[0].jersey);
    barGrad.addColorStop(0.5, PALETTE.gold);
    barGrad.addColorStop(1, TEAMS[1].jersey);
    ctx.fillStyle = barGrad;
    roundRectPath(ctx, cx, cy, cardW, 6, 4);
    ctx.fill();

    // Broadcast badge + game title
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BROADCAST LIVE  ·  FLOODLIT EXHIBITION', w * 0.5, cy + 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 46px ${FONT}`;
    ctx.fillText('PRIME PITCH 7v7', w * 0.5, cy + 84);

    // Matchup strip: CRV vs AZA
    const matchY = cy + 148;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    roundRectPath(ctx, cx + 40, matchY - 26, cardW - 80, 52, 10);
    ctx.fill();

    // CRV left
    ctx.fillStyle = TEAMS[0].jersey;
    ctx.beginPath();
    ctx.arc(cx + 74, matchY, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 18px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('Crimson Rovers (YOU)', cx + 98, matchY + 1);

    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('VS', w * 0.5, matchY + 1);

    // AZA right
    ctx.fillStyle = TEAMS[1].jersey;
    ctx.beginPath();
    ctx.arc(cx + cardW - 74, matchY, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 18px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('Azure Athletic (AI)', cx + cardW - 98, matchY + 1);

    // Controls grid
    const ctrlY = cy + 206;
    ctx.fillStyle = '#94a3b8';
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('CONTROLS', w * 0.5, ctrlY);

    const lines = [
      ['Arrows / WASD', 'Move player', 'Shift', 'Sprint (uses stamina)'],
      ['J / Z', 'Short pass / Switch', 'K / X (Hold)', 'Charge & Shoot'],
      ['L / C', 'Slide tackle / Press', 'Mouse Click', 'Through-ball / Switch'],
      ['P', 'Pause match', 'M', 'Mute audio'],
    ];

    ctx.font = `600 13px ${FONT}`;
    for (let i = 0; i < lines.length; i += 1) {
      const ly = ctrlY + 28 + i * 26;
      const [k1, d1, k2, d2] = lines[i];
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(k1, cx + 162, ly);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(d1, cx + 176, ly);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(k2, cx + 478, ly);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(d2, cx + 492, ly);
    }

    // Press ENTER CTA button
    const btnW = 280;
    const btnH = 44;
    const bx = (w - btnW) * 0.5;
    const by = cy + cardH - 64;
    ctx.fillStyle = TEAMS[0].jersey;
    roundRectPath(ctx, bx, by, btnW, btnH, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('PRESS ENTER TO KICK OFF', w * 0.5, by + btnH * 0.5 + 1);
    ctx.restore();
  }

  function drawPauseOverlay(w, h) {
    const cardW = 460;
    const cardH = 290;
    const cx = (w - cardW) * 0.5;
    const cy = (h - cardH) * 0.5;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 22, 0.58)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(11, 17, 32, 0.94)';
    roundRectPath(ctx, cx, cy, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 32px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MATCH PAUSED', w * 0.5, cy + 46);

    const rows = [
      'WASD / Arrows — Move   ·   Shift — Sprint',
      'J / Z — Short Pass (or Switch)   ·   K / X — Shoot (Hold)',
      'L / C — Slide Tackle   ·   Click — Through-Ball / Switch',
      'M — Toggle Sound   ·   P / Enter — Resume',
    ];
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 13px ${FONT}`;
    for (let i = 0; i < rows.length; i += 1) {
      ctx.fillText(rows[i], w * 0.5, cy + 104 + i * 28);
    }

    ctx.fillStyle = TEAMS[0].jersey;
    roundRectPath(ctx, w * 0.5 - 115, cy + cardH - 62, 230, 40, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText('PRESS P OR ENTER TO RESUME', w * 0.5, cy + cardH - 41);
    ctx.restore();
  }

  function drawMatchSummaryPanel(worldState, w, h, isFulltime) {
    const cardW = Math.min(640, w - 64);
    const cardH = isFulltime ? 448 : 340;
    const cx = (w - cardW) * 0.5;
    const cy = (h - cardH) * 0.5;

    const totalPoss = Math.max(1, worldState.stats[0].possessionTicks + worldState.stats[1].possessionTicks);
    const homePoss = Math.round((worldState.stats[0].possessionTicks / totalPoss) * 100);
    const awayPoss = 100 - homePoss;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 22, 0.56)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(11, 17, 32, 0.94)';
    roundRectPath(ctx, cx, cy, cardW, cardH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header gradient bar
    const g = ctx.createLinearGradient(cx, 0, cx + cardW, 0);
    g.addColorStop(0, TEAMS[0].jersey);
    g.addColorStop(0.5, PALETTE.gold);
    g.addColorStop(1, TEAMS[1].jersey);
    ctx.fillStyle = g;
    roundRectPath(ctx, cx, cy, cardW, 6, 4);
    ctx.fill();

    // Title
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PRIME PITCH 7v7  ·  MATCH SUMMARY', w * 0.5, cy + 32);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 32px ${FONT}`;
    ctx.fillText(isFulltime ? 'FULL TIME' : 'HALF TIME', w * 0.5, cy + 68);

    // Big Scoreline Strip
    const scoreY = cy + 122;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    roundRectPath(ctx, cx + 32, scoreY - 28, cardW - 64, 56, 10);
    ctx.fill();

    ctx.fillStyle = TEAMS[0].jersey;
    ctx.fillRect(cx + 32, scoreY - 28, 8, 56);
    ctx.fillStyle = TEAMS[1].jersey;
    ctx.fillRect(cx + cardW - 40, scoreY - 28, 8, 56);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 19px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('Crimson Rovers', cx + 54, scoreY + 1);
    ctx.textAlign = 'right';
    ctx.fillText('Azure Athletic', cx + cardW - 54, scoreY + 1);

    ctx.font = `900 32px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${worldState.score[0]}  –  ${worldState.score[1]}`, w * 0.5, scoreY + 2);

    // Goalscorers list (shown on Fulltime and when goals exist)
    let statsStartY = cy + 178;
    if (isFulltime) {
      const homeGoals = worldState.goals.filter((gl) => gl.team === 0);
      const awayGoals = worldState.goals.filter((gl) => gl.team === 1);

      ctx.fillStyle = '#94a3b8';
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('GOALSCORERS', w * 0.5, cy + 168);

      ctx.font = `600 13px ${FONT}`;
      const maxRows = Math.max(1, Math.min(4, Math.max(homeGoals.length, awayGoals.length)));
      for (let i = 0; i < maxRows; i += 1) {
        const gy = cy + 190 + i * 20;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fecaca';
        if (homeGoals[i]) {
          ctx.fillText(`⚽ ${homeGoals[i].scorer}  ${homeGoals[i].minute}'`, cx + 54, gy);
        } else if (i === 0 && homeGoals.length === 0) {
          ctx.fillStyle = '#64748b';
          ctx.fillText('—', cx + 54, gy);
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = '#bae6fd';
        if (awayGoals[i]) {
          ctx.fillText(`${awayGoals[i].scorer}  ${awayGoals[i].minute}' ⚽`, cx + cardW - 54, gy);
        } else if (i === 0 && awayGoals.length === 0) {
          ctx.fillStyle = '#64748b';
          ctx.fillText('—', cx + cardW - 54, gy);
        }
      }
      statsStartY = cy + 276;
    }

    // Match Stats Bars (Shots, On Target, Possession %)
    const statRows = [
      { label: 'SHOTS', left: worldState.stats[0].shots, right: worldState.stats[1].shots, suffix: '' },
      { label: 'ON TARGET', left: worldState.stats[0].onTarget, right: worldState.stats[1].onTarget, suffix: '' },
      { label: 'POSSESSION', left: homePoss, right: awayPoss, suffix: '%' },
    ];

    for (let i = 0; i < statRows.length; i += 1) {
      const row = statRows[i];
      const ry = statsStartY + i * 32;
      ctx.font = `800 14px ${FONT_MONO}`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(`${row.left}${row.suffix}`, cx + 46, ry);
      ctx.textAlign = 'right';
      ctx.fillText(`${row.right}${row.suffix}`, cx + cardW - 46, ry);

      ctx.font = `700 11px ${FONT}`;
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.fillText(row.label, w * 0.5, ry);

      // Dual ratio bar
      const bw = cardW - 220;
      const bx = (w - bw) * 0.5;
      const by = ry + 11;
      const tot = Math.max(1, row.left + row.right);
      const ratio = row.left + row.right === 0 ? 0.5 : row.left / tot;

      ctx.fillStyle = TEAMS[1].jersey;
      roundRectPath(ctx, bx, by, bw, 5, 3);
      ctx.fill();
      ctx.fillStyle = TEAMS[0].jersey;
      roundRectPath(ctx, bx, by, bw * ratio, 5, 3);
      ctx.fill();
    }

    // Continue / Rematch CTA
    const btnW = 290;
    const btnH = 42;
    const bx = (w - btnW) * 0.5;
    const by = cy + cardH - 58;
    ctx.fillStyle = TEAMS[0].jersey;
    roundRectPath(ctx, bx, by, btnW, btnH, 9);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(isFulltime ? 'PRESS ENTER FOR REMATCH' : 'PRESS ENTER FOR 2ND HALF', w * 0.5, by + btnH * 0.5 + 1);
    ctx.restore();
  }

  function draw(worldState, camera, formattedClock, options = {}) {
    const { paused = false, muted = false, hideTitleOverlay = false } = options;
    const { w, h } = resize(camera);

    drawSkyAndStadiumBackdrop(w, h);

    // Camera transform to world space (meters)
    const ppm = camera.pixelsPerMeter();
    const shakeX = camera.state.shake > 0 ? Math.sin(worldState.elapsed * 55) * camera.state.shake * 5 : 0;
    const shakeY = camera.state.shake > 0 ? Math.cos(worldState.elapsed * 48) * camera.state.shake * 4 : 0;

    ctx.save();
    ctx.translate(w * 0.5 + shakeX, h * 0.5 + shakeY);
    ctx.scale(ppm, ppm);
    ctx.translate(-camera.state.x, -camera.state.y);

    drawStandsAndCrowd(worldState);
    drawApronAndLedBoards(worldState);
    drawPitch();
    drawGoalBack(-1, worldState.netRippleLeft, worldState.elapsed);
    drawGoalBack(1, worldState.netRippleRight, worldState.elapsed);
    drawPlayers(worldState);
    drawBall(worldState);
    drawGoalFrame(-1, worldState.netRippleLeft, worldState.elapsed);
    drawGoalFrame(1, worldState.netRippleRight, worldState.elapsed);
    drawParticles(worldState);
    drawFloodlights();

    ctx.restore();

    // Subtle broadcast vignette
    drawVignette(w, h);

    // Permanent broadcast scoreboard (hidden only on full title card if title overlay shown)
    if (worldState.phase !== 'title' || hideTitleOverlay) {
      drawScoreboard(worldState, formattedClock, muted);
    }

    drawShotPowerBar(worldState, w, h);
    drawTacticalRadar(worldState, w, h);
    drawGoalBanner(worldState, w, h);
    drawCountdownOverlay(worldState, w, h);

    if (worldState.phase === 'title' && !hideTitleOverlay) {
      drawTitleOverlay(w, h);
    } else if (paused) {
      drawPauseOverlay(w, h);
    } else if (worldState.phase === 'halftime') {
      drawMatchSummaryPanel(worldState, w, h, false);
    } else if (worldState.phase === 'fulltime') {
      drawMatchSummaryPanel(worldState, w, h, true);
    }
  }

  return {
    draw,
    ready: () => standsPromise,
  };
}
