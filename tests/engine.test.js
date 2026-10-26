const assert = require("node:assert/strict");
const { createGame, TIMING } = require("../js/engine.js");

function zero() {
  return 0;
}

function cells(game, type, rot) {
  return game.cellsOf(type, rot);
}

function assertInBounds(game) {
  const piece = game.state.active;
  assert.equal(game.collides(piece), false);
  const blocks = cells(game, piece.type, piece.rot);
  for (const [cx, cy] of blocks) {
    const x = piece.x + cx;
    const y = piece.y + cy;
    assert.ok(x >= 0 && x < game.cols, "x out of bounds " + x);
    assert.ok(y < game.rows, "y out of bounds " + y);
  }
}

function finishClear(game) {
  if (game.state.clearingRows) game.tick(TIMING.CLEAR_MS);
}

function testStart() {
  const game = createGame(zero);
  assert.equal(game.state.status, "playing");
  assert.equal(game.state.score, 0);
  assert.equal(game.state.level, 1);
  assert.equal(game.state.lines, 0);
  assert.equal(game.state.active.type, "O");
  assert.equal(game.state.queue.length >= 3, true);
  const seen = new Set([game.state.active.type, ...game.state.queue.slice(0, 6)]);
  assert.equal(seen.size, 7);
  for (const row of game.state.board) {
    assert.equal(row.length, 10);
    assert.ok(row.every((cell) => cell === null));
  }
}

function testMovementAndWalls() {
  const game = createGame(zero);
  assert.equal(game.move(-1), true);
  const left = game.state.active.x;
  while (game.move(-1)) {}
  assert.equal(game.move(-1), false);
  assert.equal(game.state.active.x, game.state.active.x);
  const stuckLeft = game.state.active.x;
  game.move(-1);
  assert.equal(game.state.active.x, stuckLeft);
  while (game.move(1)) {}
  const stuckRight = game.state.active.x;
  assert.equal(game.move(1), false);
  assert.equal(game.state.active.x, stuckRight);
  assert.ok(stuckRight > left);
  assertInBounds(game);
}

function testSoftHardDropScoreAndGhost() {
  const game = createGame(zero);
  assert.equal(game.state.active.y, 0);
  assert.equal(game.ghostY(), 18);
  assert.equal(game.softDrop(), true);
  assert.equal(game.state.score, 1);
  assert.equal(game.state.active.y, 1);
  game.hardDrop();
  assert.equal(game.state.score, 1 + 17 * 2);
  assert.equal(game.state.board[18][4], "O");
  assert.equal(game.state.board[19][5], "O");
  assert.notEqual(game.state.active, null);
  assert.equal(game.state.active.type, "T");
}

function testRotationKicks() {
  const game = createGame(zero);
  game.state.active.type = "T";
  game.state.active.rot = 0;
  game.state.active.x = 3;
  game.state.active.y = 5;
  assert.equal(game.rotate(1), true);
  assert.equal(game.state.active.rot, 1);
  assert.equal(game.state.active.x, 3);
  assert.equal(game.rotate(-1), true);
  assert.equal(game.state.active.rot, 0);
  for (let i = 0; i < 4; i++) game.rotate(1);
  assert.equal(game.state.active.rot, 0);

  game.state.active.type = "I";
  game.state.active.rot = 0;
  game.state.active.x = 8;
  game.state.active.y = 0;
  assert.equal(game.collides(game.state.active), true);
  assert.equal(game.rotate(1), true);
  assert.equal(game.collides(game.state.active), false);
  assert.notEqual(game.state.active.x, 8);

  game.state.active.type = "T";
  game.state.active.rot = 0;
  game.state.active.x = 0;
  game.state.active.y = 8;
  for (let i = 0; i < 20; i++) {
    game.rotate(i % 2 === 0 ? 1 : -1);
    assertInBounds(game);
  }
}

function testLineClearGravityAndLevel() {
  const game = createGame(zero);
  game.state.active.type = "O";
  game.state.active.rot = 0;
  game.state.active.x = 4;
  game.state.active.y = 18;
  for (let y = 18; y <= 19; y++) {
    for (let x = 0; x < 10; x++) {
      if (x === 4 || x === 5) continue;
      game.state.board[y][x] = "T";
    }
  }
  game.state.board[17][0] = "J";
  game.hardDrop();
  assert.deepEqual(game.state.clearingRows, [18, 19]);
  assert.equal(game.state.lines, 2);
  assert.equal(game.state.score, 300);
  assert.equal(game.state.banner.text, "Double");
  assert.equal(game.state.level, 1);
  game.tick(TIMING.CLEAR_MS - 1);
  assert.deepEqual(game.state.clearingRows, [18, 19]);
  game.tick(1);
  assert.equal(game.state.clearingRows, null);
  assert.equal(game.state.board[19][0], "J");
  assert.equal(game.state.board[17][0], null);

  for (let n = 0; n < 4; n++) {
    finishClear(game);
    game.state.active.type = "O";
    game.state.active.rot = 0;
    game.state.active.x = 4;
    game.state.active.y = 18;
    for (let y = 18; y <= 19; y++) {
      for (let x = 0; x < 10; x++) {
        if (x === 4 || x === 5) continue;
        game.state.board[y][x] = "T";
      }
    }
    game.hardDrop();
  }
  assert.equal(game.state.lines, 10);
  assert.equal(game.state.level, 2);
  assert.equal(game.state.score, 1500);
}

