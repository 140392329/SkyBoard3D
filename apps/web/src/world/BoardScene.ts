import {
  Color as Tint, DirectionalLight, Euler, FogExp2, Group, HemisphereLight, InstancedMesh, MathUtils,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PCFSoftShadowMap,
  Raycaster, RepeatWrapping, RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial,
  SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderer
} from "three";
import type { Material, Texture } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { COLORS, entryIndex, FINISH, HANGAR, LANE_LENGTH, loopColor, LOOP_LENGTH } from "@skyboard/rules";
import type { Color, GameState, Move, Piece } from "@skyboard/rules";
import planeUrl from "../../../../assets/generated/models/plane.glb?url";
import airportUrl from "../../../../assets/generated/models/airport.glb?url";
import boardUrl from "../../../../assets/generated/models/board.glb?url";
import cloudUrl from "../../../../assets/generated/cloud-sprite.png?url";
import grassUrl from "../../../../assets/generated/grass-texture.webp?url";
import trailUrl from "../../../../assets/generated/effects/trail.png?url";
import sparkleUrl from "../../../../assets/generated/effects/sparkle.png?url";
import smokeUrl from "../../../../assets/generated/effects/smoke.png?url";
import { aircraftPose, airportAt, angle, laneAt, lookIn, loopAt, pieceAt, radial } from "./layout";
import { PALETTE } from "../palette";
import { animationMs } from "../presentation";
import type { Motion } from "../presentation";
import { cloudBanks, island, landscape, paintedClouds, ringSupport, waterfall } from "./scenery";
import { createDice, diceFaceQuaternion } from "./dice";

export type CameraMode = "orbit" | "top" | "focus";
interface ModelKit {
  plane: Object3D;
  airport: Object3D;
  board: Object3D;
}

interface Aircraft {
  root: Group;
  propeller: Object3D;
  halo: Mesh;
  hit: Mesh;
}

function model(parent: Object3D, name: string): Object3D {
  const node = parent.getObjectByName(name);
  if (!node) throw new Error("GLB 缺少模型节点 " + name);
  return node;
}

export async function loadModels(): Promise<ModelKit> {
  const loader = new GLTFLoader();
  const [plane, airport, board] = await Promise.all([planeUrl, airportUrl, boardUrl].map(url => loader.loadAsync(url)));
  return { plane: model(plane.scene, "Plane"), airport: model(airport.scene, "Airport"), board: board.scene };
}

