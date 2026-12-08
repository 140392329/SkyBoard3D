import { cellAt, entryIndex, FINISH, HANGAR, LANE_LENGTH, LOOP_LENGTH } from "@skyboard/rules";
import type { Color, Piece } from "@skyboard/rules";
import { Vector3 } from "three";

const RING_RADIUS = 8.65;
const BAY_X = [-2.13, -0.71, 0.71, 2.13];

export function angle(index: number): number {
  return index * 2 * Math.PI / LOOP_LENGTH;
}

export function radial(theta: number, distance: number, y = 0): Vector3 {
  return new Vector3(Math.cos(theta) * distance, y, -Math.sin(theta) * distance);
}

export function lookIn(theta: number): number {
  return Math.atan2(-Math.cos(theta), Math.sin(theta));
}

export function loopAt(index: number, y = 0): Vector3 {
  return radial(angle(index), RING_RADIUS, y);
}

export function laneAt(color: Color, index: number, y = 0): Vector3 {
  return radial(angle(entryIndex(color)), 7.45 - 5.33 * index / (LANE_LENGTH - 1), y);
}

export function airportAt(color: Color): { position: Vector3; yaw: number } {
  const theta = angle(entryIndex(color));
  return { position: radial(theta, 12.04), yaw: lookIn(theta) };
}

export function pieceAt(piece: Pick<Piece, "slot" | "color">, relativeIndex: number) {
  const { color, slot } = piece;
  const cell = cellAt(color, relativeIndex);
  const airfield = airportAt(color);
  if (cell.zone === "hangar") {
    const position = new Vector3(BAY_X[slot], 0.217, 0.62)
      .applyAxisAngle(new Vector3(0, 1, 0), airfield.yaw)
      .add(airfield.position);
    return { position, yaw: airfield.yaw };
  }
  if (cell.zone === "lane") return { position: laneAt(color, cell.index, 0.34), yaw: airfield.yaw };
  const a = angle(cell.index);
  return { position: loopAt(cell.index, 0.34), yaw: Math.atan2(-Math.sin(a), -Math.cos(a)) };
}

export function aircraftPose(piece: Piece, pieces: readonly Piece[]) {
  const pose = pieceAt(piece, piece.relativeIndex);
  const stack = pieces.filter(other => other.color === piece.color && other.relativeIndex === piece.relativeIndex);
  const scale = piece.relativeIndex === HANGAR ? 0.87 : piece.relativeIndex === FINISH ? 0.47 : 0.7;
  if (piece.relativeIndex !== HANGAR && stack.length > 1) {
    const index = stack.findIndex(other => other.id === piece.id);
    const theta = index * 2 * Math.PI / stack.length;
    pose.position.x += Math.cos(theta) * 0.205;
    pose.position.z += Math.sin(theta) * 0.205;
    pose.position.y += index * 0.13;
    return { ...pose, scale: scale * 0.76 };
  }
  return { ...pose, scale };
}