function testSingleAndQuad() {
  const single = createGame(zero);
  single.state.active.type = "I";
  single.state.active.rot = 0;
  single.state.active.x = 3;
  single.state.active.y = 18;
  const covered = new Set(single.cellsOf("I", 0).map(([x]) => 3 + x));
  for (let x = 0; x < 10; x++) {
    if (!covered.has(x)) single.state.board[19][x] = "T";
  }
  single.hardDrop();
  assert.equal(single.state.lines, 1);
  assert.equal(single.state.score, 100);
  assert.equal(single.state.banner.text, "Single");

  const quad = createGame(zero);
  const vertical = quad.cellsOf("I", 1);
  const localX = vertical[0][0];
  const localYs = vertical.map((cell) => cell[1]);
  const maxLocalY = Math.max(...localYs);
  quad.state.active.type = "I";
  quad.state.active.rot = 1;
  quad.state.active.x = 3;
  quad.state.active.y = 19 - maxLocalY;
  const col = 3 + localX;
  for (let y = quad.state.active.y; y <= 19; y++) {
    for (let x = 0; x < 10; x++) {
      if (x === col) continue;
      quad.state.board[y][x] = "T";
    }
  }
  quad.hardDrop();
  assert.equal(quad.state.lines, 4);
  assert.equal(quad.state.score, 800);
  assert.equal(quad.state.banner.text, "Quad");
}

function testHoldPauseRestartAndLock() {
  const game = createGame(zero);
  const first = game.state.active.type;
  const second = game.state.queue[0];
  assert.equal(game.hold(), true);
  assert.equal(game.state.hold, first);
  assert.equal(game.state.active.type, second);
  assert.equal(game.state.canHold, false);
  assert.equal(game.hold(), false);
  game.hardDrop();
  finishClear(game);
  assert.equal(game.state.canHold, true);
  const current = game.state.active.type;
  assert.equal(game.hold(), true);
  assert.equal(game.state.hold, current);
  assert.equal(game.state.active.type, first);

  const y = game.state.active.y;
  assert.equal(game.togglePause(), true);
  game.tick(5000);
  assert.equal(game.state.active.y, y);
  assert.equal(game.state.paused, true);
  game.togglePause();

  game.state.score = 40;
  game.restart();
  assert.equal(game.state.score, 0);
  assert.equal(game.state.lines, 0);
  assert.equal(game.state.level, 1);
  assert.equal(game.state.hold, null);
  assert.equal(game.state.paused, false);
  assert.equal(game.state.status, "playing");

  let drops = 0;
  while (game.softDrop()) drops += 1;
  assert.ok(drops > 0);
  assert.equal(game.state.score, drops);
  assert.ok(game.state.active);
  game.tick(TIMING.LOCK_MS);
  assert.ok(game.state.board.some((row) => row.some(Boolean)));
}

function testSpeedAndGameOver() {
  const game = createGame(zero);
  const y = game.state.active.y;
  game.tick(799);
  assert.equal(game.state.active.y, y);
  game.tick(1);
  assert.equal(game.state.active.y, y + 1);

  for (let n = 0; n < 5; n++) {
    finishClear(game);
    game.state.active.type = "O";
    game.state.active.rot = 0;
    game.state.active.x = 4;
    game.state.active.y = 18;
    for (let row = 18; row <= 19; row++) {
      for (let x = 0; x < 10; x++) {
        if (x === 4 || x === 5) continue;
        game.state.board[row][x] = "L";
      }
    }
    game.hardDrop();
  }
  finishClear(game);
  assert.equal(game.state.level, 2);
  const before = game.state.active.y;
  game.tick(729);
  assert.equal(game.state.active.y, before);
  game.tick(1);
  assert.equal(game.state.active.y, before + 1);

  const upcoming = game.state.queue[0];
  const origin = upcoming === "I" ? { x: 3, y: -1 } : upcoming === "O" ? { x: 4, y: 0 } : { x: 3, y: 0 };
  for (const [cx, cy] of game.cellsOf(upcoming, 0)) {
    const x = origin.x + cx;
    const y = origin.y + cy;
    if (y >= 0) game.state.board[y][x] = "T";
  }
  game.state.active.y = 16;
  game.hardDrop();
  finishClear(game);
  assert.equal(game.state.status, "gameover");
  assert.equal(game.move(-1), false);
  assert.equal(game.hardDrop(), false);
}

function testFuzz() {
  let seed = 0x12345678;
  function rng() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const game = createGame(rng);
  for (let i = 0; i < 400; i++) {
    const roll = rng();
    if (roll < 0.25) game.move(rng() < 0.5 ? -1 : 1);
    else if (roll < 0.45) game.rotate(rng() < 0.5 ? -1 : 1);
    else if (roll < 0.6) game.softDrop();
    else if (roll < 0.85) game.hardDrop();
    else if (roll < 0.95) game.hold();
    else game.togglePause();
    if (game.state.paused) game.togglePause();
    game.tick(30 + rng() * 40);
    const state = game.state;
    assert.equal(state.board.length, 20);
    for (const row of state.board) {
      assert.equal(row.length, 10);
      for (const cell of row) assert.ok(cell === null || "IOTSZJL".includes(cell));
    }
    assert.equal(state.level, 1 + Math.floor(state.lines / 10));
    assert.ok(state.score >= 0);
    assert.ok(state.queue.length >= 3);
    if (state.status === "playing" && state.active && !state.clearingRows) {
      assert.equal(game.collides(state.active), false);
    }
    if (state.status === "gameover") game.restart();
  }
}

const tests = [
  testStart,
  testMovementAndWalls,
  testSoftHardDropScoreAndGhost,
  testRotationKicks,
  testLineClearGravityAndLevel,
  testSingleAndQuad,
  testHoldPauseRestartAndLock,
  testSpeedAndGameOver,
  testFuzz,
];

for (const test of tests) {
  try {
    test();
    console.log("ok  " + test.name);
  } catch (err) {
    console.error("FAIL " + test.name);
    console.error(err);
    process.exit(1);
  }
}
console.log("all tests passed");
