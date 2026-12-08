import { ArrowLeft, Plane } from "lucide-react";
import { COLORS } from "@skyboard/rules";
import type { Color } from "@skyboard/rules";
import type { RoomSnapshot } from "@skyboard/protocol";
import { hangar } from "./art";
import { COLOR_NAMES } from "./palette";
import { ColorPicker, RoomCode, colorStyle } from "./ui";

interface Props {
  room: RoomSnapshot;
  playerId: string;
  connected: boolean;
  pending: boolean;
  warning: string;
  back: () => void;
  choose: (color: Color) => void;
  ready: (value: boolean) => void;
  start: () => void;
}

export function RoomLobby({ room, playerId, connected, pending, warning, back, choose, ready, start }: Props) {
  const pilot = room.players.find(player => player.id === playerId)!;
  const isHost = room.hostId === playerId;
  const blocked = pending || !connected;
  const canStart = room.players.length >= 2 && room.players.every(player => player.ready && player.connected);
  return <main className="waiting-shell">
    <div className="game-titlebar">
      <button className="back-button quiet" onClick={back}><ArrowLeft size={19} />大厅</button>
      <h1>联机机库</h1><RoomCode code={room.roomCode} />
    </div>
    <section className="waiting-card">
      <div className="waiting-head"><img src={hangar} alt="" /><div><h2>准备起飞</h2>
        <p>{connected ? "分享房间码。至少两支机队全部准备后，房主可开局。" : "正在恢复联机房间…"}</p>
      </div></div>
      <div className="seat-grid">
        {COLORS.map(color => {
          const player = room.players.find(seat => seat.color === color);
          return <div className={"waiting-seat" + (player ? "" : " empty")} key={color} style={colorStyle(color)}>
            <span className="pilot-symbol"><Plane size={16} /></span><div>
              <b>{player?.name ?? COLOR_NAMES[color]}</b>
              <p>{player ? [player.id === room.hostId && "房主", player.id === playerId && "你",
                player.connected ? player.ready ? "已准备" : "未准备" : "等待重连"].filter(Boolean).join(" · ") : "空闲机位"}</p>
            </div>
          </div>;
        })}
      </div>
      <div className="waiting-actions">
        <ColorPicker selected={pilot.color} choose={color => { if (!blocked && color !== pilot.color) choose(color); }}
          unavailable={blocked ? COLORS : room.players.filter(player => player.id !== playerId).map(player => player.color)} />
        <div className="waiting-buttons">
          <button className={isHost ? "secondary" : "primary"} onClick={() => ready(!pilot.ready)} disabled={blocked}>
            {pilot.ready ? "取消准备" : "准备起飞"}
          </button>
          {isHost && <button className="primary" onClick={start} disabled={blocked || !canStart}>开始对局</button>}
        </div>
      </div>
      {warning && <p className="form-error" role="alert">{warning}</p>}
    </section>
  </main>;
}
