(function () {
  const COLORS = {
    I: "#46d4e6",
    O: "#f2c14e",
    T: "#b07cff",
    S: "#5dcf73",
    Z: "#f06678",
    J: "#5b92ff",
    L: "#f39a45",
  };

  const DAS = 130;
  const ARR = 28;
  const SOFT_MS = 45;

  const boardCanvas = document.getElementById("board");
  const holdCanvas = document.getElementById("hold");
  const nextCanvas = document.getElementById("next");
  const scoreEl = document.getElementById("score");
  const levelEl = document.getElementById("level");
  const linesEl = document.getElementById("lines");
  const bestEl = document.getElementById("best");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySub = document.getElementById("overlay-sub");
  const overlayBtn = document.getElementById("overlay-restart");
  const banner = document.getElementById("banner");
  const restartBtn = document.getElementById("restart");
  const muteBtn = document.getElementById("mute");

  const game = window.MinosEngine.createGame();
  const COLS = game.cols;
  const ROWS = game.rows;

  let boardCtx = null;
  let holdCtx = null;
  let nextCtx = null;
  let cell = 30;

  const held = { left: false, right: false, down: false };
  let horizontal = 0;
  let das = 0;
  let charged = false;
  let arr = 0;
  let softTimer = 0;

  let seenEpoch = game.state.epoch;
  let seenBanner = 0;
  let bannerTimer = 0;
  let best = readNumber("minos.best");
  let muted = localStorage.getItem("minos.muted") === "1";
  let audioCtx = null;
  let audioReady = false;

  function readNumber(key) {
    try {
      const value = Number(localStorage.getItem(key) || 0);
      return Number.isFinite(value) ? value : 0;
    } catch (err) {
      return 0;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      /* private mode and file pages can reject storage */
    }
  }

  function fmt(n) {
    return n.toLocaleString("en-US");
  }

  function controllable() {
    const state = game.state;
    return state.status === "playing" && !state.paused && !state.clearingRows && !!state.active;
  }

  function setHorizontal(dir) {
    if (horizontal === dir) return;
    horizontal = dir;
    das = 0;
    charged = false;
    arr = 0;
    if (dir !== 0 && controllable()) game.move(dir);
  }

  function clearKeys() {
    held.left = false;
    held.right = false;
    held.down = false;
    setHorizontal(0);
    softTimer = 0;
  }

  function fitCanvas(canvas, cssW, cssH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function layout() {
    const reserved = 160;
    const byHeight = Math.floor((window.innerHeight - reserved) / ROWS);
    cell = Math.max(16, Math.min(30, byHeight));
    boardCtx = fitCanvas(boardCanvas, COLS * cell, ROWS * cell);
    holdCtx = fitCanvas(holdCanvas, 112, 88);
    nextCtx = fitCanvas(nextCanvas, 112, 276);
  }

  function paintBlock(ctx, px, py, size, color, kind) {
    const inset = Math.max(1, Math.round(size * 0.08));
    const x = px + inset;
    const y = py + inset;
    const s = size - inset * 2;
    if (s <= 0) return;
    if (kind === "ghost") {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = Math.max(1, Math.round(size * 0.07));
      ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
      ctx.restore();
      return;
    }
    ctx.fillStyle = kind === "clear" ? "#f6f7ff" : color;
    ctx.fillRect(x, y, s, s);
    if (kind === "clear") return;
    const shine = Math.max(2, Math.round(s * 0.18));
    ctx.fillStyle = "rgba(255,255,255,0.34)";
    ctx.fillRect(x, y, s, shine);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(x, y + s - shine, s, shine);
  }

  function drawGrid(ctx, width, height) {
    ctx.strokeStyle = "rgba(255,255,255,0.045)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x++) {
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, height);
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.moveTo(0, y * cell + 0.5);
      ctx.lineTo(width, y * cell + 0.5);
    }
    ctx.stroke();
  }

  function drawBoard() {
    const ctx = boardCtx;
    const width = COLS * cell;
    const height = ROWS * cell;
    const state = game.state;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0c1018";
    ctx.fillRect(0, 0, width, height);
    drawGrid(ctx, width, height);

    const clearing = state.clearingRows || [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const type = state.board[y][x];
        if (!type) continue;
        const kind = clearing.indexOf(y) !== -1 ? "clear" : "fill";
        paintBlock(ctx, x * cell, y * cell, cell, COLORS[type], kind);
      }
    }

    const piece = state.active;
    if (!piece || state.clearingRows) return;

    const ghost = game.ghostY();
    const cells = game.cellsOf(piece.type, piece.rot);
    if (ghost != null && ghost !== piece.y) {
      for (let i = 0; i < cells.length; i++) {
        const gx = piece.x + cells[i][0];
        const gy = ghost + cells[i][1];
        if (gy < 0 || gx < 0 || gx >= COLS || gy >= ROWS) continue;
        if (state.board[gy][gx]) continue;
        paintBlock(ctx, gx * cell, gy * cell, cell, COLORS[piece.type], "ghost");
      }
    }
    for (let i = 0; i < cells.length; i++) {
      const px = piece.x + cells[i][0];
      const py = piece.y + cells[i][1];
      if (py < 0 || px < 0 || px >= COLS || py >= ROWS) continue;
      if (state.board[py][px]) continue;
      paintBlock(ctx, px * cell, py * cell, cell, COLORS[piece.type], "fill");
    }
  }

  function pieceBounds(cells) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < cells.length; i++) {
      minX = Math.min(minX, cells[i][0]);
      minY = Math.min(minY, cells[i][1]);
      maxX = Math.max(maxX, cells[i][0]);
      maxY = Math.max(maxY, cells[i][1]);
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function drawPieceInBox(ctx, type, boxX, boxY, boxW, boxH, size, alpha) {
    const cells = game.cellsOf(type, 0);
    const bounds = pieceBounds(cells);
    const w = (bounds.maxX - bounds.minX + 1) * size;
    const h = (bounds.maxY - bounds.minY + 1) * size;
    const originX = boxX + (boxW - w) / 2 - bounds.minX * size;
    const originY = boxY + (boxH - h) / 2 - bounds.minY * size;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < cells.length; i++) {
      paintBlock(
        ctx,
        originX + cells[i][0] * size,
        originY + cells[i][1] * size,
        size,
        COLORS[type],
        "fill"
      );
    }
    ctx.restore();
  }

  function drawHold() {
    const ctx = holdCtx;
    ctx.clearRect(0, 0, 112, 88);
    if (!game.state.hold) {
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(28.5, 18.5, 56, 52);
      ctx.setLineDash([]);
      return;
    }
    const alpha = game.state.canHold ? 1 : 0.38;
    drawPieceInBox(ctx, game.state.hold, 0, 0, 112, 88, 20, alpha);
  }

  function drawNext() {
    const ctx = nextCtx;
    ctx.clearRect(0, 0, 112, 276);
    const queue = game.state.queue;
    const slots = [
      { y: 0, h: 104, size: 24 },
      { y: 108, h: 80, size: 18 },
      { y: 192, h: 80, size: 18 },
    ];
    for (let i = 0; i < slots.length; i++) {
      const type = queue[i];
      if (!type) continue;
      const slot = slots[i];
      if (i > 0) {
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(16, slot.y - 4, 80, 1);
      }
      drawPieceInBox(ctx, type, 0, slot.y, 112, slot.h, slot.size, i === 0 ? 1 : 0.85);
    }
  }

  function syncHud() {
    const state = game.state;
    if (state.score > best) {
      best = state.score;
      writeStorage("minos.best", String(best));
    }
    scoreEl.textContent = fmt(state.score);
    levelEl.textContent = String(state.level);
    linesEl.textContent = String(state.lines);
    bestEl.textContent = fmt(best);

    if (state.epoch !== seenEpoch) {
      seenEpoch = state.epoch;
      window.clearTimeout(bannerTimer);
      banner.classList.remove("show");
      banner.textContent = "";
    }
    if (state.banner && state.banner.id !== seenBanner) {
      seenBanner = state.banner.id;
      banner.textContent = state.banner.text + "  +" + fmt(state.banner.points);
      banner.classList.remove("show");
      void banner.offsetWidth;
      banner.classList.add("show");
      window.clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(function () {
        banner.classList.remove("show");
        banner.textContent = "";
      }, 760);
    }

    const show = state.status === "gameover" || state.paused;
    overlay.classList.toggle("hidden", !show);
    if (state.status === "gameover") {
      overlayTitle.textContent = "Game over";
      overlaySub.textContent = "Score " + fmt(state.score) + "  ·  Best " + fmt(best);
      overlayBtn.classList.remove("hidden");
    } else if (state.paused) {
      overlayTitle.textContent = "Paused";
      overlaySub.textContent = "Press P to resume";
      overlayBtn.classList.add("hidden");
    }
  }

  function armAudio() {
    audioReady = true;
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function tone(freq, duration, type, volume, when) {
    if (muted || !audioReady) return;
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const start = audioCtx.currentTime + (when || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function drainSfx() {
    const queue = game.state.sfx;
    for (let i = 0; i < queue.length; i++) {
      const event = queue[i];
      if (event.name === "rotate") tone(540, 0.045, "square", 0.025);
      else if (event.name === "hold") tone(320, 0.06, "triangle", 0.04);
      else if (event.name === "lock") tone(150, 0.04, "square", 0.03);
      else if (event.name === "clear") {
        const count = event.count || 1;
        for (let n = 0; n < count; n++) {
          tone(420 + n * 120, 0.11, "square", 0.035, n * 0.06);
        }
      } else if (event.name === "gameover") {
        tone(320, 0.14, "sawtooth", 0.03, 0);
        tone(220, 0.18, "sawtooth", 0.03, 0.1);
        tone(130, 0.28, "sawtooth", 0.03, 0.2);
      }
    }
    queue.length = 0;
  }

  function syncMute() {
    muteBtn.textContent = muted ? "Sound off" : "Sound on";
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
  }

  function toggleMute() {
    muted = !muted;
    writeStorage("minos.muted", muted ? "1" : "0");
    syncMute();
  }

  function updateInput(dt) {
    if (horizontal !== 0 && controllable()) {
      das += dt;
      if (!charged && das >= DAS) {
        charged = true;
        arr = 0;
      }
      if (charged) {
        arr += dt;
        while (arr >= ARR) {
          arr -= ARR;
          if (!game.move(horizontal)) break;
        }
      }
    }
    if (held.down && controllable()) {
      softTimer += dt;
      while (softTimer >= SOFT_MS) {
        softTimer -= SOFT_MS;
        if (!game.softDrop()) break;
      }
    } else {
      softTimer = 0;
    }
  }

  function onKeyDown(event) {
    const target = event.target;
    if (target && target.closest && target.closest("button")) {
      if (event.code === "Space" || event.code === "Enter") return;
    }

    const code = event.code;
    const used = {
      ArrowLeft: true,
      ArrowRight: true,
      ArrowDown: true,
      ArrowUp: true,
      Space: true,
      KeyX: true,
      KeyZ: true,
      KeyC: true,
      KeyP: true,
      KeyR: true,
      KeyM: true,
      Escape: true,
      ShiftLeft: true,
      ShiftRight: true,
    };
    if (!used[code]) return;
    event.preventDefault();
    armAudio();

    if (code === "ArrowLeft") {
      if (event.repeat) return;
      held.left = true;
      setHorizontal(-1);
      return;
    }
    if (code === "ArrowRight") {
      if (event.repeat) return;
      held.right = true;
      setHorizontal(1);
      return;
    }
    if (code === "ArrowDown") {
      if (event.repeat) return;
      held.down = true;
      if (controllable()) game.softDrop();
      return;
    }
    if (event.repeat) return;
    if (code === "ArrowUp" || code === "KeyX") game.rotate(1);
    else if (code === "KeyZ") game.rotate(-1);
    else if (code === "Space") game.hardDrop();
    else if (code === "KeyC" || code === "ShiftLeft" || code === "ShiftRight") game.hold();
    else if (code === "KeyP" || code === "Escape") game.togglePause();
    else if (code === "KeyR") game.restart();
    else if (code === "KeyM") toggleMute();
  }

  function onKeyUp(event) {
    if (event.code === "ArrowLeft") {
      held.left = false;
      setHorizontal(held.right ? 1 : 0);
    } else if (event.code === "ArrowRight") {
      held.right = false;
      setHorizontal(held.left ? -1 : 0);
    } else if (event.code === "ArrowDown") {
      held.down = false;
    }
  }

  restartBtn.addEventListener("click", function () {
    armAudio();
    game.restart();
  });
  overlayBtn.addEventListener("click", function () {
    armAudio();
    game.restart();
  });
  muteBtn.addEventListener("click", function () {
    armAudio();
    toggleMute();
  });

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearKeys);
  window.addEventListener("resize", layout);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && game.state.status === "playing" && !game.state.paused) {
      clearKeys();
      game.togglePause();
    }
  });

  syncMute();
  layout();
  syncHud();
  drawBoard();
  drawHold();
  drawNext();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(50, now - last);
    last = now;
    updateInput(dt);
    game.tick(dt);
    drainSfx();
    syncHud();
    drawBoard();
    drawHold();
    drawNext();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
