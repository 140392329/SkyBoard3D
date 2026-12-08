export const COLORS = ["red", "yellow", "green", "blue"] as const;
export type Color = (typeof COLORS)[number];

export const LOOP_LENGTH = 52;
export const LANE_LENGTH = 6;
export const HANGAR = -1;
export const FINISH = LOOP_LENGTH + LANE_LENGTH - 1;
export const RULESET_VERSION = "classic-1";

export interface Player {
  id: string;
  name: string;
  color: Color;
  kind: "human" | "ai";
}

export interface Piece {
  id: string;
  color: Color;
  slot: number;
  relativeIndex: number;
  finished: boolean;
}

export interface Move {
  pieceId: string;
  from: number;
  to: number;
  path: number[];
  captured: string[];
  jumped: boolean;
}

export interface GameState {
  roomId: string;
  revision: number;
  phase: "await_roll" | "await_move" | "finished";
  activePlayerId: string;
  players: Player[];
  pieces: Piece[];
  dice: number | null;
  legalMoves: Move[];
  winnerId: string | null;
  rulesetVersion: typeof RULESET_VERSION;
}

export type GameEvent =
  | { kind: "roll"; revision: number; playerId: string; dice: number; skipped: boolean }
  | { kind: "move"; revision: number; playerId: string; move: Move };

export interface Transition {
  state: GameState;
  event: GameEvent;
}

export class RuleError extends Error {
  constructor(public readonly code: "setup" | "turn" | "phase" | "dice" | "move" | "position", message: string) {
    super(message);
  }
}

export function entryIndex(color: Color): number {
  return COLORS.indexOf(color) * (LOOP_LENGTH / COLORS.length);
}

export function loopColor(index: number): Color {
  return COLORS[index % COLORS.length];
}

export function cellAt(color: Color, relativeIndex: number) {
  if (!Number.isInteger(relativeIndex) || relativeIndex < HANGAR || relativeIndex > FINISH) {
    throw new RuleError("position", "航路格超出范围");
  }
  if (relativeIndex === HANGAR) return { zone: "hangar" } as const;
  if (relativeIndex < LOOP_LENGTH) {
    return { zone: "loop", index: (entryIndex(color) + relativeIndex) % LOOP_LENGTH } as const;
  }
  return { zone: "lane", color, index: relativeIndex - LOOP_LENGTH } as const;
}

export function createGame(roomId: string, players: readonly Player[], firstSeat: number): GameState {
  if (
    players.length < 2 || players.length > COLORS.length ||
    new Set(players.map(({ id }) => id)).size !== players.length ||
    new Set(players.map(({ color }) => color)).size !== players.length ||
    players.some(({ color }) => !COLORS.includes(color)) ||
    !Number.isInteger(firstSeat) || firstSeat < 0 || firstSeat >= players.length
  ) {
    throw new RuleError("setup", "请选择 2 至 4 支不同颜色的机队");
  }
  const seats = players.map(player => ({ ...player })).sort((a, b) => entryIndex(a.color) - entryIndex(b.color));
  return {
    roomId,
    revision: 0,
    phase: "await_roll",
    activePlayerId: seats[firstSeat].id,
    players: seats,
    pieces: seats.flatMap(({ color }) =>
      Array.from({ length: 4 }, (_, slot) => ({
        id: color + "-" + (slot + 1),
        color,
        slot,
        relativeIndex: HANGAR,
        finished: false
      }))
    ),
    dice: null,
    legalMoves: [],
    winnerId: null,
    rulesetVersion: RULESET_VERSION
  };
}

function captureAt(pieces: readonly Piece[], color: Color, relativeIndex: number): string[] {
  const landing = cellAt(color, relativeIndex);
  if (landing.zone !== "loop") return [];
  return pieces.filter(piece => {
    if (piece.color === color) return false;
    const cell = cellAt(piece.color, piece.relativeIndex);
    return cell.zone === "loop" && cell.index === landing.index;
  }).map(piece => piece.id);
}

function buildMove(pieces: readonly Piece[], piece: Piece, dice: number): Move {
  const { id, color, relativeIndex: from } = piece;
  if (from === HANGAR) {
    return { pieceId: id, from, to: 0, path: [0], captured: captureAt(pieces, color, 0), jumped: false };
  }
  const path = Array.from({ length: dice }, (_, step) => {
    const index = from + step + 1;
    return index <= FINISH ? index : 2 * FINISH - index;
  });
  let to = path[path.length - 1];
  const landing = cellAt(color, to);
  const jumped = landing.zone === "loop" && to + 4 < LOOP_LENGTH && loopColor(landing.index) === color;
  if (jumped) {
    to += 4;
    path.push(to);
  }
  return { pieceId: id, from, to, path, captured: captureAt(pieces, color, to), jumped };
}

function nextPlayer(state: GameState): string {
  const seat = state.players.findIndex(player => player.id === state.activePlayerId);
  return state.players[(seat + 1) % state.players.length].id;
}

function requireTurn(state: GameState, playerId: string, phase: GameState["phase"]) {
  if (state.activePlayerId !== playerId) throw new RuleError("turn", "还没轮到这支机队");
  if (state.phase !== phase) throw new RuleError("phase", "当前阶段无法执行此操作");
}

export function roll(state: GameState, playerId: string, dice: number): Transition {
  requireTurn(state, playerId, "await_roll");
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) {
    throw new RuleError("dice", "骰子点数须为 1 至 6");
  }
  const { color } = state.players.find(player => player.id === playerId)!;
  const legalMoves = state.pieces
    .filter(piece => piece.color === color && !piece.finished && (piece.relativeIndex !== HANGAR || dice === 6))
    .map(piece => buildMove(state.pieces, piece, dice));
  const skipped = legalMoves.length === 0;
  const revision = state.revision + 1;
  return {
    state: {
      ...state,
      revision,
      dice,
      legalMoves,
      activePlayerId: skipped && dice !== 6 ? nextPlayer(state) : playerId,
      phase: skipped ? "await_roll" : "await_move"
    },
    event: { kind: "roll", revision, playerId, dice, skipped }
  };
}

export function move(state: GameState, playerId: string, pieceId: string): Transition {
  requireTurn(state, playerId, "await_move");
  const selected = state.legalMoves.find(candidate => candidate.pieceId === pieceId);
  if (!selected) throw new RuleError("move", "这架飞机当前无法移动");
  const pieces = state.pieces.map(piece => {
    if (piece.id === pieceId) {
      return { ...piece, relativeIndex: selected.to, finished: selected.to === FINISH };
    }
    if (selected.captured.includes(piece.id)) return { ...piece, relativeIndex: HANGAR };
    return piece;
  });
  const { color } = state.players.find(player => player.id === playerId)!;
  const won = pieces.every(piece => piece.color !== color || piece.finished);
  const revision = state.revision + 1;
  return {
    state: {
      ...state,
      revision,
      pieces,
      legalMoves: [],
      activePlayerId: won || state.dice === 6 ? playerId : nextPlayer(state),
      phase: won ? "finished" : "await_roll",
      winnerId: won ? playerId : null
    },
    event: { kind: "move", revision, playerId, move: selected }
  };
}

export function chooseAiMove(moves: readonly Move[]): Move {
  const score = (move: Move) =>
    (move.to === FINISH ? 120 : 0) +
    move.captured.length * 20 +
    (move.from === HANGAR ? 12 : move.to - move.from);
  return moves.reduce((best, candidate) => score(candidate) > score(best) ? candidate : best);
}
