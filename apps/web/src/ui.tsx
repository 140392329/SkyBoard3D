import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { BookOpen, Check, Copy, Plane, X } from "lucide-react";
import { COLORS } from "@skyboard/rules";
import type { Color } from "@skyboard/rules";
import { PALETTE, COLOR_NAMES } from "./palette";
import { settings } from "./art";

export function colorStyle(color: Color): CSSProperties {
  return { "--squadron": PALETTE[color] } as CSSProperties;
}

export interface Preferences {
  reduced: boolean;
  sound: boolean;
}

export function Header({ rules, prefs, leave }: { rules: () => void; prefs: () => void; leave?: () => void }) {
  const wordmark = <><span className="brand-mark"><Plane strokeWidth={2.4} /></span><span>SkyBoard <b>3D</b></span></>;
  return <header className="masthead">
    {leave ? <button className="brand" onClick={leave} aria-label="返回大厅">{wordmark}</button> : <div className="brand">{wordmark}</div>}
    <div className="header-actions">
      <button className="quiet" onClick={rules}><BookOpen size={17} /><span>游戏规则</span></button>
      <button className="quiet settings-button" aria-label="设置" onClick={prefs}><img src={settings} alt="" /></button>
    </div>
  </header>;
}

export function ColorPicker({ selected, choose, unavailable = [] }: {
  selected: Color; choose: (color: Color) => void; unavailable?: readonly Color[];
}) {
  return <div className="color-picker" role="group" aria-label="机队颜色">
    {COLORS.map(color => <button key={color} type="button" title={COLOR_NAMES[color]} aria-label={COLOR_NAMES[color]}
      aria-pressed={selected === color} className="color-choice" style={colorStyle(color)}
      disabled={unavailable.includes(color)} onClick={() => choose(color)}>
      <span>{selected === color && <Plane size={16} strokeWidth={2.5} />}</span>
    </button>)}
  </div>;
}

export function RoomCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const text = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  function selectCode() {
    if (!text.current) return;
    const range = document.createRange();
    range.selectNodeContents(text.current);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  }
  return <button className="room-code" type="button" title="复制房间码" aria-label="复制房间码" onClick={() => {
    if (navigator.clipboard) void navigator.clipboard.writeText(code).then(() => setCopied(true)).catch(selectCode);
    else selectCode();
  }}>
    <span>房间码</span><b data-room-code={code} ref={text}>{code}</b>{copied ? <Check size={16} /> : <Copy size={16} />}
  </button>;
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog aria-labelledby={titleId} ref={ref} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="dialog-title"><h2 id={titleId}>{title}</h2><button className="quiet" onClick={close} aria-label="关闭"><X size={20} /></button></div>
    {children}
  </dialog>;
}

export function Rules({ close }: { close: () => void }) {
  return <Dialog title="经典飞行棋" close={close}>
    <ol className="rules-list">
      <li><b>掷到 6 就能起飞。</b>也可移动已在途的飞机，随后再掷一次。没有合法走法时自动处理回合。</li>
      <li><b>落在同色公共格，前跳四格。</b>跨入终点航道时不跳格。</li>
      <li><b>最后落点有异色飞机，就将它们送回机库。</b>同色飞机可叠放，专属航道不会发生击落。</li>
      <li><b>点数超出终点时折返。</b>精确到达终点的飞机才算完成，四架均抵达即可获胜。</li>
    </ol>
  </Dialog>;
}
