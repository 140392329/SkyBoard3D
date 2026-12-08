import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Lobby } from "./Lobby";
import { RoomLobby } from "./RoomLobby";
import { armSound } from "./presentation";
import { Dialog, Header, Rules } from "./ui";
import type { Preferences } from "./ui";
import { LOCAL_PLAYER, useOffline } from "./useOffline";
import { useOnline } from "./useOnline";
import "./styles.css";

const GameView = lazy(() => import("./GameView"));
const PREFS = "skyboard.preferences.v1";

function readPreferences(): Preferences {
  const fallback = { sound: false, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches };
  try {
    const value = JSON.parse(localStorage.getItem(PREFS) ?? "null");
    return { reduced: typeof value?.reduced === "boolean" ? value.reduced : fallback.reduced,
      sound: typeof value?.sound === "boolean" ? value.sound : fallback.sound };
  } catch {
    return fallback;
  }
}

function App() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [dialog, setDialog] = useState<"rules" | "settings" | null>(null);
  const offline = useOffline(preferences.reduced);
  const online = useOnline();
  const { room, session } = online;
  const revision = room?.revision ?? 0;
  useEffect(() => {
    try { localStorage.setItem(PREFS, JSON.stringify(preferences)); } catch { /* Tab preferences are still applied. */ }
  }, [preferences]);

  const back = offline.match ? offline.exit : online.leave;
  const withSound = (action: () => void) => {
    armSound(preferences.sound);
    action();
  };

  return <>
    <Header rules={() => setDialog("rules")} prefs={() => setDialog("settings")}
      leave={offline.match || session ? back : undefined} />
    <Suspense fallback={<main className="game-shell inline-status" role="status">正在准备空港…</main>}>
      {offline.match ? <GameView key={offline.match.game.roomId} game={offline.match.game} history={offline.match.history}
        preferences={preferences} playerId={LOCAL_PLAYER} canAct pending={false} back={offline.exit}
        rollDice={() => withSound(offline.roll)} choose={id => withSound(() => offline.move(id))} rematch={offline.rematch} />
        : room?.game && session ? <GameView key={room.roomCode} game={room.game} history={online.history}
          preferences={preferences} playerId={session.playerId} canAct={online.connected} connected={online.connected}
          pending={online.pending} warning={online.warning} room={room} back={online.leave}
          rollDice={() => withSound(() => online.send("game:roll", { expectedRevision: revision }))}
          choose={pieceId => withSound(() => online.send("game:move", { pieceId, expectedRevision: revision }))}
          rematch={room.hostId === session.playerId && online.connected && !online.pending
            ? () => online.send("game:rematch", { expectedRevision: revision }) : undefined}
          sendChat={text => online.send("chat:send", { text })} />
        : room && session ? <RoomLobby room={room} playerId={session.playerId} connected={online.connected} pending={online.pending}
          warning={online.warning} back={online.leave}
          choose={color => online.send("player:color", { color, expectedRevision: revision })}
          ready={ready => online.send("player:ready", { ready, expectedRevision: revision })}
          start={() => withSound(() => online.send("game:start", { expectedRevision: revision }))} />
        : session ? <main className="game-shell waiting-card"><p role="status">{online.warning || "正在恢复联机房间…"}</p>
          <button className="quiet" onClick={online.leave}>返回大厅</button></main>
        : <Lobby pending={online.pending} warning={online.warning}
          offline={setup => withSound(() => offline.start(setup))}
          create={({ name, color }) => online.send("room:create", { name, color })}
          join={({ name, color }, roomCode) => online.send("room:join", { name, color, roomCode })} />}
    </Suspense>
    {dialog === "rules" && <Rules close={() => setDialog(null)} />}
    {dialog === "settings" && <Dialog title="飞行设置" close={() => setDialog(null)}>
      <label className="setting-row">减少动态
        <input type="checkbox" checked={preferences.reduced} onChange={event => setPreferences({ ...preferences, reduced: event.target.checked })} />
      </label>
      <label className="setting-row">游戏音效
        <input type="checkbox" checked={preferences.sound} onChange={event => {
          armSound(event.target.checked);
          setPreferences({ ...preferences, sound: event.target.checked });
        }} />
      </label>
    </Dialog>}
  </>;
}

createRoot(document.getElementById("root")!).render(<App />);
