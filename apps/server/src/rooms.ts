import { randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { chooseAiMove, COLORS, createGame, move, roll, RuleError } from "@skyboard/rules";
import type { Color, GameState, Player, Transition } from "@skyboard/rules";
import { commandSchemas, ROOM_ALPHABET } from "@skyboard/protocol";
import type {
  ChatMessage, ClientEvents, Command, CommandAck, CommandName, PublicPlayer,
  RoomSnapshot, ServerEvents, Session
} from "@skyboard/protocol";

interface Seat {
  player: PublicPlayer;
  socketId?: string;
  token: string;
  commands: Set<string>;
  chatAt: number;
  lease?: NodeJS.Timeout;
}

interface Room {
  code: string;
  revision: number;
  hostId: string;
  seats: Map<string, Seat>;
  game: GameState | null;
  messages: ChatMessage[];
  botTimer?: NodeJS.Timeout;
  idleTimer?: NodeJS.Timeout;
}

export interface ClientData {
  session?: Pick<Session, "roomCode" | "playerId">;
  handshake?: { name: CommandName; ack: CommandAck };
  bucket?: { tokens: number; at: number };
}

type RoomServer = Server<ClientEvents, ServerEvents, Record<string, never>, ClientData>;
type RoomSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, ClientData>;

interface Options {
  leaseMs?: number;
  botDelay?: number;
  rollDie?: () => number;
}

class RoomError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

const MAX_ROOMS = 500;
const IDLE_MS = 15 * 60_000;
const COMMAND_MEMORY = 128;

function publicState(room: Room): RoomSnapshot {
  return {
    roomCode: room.code,
    revision: room.revision,
    hostId: room.hostId,
    players: [...room.seats.values()].map(seat => seat.player),
    game: room.game,
    messages: room.messages
  };
}

function remember(seat: Seat, id: string) {
  seat.commands.add(id);
  if (seat.commands.size > COMMAND_MEMORY) seat.commands.delete(seat.commands.values().next().value!);
}

function rateLimit(data: ClientData) {
  const now = Date.now();
  const old = data.bucket ?? { tokens: 18, at: now };
  const tokens = Math.min(18, old.tokens + Math.max(0, now - old.at) / 200);
  data.bucket = { tokens: Math.max(0, tokens - 1), at: now };
  if (tokens < 1) throw new RoomError("rate", "操作过快，请稍候");
}

function sessionOf(room: Room, seat: Seat): Session {
  return { roomCode: room.code, playerId: seat.player.id, resumeToken: seat.token };
}

export function installRooms(io: RoomServer, options: Options = {}) {
  const rooms = new Map<string, Room>();
  const leaseMs = options.leaseMs ?? 120_000;
  const botDelay = options.botDelay ?? 1050;
  const rollDie = options.rollDie ?? (() => randomInt(1, 7));
  let closing = false;

  function disposeRoom(room: Room) {
    clearTimeout(room.botTimer);
    clearTimeout(room.idleTimer);
    for (const seat of room.seats.values()) clearTimeout(seat.lease);
    rooms.delete(room.code);
  }

  function publish(room: Room, transition?: Transition) {
    room.revision += 1;
    if (transition) {
      room.game = { ...transition.state, revision: room.revision };
      io.to(room.code).emit("game:event", { ...transition.event, revision: room.revision });
    }
    if (room.game) io.to(room.code).emit("game:snapshot", room.game);
    io.to(room.code).emit("room:snapshot", publicState(room));
    schedule(room);
  }

  function schedule(room: Room) {
    clearTimeout(room.botTimer);
    room.botTimer = undefined;
    if (closing) return;
    const anyConnected = [...room.seats.values()].some(seat => seat.player.connected);
    if (anyConnected) {
      clearTimeout(room.idleTimer);
      room.idleTimer = undefined;
    } else {
      room.idleTimer ??= setTimeout(() => disposeRoom(room), IDLE_MS);
      room.idleTimer.unref();
    }
    const game = room.game;
    if (!anyConnected || !game || game.phase === "finished" || !room.seats.get(game.activePlayerId)?.player.automated) return;
    room.botTimer = setTimeout(() => {
      if (room.game !== game || !room.seats.get(game.activePlayerId)?.player.automated) return;
      const transition = game.phase === "await_roll" ? roll(game, game.activePlayerId, rollDie()) :
        move(game, game.activePlayerId, chooseAiMove(game.legalMoves).pieceId);
      publish(room, transition);
    }, botDelay);
    room.botTimer.unref();
  }

  function removeSeat(room: Room, seat: Seat) {
    clearTimeout(seat.lease);
    room.seats.delete(seat.player.id);
    if (room.seats.size === 0) {
      disposeRoom(room);
      return;
    }
    if (room.hostId === seat.player.id) {
      room.hostId = ([...room.seats.values()].find(other => other.player.connected) ?? room.seats.values().next().value!).player.id;
    }
    publish(room);
  }

  function release(room: Room, seat: Seat, leaving: boolean) {
    seat.socketId = undefined;
    seat.player.connected = false;
    if (closing) return;
    if (leaving && !room.game) {
      removeSeat(room, seat);
      return;
    }
    clearTimeout(seat.lease);
    seat.lease = setTimeout(() => {
      if (seat.player.connected) return;
      if (!room.game) removeSeat(room, seat);
      else {
        seat.player.automated = true;
        if (room.hostId === seat.player.id) {
          room.hostId = [...room.seats.values()].find(other => other.player.connected)?.player.id ?? room.hostId;
        }
        publish(room);
      }
    }, leaving ? 0 : leaseMs);
    seat.lease.unref();
    publish(room);
  }

  function membership(socket: RoomSocket) {
    const binding = socket.data.session;
    const room = binding && rooms.get(binding.roomCode);
    const seat = room && room.seats.get(binding.playerId);
    return room && seat?.socketId === socket.id ? { room, seat } : undefined;
  }

  function locate(code: string): Room {
    const room = rooms.get(code);
    if (!room) throw new RoomError("room_missing", "找不到该房间，房间可能已经关闭");
    return room;
  }

  function bind(socket: RoomSocket, room: Room, seat: Seat, name: CommandName, commandId: string) {
    if (seat.socketId && socket.id !== seat.socketId) {
      const previous = io.sockets.sockets.get(seat.socketId);
      if (previous) {
        previous.data.session = undefined;
        previous.disconnect(true);
      }
    }
    clearTimeout(seat.lease);
    seat.lease = undefined;
    seat.socketId = socket.id;
    seat.player.connected = true;
    seat.player.automated = false;
    socket.data.session = { roomCode: room.code, playerId: seat.player.id };
    void socket.join(room.code);
    const ack = { commandId, revision: room.revision + 1, session: sessionOf(room, seat) };
    socket.data.handshake = { name, ack };
    socket.emit("command:ack", ack);
    publish(room);
  }

  function addSeat(room: Room, name: string, preferred: Color) {
    const used = new Set([...room.seats.values()].map(seat => seat.player.color));
    const color = used.has(preferred) ? COLORS.find(candidate => !used.has(candidate)) : preferred;
    if (!color) throw new RoomError("full", "机位已满");
    const player: PublicPlayer = { id: randomUUID(), color, name, kind: "human", connected: false, ready: false, automated: false };
    const seat: Seat = { player, token: randomBytes(32).toString("base64url"), commands: new Set(), chatAt: 0 };
    room.seats.set(player.id, seat);
    return seat;
  }

  function handshake(socket: RoomSocket, message: Extract<Command, { name: "room:create" | "room:join" | "room:resume" }>) {
    const previous = socket.data.handshake;
    if (previous?.name === message.name && previous.ack.commandId === message.body.commandId) {
      socket.emit("command:ack", { ...previous.ack, duplicate: true });
      return;
    }
    const current = membership(socket);
    if (message.name === "room:resume") {
      const room = locate(message.body.roomCode);
      const seat = room.seats.get(message.body.playerId);
      if (!seat || !timingSafeEqual(Buffer.from(seat.token), Buffer.from(message.body.resumeToken))) {
        throw new RoomError("session", "重连凭证已失效");
      }
      if (current && current.seat !== seat) throw new RoomError("joined", "请先退出当前房间");
      bind(socket, room, seat, message.name, message.body.commandId);
      return;
    }
    if (current) throw new RoomError("joined", "请先退出当前房间");
    if (message.name === "room:join") {
      const room = locate(message.body.roomCode);
      if (room.game) throw new RoomError("started", "本局已经起飞，等待下一局");
      bind(socket, room, addSeat(room, message.body.name, message.body.color), message.name, message.body.commandId);
      return;
    }
    if (rooms.size >= MAX_ROOMS) throw new RoomError("capacity", "房间服务暂时繁忙");
    let code: string;
    do {
      code = Array.from({ length: 6 }, () => ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)]).join("");
    } while (rooms.has(code));
    const room: Room = { code, revision: 0, hostId: "", seats: new Map(), game: null, messages: [] };
    const seat = addSeat(room, message.body.name, message.body.color);
    room.hostId = seat.player.id;
    rooms.set(room.code, room);
    bind(socket, room, seat, message.name, message.body.commandId);
  }

  function requireLobby(room: Room) {
    if (room.game) throw new RoomError("started", "当前对局已开始");
  }

  function requireGame(room: Room) {
    if (!room.game) throw new RoomError("phase", "请先开始对局");
    return room.game;
  }

  function requireHost(room: Room, seat: Seat) {
    if (room.hostId !== seat.player.id) throw new RoomError("host", "此操作需要房主执行");
  }

  function execute(socket: RoomSocket, message: Command) {
    if (message.name === "room:create" || message.name === "room:join" || message.name === "room:resume") {
      handshake(socket, message);
      return;
    }
    const auth = membership(socket);
    if (!auth) throw new RoomError("session", "请先加入房间");
    const { room, seat } = auth;
    const { commandId } = message.body;
    if (seat.commands.has(commandId)) {
      socket.emit("command:ack", { commandId, revision: room.revision, duplicate: true });
      return;
    }
    if ("expectedRevision" in message.body && room.revision !== message.body.expectedRevision) {
      throw new RoomError("stale", "房间状态已更新，请重试");
    }
    switch (message.name) {
      case "room:leave":
        socket.data.session = undefined;
        socket.data.handshake = undefined;
        void socket.leave(room.code);
        release(room, seat, true);
        break;
      case "player:color":
        requireLobby(room);
        if ([...room.seats.values()].some(other => other !== seat && other.player.color === message.body.color)) {
          throw new RoomError("color_used", "该颜色已被其他机友选择");
        }
        seat.player.color = message.body.color;
        seat.player.ready = false;
        publish(room);
        break;
      case "player:ready":
        requireLobby(room);
        seat.player.ready = message.body.ready;
        publish(room);
        break;
      case "game:start": {
        requireHost(room, seat);
        requireLobby(room);
        const seats = [...room.seats.values()];
        if (seats.length < 2 || seats.some(({ player }) => !player.ready || !player.connected)) {
          throw new RoomError("not_ready", "至少两支机队全部准备后才能起飞");
        }
        room.game = createGame(room.code, seats.map(({ player }): Player => ({
          id: player.id, name: player.name, color: player.color, kind: player.kind
        })), randomInt(seats.length));
        room.game.revision = room.revision + 1;
        publish(room);
        break;
      }
      case "game:roll":
        publish(room, roll(requireGame(room), seat.player.id, rollDie()));
        break;
      case "game:move":
        publish(room, move(requireGame(room), seat.player.id, message.body.pieceId));
        break;
      case "game:rematch":
        requireHost(room, seat);
        if (requireGame(room).phase !== "finished") throw new RoomError("phase", "本局仍在飞行中");
        room.game = null;
        for (const other of [...room.seats.values()]) {
          if (other.player.connected) other.player.ready = false;
          else {
            clearTimeout(other.lease);
            room.seats.delete(other.player.id);
          }
        }
        publish(room);
        break;
      case "chat:send": {
        const timestamp = Date.now();
        if (timestamp - seat.chatAt < 450) throw new RoomError("rate", "消息发送太快，请稍候");
        seat.chatAt = timestamp;
        const chat: ChatMessage = {
          id: randomUUID(), playerId: seat.player.id, name: seat.player.name, text: message.body.text, sentAt: timestamp
        };
        room.messages = [...room.messages.slice(-49), chat];
        io.to(room.code).emit("chat:message", chat);
        break;
      }
    }
    remember(seat, commandId);
    socket.emit("command:ack", { commandId, revision: room.revision });
  }

  io.on("connection", socket => {
    for (const name of Object.keys(commandSchemas) as CommandName[]) {
      socket.on(name, raw => {
        const id = raw && typeof raw === "object" && "commandId" in raw && typeof raw.commandId === "string" ?
          raw.commandId.slice(0, 72) : "";
        try {
          rateLimit(socket.data);
          const parsed = commandSchemas[name].safeParse(raw);
          if (!parsed.success) throw new RoomError("invalid", "指令格式无效，请检查输入");
          execute(socket, { name, body: parsed.data } as Command);
        } catch (error) {
          const auth = membership(socket);
          const expected = error instanceof RoomError || error instanceof RuleError;
          if (!expected) console.error(error);
          socket.emit("command:error", {
            commandId: id,
            code: expected ? error.code : "server",
            message: expected ? error.message : "房间暂时无法处理这条指令",
            ...(auth && { snapshot: publicState(auth.room) })
          });
        }
      });
    }
    socket.on("disconnect", () => {
      const auth = membership(socket);
      if (auth) release(auth.room, auth.seat, false);
    });
  });
  return () => {
    closing = true;
    for (const room of rooms.values()) disposeRoom(room);
  };
}
