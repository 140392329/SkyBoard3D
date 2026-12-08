import { useEffect, useRef, useState } from "react";
import { Crosshair, House, ScanLine } from "lucide-react";
import type { Color, GameState } from "@skyboard/rules";
import type { Motion } from "./presentation";
import { BoardScene, disposeModels, loadModels } from "./world/BoardScene";
import type { CameraMode } from "./world/BoardScene";

interface Props {
  game: GameState;
  motion: Motion | null;
  allowed: boolean;
  reduced: boolean;
  activeColor: Color;
  previewId: string | null;
  choose: (id: string) => void;
}

export function GameBoard(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    loadModels().then(kit => {
      if (cancelled || !container.current) {
        disposeModels(kit);
        return;
      }
      try {
        scene.current = new BoardScene(container.current, kit, id => latest.current.choose(id), () => setStatus("error"));
        const { game, motion, allowed, reduced } = latest.current;
        scene.current.update(game, motion, allowed, reduced);
        setStatus("ready");
      } catch (error) {
        disposeModels(kit);
        console.error(error);
        setStatus("error");
      }
    }).catch(error => {
      if (!cancelled) {
        console.error(error);
        setStatus("error");
      }
    });
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [version]);

  useEffect(() => {
    scene.current?.update(props.game, props.motion, props.allowed, props.reduced);
  }, [props.game, props.motion, props.allowed, props.reduced]);
  useEffect(() => scene.current?.preview(props.previewId), [props.previewId]);

  const view = (mode: CameraMode) => scene.current?.view(mode, props.activeColor);
  return <>
    <div className="world-surface" data-board={status} ref={container} />
    {status === "loading" && <div className="world-notice" role="status">正在组装空港…</div>}
    {status === "error" && <div className="world-notice" role="status">
      三维棋盘加载失败，仍可用下方按钮走棋。 <button onClick={() => setVersion(version + 1)}>重载棋盘</button>
    </div>}
    <div className="camera-tools" aria-label="棋盘视角">
      <button type="button" title="聚焦当前机队" aria-label="聚焦当前机队" onClick={() => view("focus")} disabled={status !== "ready"}><Crosshair /></button>
      <button type="button" title="俯视棋盘" aria-label="俯视棋盘" onClick={() => view("top")} disabled={status !== "ready"}><ScanLine /></button>
      <button type="button" title="恢复默认视角" aria-label="恢复默认视角" onClick={() => view("orbit")} disabled={status !== "ready"}><House /></button>
    </div>
  </>;
}
