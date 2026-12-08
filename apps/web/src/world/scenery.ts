import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  Sprite, SpriteMaterial, Vector3
} from "three";
import type { Texture } from "three";
import { angle, loopAt, radial } from "./layout";

function randomFrom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const stone = new Color("#8e7e73");
const turf = new Color("#78a953");
const cut = new Color("#567f46");
const terrainMaterial = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.91, flatShading: true });

export function island(rx: number, rz: number, depth: number, seed: number, grass?: MeshStandardMaterial): Mesh {
  const random = randomFrom(seed);
  const corners = 22;
  const radius = Array.from({ length: corners }, () => 0.9 + random() * 0.17);
  const tiers = [
    [-depth, 0.13], [-depth * 0.78, 0.39], [-depth * 0.46, 0.7],
    [-depth * 0.22, 0.91], [-0.18, 1], [0, 0.974]
  ];
  const rings = tiers.map(([y, scale], ring) => radius.map((roughness, index) => {
    const theta = index * Math.PI * 2 / corners + (ring % 2) * 0.04;
    return new Vector3(Math.cos(theta) * rx * scale * roughness,
      y + (ring === tiers.length - 1 ? 0 : (random() - 0.5) * 0.17),
      Math.sin(theta) * rz * scale * roughness);
  }));
  const positions: number[] = [];
  const colors: number[] = [];
  const triangle = (a: Vector3, b: Vector3, c: Vector3, base: Color) => {
    const color = base.clone().multiplyScalar(0.83 + random() * 0.29);
    for (const p of [a, b, c]) {
      positions.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
    }
  };
  const top = rings[rings.length - 1];
  const topTint = grass ? new Color("#edf1d7") : turf;
  for (let i = 0; i < corners; i += 1) {
    triangle(top[i], new Vector3(), top[(i + 1) % corners], topTint);
  }
  const topVertices = positions.length / 3;
  for (let i = 0; i < corners; i += 1) {
    const next = (i + 1) % corners;
    triangle(rings[0][next], new Vector3(0, -depth, 0), rings[0][i], stone);
    for (let ring = 1; ring < rings.length; ring += 1) {
      const a = rings[ring - 1][i], b = rings[ring - 1][next];
      const c = rings[ring][i], d = rings[ring][next];
      const base = ring === rings.length - 1 ? cut : stone.clone().lerp(turf, ring >= 4 ? 0.21 : 0);
      triangle(b, a, c, base);
      triangle(b, c, d, base);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const stoneMaterial = terrainMaterial();
  if (grass) {
    const uv: number[] = [];
    for (let step = 0; step < positions.length; step += 3) {
      uv.push(positions[step] * 0.28 + seed * 0.031, positions[step + 2] * 0.28 + seed * 0.084);
    }
    geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geometry.addGroup(0, topVertices, 0);
    geometry.addGroup(topVertices, positions.length / 3 - topVertices, 1);
  }
  const ground = new Mesh(geometry, grass ? [grass, stoneMaterial] : stoneMaterial);
  ground.castShadow = true;
  ground.receiveShadow = true;
  return ground;
}

type Instance = { position: Vector3; scale: Vector3; color: string; yaw?: number };

function scatter(geometry: BufferGeometry, items: Instance[], castShadow = false): InstancedMesh {
  const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ roughness: 0.82 }), items.length);
  const dummy = new Object3D();
  items.forEach(({ position, scale, color, yaw = 0 }, index) => {
    dummy.position.copy(position);
    dummy.scale.copy(scale);
    dummy.rotation.y = yaw;
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.setColorAt(index, new Color(color));
  });
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

export function landscape(seed: number, rx: number, rz: number, treeCount: number): Group {
  const random = randomFrom(seed);
  const group = new Group();
  const trunks: Instance[] = [];
  const needles: Instance[] = [];
  const flowers: Instance[] = [];
  const pebbles: Instance[] = [];
  const bushes: Instance[] = [];
  const leaves = ["#3b8651", "#539c57", "#76ae4d", "#a0bd56"];
  for (let i = 0; i < treeCount; i += 1) {
    const theta = (i / treeCount + random() * 0.065) * Math.PI * 2;
    const x = Math.cos(theta) * rx * 0.9;
    const z = Math.sin(theta) * rz * 0.89;
    const size = 0.58 + random() * 0.46;
    if (z > -0.88 && Math.abs(x) < 2.7 && treeCount >= 7) continue;
    trunks.push({ position: new Vector3(x, 0.24 * size, z), scale: new Vector3(size, 0.48 * size, size), color: "#8f6951" });
    for (let tier = 0; tier < 3; tier += 1) {
      const width = size * (0.43 - tier * 0.09);
      needles.push({
        position: new Vector3(x, (0.57 + tier * 0.255) * size, z),
        scale: new Vector3(width, (0.58 - tier * 0.045) * size, width),
        color: leaves[(i + tier) % leaves.length], yaw: theta + tier * 0.45
      });
    }
  }
  for (let i = 0; i < 23; i += 1) {
    const theta = random() * 2 * Math.PI;
    const x = Math.cos(theta) * rx * (0.8 + random() * 0.14);
    const z = Math.sin(theta) * rz * (0.81 + random() * 0.16);
    const s = 0.075 + random() * 0.14;
    pebbles.push({ position: new Vector3(x, s * 0.34, z), scale: new Vector3(s * 1.7, s, s), color: i % 2 ? "#c7b8a0" : "#a69a89", yaw: theta });
    if (i % 4 === 0) {
      bushes.push({ position: new Vector3(x, 0.13, z), scale: new Vector3(s * 2.8, s * 1.65, s * 1.85), color: leaves[i % leaves.length], yaw: theta });
      continue;
    }
    const center = new Vector3(x + 0.09, 0.08, z + 0.08);
    for (let petal = 0; petal < 4; petal += 1) {
      const p = center.clone().add(radial(petal * Math.PI / 2 + theta, 0.052));
      flowers.push({ position: p, scale: new Vector3(0.043, 0.026, 0.043), color: i % 3 ? "#fbefda" : "#ffb9a2" });
    }
    flowers.push({ position: center, scale: new Vector3(0.038, 0.035, 0.038), color: "#ffc345" });
  }
  group.add(
    scatter(new CylinderGeometry(0.07, 0.095, 1, 7), trunks),
    scatter(new ConeGeometry(1, 1, 9, 2), needles, true),
    scatter(new IcosahedronGeometry(1, 1), bushes),
    scatter(new IcosahedronGeometry(1, 0), pebbles),
    scatter(new IcosahedronGeometry(1, 0), flowers)
  );
  return group;
}