function disposeGeometry(root: Object3D) {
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

export function disposeModels(kit: ModelKit) {
  disposeGeometry(kit.plane);
  disposeGeometry(kit.airport);
  disposeGeometry(kit.board);
}

export class BoardScene {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 105);
  private readonly renderer: WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly observer: ResizeObserver;
  private readonly planes = new Map<string, Aircraft>();
  private readonly colored = new Map<string, Material>();
  private readonly dice = createDice();
  private readonly guide = new Group();
  private readonly guideDot = new SphereGeometry(0.087, 12, 8);
  private readonly guideRing = new RingGeometry(0.28, 0.38, 36).rotateX(-Math.PI / 2);
  private readonly guideMaterial = new MeshBasicMaterial({ color: "#fff8df" });
  private readonly hitGeometry = new SphereGeometry(0.59, 12, 8);
  private readonly hitMaterial = new MeshBasicMaterial({ visible: false });
  private readonly haloGeometry = new RingGeometry(0.53, 0.635, 36).rotateX(-Math.PI / 2);
  private readonly haloMaterial = new MeshBasicMaterial({ color: "#fffbc3", transparent: true, opacity: 0.91, depthWrite: false });
  private readonly grass = new MeshStandardMaterial({ color: "#87a953", vertexColors: true, roughness: 0.88 });
  private readonly cloud = new Group();
  private readonly trail = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false }));
  private readonly sparkle = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false }));
  private readonly smoke = new Sprite(new SpriteMaterial({ transparent: true, depthWrite: false }));
  private readonly textures = new Set<Texture>();
  private readonly ray = new Raycaster();
  private readonly pointers = new Set<number>();
  private gesture: { id: number; x: number; y: number; dragged: boolean } | null = null;
  private state: GameState | null = null;
  private legal = new Map<string, Move>();
  private motion: Motion | null = null;
  private flight: { piece: Piece; points: Vector3[] } | null = null;
  private displayReduced = false;
  private previewId: string | null = null;
  private disposed = false;
  private frame = 0;

  constructor(
    private readonly container: HTMLDivElement,
    private readonly kit: ModelKit,
    private readonly choose: (pieceId: string) => void,
    private readonly fail: () => void
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.35));
    this.renderer.setClearColor("#a0cbea");
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const canvas = this.renderer.domElement;
    canvas.setAttribute("aria-label", "可旋转的三维飞行棋盘");
    canvas.addEventListener("webglcontextlost", this.fail);
    canvas.addEventListener("pointerdown", this.press);
    canvas.addEventListener("pointermove", this.hover);
    canvas.addEventListener("pointerup", this.release);
    canvas.addEventListener("pointercancel", this.cancel);
    canvas.addEventListener("pointerleave", this.leave);
    container.append(canvas);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.83;
    this.controls.minPolarAngle = 0.003;
    this.controls.maxPolarAngle = Math.PI * 0.437;
    this.controls.minZoom = 0.8;
    this.controls.maxZoom = 3.2;

    this.buildWorld();
    this.view("orbit");
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(container);
    this.resize();
    this.frame = requestAnimationFrame(this.render);
    void this.loadDecoration();
  }

  private recolor(material: Material, color: Color): Material {
    if (!(material instanceof MeshStandardMaterial) || !material.name.startsWith("Squadron")) return material;
    const key = material.uuid + color;
    const cached = this.colored.get(key);
    if (cached) return cached;
    const paint = material.clone();
    paint.color.set(PALETTE[color]);
    if (material.name.startsWith("SquadronDark")) paint.color.multiplyScalar(0.7);
    this.colored.set(key, paint);
    return paint;
  }

  private paint(root: Object3D, color: Color) {
    root.traverse(child => {
      if (!(child instanceof Mesh)) return;
      child.material = Array.isArray(child.material)
        ? child.material.map(material => this.recolor(material, color))
        : this.recolor(child.material, color);
      child.castShadow = true;
      child.receiveShadow = true;
    });
  }

  private tileBatch(name: string, poses: { position: Vector3; yaw: number; color: Color }[]) {
    const prototype = model(this.kit.board, name);
    prototype.updateMatrixWorld(true);
    const dummy = new Object3D();
    prototype.traverse(obj => {
      if (!(obj instanceof Mesh) || Array.isArray(obj.material)) return;
      const tintable = obj.material.name.startsWith("Squadron");
      const material = obj.material.clone() as MeshStandardMaterial;
      if (tintable) material.color.set("#ffffff");
      const batch = new InstancedMesh(obj.geometry, material, poses.length);
      poses.forEach(({ position, yaw, color }, i) => {
        dummy.position.copy(position);
        dummy.rotation.y = yaw;
        dummy.updateMatrix();
        batch.setMatrixAt(i, dummy.matrix.clone().multiply(obj.matrixWorld));
        if (tintable) batch.setColorAt(i, new Tint(PALETTE[color]));
      });
      batch.receiveShadow = true;
      batch.castShadow = true;
      this.scene.add(batch);
    });
  }

  private buildWorld() {
    this.scene.fog = new FogExp2("#b0d1ed", 0.008);
    this.scene.add(new HemisphereLight("#e1f3ff", "#ae8265", 1.55));
    const sun = new DirectionalLight("#fff0da", 2.28);
    sun.position.set(-10, 26, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 19, bottom: -19, near: 0.5, far: 63 });
    sun.shadow.bias = -0.00024;
    sun.shadow.normalBias = 0.038;
    sun.shadow.radius = 3;
    this.cloud.add(cloudBanks());
    this.scene.add(sun, this.cloud, ringSupport(), this.guide, this.trail, this.sparkle, this.smoke);
    this.clearEffects();

    const track = Array.from({ length: LOOP_LENGTH }, (_, index) => ({
      position: loopAt(index),
      yaw: lookIn(angle(index)),
      color: loopColor(index),
      isEntry: index % (LOOP_LENGTH / COLORS.length) === 0
    }));
    this.tileBatch("TrackTile", track.filter(tile => !tile.isEntry));
    this.tileBatch("TakeoffTile", track.filter(tile => tile.isEntry));
    const lanes = COLORS.flatMap(color => Array.from({ length: LANE_LENGTH }, (_, index) => ({
      position: laneAt(color, index), yaw: airportAt(color).yaw, color, index
    })));
    this.tileBatch("LaneTile", lanes.filter(tile => tile.index < LANE_LENGTH - 1));
    this.tileBatch("FinishTile", lanes.filter(tile => tile.index === LANE_LENGTH - 1));

    for (const [index, color] of COLORS.entries()) {
      const site = new Group();
      const { position, yaw } = airportAt(color);
      site.position.copy(position);
      site.rotation.y = yaw;
      const airport = this.kit.airport.clone(true);
      this.paint(airport, color);
      site.add(island(3.87, 2.99, 3.3, 542 + index * 83, this.grass), landscape(963 + index * 103, 3.74, 2.78, 11), airport);
      if (index % 2 === 0 || color === "blue") site.add(waterfall(index % 2 ? 1 : -1));
      this.scene.add(site);
      const pylon = island(1.73, 1.74, 2.23, 471 + 39 * index, this.grass);
      pylon.position.copy(loopAt(entryIndex(color) + 6.5, -0.19));
      this.scene.add(pylon);
      const deck = new Mesh(new RoundedBoxGeometry(1.16, 0.24, 6.25, 2, 0.095),
        new MeshStandardMaterial({ color: new Tint(PALETTE[color]).multiplyScalar(0.63), roughness: 0.7 }));
      deck.position.copy(laneAt(color, 2.5, -0.088));
      deck.rotation.y = yaw;
      deck.receiveShadow = true;
      this.scene.add(deck);
    }
    const hub = model(this.kit.board, "ArrivalHub").clone(true);
    this.paint(hub, "yellow");
    this.scene.add(island(2.64, 2.64, 2.68, 8851, this.grass), landscape(5114, 2.55, 2.55, 5), hub);
    const diceIsland = island(1.62, 1.42, 2.11, 4101, this.grass);
    diceIsland.position.set(9.55, -0.21, 9.28);
    const dicePlants = landscape(522, 1.45, 1.24, 4);
    dicePlants.position.copy(diceIsland.position);
    this.dice.position.set(9.55, 0.42, 9.28);
    this.scene.add(diceIsland, dicePlants, this.dice);
    for (let i = 0; i < 8; i += 1) {
      const distant = island(1.17 + (i % 3) * 0.53, 1.1 + (i % 3) * 0.37, 2.7, 821 + i * 53);
      distant.position.copy(radial(i * 2.39, 18.8 + i * 1.3, -5 - (i % 3) * 1.12));
      distant.castShadow = false;
      this.scene.add(distant);
    }
  }

  private async loadDecoration() {
    const loader = new TextureLoader();
    const use = async (url: string, apply: (texture: Texture) => void) => {
      const texture = await loader.loadAsync(url);
      if (this.disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = SRGBColorSpace;
      this.textures.add(texture);
      apply(texture);
    };
    const applySprite = (sprite: Sprite, texture: Texture) => {
      sprite.material.map = texture;
      sprite.material.needsUpdate = true;
    };
    await Promise.allSettled([
      use(cloudUrl, texture => {
        disposeGeometry(this.cloud);
        this.cloud.clear();
        this.cloud.add(paintedClouds(texture));
      }),
      use(grassUrl, texture => {
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
        this.grass.color.set("#d0e6ad");
        this.grass.map = texture;
        this.grass.needsUpdate = true;
      }),
      use(trailUrl, texture => applySprite(this.trail, texture)),
      use(sparkleUrl, texture => applySprite(this.sparkle, texture)),
      use(smokeUrl, texture => applySprite(this.smoke, texture))
    ]);
    if (!this.disposed) this.container.dataset.scenery = "ready";
  }

  private resize = () => {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const halfHeight = Math.max(12.85, 16.1 / aspect);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  view(mode: CameraMode, color?: Color) {
    this.controls.target.set(0, -0.62, 0);
    if (mode === "top") {
      this.camera.position.set(0, 38, 0.13);
      this.camera.zoom = 0.8;
    } else if (mode === "focus" && color) {
      const target = airportAt(color).position.multiplyScalar(0.62);
      this.controls.target.copy(target);
      this.camera.position.copy(target).add(new Vector3(16, 27, 32));
      this.camera.zoom = 1.66;
    } else {
      this.camera.position.set(16, 27, 32);
      this.camera.zoom = 1;
    }
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  private addAircraft(piece: Piece) {
    const root = new Group();
    const airframe = this.kit.plane.clone(true);
    this.paint(airframe, piece.color);
    const halo = new Mesh(this.haloGeometry, this.haloMaterial);
    const hit = new Mesh(this.hitGeometry, this.hitMaterial);
    halo.position.y = 0.009;
    hit.position.y = 0.23;
    hit.userData.pieceId = piece.id;
    root.add(airframe, halo, hit);
    this.scene.add(root);
    const aircraft = { root, halo, hit, propeller: model(airframe, "Propeller") };
    this.planes.set(piece.id, aircraft);
    return aircraft;
  }

  update(state: GameState, motion: Motion | null, canChoose: boolean, reduced: boolean) {
    this.state = state;
    this.displayReduced = reduced;
    this.legal = new Map(canChoose ? state.legalMoves.map(move => [move.pieceId, move]) : []);
    const existing = new Set(state.pieces.map(piece => piece.id));
    for (const [id, aircraft] of this.planes) {
      if (!existing.has(id)) {
        aircraft.root.removeFromParent();
        this.planes.delete(id);
      }
    }
    for (const piece of state.pieces) {
      const aircraft = this.planes.get(piece.id) ?? this.addAircraft(piece);
      const pose = aircraftPose(piece, state.pieces);
      aircraft.root.position.copy(pose.position);
      aircraft.root.rotation.set(0, pose.yaw, 0);
      aircraft.root.scale.setScalar(pose.scale);
      aircraft.halo.visible = this.legal.has(piece.id);
      aircraft.propeller.rotation.z = Math.PI * 0.17;
    }
    if (motion !== this.motion) {
      this.clearEffects();
      this.motion = motion;
      this.flight = null;
      if (motion?.event.kind === "move") {
        const move = motion.event.move;
        const piece = state.pieces.find(piece => piece.id === move.pieceId);
        if (piece) {
          const points = [move.from, ...move.path].map(index => pieceAt(piece, index).position);
          points[points.length - 1] = aircraftPose(piece, state.pieces).position;
          this.flight = { piece, points };
        }
      }
    }
    this.dice.position.y = 0.42;
    this.dice.quaternion.copy(diceFaceQuaternion(state.dice ?? 1));
    if (this.previewId && !this.legal.has(this.previewId)) this.preview(null);
    this.scene.updateMatrixWorld(true);
    this.renderer.shadowMap.needsUpdate = true;
  }

  preview(id: string | null) {
    if (this.previewId === id) return;
    this.previewId = id;
    this.guide.clear();
    const move = id ? this.legal.get(id) : undefined;
    const piece = this.state?.pieces.find(piece => piece.id === id);
    if (!piece || !move) return;
    for (const index of move.path) {
      const mark = new Mesh(this.guideDot, this.guideMaterial);
      mark.position.copy(pieceAt(piece, index).position);
      mark.position.y += 0.095;
      this.guide.add(mark);
    }
    const destination = new Mesh(this.guideRing, this.guideMaterial);
    destination.position.copy(pieceAt(piece, move.to).position);
    destination.position.y += 0.049;
    this.guide.add(destination);
  }

  private pick(event: PointerEvent): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height), this.camera);
    const hits = this.ray.intersectObjects(
      [...this.planes.values()].filter(plane => this.legal.has(plane.hit.userData.pieceId)).map(plane => plane.hit), false
    );
    return hits[0]?.object.userData.pieceId ?? null;
  }

  private press = (event: PointerEvent) => {
    this.pointers.add(event.pointerId);
    if (this.pointers.size === 1 && event.button === 0) {
      this.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
    } else {
      this.gesture = null;
      this.preview(null);
    }
  };

  private hover = (event: PointerEvent) => {
    if (this.gesture && Math.hypot(event.clientX - this.gesture.x, event.clientY - this.gesture.y) > 7) {
      this.gesture.dragged = true;
      this.preview(null);
    }
    if (!this.pointers.size && event.pointerType === "mouse") {
      const id = this.pick(event);
      this.preview(id);
      this.renderer.domElement.style.cursor = id ? "pointer" : "grab";
    }
  };

  private release = (event: PointerEvent) => {
    if (this.gesture?.id === event.pointerId && !this.gesture.dragged && this.pointers.size === 1 &&
        Math.hypot(event.clientX - this.gesture.x, event.clientY - this.gesture.y) <= 7) {
      const id = this.pick(event);
      if (id) this.choose(id);
    }
    this.cancel(event);
  };

  private cancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    this.gesture = null;
  };

  private leave = () => {
    this.preview(null);
    if (!this.renderer.domElement.hasPointerCapture(this.gesture?.id ?? -1)) {
      this.pointers.clear();
      this.gesture = null;
    }
  };

  private clearEffects() {
    this.trail.visible = this.sparkle.visible = this.smoke.visible = false;
  }

  private flightEffects(move: Move, points: Vector3[], unit: Aircraft, progress: number) {
    const start = points[0], landing = points[points.length - 1];
    this.trail.visible = Boolean(this.trail.material.map) && progress > 0.06 && progress < 0.9;
    if (this.trail.visible) {
      const heading = unit.root.rotation.y;
      this.trail.position.copy(unit.root.position).add(new Vector3(-Math.sin(heading) * 0.86, 0.16, -Math.cos(heading) * 0.86));
      const from = this.trail.position.clone().project(this.camera);
      const to = unit.root.position.clone().project(this.camera);
      this.trail.material.rotation = Math.atan2((to.y - from.y) * this.container.clientHeight, (to.x - from.x) * this.container.clientWidth);
      this.trail.scale.set(1.89, 0.88, 1);
      this.trail.material.opacity = Math.sin(progress * Math.PI) * 0.74;
    }
    this.sparkle.visible = Boolean(this.sparkle.material.map) && (move.jumped || move.to === FINISH) && progress > 0.72;
    if (this.sparkle.visible) {
      this.sparkle.position.copy(landing);
      this.sparkle.position.y += 0.4;
      this.sparkle.scale.setScalar(1.7);
      this.sparkle.material.opacity = Math.sin((progress - 0.72) / 0.28 * Math.PI);
    }
    const takingOff = move.from === HANGAR && progress < 0.38;
    const capture = move.captured.length > 0 && progress > 0.78;
    this.smoke.visible = Boolean(this.smoke.material.map) && (takingOff || capture);
    if (this.smoke.visible) {
      this.smoke.position.copy(capture ? landing : start);
      this.smoke.position.y += 0.25;
      this.smoke.scale.set(1.46, 0.8, 1);
      this.smoke.material.opacity = capture ? (1 - progress) / 0.22 * 0.85 : (1 - progress / 0.38) * 0.55;
    }
  }

  private render = (time: number) => {
    this.controls.update();
    if (!this.displayReduced) this.cloud.position.x = Math.sin(time / 26000) * 0.72;
    if (this.motion) {
      const progress = Math.min(1, Math.max(0, (time - this.motion.at) / animationMs(this.motion.event)));
      if (this.motion.event.kind === "roll") {
        const face = diceFaceQuaternion(this.motion.event.dice);
        this.dice.quaternion.setFromEuler(new Euler(progress * 11.3, progress * 9.9, progress * 7.4));
        this.dice.quaternion.slerp(face, MathUtils.smoothstep(progress, 0.51, 1));
        this.dice.position.y = 0.42 + Math.sin(Math.PI * progress) * (0.25 + Math.abs(Math.sin(progress * Math.PI * 2.4)));
      } else if (this.flight && this.state) {
        const { piece, points } = this.flight;
        const unit = this.planes.get(piece.id);
        if (unit) {
          const point = progress * (points.length - 1);
          const index = Math.min(points.length - 2, Math.floor(point));
          unit.root.position.lerpVectors(points[index], points[index + 1], point - index);
          unit.root.position.y += Math.sin(progress * Math.PI) * (points.length > 3 ? 0.92 : 1.22);
          unit.root.rotation.y = Math.atan2(points[index + 1].x - points[index].x, points[index + 1].z - points[index].z);
          unit.root.rotation.z = Math.sin(progress * Math.PI) * 0.22;
          unit.propeller.rotation.z = progress * 125;
          this.flightEffects(this.motion.event.move, points, unit, progress);
          if (progress >= 1) {
            const pose = aircraftPose(piece, this.state.pieces);
            unit.root.rotation.set(0, pose.yaw, 0);
            unit.root.position.copy(pose.position);
          }
        }
      }
      this.renderer.shadowMap.needsUpdate = true;
      if (progress >= 1) {
        this.clearEffects();
        this.motion = null;
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.render);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.guide.clear();
    disposeGeometry(this.scene);
    for (const geometry of [this.hitGeometry, this.haloGeometry, this.guideDot, this.guideRing]) geometry.dispose();
    for (const material of [this.hitMaterial, this.haloMaterial, this.guideMaterial, ...this.colored.values()]) material.dispose();
    disposeModels(this.kit);
    for (const texture of this.textures) texture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
