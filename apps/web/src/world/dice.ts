import {
  Color, CircleGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const UP = new Vector3(0, 1, 0);
export const DIE_FACES = [
  new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0),
  new Vector3(-1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, -1, 0)
];
export const PIPS: readonly number[][] = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

export function diceFaceQuaternion(value: number): Quaternion {
  return new Quaternion().setFromUnitVectors(DIE_FACES[value - 1], UP);
}

export function createDice(): Group {
  const dice = new Group();
  const shell = new Mesh(new RoundedBoxGeometry(1.18, 1.18, 1.18, 3, 0.15),
    new MeshStandardMaterial({ color: "#fff3e0", roughness: 0.34 }));
  shell.castShadow = true;
  shell.receiveShadow = true;
  dice.add(shell);
  const dot = new CircleGeometry(0.075, 20);
  const paint = new MeshStandardMaterial({ color: new Color("#cf4639"), roughness: 0.55 });
  DIE_FACES.forEach((normal, face) => {
    const surface = new Group();
    surface.position.copy(normal).multiplyScalar(0.595);
    surface.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), normal);
    for (const index of PIPS[face]) {
      const pip = new Mesh(dot, paint);
      pip.position.set((index % 3 - 1) * 0.245, (Math.floor(index / 3) - 1) * 0.245, 0);
      surface.add(pip);
    }
    dice.add(surface);
  });
  return dice;
}
