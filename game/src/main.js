// Prime Pitch 7v7 — Entry point, state machine, fixed-timestep loop, audio wiring,
// and deterministic ?shot=<name>&seed=<n> staging hook.
import { STEP, TEAMS } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createCamera } from './camera.js';
import { createInput } from './input.js';
import {
  createWorld,
  EVENT_FULLTIME,
  EVENT_GOAL,
  EVENT_HALFTIME,
  EVENT_KICK,
  EVENT_POST,
  EVENT_RESTART,
  EVENT_TACKLE,
  EVENT_WHISTLE,
} from './world.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const rng = createRandom(seed);
const world = createWorld(rng);
const camera = createCamera();
const renderer = createRenderer(canvas, seed);

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name, world, camera);
  // Wait for optional stadium-stands.png load or fallback before painting and signaling ready
  renderer.ready().then(() => {
    let painted = 0;
    function paint() {
      renderer.draw(world.state, camera, world.formattedClock(), {
        paused: false,
        muted: false,
        hideTitleOverlay: scene.hideTitleOverlay,
      });
      painted += 1;
      if (painted < 2) {
        requestAnimationFrame(paint);
      } else {
        window.__shotReady = true;
      }
    }
    requestAnimationFrame(paint);
  });
}

function runGame() {
  const audio = createAudio();
  const input = createInput(canvas, () => audio.unlock());

  let paused = false;
  let accumulator = 0;
  let last = performance.now();

  // Attract mode starts with a lively background demo match behind the title screen
  world.resetMatch('title');
  world.state.ball.ownerId = 6;
  camera.reset(0, 0, 1.03);

  function handleSimulationEvents(events) {
    if (events & EVENT_WHISTLE) {
      if (events & EVENT_FULLTIME) audio.playWhistle('fulltime');
      else if (events & EVENT_HALFTIME) audio.playWhistle('halftime');
      else audio.playWhistle('short');
    }
    if (events & EVENT_POST) audio.playPost();
    if (events & EVENT_TACKLE) audio.playTackle();
    if (events & EVENT_KICK) audio.playKick(0.7);
    if (events & EVENT_GOAL) {
      audio.playGoalCheer();
      camera.triggerShake(0.85);
      const scorerTeam = TEAMS[world.state.lastGoalTeam].short;
      announce(`Goal! ${scorerTeam} ${world.state.lastGoalScorer}. Score ${world.state.score[0]} to ${world.state.score[1]}.`);
    }
    if (events & EVENT_HALFTIME) {
      announce(`Half time. CRV ${world.state.score[0]} to AZA ${world.state.score[1]}. Press Enter for second half.`);
    }
    if (events & EVENT_FULLTIME) {
      announce(`Full time. CRV ${world.state.score[0]} to AZA ${world.state.score[1]}. Press Enter for rematch.`);
    }
    if (events & EVENT_RESTART) {
      announce(world.state.restartBanner);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dtFrame = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    const sample = input.sample(camera);

    if (sample.mutePressed) {
      const m = audio.toggleMute();
      announce(m ? 'Audio muted.' : 'Audio unmuted.');
    }

    const phase = world.state.phase;

    // Screen transitions via Enter/Space or pointer click on overlays
    if (phase === 'title') {
      if (sample.confirmPressed || sample.hadClick) {
        world.resetMatch('countdown');
        camera.reset(0, 0, 1.02);
        accumulator = 0;
        paused = false;
        announce('Match starting. First half kickoff.');
      }
    } else if (phase === 'halftime') {
      if (sample.confirmPressed || sample.hadClick) {
        world.startSecondHalf();
        camera.reset(0, 0, 1.02);
        accumulator = 0;
        announce('Second half starting.');
      }
    } else if (phase === 'fulltime') {
      if (sample.confirmPressed || sample.hadClick) {
        world.resetMatch('countdown');
        camera.reset(0, 0, 1.02);
        accumulator = 0;
        announce('Rematch starting.');
      }
    } else if (sample.pausePressed) {
      paused = !paused;
      announce(paused ? 'Match paused.' : 'Match resumed.');
    } else if (paused && sample.confirmPressed) {
      paused = false;
      announce('Match resumed.');
    }

    if (!paused) {
      accumulator += dtFrame;
      // Consume one-shot actions on the first substep only
      let firstSubstep = true;
      while (accumulator >= STEP) {
        const subSample = firstSubstep
          ? sample
          : {
              ...sample,
              passPressed: false,
              tacklePressed: false,
              shootReleased: false,
              clickWorld: null,
              hadClick: false,
            };
        firstSubstep = false;

        const isDemo = world.state.phase === 'title';
        const events = world.step(STEP, subSample, isDemo);
        camera.update(STEP, world.state);
        if (!isDemo) handleSimulationEvents(events);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }

    renderer.draw(world.state, camera, world.formattedClock(), {
      paused,
      muted: audio.isMuted(),
      hideTitleOverlay: false,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (world.state.phase === 'playing' || world.state.phase === 'countdown')) {
      paused = true;
      announce('Match paused.');
    }
  });

  announce('Prime Pitch 7v7. Press Enter to kick off.');
  requestAnimationFrame(frame);
}

if (shotName) runShot(shotName);
else runGame();
