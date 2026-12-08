import { CircleGeometry, Color as Tint, Group, Mesh, MeshStandardMaterial, Shape, ShapeGeometry } from "three";
import type { Material, Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Color } from "@skyboard/rules";
import planeUrl from "../../../../assets/generated/models/plane.glb?url";
import { PALETTE } from "../palette";
import { SKINS } from "../skins";
import type { SkinId } from "../skins";
import { disposeGeometry, model } from "./modelResources";

export async function loadAircraft(loader = new GLTFLoader()) {
  return model((await loader.loadAsync(planeUrl)).scene, "Plane");
}

const MARKS: Record<Exclude<SkinId, "classic">, [number, number][]> = {
  airmail: [[-0.075, 0.051], [0.075, 0.051], [0.075, -0.042], [-0.075, -0.042]],
  aurora: [[-0.079, -0.024], [-0.033, 0.045], [0.004, 0.014], [0.039, 0.054], [0.078, 0.015],
    [0.035, -0.019], [-0.002, -0.001], [-0.038, -0.049]],
  starlight: [[0, 0.084], [0.019, 0.026], [0.075, 0.014], [0.023, -0.013],
    [0.039, -0.069], [0, -0.035], [-0.039, -0.069], [-0.023, -0.013], [-0.075, 0.014], [-0.019, 0.026]]
};

export class AircraftPaint {
  private readonly materials = new Map<string, Material>();
  private readonly marks = new Map<SkinId, Group>();

  clone(source: Object3D, squadron: Color, skin: SkinId) {
    const aircraft = source.clone(true);
    aircraft.traverse(node => {
      if (!(node instanceof Mesh)) return;
      node.material = Array.isArray(node.material)
        ? node.material.map(material => this.paint(material, squadron, skin))
        : this.paint(node.material, squadron, skin);
      node.castShadow = true;
      node.receiveShadow = true;
    });
    if (skin !== "classic") {
      const mark = this.wingMark(skin);
      for (const side of [-1, 1]) {
        const badge = mark.clone(true);
        badge.position.set(side * 0.314, 0.273, -0.044);
        badge.rotation.z = side * 0.04;
        aircraft.add(badge);
      }
    }
    return aircraft;
  }

  private paint(base: Material, squadron: Color, id: SkinId): Material {
    if (!(base instanceof MeshStandardMaterial)) return base;
    const teamPaint = base.name.startsWith("Squadron");
    const trim = id !== "classic" && (base.name === "Ivory" || base.name === "SafetyGold");
    if (!teamPaint && !trim) return base;

    const key = base.uuid + "/" + squadron + "/" + id;
    const cached = this.materials.get(key);
    if (cached) return cached;
    const skin = SKINS[id];
    const coat = base.clone();
    if (teamPaint) {
      coat.color.set(PALETTE[squadron]).lerp(new Tint("#253750"), skin.shade);
      if (base.name.startsWith("SquadronDark")) coat.color.multiplyScalar(0.7);
      if (id !== "classic") {
        coat.roughness = 0.32;
        coat.metalness = 0.12;
      }
    } else {
      coat.color.set(base.name === "Ivory" ? skin.trim : skin.accent);
      coat.roughness = 0.33;
      coat.metalness = id === "airmail" ? 0.26 : 0.14;
    }
    this.materials.set(key, coat);
    return coat;
  }

  private wingMark(id: Exclude<SkinId, "classic">): Group {
    const existing = this.marks.get(id);
    if (existing) return existing;
    const mark = new Group();
    const disk = new Mesh(new CircleGeometry(0.101, 24).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ color: "#1c3552", roughness: 0.45 }));
    const shape = new Shape();
    MARKS[id].forEach(([x, y], index) => index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y));
    shape.closePath();
    if (id === "airmail") {
      const flap = new Shape();
      flap.moveTo(-0.068, 0.043);
      flap.lineTo(0, 0.005);
      flap.lineTo(0.068, 0.043);
      flap.lineTo(0, -0.009);
      flap.closePath();
      shape.holes.push(flap);
    }
    const icon = new Mesh(new ShapeGeometry(shape).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ color: id === "starlight" ? "#ffdc8d" : SKINS[id].trim, roughness: 0.4 }));
    icon.position.y = 0.001;
    mark.add(disk, icon);
    this.marks.set(id, mark);
    return mark;
  }

  dispose() {
    for (const material of this.materials.values()) material.dispose();
    for (const mark of this.marks.values()) disposeGeometry(mark);
    this.materials.clear();
    this.marks.clear();
  }
}
