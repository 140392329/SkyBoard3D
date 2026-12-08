import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Vector3 } from "three";
import { DIE_FACES, diceFaceQuaternion } from "../apps/web/src/world/dice";

test("all six visual die faces settle with the authoritative value pointing up", () => {
  const up = new Vector3(0, 1, 0);
  DIE_FACES.forEach((normal, index) => {
    const result = normal.clone().applyQuaternion(diceFaceQuaternion(index + 1));
    assert.ok(result.distanceTo(up) < 0.00001);
  });
});

test("the three exported GLBs contain the nodes loaded by the game", async () => {
  const assembly = {
    plane: ["Plane", "Propeller"],
    airport: ["Airport", "Hangar", "ControlTower"],
    board: ["TrackTile", "TakeoffTile", "LaneTile", "FinishTile", "ArrivalHub"]
  };
  for (const [id, expected] of Object.entries(assembly)) {
    const bytes = await readFile(new URL("../assets/generated/models/" + id + ".glb", import.meta.url));
    assert.equal(bytes.toString("ascii", 0, 4), "glTF");
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    const json = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    assert.ok(json.meshes.length);
    for (const node of expected) assert.ok(json.nodes.some((candidate: { name: string }) => candidate.name === node), node);
  }
});
