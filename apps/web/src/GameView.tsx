import { useEffect, useState } from "react";
import { Activity, ArrowLeft, ChevronRight, MessageCircle, Plane, Radio, Send } from "lucide-react";
import { COLORS, FINISH, HANGAR } from "@skyboard/rules";
import type { GameEvent, GameState, Player } from "@skyboard/rules";
import { CHAT_LIMIT } from "@skyboard/protocol";
import type { RoomSnapshot } from "@skyboard/protocol";
import { chat as chatIcon, dice, trophy } from "./art";
import { GameBoard } from "./GameBoard";
import { animationMs, playSound } from "./presentation";
import type { Motion } from "./presentation";
import { colorStyle, RoomCode } from "./ui";
import type { Preferences } from "./ui";

interface Props {
  game: GameState;
  history: Motion[];
  playerId: string;
  preferences: Preferences;
  canAct: boolean;
  pending: boolean;
  warning?: string;
  room?: RoomSnapshot;
  connected?: boolean;
  sendChat?: (text: string) => void;
  rollDice: () => void;
  choose: (pieceId: string) => void;
  back: () => void;
  rematch?: () => void;
}

function Pilots({ game, me, room }: { game: GameState; me: string; room?: RoomSnapshot }) {
  return <div className="pilot-hud">
    {COLORS.map((color, index) => {
      const player = game.players.find(player => player.color === color);
      if (!player) return null;
      const pieces = game.pieces.filter(piece => piece.color === color);
      const status = room?.players.find(seat => seat.id === player.id);
      const home = pieces.filter(piece => piece.finished).length;
      const you = player.id === me;
      return <div className={"pilot-card pilot-" + index + (game.activePlayerId === player.id ? " active" : "")}
        style={colorStyle(color)} key={color} aria-label={player.name + "，" + home + " 架抵达"}>
        <span className="pilot-symbol"><Plane size={15} strokeWidth={2.7} /></span>
        <div className="pilot-info"><b title={player.name}>{player.name}</b>
          <div className="pilot-dots" aria-hidden="true">
            {pieces.map(piece => <i key={piece.id} data-piece-state={piece.finished ? "arrived" : piece.relativeIndex === HANGAR ? "hangar" : "flying"} />)}
          </div>
        </div>
        {you ? <small>你</small> : status && !status.connected && <small>{status.automated ? "托管" : "离线"}</small>}
      </div>;
    })}
  </div>;
}

function eventLabel(event: GameEvent) {
  if (event.kind === "roll") return "掷出 " + event.dice + " 点" + (event.skipped ? " · 无走法" : "");
  const { move } = event;
  const unit = move.pieceId.split("-")[1] + " 号机";
  if (move.captured.length) return unit + "击落 " + move.captured.length + " 架飞机";
  if (move.from === HANGAR) return unit + "起飞";
  if (move.to === FINISH) return unit + "抵达终点";
  return unit + (move.jumped ? "同色跳格" : "沿航路飞行");
}

function FlightLog({ game, history }: { game: GameState; history: Motion[] }) {
  return <div className="log-scroll">
    {history.length === 0 && <div className="empty-log"><Radio size={22} /><p>等待第一次掷骰</p></div>}
    {history.map(({ event }) => {
      const player = game.players.find(pilot => pilot.id === event.playerId);
      return <div className="log-entry" key={event.revision} style={player && colorStyle(player.color)}>
        <span className="log-dot" /><div><b>{player?.name}</b><p>{eventLabel(event)}</p></div>
      </div>;
    })}
  </div>;
}

function Chat({ room, send, pending, connected }: {
  room: RoomSnapshot; send: (text: string) => void; pending: boolean; connected: boolean;
}) {
  const [message, setMessage] = useState("");
  const dispatch = (text: string) => {
    if (!connected || pending || !text.trim()) return;
    send(text.trim());
    setMessage("");
  };
  return <div className="chat">
    <div className="log-scroll" role="log" aria-label="房间聊天">
      {room.messages.length === 0 && <div className="empty-log"><img src={chatIcon} width={37} height={37} alt="" /><p>向机友打个招呼</p></div>}
      {[...room.messages].reverse().map(entry => <div className="log-entry" key={entry.id}>
        <div><b>{entry.name}</b><p>{entry.text}</p></div>
      </div>)}
    </div>
    <div className="reactions" aria-label="快捷表情">{["👋", "✈️", "🎲", "🎉"].map(emoji =>
      <button className="quiet" key={emoji} type="button" onClick={() => dispatch(emoji)} disabled={pending || !connected}>{emoji}</button>
    )}</div>
    <form className="chat-form" onSubmit={event => { event.preventDefault(); dispatch(message); }}>
      <input aria-label="聊天内容" placeholder="给机友留言" value={message} maxLength={CHAT_LIMIT} onChange={event => setMessage(event.target.value)} />
      <button className="quiet" type="submit" aria-label="发送聊天" disabled={pending || !connected || !message.trim()}><Send size={17} /></button>
    </form>
  </div>;
}

function Sidebar({ game, history, room, send, connected, pending }: {
  game: GameState; history: Motion[]; room?: RoomSnapshot; send?: (text: string) => void; connected: boolean; pending: boolean;
}) {
  const [tab, setTab] = useState<"log" | "chat">("log");
  return <aside className="flight-sidebar">
    <div className="sidebar-tabs">
      <button aria-pressed={tab === "log"} onClick={() => setTab("log")}><Activity size={17} />飞行记录</button>
      {room && <button aria-pressed={tab === "chat"} onClick={() => setTab("chat")}><MessageCircle size={17} />聊天</button>}
    </div>
    {tab === "chat" && room && send ? <Chat room={room} send={send} connected={connected} pending={pending} />
      : <FlightLog game={game} history={history} />}
    <div className="log-footer"><i />{room ? connected ? "房间已连接" : "正在恢复连接" : "离线对局"}</div>
  </aside>;
}

