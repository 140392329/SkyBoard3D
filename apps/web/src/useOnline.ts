import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { sessionSchema } from "@skyboard/protocol";
import type {
  ClientEvents, CommandInput, CommandName, RoomSnapshot, ServerEvents, Session, CommandAck, CommandError
} from "@skyboard/protocol";
import type { GameEvent } from "@skyboard/rules";
import { note } from "./presentation";
import type { Motion } from "./presentation";

const STORAGE = "skyboard.room.v1";

function savedSession(): Session | null {
  try {
    const value = sessionSchema.safeParse(JSON.parse(sessionStorage.getItem(STORAGE) ?? "null"));
    return value.success ? value.data : null;
  } catch {
    return null;
  }
}

function commandId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

interface Request {
  name: CommandName;
  body: object & { commandId: string };
  timer: number;
  sent: boolean;
}

export function useOnline() {
  const [socket] = useState<Socket<ServerEvents, ClientEvents>>(() => io({ autoConnect: false, timeout: 4500, reconnectionDelayMax: 2500 }));
  const [session, setSession] = useState(savedSession);
  const sessionRef = useRef(session);
  const request = useRef<Request | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [history, setHistory] = useState<Motion[]>([]);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState(false);
  const [warning, setWarning] = useState("");

  const keepSession = useCallback((value: Session | null) => {
    sessionRef.current = value;
    setSession(value);
    try {
      if (value) sessionStorage.setItem(STORAGE, JSON.stringify(value));
      else sessionStorage.removeItem(STORAGE);
    } catch {
      // The current tab can still play if storage is unavailable.
    }
  }, []);

  const clearRequest = useCallback(() => {
    if (request.current) window.clearTimeout(request.current.timer);
    request.current = null;
    setPending(false);
  }, []);

  const clearRoom = useCallback(() => {
    clearRequest();
    keepSession(null);
    setRoom(null);
    setHistory([]);
    socket.disconnect();
  }, [clearRequest, keepSession, socket]);

  const flush = useCallback(() => {
    const packet = request.current;
    if (!packet || packet.sent || !socket.connected) return;
    packet.sent = true;
    socket.emit(packet.name, packet.body);
  }, [socket]);

  const send = useCallback(<K extends CommandName>(name: K, data: CommandInput<K>) => {
    if (request.current) return;
    setPending(true);
    setWarning("");
    const body = { ...data, commandId: commandId() };
    const timer = window.setTimeout(() => {
      if (name === "room:leave") {
        clearRoom();
        return;
      }
      clearRequest();
      setWarning("房间响应超时，请检查连接后重试");
      if (!sessionRef.current) socket.disconnect();
      else if (socket.connected && name !== "room:resume") socket.disconnect().connect();
    }, 8500);
    request.current = { name, body, timer, sent: false };
    if (socket.connected) flush();
    else socket.connect();
  }, [clearRequest, clearRoom, flush, socket]);

  useEffect(() => {
    const connect = () => {
      setConnected(true);
      if (request.current) flush();
      else if (sessionRef.current) {
        setHistory([]);
        send("room:resume", sessionRef.current);
      }
    };
    const disconnect = () => {
      setConnected(false);
      if (request.current?.name === "room:leave") clearRoom();
      else clearRequest();
    };
    const connectError = () => {
      if (sessionRef.current) return;
      clearRequest();
      socket.disconnect();
      setWarning("无法连接房间服务器。单机模式仍可使用。");
    };
    const snapshot = (value: RoomSnapshot) => {
      if (value.roomCode !== sessionRef.current?.roomCode) return;
      setRoom(current => current?.roomCode === value.roomCode && current.revision > value.revision ? current : value);
      if (!value.game) setHistory([]);
    };
    const event = (value: GameEvent) => setHistory(current => current.some(entry => entry.event.revision === value.revision) ? current : note(value, current));
    const ack = (value: CommandAck) => {
      if (request.current?.body.commandId !== value.commandId) return;
      if (request.current.name === "room:leave") {
        clearRoom();
        return;
      }
      if (value.session) keepSession(value.session);
      clearRequest();
    };
    const error = (value: CommandError) => {
      if (request.current?.body.commandId !== value.commandId) return;
      if (value.snapshot) snapshot(value.snapshot);
      if (request.current.name === "room:resume" &&
          (value.code === "room_missing" || value.code === "session")) clearRoom();
      else clearRequest();
      setWarning(value.message);
    };
    socket.on("connect", connect).on("disconnect", disconnect).on("connect_error", connectError);
    socket.on("room:snapshot", snapshot).on("game:event", event).on("command:ack", ack).on("command:error", error);
    socket.on("chat:message", message => setRoom(current => {
      if (!current || current.messages.some(entry => entry.id === message.id)) return current;
      return { ...current, messages: [...current.messages, message].slice(-50) };
    }));
    if (sessionRef.current) socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      if (request.current) window.clearTimeout(request.current.timer);
    };
  }, [socket, clearRequest, clearRoom, keepSession, flush, send]);

  return {
    room, session, history, connected, pending, warning, send,
    leave: () => {
      if (sessionRef.current && socket.connected && !request.current) send("room:leave", {});
      else clearRoom();
    }
  };
}