export function ringSupport(): Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const layers = [[-0.62, 0.49], [-0.26, 0.67], [0.02, 0.62]];
  const shade = [new Color("#728584"), new Color("#c6baa3"), new Color("#71935c")];
  const edge = (index: number, side: number, layer: number) => {
    const [y, width] = layers[layer];
    return loopAt(index, y).add(radial(angle(index), side * width));
  };
  for (let i = 0; i < 104; i += 1) {
    const current = i * 0.5;
    const next = current + 0.5;
    const band = [
      [edge(current, -1, 1), edge(next, -1, 1), edge(current, -1, 2), edge(next, -1, 2), shade[1]],
      [edge(next, 1, 0), edge(current, 1, 0), edge(next, 1, 1), edge(current, 1, 1), shade[0]],
      [edge(next, 1, 1), edge(current, 1, 1), edge(next, 1, 2), edge(current, 1, 2), shade[1]],
      [edge(current, -1, 2), edge(next, -1, 2), edge(current, 1, 2), edge(next, 1, 2), shade[2]]
    ] as const;
    for (const [a, b, c, d, tint] of band) {
      for (const p of [a, b, c, b, d, c]) {
        positions.push(p.x, p.y, p.z);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = terrainMaterial();
  material.side = DoubleSide;
  const bridge = new Mesh(geometry, material);
  bridge.receiveShadow = true;
  return bridge;
}

export function waterfall(side: number): Group {
  const root = new Group();
  root.position.set(side * 1.97, -0.04, 1.74);
  root.rotation.y = side * 0.65;
  const positions: number[] = [];
  const colors: number[] = [];
  const palette = ["#dbfaff", "#74ddfc", "#6ac6f1", "#b5edff", "#51b8e8", "#d6faff", "#91dbf4"];
  for (let strip = 0; strip < palette.length; strip += 1) {
    const color = new Color(palette[strip]);
    for (let part = 0; part < 9; part += 1) {
      const point = (i: number, j: number) => {
        const t = j / 9;
        return [(i - 3.5) * (0.082 + t * 0.032) + Math.sin(j * 0.84 + i) * 0.018, -t * 3.04,
          Math.pow(t, 0.65) * 0.65 + 0.15 * Math.sin(t * 2.1)];
      };
      for (const vertex of [point(strip, part), point(strip + 1, part), point(strip, part + 1),
        point(strip + 1, part), point(strip + 1, part + 1), point(strip, part + 1)]) {
        positions.push(...vertex);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const ribbon = new BufferGeometry();
  ribbon.setAttribute("position", new Float32BufferAttribute(positions, 3));
  ribbon.setAttribute("color", new Float32BufferAttribute(colors, 3));
  ribbon.computeVertexNormals();
  root.add(new Mesh(ribbon, new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, roughness: 0.35, emissive: "#31637d",
    emissiveIntensity: 0.23, transparent: true, opacity: 0.86, depthWrite: false
  })));
  return root;
}

export function cloudBanks(): InstancedMesh {
  const random = randomFrom(8301);
  const clouds: Instance[] = [];
  for (let bank = 0; bank < 26; bank += 1) {
    const a = bank * 2.39;
    const distance = 11 + random() * 25;
    const center = radial(a, distance, -6.4 - random() * 5.1);
    for (let puff = 0; puff < 9; puff += 1) {
      const size = 0.65 + random() * 1.5;
      const p = center.clone().add(new Vector3((random() - 0.5) * 7, (random() - 0.5) * 1.55, (random() - 0.5) * 2.34));
      clouds.push({ position: p, scale: new Vector3(size * 1.4, size * 0.59, size), color: "#f0f8ff", yaw: a });
    }
  }
  const cloud = scatter(new IcosahedronGeometry(1, 2), clouds);
  cloud.receiveShadow = false;
  return cloud;
}

export function paintedClouds(texture: Texture): Group {
  const random = randomFrom(7236);
  const group = new Group();
  for (let index = 0; index < 31; index += 1) {
    const material = new SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.73 + random() * 0.25,
      depthWrite: false,
      rotation: (random() - 0.5) * 0.2
    });
    const sprite = new Sprite(material);
    sprite.position.copy(radial(index * 2.399, 5.8 + (index / 30) * 26.5, -5.2 - random() * 7.8));
    const width = 5.2 + random() * 9.1;
    sprite.scale.set(width, width * (0.27 + random() * 0.11), 1);
    group.add(sprite);
  }
  return group;
}