function Winner({ player, me, back, rematch }: {
  player: Player; me: string; back: () => void; rematch?: () => void;
}) {
  return <div className="win-backdrop">
    <div className="win-card" role="status" style={colorStyle(player.color)}>
      <img src={trophy} alt="" />
      <p>{player.id === me ? "你赢了" : player.name + "获胜"}</p>
      <h2>全员抵达</h2>
      <div className="win-actions"><button className="secondary" onClick={back}>回大厅</button>
        {rematch && <button className="primary" onClick={rematch}>再飞一局<ChevronRight size={17} /></button>}</div>
    </div>
  </div>;
}

export default function GameView(props: Props) {
  const { game, playerId, preferences, history, room, canAct, pending } = props;
  const [settled, setSettled] = useState(-1);
  const [preview, setPreview] = useState<string | null>(null);
  const latest = history[0];
  const motion = !preferences.reduced && settled !== game.revision && latest?.event.revision === game.revision ? latest : null;
  useEffect(() => {
    if (!motion) return;
    const remaining = animationMs(motion.event) + motion.at - performance.now();
    const timer = window.setTimeout(() => setSettled(motion.event.revision), Math.max(remaining, 0));
    return () => window.clearTimeout(timer);
  }, [motion]);
  useEffect(() => {
    if (latest && preferences.sound) playSound(latest.event);
  }, [latest, preferences.sound]);

  const active = game.players.find(pilot => pilot.id === game.activePlayerId)!;
  const winner = game.players.find(pilot => pilot.id === game.winnerId);
  const mine = active.id === playerId;
  const available = canAct && mine && !pending && !motion;
  const allowRoll = available && game.phase === "await_roll";
  const allowMove = available && game.phase === "await_move";
  const connected = props.connected ?? true;
  const isAway = room?.players.some(seat => seat.id === active.id && !seat.connected && !seat.automated);
  const instruction = room && !connected ? "正在重连，请稍候" :
    winner ? winner.name + " 的四架飞机全部抵达" :
    motion ? motion.event.kind === "roll" ? "骰子正在滚动…" : "飞机正在沿航路飞行…" :
    pending ? "指令发送中…" :
    isAway ? "等待机友重连" :
    !mine ? active.name + " 行动中" :
    allowMove ? "点选高亮飞机，也可用下方按钮" : "掷到 6 可让一架飞机起飞";

  return <main className="game-shell" data-testid="game" data-revision={game.revision} data-phase={game.phase}>
    <div className="game-titlebar">
      <button className="back-button quiet" onClick={props.back}><ArrowLeft size={19} /><span>大厅</span></button>
      <h1>经典飞行棋</h1>
      {room ? <RoomCode code={room.roomCode} /> : <span className="match-mode"><i />单机模式</span>}
    </div>
    <div className="game-grid">
      <div className="game-table">
        <section className="arena" aria-label="飞行棋盘">
          <GameBoard game={game} motion={motion} allowed={allowMove} reduced={preferences.reduced}
            activeColor={active.color} previewId={allowMove ? preview : null} choose={id => { if (allowMove) props.choose(id); }} />
          <Pilots game={game} me={playerId} room={room} />
          <div className="gesture-hint"><span className="mouse-hint">拖动旋转 · 滚轮缩放</span><span className="touch-hint">单指旋转 · 双指缩放</span></div>
          {winner && !motion && <Winner player={winner} me={playerId} back={props.back} rematch={props.rematch} />}
        </section>
        <section className="action-dock" aria-label="回合操作" style={colorStyle(active.color)}>
          <div className="turn-status" aria-live="polite">
            <span className="turn-eyebrow"><i />{winner ? "对局结束" : "当前回合"}</span>
            <b>{winner ? "飞行完成" : mine ? "轮到你了" : active.name}</b>
            <p>{instruction}</p>
          </div>
          <div className="turn-actions">
            {motion && <button className="quiet skip-button" onClick={() => setSettled(game.revision)}>跳过动画</button>}
            {game.dice !== null && <span className="dice-value" aria-label={"骰点 " + game.dice}>{game.dice}<small>点</small></span>}
            {game.phase === "await_roll" && <button className="primary roll-button" disabled={!allowRoll} onClick={props.rollDice}><img src={dice} alt="" />掷骰</button>}
            {game.phase === "await_move" && <div className="move-actions" aria-label="合法飞机">
              {game.legalMoves.map(move => <button className="secondary move-button" data-piece-id={move.pieceId}
                key={move.pieceId} disabled={!allowMove} onMouseEnter={() => setPreview(move.pieceId)} onMouseLeave={() => setPreview(null)}
                onFocus={() => setPreview(move.pieceId)} onBlur={() => setPreview(null)} onClick={() => props.choose(move.pieceId)}>
                <Plane size={15} />{move.pieceId.split("-")[1]} 号
              </button>)}
            </div>}
          </div>
        </section>
        {props.warning && <p className="form-error" role="alert">{props.warning}</p>}
      </div>
      <Sidebar game={game} history={history} room={room} send={props.sendChat} connected={connected} pending={pending} />
    </div>
  </main>;
}
