import { useState } from "react";
import { ArrowRight, Gamepad2, Radio, UsersRound } from "lucide-react";
import { NAME_LIMIT } from "@skyboard/protocol";
import type { Color } from "@skyboard/rules";
import { hangar, hero, plane } from "./art";
import { ColorPicker } from "./ui";
import type { FlightSetup } from "./useOffline";

interface Props {
  offline: (setup: FlightSetup) => void;
  create: (setup: FlightSetup) => void;
  join: (setup: FlightSetup, code: string) => void;
  pending: boolean;
  warning: string;
}

export function Lobby({ offline, create, join, pending, warning }: Props) {
  const [mode, setMode] = useState<"offline" | "online">("offline");
  const [name, setName] = useState("");
  const [color, setColor] = useState<Color>("blue");
  const [seats, setSeats] = useState(4);
  const [code, setCode] = useState("");
  const setup = { name: name.trim() || "飞行员", color, seats };
  return <main className="lobby-shell">
    <section className="hero" aria-labelledby="lobby-title">
      <img src={hero} className="hero-art" fetchPriority="high" alt="阳光下由四色航路相连的浮空机场群" />
      <div className="hero-copy">
        <h1 id="lobby-title">天空飞行棋<span>.</span></h1>
        <p>掷骰起飞，穿过云端航路。让你的四架飞机率先抵达终点。</p>
      </div>
      <div className="launch-card">
        <div className="launch-tabs" aria-label="对局方式">
          <button aria-pressed={mode === "offline"} onClick={() => setMode("offline")}><Gamepad2 size={19} />单机飞行</button>
          <button aria-pressed={mode === "online"} onClick={() => setMode("online")}><Radio size={18} />联机房间</button>
        </div>
        <form className="launch-form" onSubmit={event => {
          event.preventDefault();
          if (pending) return;
          if (mode === "offline") offline(setup);
          else if (code.length === 6) join(setup, code);
          else if (code.length === 0) create(setup);
        }}>
          <label className="name-field"><span>飞行员昵称</span><input value={name} maxLength={NAME_LIMIT} placeholder="飞行员" onChange={event => setName(event.target.value)} /></label>
          <div className="setup-row"><span>机队颜色</span><ColorPicker selected={color} choose={setColor} /></div>
          {mode === "offline" ? <>
            <div className="setup-row"><span><UsersRound size={16} />机队数量</span><div className="seat-picker" role="group" aria-label="机队数量">
              {[2, 3, 4].map(count => <button type="button" aria-pressed={count === seats} key={count} onClick={() => setSeats(count)}>{count} 队</button>)}
            </div></div>
            <button className="primary launch-button" type="submit"><img src={plane} alt="" /><span>开始飞行</span><ArrowRight size={19} /></button>
          </> : <>
            <label className="name-field"><span>邀请码</span><input className="code-input" value={code} maxLength={6}
              onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ""))} placeholder="输入 6 位房间码" autoCapitalize="characters" /></label>
            <div className="launch-online">
              <button className="secondary" type="button" disabled={pending} onClick={() => create(setup)}>
                <img src={hangar} alt="" />创建房间
              </button>
              <button className="primary" type="submit" disabled={pending || code.length !== 6}>加入房间<ArrowRight size={17} /></button>
            </div>
          </>}
          {pending && mode === "online" && <p className="inline-status" role="status">正在连接空港…</p>}
          {warning && mode === "online" && <p className="form-error" role="alert">{warning}</p>}
        </form>
      </div>
    </section>
  </main>;
}
