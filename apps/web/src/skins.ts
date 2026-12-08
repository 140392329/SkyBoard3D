import { HANGAR } from "@skyboard/rules";
import type { GameState } from "@skyboard/rules";

export const SKINS = {
  classic: {
    name: "经典机身",
    description: "象牙白发动机罩和机翼饰带，保留空港原有的四色涂装。",
    requirement: "初始拥有",
    unlock: "starter",
    trim: "#f5e8d0",
    accent: "#ffc345",
    shade: 0
  },
  airmail: {
    name: "云端邮航",
    description: "香槟金发动机罩、琥珀桨尖，机翼盖上了空港邮戳。",
    requirement: "在机库免费领取",
    unlock: "gift",
    trim: "#ffe2a5",
    accent: "#e8963e",
    shade: 0
  },
  aurora: {
    name: "极光航迹",
    description: "薄荷绿饰带与青蓝色桨尖，机翼绘有一闪而过的极光。",
    requirement: "让自己的一架飞机首次起飞",
    unlock: "takeoff",
    trim: "#8ae9d5",
    accent: "#4fc9d7",
    shade: 0.13
  },
  starlight: {
    name: "星夜巡航",
    description: "淡紫色镶边、银蓝桨尖与金黄色星徽，适合夜航的机队。",
    requirement: "完成一局经典飞行棋",
    unlock: "finish",
    trim: "#d0c5f4",
    accent: "#a1c7ef",
    shade: 0.22
  }
} as const;

export type SkinId = keyof typeof SKINS;
export const SKIN_IDS = Object.keys(SKINS) as SkinId[];
export const SKIN_STORAGE = "skyboard.skins.v1.";

export interface SkinCollection {
  equipped: SkinId;
  owned: readonly SkinId[];
  tookOff: boolean;
  completed: boolean;
}

type CollectionAccess = "equipped" | "owned" | "claimable" | "locked";

export const STARTER_COLLECTION: SkinCollection = {
  equipped: "classic", owned: ["classic"], tookOff: false, completed: false
};

export function skinAccess(collection: SkinCollection, id: SkinId): CollectionAccess {
  if (id === collection.equipped) return "equipped";
  if (collection.owned.includes(id)) return "owned";
  const unlock = SKINS[id].unlock;
  if (unlock === "gift" || (unlock === "takeoff" && collection.tookOff) ||
      (unlock === "finish" && collection.completed)) return "claimable";
  return "locked";
}

export function claimSkin(collection: SkinCollection, id: SkinId): SkinCollection {
  return skinAccess(collection, id) === "claimable" ? { ...collection, owned: [...collection.owned, id] } : collection;
}

export function equipSkin(collection: SkinCollection, id: SkinId): SkinCollection {
  return skinAccess(collection, id) === "owned" ? { ...collection, equipped: id } : collection;
}

export function recordFlight(collection: SkinCollection, game: GameState, playerId: string): SkinCollection {
  const pilot = game.players.find(player => player.id === playerId && player.kind === "human");
  if (!pilot) return collection;
  const tookOff = collection.tookOff || game.pieces.some(piece => piece.color === pilot.color && piece.relativeIndex > HANGAR);
  const completed = collection.completed || game.phase === "finished";
  return tookOff === collection.tookOff && completed === collection.completed
    ? collection : { ...collection, tookOff, completed };
}

export function loadCollection(storage: Pick<Storage, "getItem">): SkinCollection {
  const owned = SKIN_IDS.filter(id => id === "classic" || storage.getItem(SKIN_STORAGE + "owned." + id) === "1");
  const selection = storage.getItem(SKIN_STORAGE + "equipped");
  return {
    owned,
    equipped: owned.find(id => id === selection) ?? "classic",
    tookOff: storage.getItem(SKIN_STORAGE + "takeoff") === "1",
    completed: storage.getItem(SKIN_STORAGE + "finish") === "1"
  };
}

export function saveCollection(storage: Pick<Storage, "setItem">, before: SkinCollection, after: SkinCollection) {
  // Separate keys keep simultaneous unlocks from different tabs additive.
  if (after.tookOff && !before.tookOff) storage.setItem(SKIN_STORAGE + "takeoff", "1");
  if (after.completed && !before.completed) storage.setItem(SKIN_STORAGE + "finish", "1");
  for (const id of after.owned) {
    if (!before.owned.includes(id)) storage.setItem(SKIN_STORAGE + "owned." + id, "1");
  }
  if (after.equipped !== before.equipped) storage.setItem(SKIN_STORAGE + "equipped", after.equipped);
}
