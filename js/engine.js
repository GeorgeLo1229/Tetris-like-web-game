/* Minos rules engine. No DOM. The view in game.js renders `state`. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.MinosEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const COLS = 10;
  const ROWS = 20;
  const TYPES = ["I", "O", "T", "S", "Z", "J", "L"];

  const LOCK_MS = 500;
  const CLEAR_MS = 180;
  const MAX_LOCK_RESETS = 15;
  const CLEAR_SCORE = [0, 100, 300, 500, 800];
  const CLEAR_NAME = [null, "Single", "Double", "Triple", "Quad"];

  // Spawn orientation. Further rotations are produced from this.
  const BASE = {
    I: { size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
    O: { size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    T: { size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
    S: { size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    Z: { size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    J: { size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    L: { size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  };

  // Guideline wall kicks, +y upward. Screen space flips y when applied.
  // https://tetris.wiki/Super_Rotation_System
  const JLSTZ_CW = [
    [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  ];
  const I_CW = [
    [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  ];

  const SHAPES = {};
  TYPES.forEach(function (type) {
    const size = BASE[type].size;
    const states = [BASE[type].cells.map(function (cell) { return cell.slice(); })];
    for (let i = 0; i < 3; i++) {
      states.push(states[i].map(function (cell) {
        return [size - 1 - cell[1], cell[0]];
      }));
    }
    SHAPES[type] = states;
  });

  function createGame(random) {
    const rng = random || Math.random;
    let gravityMs = 0;
    let lockTimer = null;
    let lockResets = 0;
    let clearTimer = 0;
    let bannerSeq = 0;

    const state = {
      board: emptyBoard(),
      active: null,
      queue: [],
      hold: null,
      canHold: true,
      score: 0,
      lines: 0,
      level: 1,
      status: "playing",
      paused: false,
      clearingRows: null,
      banner: null,
      sfx: [],
      epoch: 0,
    };

    function emptyBoard() {
      const board = [];
      for (let y = 0; y < ROWS; y++) {
        const row = [];
        for (let x = 0; x < COLS; x++) row.push(null);
        board.push(row);
      }
      return board;
    }

    function wipeBoard() {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) state.board[y][x] = null;
      }
    }

    function emit(name, extra) {
      const event = extra ? Object.assign({ name: name }, extra) : { name: name };
      state.sfx.push(event);
      if (state.sfx.length > 16) state.sfx.shift();
    }

    function shuffle(list) {
      const bag = list.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const swap = bag[i];
        bag[i] = bag[j];
        bag[j] = swap;
      }
      return bag;
    }

    function pull() {
      if (state.queue.length < 4) {
        const next = shuffle(TYPES);
        for (let i = 0; i < next.length; i++) state.queue.push(next[i]);
      }
      return state.queue.shift();
    }

    function spawnOrigin(type) {
      if (type === "I") return { x: 3, y: -1 };
      if (type === "O") return { x: 4, y: 0 };
      return { x: 3, y: 0 };
    }

    function cellsOf(type, rot) {
      const states = SHAPES[type];
      const index = ((rot % 4) + 4) % 4;
      return states[index];
    }

    function collides(piece) {
      const cells = cellsOf(piece.type, piece.rot);
      for (let i = 0; i < cells.length; i++) {
        const x = piece.x + cells[i][0];
        const y = piece.y + cells[i][1];
        if (x < 0 || x >= COLS || y >= ROWS) return true;
        if (y >= 0 && state.board[y][x]) return true;
      }
      return false;
    }

    function onGround() {
      const piece = state.active;
      return collides({ type: piece.type, rot: piece.rot, x: piece.x, y: piece.y + 1 });
    }

    function canControl() {
      return state.status === "playing" && !state.paused && !state.clearingRows && !!state.active;
    }

    function dropInterval(level) {
      return Math.max(90, 800 - (level - 1) * 70);
    }

    function noteShift() {
      if (onGround()) {
        if (lockResets < MAX_LOCK_RESETS) {
          lockResets += 1;
          lockTimer = 0;
        }
      } else {
        lockTimer = null;
        lockResets = 0;
      }
    }

    function stepDown(award) {
      const piece = state.active;
      piece.y += 1;
      if (collides(piece)) {
        piece.y -= 1;
        if (lockTimer == null) lockTimer = 0;
        return false;
      }
      if (award) state.score += 1;
      if (onGround()) {
        lockTimer = 0;
        lockResets = 0;
      } else {
        lockTimer = null;
        lockResets = 0;
      }
      return true;
    }

    function spawn(forcedType) {
      const type = forcedType || pull();
      const origin = spawnOrigin(type);
      const piece = { type: type, rot: 0, x: origin.x, y: origin.y };
      state.active = piece;
      lockTimer = null;
      lockResets = 0;
      gravityMs = 0;
      state.canHold = true;
      if (collides(piece)) {
        state.status = "gameover";
        state.paused = false;
        emit("gameover");
      }
    }

    function finishClear() {
      const doomed = {};
      const rows = state.clearingRows || [];
      for (let i = 0; i < rows.length; i++) doomed[rows[i]] = true;
      const kept = [];
      for (let y = 0; y < ROWS; y++) {
        if (!doomed[y]) kept.push(state.board[y].slice());
      }
      while (kept.length < ROWS) {
        const blank = [];
        for (let x = 0; x < COLS; x++) blank.push(null);
        kept.unshift(blank);
      }
      for (let y = 0; y < ROWS; y++) state.board[y] = kept[y];
      state.clearingRows = null;
      clearTimer = 0;
      spawn();
    }

    function lockPiece() {
      const piece = state.active;
      if (!piece) return;
      const cells = cellsOf(piece.type, piece.rot);
      for (let i = 0; i < cells.length; i++) {
        const x = piece.x + cells[i][0];
        const y = piece.y + cells[i][1];
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS) state.board[y][x] = piece.type;
      }
      state.active = null;
      lockTimer = null;
      lockResets = 0;

      const full = [];
      for (let y = 0; y < ROWS; y++) {
        let filled = true;
        for (let x = 0; x < COLS; x++) {
          if (!state.board[y][x]) {
            filled = false;
            break;
          }
        }
        if (filled) full.push(y);
      }

      if (full.length) {
        const points = CLEAR_SCORE[full.length] * state.level;
        state.score += points;
        state.lines += full.length;
        state.level = 1 + Math.floor(state.lines / 10);
        state.clearingRows = full;
        clearTimer = 0;
        bannerSeq += 1;
        state.banner = {
          id: bannerSeq,
          text: CLEAR_NAME[full.length],
          points: points,
        };
        emit("clear", { count: full.length });
      } else {
        emit("lock");
        spawn();
      }
    }

    function kickTests(type, from, to) {
      const table = type === "I" ? I_CW : JLSTZ_CW;
      const clockwise = (to - from + 4) % 4 === 1;
      const source = clockwise ? table[from] : table[to].map(function (kick) {
        return [-kick[0], -kick[1]];
      });
      return source.map(function (kick) {
        return [kick[0], -kick[1]];
      });
    }

    function move(dx) {
      if (!canControl()) return false;
      state.active.x += dx;
      if (collides(state.active)) {
        state.active.x -= dx;
        return false;
      }
      noteShift();
      return true;
    }

    function rotate(dir) {
      if (!canControl()) return false;
      const from = state.active.rot;
      const to = (from + (dir < 0 ? 3 : 1)) % 4;
      if (state.active.type === "O") {
        state.active.rot = to;
        return true;
      }
      const tests = kickTests(state.active.type, from, to);
      for (let i = 0; i < tests.length; i++) {
        const next = {
          type: state.active.type,
          rot: to,
          x: state.active.x + tests[i][0],
          y: state.active.y + tests[i][1],
        };
        if (!collides(next)) {
          state.active.rot = to;
          state.active.x = next.x;
          state.active.y = next.y;
          noteShift();
          emit("rotate");
          return true;
        }
      }
      return false;
    }

    function softDrop() {
      if (!canControl()) return false;
      const moved = stepDown(true);
      gravityMs = 0;
      return moved;
    }

    function hardDrop() {
      if (!canControl()) return false;
      let distance = 0;
      while (true) {
        state.active.y += 1;
        if (collides(state.active)) {
          state.active.y -= 1;
          break;
        }
        distance += 1;
      }
      state.score += distance * 2;
      lockPiece();
      return true;
    }

    function hold() {
      if (!canControl() || !state.canHold) return false;
      const current = state.active.type;
      const stored = state.hold;
      state.hold = current;
      state.active = null;
      lockTimer = null;
      lockResets = 0;
      if (stored == null) spawn();
      else spawn(stored);
      state.canHold = false;
      if (state.status === "playing") emit("hold");
      return true;
    }

    function togglePause() {
      if (state.status !== "playing") return false;
      state.paused = !state.paused;
      return true;
    }

    function restart() {
      wipeBoard();
      state.queue = [];
      state.hold = null;
      state.canHold = true;
      state.score = 0;
      state.lines = 0;
      state.level = 1;
      state.status = "playing";
      state.paused = false;
      state.clearingRows = null;
      state.banner = null;
      state.sfx = [];
      state.epoch += 1;
      gravityMs = 0;
      lockTimer = null;
      lockResets = 0;
      clearTimer = 0;
      spawn();
    }

    function advance(step) {
      const interval = dropInterval(state.level);
      gravityMs += step;
      let justLanded = false;
      let guard = 0;
      while (
        gravityMs >= interval &&
        state.active &&
        !state.clearingRows &&
        state.status === "playing" &&
        guard < 4
      ) {
        guard += 1;
        gravityMs -= interval;
        const moved = stepDown(false);
        if (!moved) {
          gravityMs = 0;
          break;
        }
        if (state.active && onGround()) justLanded = true;
      }

      if (state.active && lockTimer != null && !state.clearingRows && state.status === "playing") {
        if (justLanded) lockTimer = 0;
        else {
          lockTimer += step;
          if (lockTimer >= LOCK_MS) lockPiece();
        }
      }
    }

    function tick(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      if (state.status !== "playing" || state.paused) return;
      let remaining = Math.min(dt, 1000);

      if (state.clearingRows) {
        clearTimer += remaining;
        if (clearTimer >= CLEAR_MS) finishClear();
        return;
      }

      while (
        remaining > 0 &&
        state.status === "playing" &&
        !state.paused &&
        !state.clearingRows &&
        state.active
      ) {
        const step = Math.min(remaining, 50);
        remaining -= step;
        advance(step);
      }
    }

    function ghostY() {
      if (!state.active || state.clearingRows || state.status !== "playing") return null;
      let y = state.active.y;
      const probe = { type: state.active.type, rot: state.active.rot, x: state.active.x, y: y };
      while (true) {
        probe.y = y + 1;
        if (collides(probe)) return y;
        y += 1;
      }
    }

    restart();

    return {
      cols: COLS,
      rows: ROWS,
      state: state,
      cellsOf: cellsOf,
      collides: collides,
      tick: tick,
      move: move,
      rotate: rotate,
      softDrop: softDrop,
      hardDrop: hardDrop,
      hold: hold,
      togglePause: togglePause,
      restart: restart,
      ghostY: ghostY,
    };
  }

  return {
    createGame: createGame,
    TIMING: {
      LOCK_MS: LOCK_MS,
      CLEAR_MS: CLEAR_MS,
    },
  };
});
