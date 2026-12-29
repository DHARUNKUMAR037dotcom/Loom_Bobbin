(() => {
  "use strict";

  const GAME_WIDTH = 480;
  const GAME_HEIGHT = 720;

  const THREAD_PALETTE = [
    "#e65c4f", // Crimson
    "#f2a93b", // Saffron
    "#2a9d8f", // Teal
    "#4a6fa5", // Indigo
    "#e76f51", // Coral
    "#8ab17d", // Sage
  ];

  let canvas = null;
  let ctx = null;
  let animationFrameId = null;

  const audio = {
    ctx: null,
    muted: false,
    musicTimer: null,
    moveSoundCooldown: 0,
    noteIndex: 0,
  };

  function ensureAudio() {
    if (!audio.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audio.ctx = new AudioCtx();
      }
    }
    if (audio.ctx && audio.ctx.state === "suspended") {
      audio.ctx.resume();
    }
  }

  function playTone(freq, duration, type = "sine", volume = 0.08, delay = 0) {
    if (audio.muted || !audio.ctx) return;
    const now = audio.ctx.currentTime + delay;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playMoveTick() {
    playTone(180 + Math.random() * 40, 0.04, "triangle", 0.025);
  }

  function playWindChime() {
    playTone(523.25, 0.12, "sine", 0.08, 0);
    playTone(659.25, 0.14, "sine", 0.08, 0.05);
  }

  function playStitch() {
    playTone(440, 0.08, "triangle", 0.07);
  }

  function playHit() {
    playTone(130, 0.18, "sawtooth", 0.09, 0);
    playTone(95, 0.22, "sawtooth", 0.07, 0.06);
  }

  function playLevelComplete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(f, 0.22, "sine", 0.09, i * 0.08);
    });
  }

  function playGameOver() {
    [392, 349.23, 311.13, 261.63].forEach((f, i) => {
      playTone(f, 0.26, "triangle", 0.08, i * 0.1);
    });
  }

  function startMusic() {
    if (audio.musicTimer !== null) return;
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];
    audio.musicTimer = setInterval(() => {
      if (audio.muted || state.mode !== "playing") return;
      const freq = scale[audio.noteIndex % scale.length];
      playTone(freq, 0.35, "sine", 0.03);
      audio.noteIndex += 1;
    }, 420);
  }

  function toggleMute() {
    audio.muted = !audio.muted;
  }

  const BEST_SCORE_KEY = "loom_bobbin_best_score";

  const state = {
    mode: "title", // "title" | "playing" | "paused" | "levelcomplete" | "gameover"
    currentLevel: 1,
    lastTime: 0,
    elapsed: 0,
    score: 0,
    bestScore: Number(localStorage.getItem(BEST_SCORE_KEY)) || 0,
    spoolEnergy: 100, // 0 to 100%
    hitFlashTimer: 0,
    hitFlashColor: "#e65c4f",
    shakeTimer: 0,
    pointer: {
      x: GAME_WIDTH / 2,
      y: GAME_HEIGHT / 2,
      isDown: false,
    },
    keys: new Set(),
    shuttle: {
      x: GAME_WIDTH / 2,
      y: 360,
      vx: 0,
      vy: 0,
      angle: 0,
      speed: 280,
      accel: 18,
      halfW: 40,
      halfH: 15,
      colorIndex: 0,
      windProgress: 0, // 0 to 100
      windPhase: 0,
      spoolsCompleted: 0,
      slowTimer: 0,
      hitCooldown: 0,
    },
    threadNodes: [],
    particles: [],
    barriers: [],
    tangledWarps: [],
    barrierCycle: {
      order: ["red", "amber", "cyan"],
      index: 0,
      phaseState: "warning", // "warning" | "active"
      timer: 1.5,
    },
    pattern: {
      index: 0,
      stepIndex: 0,
      completedCount: 0,
      elapsed: 0,
      lastPoints: 0,
      bannerTimer: 0,
    },
  };

  const SEAM_PATTERNS = [
    {
      name: "Zig-Zag Seam",
      points: [
        { x: 120, y: 240 },
        { x: 200, y: 340 },
        { x: 280, y: 240 },
        { x: 360, y: 340 },
      ],
    },
    {
      name: "Wave Stitch",
      points: [
        { x: 115, y: 300 },
        { x: 195, y: 220 },
        { x: 285, y: 360 },
        { x: 365, y: 260 },
      ],
    },
    {
      name: "Diamond Weave",
      points: [
        { x: 240, y: 200 },
        { x: 345, y: 295 },
        { x: 240, y: 390 },
        { x: 135, y: 295 },
        { x: 240, y: 200 },
      ],
    },
  ];

  /**
   * Initialize the HTML5 canvas and 2D rendering context.
   */
  function initCanvas() {
    canvas = document.getElementById("gameCanvas");
    ctx = canvas.getContext("2d");
    canvas.width = GAME_WIDTH;
    canvas.height = GAME_HEIGHT;
  }

  /**
   * Convert client pointer coordinates to logical 480x720 canvas coordinates.
   */
  function getCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (GAME_WIDTH / rect.width),
      y: (event.clientY - rect.top) * (GAME_HEIGHT / rect.height),
    };
  }

  /**
   * Set up keyboard, mouse, and touch/pointer input listeners.
   */
  function handleInput() {
    canvas.addEventListener("pointerdown", (e) => {
      ensureAudio();
      startMusic();
      const pos = getCanvasCoords(e);
      state.pointer.x = pos.x;
      state.pointer.y = pos.y;

      // Check pause button in bottom-left corner during play/pause
      if (
        (state.mode === "playing" || state.mode === "paused") &&
        pos.x >= 12 &&
        pos.x <= 46 &&
        pos.y >= GAME_HEIGHT - 42 &&
        pos.y <= GAME_HEIGHT - 8
      ) {
        state.mode = state.mode === "playing" ? "paused" : "playing";
        return;
      }

      // Check mute button in bottom-right corner
      if (
        pos.x >= GAME_WIDTH - 48 &&
        pos.x <= GAME_WIDTH - 10 &&
        pos.y >= GAME_HEIGHT - 44 &&
        pos.y <= GAME_HEIGHT - 6
      ) {
        toggleMute();
        return;
      }

      state.pointer.isDown = true;

      // Pause button in bottom-left corner during play/pause
    if (state.mode === "playing" || state.mode === "paused") {
      ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
      drawRoundedRect(12, GAME_HEIGHT - 42, 34, 34, 17);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.mode === "paused" ? "▶" : "⏸", 29, GAME_HEIGHT - 24);
    }

    // Mute / Unmute button in bottom-right corner
    ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
    drawRoundedRect(GAME_WIDTH - 46, GAME_HEIGHT - 42, 34, 34, 17);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(audio.muted ? "🔇" : "🔊", GAME_WIDTH - 29, GAME_HEIGHT - 24);

    if (state.mode === "title") {
        state.mode = "playing";
      } else if (state.mode === "levelcomplete") {
        startLevel2();
      } else if (state.mode === "gameover" || state.mode === "victory") {
        resetGame();
      } else if (state.mode === "playing") {
        state.shuttle.colorIndex =
          (state.shuttle.colorIndex + 1) % THREAD_PALETTE.length;
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      const pos = getCanvasCoords(e);
      state.pointer.x = pos.x;
      state.pointer.y = pos.y;
    });

    window.addEventListener("pointerup", () => {
      state.pointer.isDown = false;
    });

    window.addEventListener("keydown", (e) => {
      ensureAudio();
      startMusic();
      if (
        e.code === "ArrowLeft" ||
        e.code === "ArrowRight" ||
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "Space"
      ) {
        e.preventDefault();
      }

      state.keys.add(e.code);

      if (e.code === "Space" && state.mode === "title") {
        state.mode = "playing";
      } else if (e.code === "Space" && state.mode === "levelcomplete") {
        startLevel2();
      } else if (
        e.code === "Space" &&
        (state.mode === "gameover" || state.mode === "victory")
      ) {
        resetGame();
      } else if (e.code === "KeyP" && (state.mode === "playing" || state.mode === "paused")) {
        state.mode = state.mode === "playing" ? "paused" : "playing";
      } else if (e.code === "KeyR" && state.mode === "paused") {
        resetGame();
      } else if (e.code === "KeyM") {
        toggleMute();
      }
    });

    window.addEventListener("keyup", (e) => {
      state.keys.delete(e.code);
    });
  }

  function spawnBarrier(type) {
    const minX = 110;
    const maxX = GAME_WIDTH - 110;
    const minY = 190;
    const maxY = 420;
    state.barriers.push({
      type, // "amber" | "cyan" | "red"
      x: minX + Math.random() * (maxX - minX),
      y: minY + Math.random() * (maxY - minY),
      vx: (Math.random() < 0.5 ? -1 : 1) * (type === "red" ? 75 : 48),
      radius: type === "red" ? 15 : 14,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function syncBarriersToPhase() {
    const type = state.barrierCycle.order[state.barrierCycle.index];
    state.barriers = [];
    spawnBarrier(type);
  }

  function spawnTangledWarps() {
    state.tangledWarps = [
      { y: 215, vy: 58, phase: 0, tangleFlash: 0 },
      { y: 310, vy: -50, phase: Math.PI * 0.7, tangleFlash: 0 },
      { y: 405, vy: 64, phase: Math.PI * 1.4, tangleFlash: 0 },
    ];
  }

  function startLevel2() {
    state.currentLevel = 2;
    state.mode = "playing";
    state.spoolEnergy = 100;
    state.pattern.stepIndex = 0;
    state.pattern.elapsed = 0;
    state.pattern.bannerTimer = 0;
    state.barrierCycle.index = 0;
    state.barrierCycle.phaseState = "warning";
    state.barrierCycle.timer = 1.5;
    syncBarriersToPhase();
    spawnTangledWarps();
  }

  function resetGame() {
    state.mode = "playing";
    state.currentLevel = 1;
    state.score = 0;
    state.spoolEnergy = 100;
    state.shuttle.x = GAME_WIDTH / 2;
    state.shuttle.y = 360;
    state.shuttle.vx = 0;
    state.shuttle.vy = 0;
    state.shuttle.angle = 0;
    state.shuttle.windProgress = 0;
    state.shuttle.windPhase = 0;
    state.shuttle.spoolsCompleted = 0;
    state.shuttle.slowTimer = 0;
    state.shuttle.hitCooldown = 0;
    state.pattern.index = 0;
    state.pattern.stepIndex = 0;
    state.pattern.completedCount = 0;
    state.pattern.elapsed = 0;
    state.pattern.lastPoints = 0;
    state.pattern.bannerTimer = 0;
    state.hitFlashTimer = 0;
    state.shakeTimer = 0;
    state.particles = [];
    state.threadNodes = [];
    for (let i = 0; i < 3; i++) {
      spawnThreadNode();
    }
    state.tangledWarps = [];
    state.barrierCycle.index = 0;
    state.barrierCycle.phaseState = "warning";
    state.barrierCycle.timer = 1.5;
    syncBarriersToPhase();
  }

  /**
   * Update all game objects for the current frame.
   */
  function updateGameObjects(dt) {
    if (
      state.mode === "paused" ||
      state.mode === "gameover" ||
      state.mode === "levelcomplete" ||
      state.mode === "victory"
    ) {
      return;
    }

    state.elapsed += dt;

    // Pause button in bottom-left corner during play/pause
    if (state.mode === "playing" || state.mode === "paused") {
      ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
      drawRoundedRect(12, GAME_HEIGHT - 42, 34, 34, 17);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.mode === "paused" ? "▶" : "⏸", 29, GAME_HEIGHT - 24);
    }

    // Mute / Unmute button in bottom-right corner
    ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
    drawRoundedRect(GAME_WIDTH - 46, GAME_HEIGHT - 42, 34, 34, 17);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(audio.muted ? "🔇" : "🔊", GAME_WIDTH - 29, GAME_HEIGHT - 24);

    if (state.mode === "title") {
      state.shuttle.x = GAME_WIDTH / 2 + Math.sin(state.elapsed * 1.4) * 48;
      state.shuttle.y = 474;
      state.shuttle.angle = Math.cos(state.elapsed * 1.4) * 0.04;
      return;
    }

    // Strict movement boundaries inside the loom weaving area
    const minX = 68 + state.shuttle.halfW;
    const maxX = GAME_WIDTH - 68 - state.shuttle.halfW;
    const minY = 144 + state.shuttle.halfH;
    const maxY = 596 - state.shuttle.halfH;

    let moveX = 0;
    let moveY = 0;

    if (state.keys.has("ArrowLeft") || state.keys.has("KeyA")) moveX -= 1;
    if (state.keys.has("ArrowRight") || state.keys.has("KeyD")) moveX += 1;
    if (state.keys.has("ArrowUp") || state.keys.has("KeyW")) moveY -= 1;
    if (state.keys.has("ArrowDown") || state.keys.has("KeyS")) moveY += 1;

    const smoothFactor = 1 - Math.exp(-state.shuttle.accel * dt);

    if (state.shuttle.slowTimer > 0) {
      state.shuttle.slowTimer = Math.max(0, state.shuttle.slowTimer - dt);
    }
    if (state.shuttle.hitCooldown > 0) {
      state.shuttle.hitCooldown = Math.max(0, state.shuttle.hitCooldown - dt);
    }

    const activeSpeed =
      state.shuttle.slowTimer > 0
        ? state.shuttle.speed * 0.45
        : state.shuttle.speed;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      const targetVx = (moveX / len) * activeSpeed;
      const targetVy = (moveY / len) * activeSpeed;
      state.shuttle.vx += (targetVx - state.shuttle.vx) * smoothFactor;
      state.shuttle.vy += (targetVy - state.shuttle.vy) * smoothFactor;
      state.shuttle.x += state.shuttle.vx * dt;
      state.shuttle.y += state.shuttle.vy * dt;
    } else if (state.pointer.isDown) {
      const targetX = Math.max(minX, Math.min(maxX, state.pointer.x));
      const targetY = Math.max(minY, Math.min(maxY, state.pointer.y));
      const follow = 1 - Math.exp(-14 * dt);
      const nextX = state.shuttle.x + (targetX - state.shuttle.x) * follow;
      const nextY = state.shuttle.y + (targetY - state.shuttle.y) * follow;
      state.shuttle.vx = dt > 0 ? (nextX - state.shuttle.x) / dt : 0;
      state.shuttle.vy = dt > 0 ? (nextY - state.shuttle.y) / dt : 0;
      state.shuttle.x = nextX;
      state.shuttle.y = nextY;
    } else {
      const damp = Math.exp(-12 * dt);
      state.shuttle.vx *= damp;
      state.shuttle.vy *= damp;
      state.shuttle.x += state.shuttle.vx * dt;
      state.shuttle.y += state.shuttle.vy * dt;
    }

    if (state.hitFlashTimer > 0) {
      state.hitFlashTimer = Math.max(0, state.hitFlashTimer - dt);
    }
    if (state.shakeTimer > 0) {
      state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    }

    // Clamp to boundaries and zero velocity on impact to prevent jitter
    if (state.shuttle.x <= minX) {
      state.shuttle.x = minX;
      if (state.shuttle.vx < 0) state.shuttle.vx = 0;
    } else if (state.shuttle.x >= maxX) {
      state.shuttle.x = maxX;
      if (state.shuttle.vx > 0) state.shuttle.vx = 0;
    }

    if (state.shuttle.y <= minY) {
      state.shuttle.y = minY;
      if (state.shuttle.vy < 0) state.shuttle.vy = 0;
    } else if (state.shuttle.y >= maxY) {
      state.shuttle.y = maxY;
      if (state.shuttle.vy > 0) state.shuttle.vy = 0;
    }

    // Smooth banking/tilt animation based on velocity
    const targetAngle = Math.max(-0.18, Math.min(0.18, state.shuttle.vy * 0.0005));
    state.shuttle.angle += (targetAngle - state.shuttle.angle) * smoothFactor;

    // Drain spool energy gradually during play (gentle in Level 1, balanced in Level 2)
    const level = state.currentLevel;
    const drainRate = level === 1 ? 2.0 : 4.2;
    state.spoolEnergy = Math.max(0, state.spoolEnergy - drainRate * dt);
    if (state.spoolEnergy <= 0) {
      state.mode = "gameover";
      playGameOver();
      return;
    }

    // Advance thread winding animation based on shuttle movement
    const speedMag = Math.hypot(state.shuttle.vx, state.shuttle.vy);
    state.shuttle.windPhase += speedMag * dt * 0.06;
    if (audio.moveSoundCooldown > 0) {
      audio.moveSoundCooldown = Math.max(0, audio.moveSoundCooldown - dt);
    }
    if (speedMag > 90 && audio.moveSoundCooldown <= 0) {
      playMoveTick();
      audio.moveSoundCooldown = 0.14;
    }

    // Check collection of thread nodes along the weaving path
    for (let i = state.threadNodes.length - 1; i >= 0; i--) {
      const node = state.threadNodes[i];
      node.pulse += dt * 4;
      const dist = Math.hypot(state.shuttle.x - node.x, state.shuttle.y - node.y);
      if (dist < state.shuttle.halfW * 0.75 + node.radius) {
        const collectedColor = THREAD_PALETTE[node.colorIndex];
        state.shuttle.colorIndex = node.colorIndex;
        state.spoolEnergy = Math.min(100, state.spoolEnergy + 12);
        state.shuttle.windProgress += 20;
        if (state.shuttle.windProgress >= 100) {
          state.shuttle.windProgress = 0;
          state.shuttle.spoolsCompleted += 1;
        }
        spawnCollectParticles(node.x, node.y, collectedColor);
        playWindChime();
        state.threadNodes.splice(i, 1);
        spawnThreadNode();
      }
    }

    // Update seam pattern progress
    state.pattern.elapsed += dt;
    const currentPattern = SEAM_PATTERNS[state.pattern.index];
    const targetPt = currentPattern.points[state.pattern.stepIndex];
    if (targetPt) {
      const distToTarget = Math.hypot(
        state.shuttle.x - targetPt.x,
        state.shuttle.y - targetPt.y
      );
      const hitRadius = level === 1 ? 34 : 28;
      if (distToTarget < hitRadius) {
        spawnCollectParticles(
          targetPt.x,
          targetPt.y,
          THREAD_PALETTE[state.shuttle.colorIndex]
        );
        state.score += 25;
        state.pattern.stepIndex += 1;
        playStitch();

        if (state.pattern.stepIndex >= currentPattern.points.length) {
          const speedBonus = Math.max(
            0,
            Math.round(100 - state.pattern.elapsed * 10)
          );
          const patternPoints = 100 + speedBonus;
          state.score += patternPoints;
          state.pattern.lastPoints = patternPoints;
          state.pattern.completedCount += 1;
          state.pattern.bannerTimer = 1.6;
          state.pattern.index = (state.pattern.index + 1) % SEAM_PATTERNS.length;
          state.pattern.stepIndex = 0;
          state.pattern.elapsed = 0;
          playLevelComplete();

          if (state.currentLevel === 1 && state.pattern.completedCount >= 3) {
            state.mode = "levelcomplete";
            return;
          }
          if (state.currentLevel === 2 && state.pattern.completedCount >= 6) {
            state.mode = "victory";
            return;
          }
        }
      }
    }

    if (level >= 2 && state.barrierCycle.phaseState === "warning") {
      const nextType = state.barrierCycle.order[state.barrierCycle.index];
      const warnColors = {
        red: "#e65c4f",
        amber: "#f2a93b",
        cyan: "#00b4d8",
      };
      const warnLabels = {
        red: "⚠ RED HAZARD INCOMING!",
        amber: "⚠ AMBER SNAG INCOMING!",
        cyan: "⚠ CYAN PIN INCOMING!",
      };
      ctx.fillStyle = warnColors[nextType];
      drawRoundedRect(GAME_WIDTH / 2 - 120, 102, 240, 26, 13);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(warnLabels[nextType], GAME_WIDTH / 2, 116);
    }

    if (level === 1 && state.mode === "playing") {
      let tip = "Follow numbered seam waypoints (1 → 2 → 3 → 4)";
      if (state.pattern.completedCount === 0 && state.pattern.stepIndex === 0) {
        tip = "Move bobbin with Arrow keys or Drag to waypoint 1";
      } else if (state.shuttle.windProgress < 20) {
        tip = "Collect glowing thread nodes to wind & refill spool";
      }

      ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
      drawRoundedRect(GAME_WIDTH / 2 - 175, GAME_HEIGHT - 36, 350, 24, 12);
      ctx.fill();
      ctx.fillStyle = "#fdf6e9";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tip, GAME_WIDTH / 2, GAME_HEIGHT - 24);
    }

    if (state.pattern.bannerTimer > 0) {
      state.pattern.bannerTimer = Math.max(0, state.pattern.bannerTimer - dt);
    }

    // Environmental obstacle: wooden reed/beater bar at y = 486..500
    const reedTop = 486;
    if (state.shuttle.y + state.shuttle.halfH > reedTop) {
      state.shuttle.y = reedTop - state.shuttle.halfH;
      if (state.shuttle.vy > 0) {
        state.shuttle.vy = -80;
      }
    }

    // Update cycling barrier phases (disabled in Level 1: Colony Training)
    if (level >= 2) {
      state.barrierCycle.timer -= dt;
      if (state.barrierCycle.timer <= 0) {
        if (state.barrierCycle.phaseState === "warning") {
          state.barrierCycle.phaseState = "active";
          state.barrierCycle.timer = 5.5;
        } else {
          state.barrierCycle.index =
            (state.barrierCycle.index + 1) % state.barrierCycle.order.length;
          state.barrierCycle.phaseState = "warning";
          state.barrierCycle.timer = 1.5;
          syncBarriersToPhase();
        }
      }

      // Update barriers & check collisions when active
      const barriersActive = state.barrierCycle.phaseState === "active";
      state.barriers.forEach((b) => {
        b.phase += dt * 3;
        if (!barriersActive) return;

        b.x += b.vx * dt;
        if (b.x < 96) {
          b.x = 96;
          b.vx = Math.abs(b.vx);
        } else if (b.x > GAME_WIDTH - 96) {
          b.x = GAME_WIDTH - 96;
          b.vx = -Math.abs(b.vx);
        }

        const dx = state.shuttle.x - b.x;
        const dy = state.shuttle.y - b.y;
        const rx = state.shuttle.halfW + b.radius - 4;
        const ry = state.shuttle.halfH + b.radius - 2;
        const normDistSq = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);

        if (normDistSq <= 1) {
          if (b.type === "amber") {
            state.shuttle.slowTimer = 1.2;
            state.hitFlashColor = "#f2a93b";
            state.hitFlashTimer = 0.25;
            playHit();
          } else if (b.type === "cyan") {
            const dist = Math.hypot(dx, dy) || 1;
            const nx = dx / dist;
            const ny = dy / dist;
            state.shuttle.vx = nx * 260;
            state.shuttle.vy = ny * 260;
            state.shuttle.x += nx * 12;
            state.shuttle.y += ny * 12;
            state.hitFlashColor = "#00b4d8";
            state.hitFlashTimer = 0.25;
            state.shakeTimer = 0.15;
            playHit();
          } else if (b.type === "red" && state.shuttle.hitCooldown <= 0) {
            state.spoolEnergy = Math.max(0, state.spoolEnergy - 18);
            state.shuttle.hitCooldown = 1.0;
            state.hitFlashColor = "#e65c4f";
            state.hitFlashTimer = 0.35;
            state.shakeTimer = 0.22;
            playHit();
            spawnCollectParticles(state.shuttle.x, state.shuttle.y, "#e65c4f");
          }
        }
      });

      // Moving tangled warp threads in Level 2: High-Pressure Finale
      state.tangledWarps.forEach((tw) => {
        tw.phase += dt * 5;
        if (tw.tangleFlash > 0) {
          tw.tangleFlash = Math.max(0, tw.tangleFlash - dt);
        }
        tw.y += tw.vy * dt;
        if (tw.y < 185) {
          tw.y = 185;
          tw.vy = Math.abs(tw.vy);
        } else if (tw.y > 445) {
          tw.y = 445;
          tw.vy = -Math.abs(tw.vy);
        }

        if (
          Math.abs(state.shuttle.y - tw.y) < state.shuttle.halfH + 5 &&
          state.shuttle.hitCooldown <= 0
        ) {
          tw.tangleFlash = 0.6;
          state.shuttle.slowTimer = 0.65;
          state.spoolEnergy = Math.max(0, state.spoolEnergy - 8);
          state.shuttle.hitCooldown = 1.0;
          state.hitFlashColor = "#8c3b2b";
          state.hitFlashTimer = 0.28;
          state.shakeTimer = 0.18;
          playHit();
          spawnCollectParticles(state.shuttle.x, state.shuttle.y, "#8c3b2b");
        }
      });
    }

    // Update best score live
    if (state.score > state.bestScore) {
      state.bestScore = state.score;
      localStorage.setItem(BEST_SCORE_KEY, String(state.bestScore));
    }

    // Update collection particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      }
    }
  }

  function spawnThreadNode() {
    const minX = 110;
    const maxX = GAME_WIDTH - 110;
    const minY = 175;
    const maxY = 430;
    state.threadNodes.push({
      x: minX + Math.random() * (maxX - minX),
      y: minY + Math.random() * (maxY - minY),
      colorIndex: Math.floor(Math.random() * THREAD_PALETTE.length),
      radius: 11,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function spawnCollectParticles(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
      const speed = 50 + Math.random() * 80;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45,
        maxLife: 0.45,
        color,
        size: 3 + Math.random() * 3,
      });

      // Moving tangled warp threads in Level 2: High-Pressure Finale
      state.tangledWarps.forEach((tw) => {
        tw.phase += dt * 5;
        if (tw.tangleFlash > 0) {
          tw.tangleFlash = Math.max(0, tw.tangleFlash - dt);
        }
        tw.y += tw.vy * dt;
        if (tw.y < 185) {
          tw.y = 185;
          tw.vy = Math.abs(tw.vy);
        } else if (tw.y > 445) {
          tw.y = 445;
          tw.vy = -Math.abs(tw.vy);
        }

        if (
          Math.abs(state.shuttle.y - tw.y) < state.shuttle.halfH + 5 &&
          state.shuttle.hitCooldown <= 0
        ) {
          tw.tangleFlash = 0.6;
          state.shuttle.slowTimer = 0.65;
          state.spoolEnergy = Math.max(0, state.spoolEnergy - 8);
          state.shuttle.hitCooldown = 1.0;
          state.hitFlashColor = "#8c3b2b";
          state.hitFlashTimer = 0.28;
          state.shakeTimer = 0.18;
          playHit();
          spawnCollectParticles(state.shuttle.x, state.shuttle.y, "#8c3b2b");
        }
      });
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawLoftBackground() {
    const wallGrad = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
    wallGrad.addColorStop(0, "#fdf6e9");
    wallGrad.addColorStop(0.55, "#f6ebd8");
    wallGrad.addColorStop(1, "#e8d5b7");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const lightGrad = ctx.createRadialGradient(90, 80, 20, 140, 180, 360);
    lightGrad.addColorStop(0, "rgba(255, 250, 230, 0.75)");
    lightGrad.addColorStop(1, "rgba(255, 250, 230, 0)");
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.fillStyle = "#c89f74";
    ctx.fillRect(0, 0, GAME_WIDTH, 22);
    ctx.fillStyle = "#b08458";
    ctx.fillRect(0, 18, GAME_WIDTH, 6);

    ctx.fillStyle = "#c59b6d";
    ctx.fillRect(0, GAME_HEIGHT - 44, GAME_WIDTH, 44);
    ctx.strokeStyle = "#a67c52";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GAME_HEIGHT - 44);
    ctx.lineTo(GAME_WIDTH, GAME_HEIGHT - 44);
    ctx.stroke();
  }

  function drawHangingSpools() {
    const spoolY = 58;
    const startX = 64;
    const spacing = 70;

    THREAD_PALETTE.forEach((color, i) => {
      const x = startX + i * spacing;

      ctx.strokeStyle = "#8c6d4f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x, spoolY - 12);
      ctx.stroke();

      ctx.fillStyle = "#8b5a2b";
      drawRoundedRect(x - 14, spoolY - 14, 28, 6, 2);
      ctx.fill();
      drawRoundedRect(x - 14, spoolY + 14, 28, 6, 2);
      ctx.fill();

      ctx.fillStyle = color;
      drawRoundedRect(x - 11, spoolY - 8, 22, 22, 3);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 1.5;
      for (let wy = -3; wy <= 9; wy += 6) {
        ctx.beginPath();
        ctx.moveTo(x - 10, spoolY + wy);
        ctx.lineTo(x + 10, spoolY + wy);
        ctx.stroke();
      }
    });
  }

  function drawWoodenLoom() {
    const frameX = 44;
    const frameY = 112;
    const frameW = GAME_WIDTH - 88;
    const frameH = 516;
    const postW = 24;

    ctx.fillStyle = "rgba(74, 48, 26, 0.16)";
    drawRoundedRect(frameX + 6, frameY + 8, frameW, frameH, 10);
    ctx.fill();

    const innerLeft = frameX + postW + 14;
    const innerRight = frameX + frameW - postW - 14;
    const warpCount = 17;
    const warpStep = (innerRight - innerLeft) / (warpCount - 1);

    for (let i = 0; i < warpCount; i++) {
      const wx = innerLeft + i * warpStep;
      ctx.strokeStyle = i % 2 === 0 ? "#e6d7c3" : "#d8c3a5";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(wx, frameY + 28);
      ctx.lineTo(wx, frameY + frameH - 28);
      ctx.stroke();
    }

    const bandY = frameY + frameH - 120;
    const rowH = 12;
    for (let r = 0; r < 6; r++) {
      const y = bandY + r * rowH;
      ctx.fillStyle = THREAD_PALETTE[r % THREAD_PALETTE.length];
      drawRoundedRect(innerLeft - 4, y, innerRight - innerLeft + 8, rowH - 2, 4);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
      for (let c = 0; c < warpCount; c += 2) {
        const wx = innerLeft + c * warpStep + (r % 2 === 0 ? 0 : warpStep);
        if (wx < innerRight) {
          ctx.fillRect(wx - 3, y + 1, 6, rowH - 4);
        }
      }
    }

    const reedY = bandY - 22;
    ctx.fillStyle = "#b57c4a";
    drawRoundedRect(frameX + 10, reedY, frameW - 20, 14, 4);
    ctx.fill();
    ctx.strokeStyle = "#7d4e24";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Trailing weft thread
    const threadColor = THREAD_PALETTE[state.shuttle.colorIndex];
    ctx.strokeStyle = threadColor;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(state.shuttle.x - 32, state.shuttle.y);
    ctx.quadraticCurveTo(
      state.shuttle.x - 56,
      state.shuttle.y + Math.sin(state.elapsed * 6) * 8,
      state.shuttle.x - 78,
      state.shuttle.y + 6
    );
    ctx.stroke();

    // Wooden shuttle-weft bobbin
    ctx.save();
    ctx.translate(state.shuttle.x, state.shuttle.y);
    ctx.rotate(state.shuttle.angle);

    // Subtle drop shadow
    ctx.fillStyle = "rgba(45, 25, 10, 0.25)";
    ctx.beginPath();
    ctx.ellipse(2, 6, 38, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tapered wooden shuttle body
    const shuttleGrad = ctx.createLinearGradient(0, -14, 0, 14);
    shuttleGrad.addColorStop(0, "#b8743b");
    shuttleGrad.addColorStop(0.5, "#8c5228");
    shuttleGrad.addColorStop(1, "#633616");
    ctx.fillStyle = shuttleGrad;
    ctx.beginPath();
    ctx.moveTo(-40, 0);
    ctx.quadraticCurveTo(-18, -15, 0, -14);
    ctx.quadraticCurveTo(18, -15, 40, 0);
    ctx.quadraticCurveTo(18, 15, 0, 14);
    ctx.quadraticCurveTo(-18, 15, -40, 0);
    ctx.fill();

    // Recessed bobbin cavity
    ctx.fillStyle = "#3e220e";
    drawRoundedRect(-18, -6, 36, 12, 4);
    ctx.fill();

    // Colorful wound weft bobbin (grows fuller with windProgress)
    const fillRatio = 0.25 + (state.shuttle.windProgress / 100) * 0.75;
    const bobbinW = 30 * fillRatio;
    ctx.fillStyle = threadColor;
    drawRoundedRect(-bobbinW / 2, -5, bobbinW, 10, 3);
    ctx.fill();

    // Animated thread wrap highlights on bobbin
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 1.5;
    const wrapOffset = (state.shuttle.windPhase % 5) - 2.5;
    for (let tx = -bobbinW / 2 + 3 + wrapOffset; tx <= bobbinW / 2 - 2; tx += 5) {
      ctx.beginPath();
      ctx.moveTo(tx, -4);
      ctx.lineTo(tx, 4);
      ctx.stroke();
    }

    ctx.restore();

    const woodGrad = ctx.createLinearGradient(frameX, 0, frameX + postW, 0);
    woodGrad.addColorStop(0, "#9c6234");
    woodGrad.addColorStop(0.5, "#b87a46");
    woodGrad.addColorStop(1, "#7d4a22");

    ctx.fillStyle = woodGrad;
    drawRoundedRect(frameX, frameY, postW, frameH, 6);
    ctx.fill();
    drawRoundedRect(frameX + frameW - postW, frameY, postW, frameH, 6);
    ctx.fill();

    ctx.fillStyle = "#a86c3b";
    drawRoundedRect(frameX - 10, frameY + 6, frameW + 20, 26, 6);
    ctx.fill();
    drawRoundedRect(frameX - 10, frameY + frameH - 32, frameW + 20, 26, 6);
    ctx.fill();

    const pegs = [
      [frameX + 12, frameY + 19],
      [frameX + frameW - 12, frameY + 19],
      [frameX + 12, frameY + frameH - 19],
      [frameX + frameW - 12, frameY + frameH - 19],
    ];
    pegs.forEach(([px, py]) => {
      ctx.fillStyle = "#5c3415";
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawTitleOverlay() {
    const cardX = 84;
    const cardY = 230;
    const cardW = GAME_WIDTH - 168;
    const cardH = 164;

    ctx.fillStyle = "rgba(255, 251, 244, 0.92)";
    drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = "#c89f74";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LOOM BOBBIN", GAME_WIDTH / 2, cardY + 52);

    ctx.fillStyle = "#7d5a3c";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText("Arrow Keys or Drag to Weave • P: Pause", GAME_WIDTH / 2, cardY + 86);

    const btnW = 190;
    const btnH = 42;
    const btnX = GAME_WIDTH / 2 - btnW / 2;
    const btnY = cardY + 110;

    ctx.fillStyle = "#2a9d8f";
    drawRoundedRect(btnX, btnY, btnW, btnH, 21);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.fillText("TAP OR SPACE TO PLAY", GAME_WIDTH / 2, btnY + btnH / 2 + 1);
  }

  function drawWeavingPathAndNodes() {
    if (state.mode === "title") return;

    // Target seam pattern guide & woven progress
    const currentPattern = SEAM_PATTERNS[state.pattern.index];
    const pts = currentPattern.points;

    // Dashed target seam line
    ctx.save();
    ctx.strokeStyle = "rgba(140, 90, 45, 0.28)";
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();

    // Woven seam thread for completed steps
    if (state.pattern.stepIndex > 0) {
      ctx.save();
      ctx.strokeStyle = THREAD_PALETTE[state.shuttle.colorIndex];
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i <= state.pattern.stepIndex && i < pts.length; i++) {
        const pt = pts[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Seam waypoints
    pts.forEach((pt, idx) => {
      const isDone = idx < state.pattern.stepIndex;
      const isNext = idx === state.pattern.stepIndex;

      if (isNext) {
        const ringR = 16 + Math.sin(state.elapsed * 6) * 3;
        ctx.strokeStyle = "#2a9d8f";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isDone
        ? THREAD_PALETTE[state.shuttle.colorIndex]
        : isNext
        ? "#2a9d8f"
        : "#e2d3be";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isDone || isNext ? "#ffffff" : "#6b4c32";
      ctx.font = "bold 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(idx + 1), pt.x, pt.y + 0.5);
    });

    // Collectible colorful thread nodes
    state.threadNodes.forEach((node) => {
      const color = THREAD_PALETTE[node.colorIndex];
      const glow = 3 + Math.sin(node.pulse) * 2;

      ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + glow, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius - 3, -0.6, 1.4);
      ctx.stroke();
    });

    // Collection sparkle particles
    state.particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function drawWindingHUD() {
    if (state.mode === "title") return;

    const level = state.currentLevel;
    const currentPattern = SEAM_PATTERNS[state.pattern.index];
    const totalSteps = currentPattern.points.length;

    // Top HUD container card
    const hudX = 20;
    const hudY = 10;
    const hudW = GAME_WIDTH - 40;
    const hudH = 82;

    ctx.fillStyle = "rgba(255, 250, 242, 0.94)";
    drawRoundedRect(hudX, hudY, hudW, hudH, 14);
    ctx.fill();
    ctx.strokeStyle = "#c89f74";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Row 1: Level, Score, Best Score pills
    const pillY = hudY + 8;
    const pillH = 28;
    const pillW = (hudW - 32) / 3;
    const pills = [
      {
        label: level === 1 ? "LVL 1: Training" : "LVL 2: Finale",
        icon: "★",
        bg: level === 1 ? "#f2a93b" : "#e65c4f",
        x: hudX + 8,
      },
      { label: `${state.score}`, icon: "✦", bg: "#2a9d8f", x: hudX + 16 + pillW },
      { label: `BEST ${state.bestScore}`, icon: "🏆", bg: "#4a6fa5", x: hudX + 24 + pillW * 2 },
    ];

    pills.forEach((p) => {
      ctx.fillStyle = p.bg;
      drawRoundedRect(p.x, pillY, pillW, pillH, 8);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${p.icon} ${p.label}`, p.x + pillW / 2, pillY + pillH / 2 + 0.5);
    });

    // Row 2: Spool Energy & Seam Progress bars
    const barY = hudY + 46;
    const barH = 14;
    const halfW = (hudW - 28) / 2;

    // Left: Spool %
    const spoolX = hudX + 8;
    ctx.fillStyle = "#e2d3be";
    drawRoundedRect(spoolX, barY, halfW, barH, 7);
    ctx.fill();

    const spoolFillW = (halfW * state.spoolEnergy) / 100;
    if (spoolFillW > 0) {
      ctx.fillStyle =
        state.spoolEnergy <= 15
          ? "#e65c4f"
          : state.spoolEnergy <= 35
          ? "#f2a93b"
          : "#2a9d8f";
      drawRoundedRect(spoolX, barY, spoolFillW, barH, 7);
      ctx.fill();
    }

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`🧵 Spool ${Math.ceil(state.spoolEnergy)}%`, spoolX + 2, barY + barH + 10);

    // Right: Seam Progress
    const seamX = hudX + 20 + halfW;
    ctx.fillStyle = "#e2d3be";
    drawRoundedRect(seamX, barY, halfW, barH, 7);
    ctx.fill();

    const seamFillW = (halfW * state.pattern.stepIndex) / totalSteps;
    if (seamFillW > 0) {
      ctx.fillStyle = THREAD_PALETTE[state.shuttle.colorIndex];
      drawRoundedRect(seamX, barY, seamFillW, barH, 7);
      ctx.fill();
    }

    ctx.fillStyle = "#4a2e1b";
    ctx.textAlign = "right";
    ctx.fillText(
      `🪡 ${currentPattern.name} (${state.pattern.stepIndex}/${totalSteps})`,
      seamX + halfW - 2,
      barY + barH + 10
    );

    if (level >= 2 && state.barrierCycle.phaseState === "warning") {
      const nextType = state.barrierCycle.order[state.barrierCycle.index];
      const warnColors = {
        red: "#e65c4f",
        amber: "#f2a93b",
        cyan: "#00b4d8",
      };
      const warnLabels = {
        red: "⚠ RED HAZARD INCOMING!",
        amber: "⚠ AMBER SNAG INCOMING!",
        cyan: "⚠ CYAN PIN INCOMING!",
      };
      ctx.fillStyle = warnColors[nextType];
      drawRoundedRect(GAME_WIDTH / 2 - 120, 102, 240, 26, 13);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(warnLabels[nextType], GAME_WIDTH / 2, 116);
    }

    if (level === 1 && state.mode === "playing") {
      let tip = "Follow numbered seam waypoints (1 → 2 → 3 → 4)";
      if (state.pattern.completedCount === 0 && state.pattern.stepIndex === 0) {
        tip = "Move bobbin with Arrow keys or Drag to waypoint 1";
      } else if (state.shuttle.windProgress < 20) {
        tip = "Collect glowing thread nodes to wind & refill spool";
      }

      ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
      drawRoundedRect(GAME_WIDTH / 2 - 175, GAME_HEIGHT - 36, 350, 24, 12);
      ctx.fill();
      ctx.fillStyle = "#fdf6e9";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tip, GAME_WIDTH / 2, GAME_HEIGHT - 24);
    }

    if (state.pattern.bannerTimer > 0) {
      ctx.fillStyle = "rgba(42, 157, 143, 0.92)";
      drawRoundedRect(GAME_WIDTH / 2 - 125, 108, 250, 32, 16);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `PATTERN COMPLETE! +${state.pattern.lastPoints}`,
        GAME_WIDTH / 2,
        125
      );
    }
  }

  function drawPausedOverlay() {
    ctx.fillStyle = "rgba(20, 14, 10, 0.45)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cardX = 84;
    const cardY = 225;
    const cardW = GAME_WIDTH - 168;
    const cardH = 200;

    ctx.fillStyle = "rgba(255, 251, 244, 0.96)";
    drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = "#c89f74";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PAUSED", GAME_WIDTH / 2, cardY + 46);

    ctx.fillStyle = "#7d5a3c";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText("Press P to Resume • R to Restart", GAME_WIDTH / 2, cardY + 78);

    const btnW = 190;
    const btnH = 40;
    const btnX = GAME_WIDTH / 2 - btnW / 2;

    // Resume button
    ctx.fillStyle = "#2a9d8f";
    drawRoundedRect(btnX, cardY + 98, btnW, btnH, 20);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText("RESUME", GAME_WIDTH / 2, cardY + 119);

    // Restart button
    ctx.fillStyle = "#e65c4f";
    drawRoundedRect(btnX, cardY + 146, btnW, btnH, 20);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText("RESTART", GAME_WIDTH / 2, cardY + 167);
  }

  function drawLevelCompleteOverlay() {
    ctx.fillStyle = "rgba(20, 14, 10, 0.45)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cardX = 74;
    const cardY = 220;
    const cardW = GAME_WIDTH - 148;
    const cardH = 196;

    ctx.fillStyle = "rgba(255, 251, 244, 0.96)";
    drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = "#2a9d8f";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LEVEL 1 COMPLETE!", GAME_WIDTH / 2, cardY + 46);

    ctx.fillStyle = "#7d5a3c";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText("Colony Training Mastered", GAME_WIDTH / 2, cardY + 78);

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText(
      `Seams: 3/3  •  Score: ${state.score}`,
      GAME_WIDTH / 2,
      cardY + 108
    );

    const btnW = 224;
    const btnH = 44;
    const btnX = GAME_WIDTH / 2 - btnW / 2;
    const btnY = cardY + 134;

    ctx.fillStyle = "#2a9d8f";
    drawRoundedRect(btnX, btnY, btnW, btnH, 22);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText("CONTINUE TO LEVEL 2", GAME_WIDTH / 2, btnY + btnH / 2 + 1);
  }

  function drawVictoryOverlay() {
    ctx.fillStyle = "rgba(20, 14, 10, 0.45)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cardX = 74;
    const cardY = 220;
    const cardW = GAME_WIDTH - 148;
    const cardH = 196;

    ctx.fillStyle = "rgba(255, 251, 244, 0.96)";
    drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = "#f2a93b";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TAPESTRY COMPLETE!", GAME_WIDTH / 2, cardY + 46);

    ctx.fillStyle = "#7d5a3c";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText("High-Pressure Finale Cleared", GAME_WIDTH / 2, cardY + 78);

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText(
      `Score: ${state.score}  •  Best: ${state.bestScore}`,
      GAME_WIDTH / 2,
      cardY + 108
    );

    const btnW = 200;
    const btnH = 44;
    const btnX = GAME_WIDTH / 2 - btnW / 2;
    const btnY = cardY + 134;

    ctx.fillStyle = "#f2a93b";
    drawRoundedRect(btnX, btnY, btnW, btnH, 22);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText("PLAY AGAIN", GAME_WIDTH / 2, btnY + btnH / 2 + 1);
  }

  function drawGameOverOverlay() {
    ctx.fillStyle = "rgba(20, 14, 10, 0.45)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cardX = 84;
    const cardY = 230;
    const cardW = GAME_WIDTH - 168;
    const cardH = 176;

    ctx.fillStyle = "rgba(255, 251, 244, 0.96)";
    drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = "#e65c4f";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("OUT OF SPOOL!", GAME_WIDTH / 2, cardY + 48);

    ctx.fillStyle = "#7d5a3c";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText(
      `Score: ${state.score}  •  Seams: ${state.pattern.completedCount}`,
      GAME_WIDTH / 2,
      cardY + 86
    );

    const btnW = 200;
    const btnH = 42;
    const btnX = GAME_WIDTH / 2 - btnW / 2;
    const btnY = cardY + 116;

    ctx.fillStyle = "#e65c4f";
    drawRoundedRect(btnX, btnY, btnW, btnH, 21);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText("TAP OR SPACE TO RETRY", GAME_WIDTH / 2, btnY + btnH / 2 + 1);
  }

  function drawTangledWarps() {
    if (state.mode === "title" || state.currentLevel < 2) return;

    state.tangledWarps.forEach((tw) => {
      ctx.save();
      ctx.strokeStyle = tw.tangleFlash > 0 ? "#e65c4f" : "#8c3b2b";
      ctx.lineWidth = tw.tangleFlash > 0 ? 5 : 3.5;
      ctx.beginPath();
      for (let x = 84; x <= GAME_WIDTH - 84; x += 12) {
        const wave = Math.sin(x * 0.08 + tw.phase) * 5;
        if (x === 84) ctx.moveTo(x, tw.y + wave);
        else ctx.lineTo(x, tw.y + wave);
      }
      ctx.stroke();

      // Tangle knots along the warp thread
      ctx.fillStyle = tw.tangleFlash > 0 ? "#e65c4f" : "#5c2419";
      for (let x = 130; x <= GAME_WIDTH - 130; x += 110) {
        const wave = Math.sin(x * 0.08 + tw.phase) * 5;
        ctx.beginPath();
        ctx.arc(x, tw.y + wave, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // Visual tangled feedback around the shuttle when slowed
    if (state.shuttle.slowTimer > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(140, 59, 43, 0.75)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(state.shuttle.x, state.shuttle.y, 44, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#8c3b2b";
      ctx.font = "bold 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("TANGLED!", state.shuttle.x, state.shuttle.y - 24);
      ctx.restore();
    }
  }

  function drawBarriers() {
    if (state.mode === "title" || state.currentLevel === 1) return;

    const isWarning = state.barrierCycle.phaseState === "warning";

    state.barriers.forEach((b) => {
      ctx.save();
      ctx.translate(b.x, b.y);

      if (isWarning) {
        const warnColor =
          b.type === "red"
            ? "#e65c4f"
            : b.type === "amber"
            ? "#f2a93b"
            : "#00b4d8";
        const pulse = 6 + Math.sin(state.elapsed * 12) * 4;
        ctx.strokeStyle = warnColor;
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = warnColor;
        ctx.font = "bold 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("⚠", 0, 1);
        ctx.restore();
        return;
      }

      if (b.type === "amber") {
        // Amber: Tangled yarn knot (slows shuttle)
        ctx.fillStyle = "rgba(242, 169, 59, 0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f2a93b";
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#7d4e24";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-3, -2, 6, 0, Math.PI * 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(3, 2, 6, Math.PI * 0.5, Math.PI * 2);
        ctx.stroke();
      } else if (b.type === "cyan") {
        // Cyan: Diamond tension pin (bounces shuttle)
        ctx.fillStyle = "rgba(0, 180, 216, 0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#00b4d8";
        ctx.beginPath();
        ctx.moveTo(0, -b.radius);
        ctx.lineTo(b.radius, 0);
        ctx.lineTo(0, b.radius);
        ctx.lineTo(-b.radius, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        // Red: Sharp hazard needle (drains spool energy)
        const pulse = 3 + Math.sin(b.phase * 2) * 2;
        ctx.fillStyle = "rgba(230, 92, 79, 0.28)";
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#e65c4f";
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8 + b.phase * 0.3;
          const r = i % 2 === 0 ? b.radius + 2 : b.radius - 5;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", 0, 1);
      }

      ctx.restore();
    });
  }

  /**
   * Render all graphics for the current frame.
   */
  function renderGraphics() {
    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = 4 * (state.shakeTimer / 0.22);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    drawLoftBackground();
    drawHangingSpools();
    drawWoodenLoom();
    drawWeavingPathAndNodes();
    drawTangledWarps();
    drawBarriers();
    drawWindingHUD();

    if (state.hitFlashTimer > 0) {
      ctx.strokeStyle = state.hitFlashColor;
      ctx.lineWidth = 8;
      ctx.globalAlpha = Math.min(1, state.hitFlashTimer * 2.5);
      ctx.strokeRect(4, 4, GAME_WIDTH - 8, GAME_HEIGHT - 8);
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Pause button in bottom-left corner during play/pause
    if (state.mode === "playing" || state.mode === "paused") {
      ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
      drawRoundedRect(12, GAME_HEIGHT - 42, 34, 34, 17);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.mode === "paused" ? "▶" : "⏸", 29, GAME_HEIGHT - 24);
    }

    // Mute / Unmute button in bottom-right corner
    ctx.fillStyle = "rgba(74, 46, 27, 0.85)";
    drawRoundedRect(GAME_WIDTH - 46, GAME_HEIGHT - 42, 34, 34, 17);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(audio.muted ? "🔇" : "🔊", GAME_WIDTH - 29, GAME_HEIGHT - 24);

    if (state.mode === "title") {
      drawTitleOverlay();
    } else if (state.mode === "paused") {
      drawPausedOverlay();
    } else if (state.mode === "levelcomplete") {
      drawLevelCompleteOverlay();
    } else if (state.mode === "victory") {
      drawVictoryOverlay();
    } else if (state.mode === "gameover") {
      drawGameOverOverlay();
    }
  }

  /**
   * Main animation loop driven by requestAnimationFrame.
   */
  function animate(timestamp) {
    const dt = state.lastTime ? Math.min((timestamp - state.lastTime) / 1000, 0.1) : 0;
    state.lastTime = timestamp;

    updateGameObjects(dt);
    renderGraphics();

    animationFrameId = requestAnimationFrame(animate);
  }

  function startAnimation() {
    if (animationFrameId === null) {
      state.lastTime = 0;
      animationFrameId = requestAnimationFrame(animate);
    }
  }

  function init() {
    initCanvas();
    for (let i = 0; i < 3; i++) {
      spawnThreadNode();
    }
    syncBarriersToPhase();
    handleInput();
    startAnimation();
  }

  init();
})();
