(() => {
  "use strict";

  const GAME_WIDTH = 480;
  const GAME_HEIGHT = 720;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const state = {
    lastTime: 0,
    pointer: {
      x: GAME_WIDTH / 2,
      y: GAME_HEIGHT / 2,
      isDown: false,
    },
    keys: new Set(),
  };

  /**
   * Convert a pointer event's client coordinates to logical 480x720 canvas coordinates.
   */
  function getCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = GAME_WIDTH / rect.width;
    const scaleY = GAME_HEIGHT / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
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

  function update(dt) {
    // Game state updates will go here.
    void dt;
  }

  function render() {
    // Clear logical 480x720 game area
    ctx.fillStyle = "#1e1926";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Subtle loom thread grid background
    ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 40; x < GAME_WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, GAME_HEIGHT);
      ctx.stroke();
    }
    for (let y = 40; y < GAME_HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(GAME_WIDTH, y);
      ctx.stroke();
    }

    // Title placeholder
    ctx.fillStyle = "#f4efe6";
    ctx.font = "bold 36px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("LOOM BOBBIN", GAME_WIDTH / 2, GAME_HEIGHT / 2 - 20);

    ctx.fillStyle = "#b8adc9";
    ctx.font = "16px system-ui, sans-serif";
    ctx.fillText("480 × 720 Canvas Ready", GAME_WIDTH / 2, GAME_HEIGHT / 2 + 22);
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
