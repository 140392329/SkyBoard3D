import type { GameEvent } from "@skyboard/rules";

export interface Motion {
  event: GameEvent;
  at: number;
}

export function animationMs(event: GameEvent) {
  return event.kind === "roll" ? 640 : 570 + event.move.path.length * 58;
}

export function note(event: GameEvent, history: readonly Motion[]): Motion[] {
  return [{ event, at: performance.now() }, ...history].slice(0, 16);
}

let audio: AudioContext | undefined;

export function armSound(enabled: boolean) {
  if (!enabled || typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume().catch(() => {});
}

export function playSound(event: GameEvent) {
  const context = audio;
  if (!context || context.state !== "running") return;
  const start = context.currentTime;
  const notes = event.kind === "roll" ? [230, 338] : [523.25, 659.25, 783.99];
  notes.forEach((pitch, index) => {
    const tone = context.createOscillator();
    const gain = context.createGain();
    const time = start + index * 0.064;
    tone.type = "sine";
    tone.frequency.value = pitch;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.exponentialRampToValueAtTime(0.064, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
    tone.connect(gain).connect(context.destination);
    tone.start(time);
    tone.stop(time + 0.135);
  });
}
