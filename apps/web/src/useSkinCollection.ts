import { useCallback, useEffect, useRef, useState } from "react";
import type { GameState } from "@skyboard/rules";
import { claimSkin, equipSkin, loadCollection, recordFlight, saveCollection, SKIN_STORAGE, STARTER_COLLECTION } from "./skins";
import type { SkinCollection, SkinId } from "./skins";

function readCollection(): SkinCollection {
  try {
    return loadCollection(localStorage);
  } catch {
    return STARTER_COLLECTION;
  }
}

export function useSkinCollection(game: GameState | undefined | null, playerId: string | undefined) {
  const [collection, setCollection] = useState(readCollection);
  const current = useRef(collection);

  const update = useCallback((change: (previous: SkinCollection) => SkinCollection) => {
    const previous = current.current;
    const next = change(previous);
    if (next === previous) return;
    try {
      saveCollection(localStorage, previous, next);
    } catch {
      // A blocked storage origin still keeps the collection for this page.
    }
    current.current = next;
    setCollection(next);
  }, []);

  useEffect(() => {
    if (game && playerId) update(previous => recordFlight(previous, game, playerId));
  }, [game, playerId, update]);

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key !== null && !event.key.startsWith(SKIN_STORAGE)) return;
      const next = readCollection();
      current.current = next;
      setCollection(next);
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  return {
    collection,
    claim: (id: SkinId) => update(previous => claimSkin(previous, id)),
    equip: (id: SkinId) => update(previous => equipSkin(previous, id))
  };
}
