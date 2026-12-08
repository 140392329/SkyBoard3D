import { z } from "zod";
import { COLORS } from "@skyboard/rules";
import type { GameEvent, GameState, Player } from "@skyboard/rules";

export const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const NAME_LIMIT = 24;
export const CHAT_LIMIT = 160;
const printable = (max: number) => z.string().max(max * 2).transform(text => text.trim().normalize("NFC"))
  .pipe(z.string().min(1).max(max).refine(text => !/[\p{Cc}\p{Cf}]/u.test(text)));
const roomCode = z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{6}$/);
const command = z.object({ commandId: z.string().regex(/^[\w-]{1,72}$/) }).strict();
const revision = command.extend({ expectedRevision: z.number().int().nonnegative().safe() });

export const sessionSchema = z.object({
  roomCode,
  playerId: z.string().uuid(),
  resumeToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/)
}).strict();
export type Session = z.output<typeof sessionSchema>;

export const commandSchemas = {
  "room:create": command.extend({ name: printable(NAME_LIMIT), color: z.enum(COLORS) }),
  "room:join": command.extend({ name: printable(NAME_LIMIT), color: z.enum(COLORS), roomCode }),
  "room:resume": command.merge(sessionSchema),
  "room:leave": command,
  "player:color": revision.extend({ color: z.enum(COLORS) }),
  "player:ready": revision.extend({ ready: z.boolean() }),
  "game:start": revision,
  "game:roll": revision,
  "game:move": revision.extend({ pieceId: z.string().regex(/^(red|yellow|green|blue)-[1-4]$/) }),
  "game:rematch": revision,
  "chat:send": command.extend({ text: printable(CHAT_LIMIT) })
};

export type CommandName = keyof typeof commandSchemas;
export type CommandInput<K extends CommandName> = Omit<z.input<(typeof commandSchemas)[K]>, "commandId">;
export type Command = {
  [K in CommandName]: { name: K; body: z.output<(typeof commandSchemas)[K]> }
}[CommandName];

export interface PublicPlayer extends Player {
  ready: boolean;
  connected: boolean;
  automated: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  name: string;
  text: string;
  sentAt: number;
}

export interface RoomSnapshot {
  roomCode: string;
  revision: number;
  hostId: string;
  players: PublicPlayer[];
  game: GameState | null;
  messages: ChatMessage[];
}

export interface CommandAck {
  commandId: string;
  revision: number;
  duplicate?: boolean;
  session?: Session;
}

export interface CommandError {
  commandId: string;
  code: string;
  message: string;
  snapshot?: RoomSnapshot;
}

export interface ServerEvents {
  "room:snapshot": (room: RoomSnapshot) => void;
  "game:snapshot": (game: GameState) => void;
  "game:event": (event: GameEvent) => void;
  "chat:message": (message: ChatMessage) => void;
  "command:ack": (ack: CommandAck) => void;
  "command:error": (error: CommandError) => void;
}

export type ClientEvents = { [K in CommandName]: (data: unknown) => void };
