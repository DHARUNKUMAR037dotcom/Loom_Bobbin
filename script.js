(() => {
  "use strict";

  const GAME_WIDTH = 480;
  const GAME_HEIGHT = 720;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const THREAD_PALETTE = [
    "#e65c4f", // Crimson
    "#f2a93b", // Saffron
    "#2a9d8f", // Teal
    "#4a6fa5", // Indigo
    "#e76f51", // Coral
    "#8ab17d", // Sage
  ];

  const state = {
    lastTime: 0,
    elapsed: 0,
    pointer: {
      x: GAME_WIDTH / 2,
      y: GAME_HEIGHT / 2,
      isDown: false,
    },
    keys: new Set(),
  };

  function getCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (GAME_WIDTH / rect.width),
      y: (event.clientY - rect.top) * (GAME_HEIGHT / rect.height),
    };
  }

  function setupInput() {
    canvas.addEventListener("pointerdown", (e) => {
      const pos = getCanvasCoords(e);
      state.pointer.x = pos.x;
      state.pointer.y = pos.y;
      state.pointer.isDown = true;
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
      state.keys.add(e.code);
    });

    window.addEventListener("keyup", (e) => {
      state.keys.delete(e.code);
    });
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawLoftBackground() {
    // Warm sunlit weaving loft wall
    const wallGrad = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
    wallGrad.addColorStop(0, "#fdf6e9");
    wallGrad.addColorStop(0.55, "#f6ebd8");
    wallGrad.addColorStop(1, "#e8d5b7");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Subtle loft window light beam from top-left
    const lightGrad = ctx.createRadialGradient(90, 80, 20, 140, 180, 360);
    lightGrad.addColorStop(0, "rgba(255, 250, 230, 0.75)");
    lightGrad.addColorStop(1, "rgba(255, 250, 230, 0)");
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Loft ceiling timber beams
    ctx.fillStyle = "#c89f74";
    ctx.fillRect(0, 0, GAME_WIDTH, 22);
    ctx.fillStyle = "#b08458";
    ctx.fillRect(0, 18, GAME_WIDTH, 6);

    // Subtle wooden floor at bottom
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

      // Hanging cord
      ctx.strokeStyle = "#8c6d4f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x, spoolY - 12);
      ctx.stroke();

      // Spool wooden caps
      ctx.fillStyle = "#8b5a2b";
      drawRoundedRect(x - 14, spoolY - 14, 28, 6, 2);
      ctx.fill();
      drawRoundedRect(x - 14, spoolY + 14, 28, 6, 2);
      ctx.fill();

      // Colorful yarn body
      ctx.fillStyle = color;
      drawRoundedRect(x - 11, spoolY - 8, 22, 22, 3);
      ctx.fill();

      // Yarn wrap highlights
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

    // Loom shadow
    ctx.fillStyle = "rgba(74, 48, 26, 0.16)";
    drawRoundedRect(frameX + 6, frameY + 8, frameW, frameH, 10);
    ctx.fill();

    // Vertical warp threads inside loom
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

    // Woven colorful tapestry band at the bottom of the loom
    const bandY = frameY + frameH - 120;
    const bandH = 82;
    const rowH = 12;
    for (let r = 0; r < 6; r++) {
      const y = bandY + r * rowH;
      const color = THREAD_PALETTE[r % THREAD_PALETTE.length];
      ctx.fillStyle = color;
      drawRoundedRect(innerLeft - 4, y, innerRight - innerLeft + 8, rowH - 2, 4);
      ctx.fill();

      // Over-under weave notches
      ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
      for (let c = 0; c < warpCount; c += 2) {
        const wx = innerLeft + c * warpStep + (r % 2 === 0 ? 0 : warpStep);
        if (wx < innerRight) {
          ctx.fillRect(wx - 3, y + 1, 6, rowH - 4);
        }
      }
    }

    // Wooden reed / beater bar
    const reedY = bandY - 22;
    ctx.fillStyle = "#b57c4a";
    drawRoundedRect(frameX + 10, reedY, frameW - 20, 14, 4);
    ctx.fill();
    ctx.strokeStyle = "#7d4e24";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Wooden shuttle resting on the reed
    const shuttleX = GAME_WIDTH / 2 + Math.sin(state.elapsed * 1.4) * 48;
    const shuttleY = reedY - 12;
    ctx.save();
    ctx.translate(shuttleX, shuttleY);
    ctx.fillStyle = "#8c5228";
    ctx.beginPath();
    ctx.moveTo(-36, 0);
    ctx.quadraticCurveTo(0, -13, 36, 0);
    ctx.quadraticCurveTo(0, 13, -36, 0);
    ctx.fill();
    // Bobbin thread inside shuttle
    ctx.fillStyle = "#e65c4f";
    drawRoundedRect(-14, -4, 28, 8, 3);
    ctx.fill();
    ctx.restore();

    // Left & right wooden posts
    const woodGrad = ctx.createLinearGradient(frameX, 0, frameX + postW, 0);
    woodGrad.addColorStop(0, "#9c6234");
    woodGrad.addColorStop(0.5, "#b87a46");
    woodGrad.addColorStop(1, "#7d4a22");

    ctx.fillStyle = woodGrad;
    drawRoundedRect(frameX, frameY, postW, frameH, 6);
    ctx.fill();
    drawRoundedRect(frameX + frameW - postW, frameY, postW, frameH, 6);
    ctx.fill();

    // Top & bottom wooden crossbeams
    ctx.fillStyle = "#a86c3b";
    drawRoundedRect(frameX - 10, frameY + 6, frameW + 20, 26, 6);
    ctx.fill();
    drawRoundedRect(frameX - 10, frameY + frameH - 32, frameW + 20, 26, 6);
    ctx.fill();

    // Corner wooden pegs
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

  function drawBeginnerUI() {
    // Cozy title banner card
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

    // Title
    ctx.fillStyle = "#4a2e1b";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LOOM BOBBIN", GAME_WIDTH / 2, cardY + 52);

    // Subtitle
    ctx.fillStyle = "#7d5a3c";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText("Weave colorful tapestries", GAME_WIDTH / 2, cardY + 88);

    // Beginner-friendly Start button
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

  function update(dt) {
    state.elapsed += dt;
  }

  function render() {
    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    drawLoftBackground();
    drawHangingSpools();
    drawWoodenLoom();
    drawBeginnerUI();
  }

  function gameLoop(timestamp) {
    const dt = state.lastTime ? Math.min((timestamp - state.lastTime) / 1000, 0.1) : 0;
    state.lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  function init() {
    canvas.width = GAME_WIDTH;
    canvas.height = GAME_HEIGHT;
    setupInput();
    requestAnimationFrame(gameLoop);
  }

  init();
})();
