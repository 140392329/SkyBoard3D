import { InstancedMesh, Mesh, Sprite } from "three";
import type { Material, Object3D } from "three";

export function model(parent: Object3D, name: string): Object3D {
  const node = parent.getObjectByName(name);
  if (!node) throw new Error("GLB 缺少模型节点 " + name);
  return node;
}

export function disposeGeometry(root: Object3D) {
  const materials = new Set<Material>();
  const geometries = new Set<Mesh["geometry"]>();
  root.traverse(obj => {
    if (obj instanceof Sprite) materials.add(obj.material);
    if (!(obj instanceof Mesh)) return;
    geometries.add(obj.geometry);
    (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(material => materials.add(material));
    if (obj instanceof InstancedMesh) obj.dispose();
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}
