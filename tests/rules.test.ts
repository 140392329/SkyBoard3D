import assert from "node:assert/strict";
import test from "node:test";
import {
  cellAt, chooseAiMove, COLORS, createGame, entryIndex, FINISH,
  HANGAR, LANE_LENGTH, LOOP_LENGTH, move, roll, RuleError
} from "@skyboard/rules";
import type { GameState, Player } from "@skyboard/rules";

const players: Player[] = COLORS.map(color => ({ id: color, name: color, color, kind: "ai" }));
const game = () => createGame("TEST", players, 0);

function placed(positions: Record<string, number>): GameState {
  const state = game();
  state.pieces = state.pieces.map(piece => {
    const relativeIndex = positions[piece.id] ?? HANGAR;
    return { ...piece, relativeIndex, finished: relativeIndex === FINISH };
  });
  return state;
}

test("2–4 seats, four aircraft per color and distinct bounded routes", () => {
  for (const count of [2, 3, 4]) {
    const state = createGame("TEST", players.slice(0, count).reverse(), count - 1);
    assert.equal(state.pieces.length, count * 4);
    assert.equal(state.activePlayerId, players[count - 1].id);
    assert.equal(new Set(state.pieces.map(piece => piece.id)).size, state.pieces.length);
  }
  for (const [seat, color] of COLORS.entries()) {
    assert.equal(entryIndex(color), seat * 13);
    const cells = Array.from({ length: FINISH + 1 }, (_, index) => cellAt(color, index));
    assert.equal(new Set(cells.slice(0, LOOP_LENGTH).map(cell => JSON.stringify(cell))).size, LOOP_LENGTH);
    assert.deepEqual(cells[0], { zone: "loop", index: seat * 13 });
    assert.deepEqual(cells[FINISH], { zone: "lane", color, index: LANE_LENGTH - 1 });
    assert.throws(() => cellAt(color, FINISH + 1), RuleError);
  }
  assert.throws(() => createGame("TEST", [players[0], players[0]], 0), RuleError);
});

test("takeoff requires a six and captures opponents on the entry", () => {
  const start = placed({ "yellow-1": 39 });
  assert.equal(roll(start, "red", 5).state.legalMoves.length, 0);
  const rolled = roll(start, "red", 6).state;
  assert.equal(rolled.legalMoves.length, 4);
  const taken = move(rolled, "red", "red-1");
  assert.equal(taken.state.pieces[0].relativeIndex, 0);
  assert.equal(taken.state.pieces[4].relativeIndex, HANGAR);
  assert.deepEqual(taken.event.kind === "move" && taken.event.move.captured, ["yellow-1"]);
  assert.equal(start.pieces[4].relativeIndex, 39);
});

test("six grants another roll and an ordinary blocked turn advances", () => {
  let state = roll(game(), "red", 6).state;
  state = move(state, "red", "red-1").state;
  assert.equal(state.activePlayerId, "red");
  state = roll(state, "red", 2).state;
  state = move(state, "red", "red-1").state;
  assert.equal(state.activePlayerId, "yellow");
  const skipped = roll(state, "yellow", 2);
  assert.equal(skipped.state.activePlayerId, "green");
  assert.equal(skipped.state.phase, "await_roll");
  assert.equal(skipped.event.kind === "roll" && skipped.event.skipped, true);
  const defensive = placed({ "red-1": FINISH, "red-2": FINISH, "red-3": FINISH, "red-4": FINISH });
  assert.equal(roll(defensive, "red", 6).state.activePlayerId, "red");
});

test("a color jump occurs once, with capture and stacking only on the actual landing", () => {
  const state = placed({ "red-1": 2, "red-2": 8, "yellow-1": 47, "yellow-2": 47, "yellow-3": 43 });
  const rolled = roll(state, "red", 2).state;
  const candidate = rolled.legalMoves.find(move => move.pieceId === "red-1")!;
  assert.deepEqual(candidate.path, [3, 4, 8]);
  assert.equal(candidate.jumped, true);
  assert.deepEqual(candidate.captured, ["yellow-1", "yellow-2"]);
  const after = move(rolled, "red", candidate.pieceId).state;
  assert.deepEqual(after.pieces.slice(0, 2).map(piece => piece.relativeIndex), [8, 8]);
  assert.equal(after.pieces.find(piece => piece.id === "yellow-3")?.relativeIndex, 43);
  const nearLane = roll(placed({ "red-1": 46 }), "red", 2).state.legalMoves[0];
  assert.equal(nearLane.to, 48);
  assert.equal(nearLane.jumped, false);
});

test("overshoot bounces and the private lane never captures", () => {
  const rolled = roll(placed({ "red-1": 56, "yellow-1": 54 }), "red", 4).state;
  assert.deepEqual(rolled.legalMoves[0].path, [57, 56, 55, 54]);
  assert.deepEqual(rolled.legalMoves[0].captured, []);
  const after = move(rolled, "red", "red-1").state;
  assert.equal(after.pieces[0].finished, false);
});

test("the fourth exact landing freezes the game, even on six", () => {
  const rolled = roll(placed({ "red-1": 51, "red-2": FINISH, "red-3": FINISH, "red-4": FINISH }), "red", 6);
  assert.equal(rolled.state.legalMoves.length, 1);
  const won = move(rolled.state, "red", "red-1").state;
  assert.equal(won.winnerId, "red");
  assert.equal(won.phase, "finished");
  assert.throws(() => roll(won, "red", 1), RuleError);
});

test("turn, phase, dice and aircraft validation reject invalid commands", () => {
  assert.throws(() => roll(game(), "yellow", 6), { code: "turn" });
  assert.throws(() => roll(game(), "red", 2.5), { code: "dice" });
  assert.throws(() => move(game(), "red", "red-1"), { code: "phase" });
  const rolled = roll(game(), "red", 6).state;
  assert.throws(() => roll(rolled, "red", 6), { code: "phase" });
  assert.throws(() => move(rolled, "red", "yellow-1"), { code: "move" });
});

test("fixed-seed AI completes a match for every supported table size", () => {
  for (const size of [2, 3, 4]) {
    let seed = 85193;
    let state = createGame("TEST", players.slice(0, size), 0);
    for (let step = 0; step < 1500 && state.phase !== "finished"; step += 1) {
      if (state.phase === "await_roll") {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        state = roll(state, state.activePlayerId, 1 + (seed % 6)).state;
      } else {
        state = move(state, state.activePlayerId, chooseAiMove(state.legalMoves).pieceId).state;
      }
      assert.ok(state.pieces.every(piece => piece.relativeIndex >= HANGAR && piece.relativeIndex <= FINISH));
    }
    assert.equal(state.phase, "finished");
    assert.ok(state.winnerId);
  }
});
