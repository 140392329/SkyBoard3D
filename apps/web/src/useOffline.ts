import { useEffect, useState } from "react";
import { chooseAiMove, COLORS, createGame, move, roll } from "@skyboard/rules";
import type { Color, GameState, Player, Transition } from "@skyboard/rules";
import { animationMs, note } from "./presentation";
import type { Motion } from "./presentation";

const CALLSIGNS: Record<Color, string> = { red: "赤羽", yellow: "金雀", green: "翠风", blue: "蓝翼" };
export const LOCAL_PLAYER = "pilot";
export interface FlightSetup {
  name: string;
  color: Color;
  seats: number;
}

interface LocalMatch {
  game: GameState;
  history: Motion[];
  setup: FlightSetup;
}

function randomIndex(count: number) {
  const range = 0x100000000;
  const limit = range - range % count;
  const sample = new Uint32Array(1);
  do crypto.getRandomValues(sample); while (sample[0] >= limit);
  return sample[0] % count;
}

function startMatch(setup: FlightSetup): LocalMatch {
  const ai: Player[] = COLORS.filter(color => color !== setup.color).slice(0, setup.seats - 1).map(color => ({
    id: "ai-" + color, name: CALLSIGNS[color] + " AI", color, kind: "ai"
  }));
  const players: Player[] = [{ id: LOCAL_PLAYER, name: setup.name, color: setup.color, kind: "human" }, ...ai];
  return { setup, game: createGame("local-" + performance.now(), players, randomIndex(players.length)), history: [] };
}

function apply(match: LocalMatch, transition: Transition): LocalMatch {
  return { ...match, game: transition.state, history: note(transition.event, match.history) };
}

export function useOffline(reduced: boolean) {
  const [match, setMatch] = useState<LocalMatch | null>(null);
  useEffect(() => {
    if (!match || match.game.phase === "finished" || match.game.activePlayerId === LOCAL_PLAYER) return;
    const { game, history } = match;
    const previous = history[0];
    const delay = !reduced && previous ? previous.at + animationMs(previous.event) - performance.now() : 0;
    const timer = window.setTimeout(() => {
      setMatch(current => {
        if (current !== match) return current;
        if (game.phase === "await_roll") return apply(match, roll(game, game.activePlayerId, randomIndex(6) + 1));
        const picked = chooseAiMove(game.legalMoves);
        return apply(match, move(game, game.activePlayerId, picked.pieceId));
      });
    }, Math.max(0, delay) + (reduced ? 230 : 390));
    return () => window.clearTimeout(timer);
  }, [match, reduced]);

  return {
    match,
    start: (setup: FlightSetup) => setMatch(startMatch(setup)),
    rematch: () => setMatch(current => current && startMatch(current.setup)),
    exit: () => setMatch(null),
    roll: () => setMatch(current => {
      if (!current || current !== match || current.game.phase !== "await_roll" || current.game.activePlayerId !== LOCAL_PLAYER) return current;
      return apply(current, roll(current.game, LOCAL_PLAYER, randomIndex(6) + 1));
    }),
    move: (id: string) => setMatch(current => {
      if (!current || current !== match || current.game.phase !== "await_move" || current.game.activePlayerId !== LOCAL_PLAYER ||
          !current.game.legalMoves.some(move => move.pieceId === id)) return current;
      return apply(current, move(current.game, LOCAL_PLAYER, id));
    })
  };
}
