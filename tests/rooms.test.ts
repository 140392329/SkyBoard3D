import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { ClientEvents, CommandAck, CommandError, CommandName, RoomSnapshot, ServerEvents } from "@skyboard/protocol";
import { createSkyboardServer } from "../apps/server/src/app";

type Pilot = Socket<ServerEvents, ClientEvents>;

function nextSnapshot(socket: Pilot, check: (room: RoomSnapshot) => boolean = () => true) {
  return new Promise<RoomSnapshot>((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("room:snapshot", receive);
      reject(new Error("No matching room snapshot"));
    }, 3000);
    function receive(room: RoomSnapshot) {
      if (!check(room)) return;
      clearTimeout(timeout);
      socket.off("room:snapshot", receive);
      resolve(room);
    }
    socket.on("room:snapshot", receive);
  });
}

let sequence = 0;
function send(socket: Pilot, name: CommandName, payload: object = {}, commandId = "test-" + (++sequence)) {
  return new Promise<CommandAck | CommandError>((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("No response to " + name));
    }, 3000);
    function cleanup() {
      clearTimeout(timeout);
      socket.off("command:ack", result);
      socket.off("command:error", result);
    }
    function result(response: CommandAck | CommandError) {
      if (response.commandId !== commandId) return;
      cleanup();
      resolve(response);
    }
    socket.on("command:ack", result);
    socket.on("command:error", result);
    socket.emit(name, { ...payload, commandId });
  });
}

function ok(result: CommandAck | CommandError): CommandAck {
  assert.ok(!("code" in result), "command rejected: " + JSON.stringify(result));
  return result;
}

test("rooms validate moves and revisions, keep retries idempotent and restore a pilot", async () => {
  const server = createSkyboardServer({ rollDie: () => 6 });
  const clients: Pilot[] = [];
  await new Promise<void>(resolve => server.http.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + (server.http.address() as AddressInfo).port;
  const client = () => {
    const socket: Pilot = io(url, { reconnection: false, transports: ["websocket"], forceNew: true });
    clients.push(socket);
    return socket;
  };
  const host = client(), guest = client(), other = client();

  try {
    const hostAck = ok(await send(host, "room:create", { name: "Host", color: "blue" }));
    const session = hostAck.session!;
    assert.match(session.roomCode, /^[A-Z2-9]{6}$/);
    const foreign = ok(await send(other, "room:create", { name: "Other", color: "blue" }));
    let foreignSnapshots = 0;
    other.on("room:snapshot", () => { foreignSnapshots += 1; });
    const joined = nextSnapshot(host, room => room.players.length === 2);
    const guestAck = ok(await send(guest, "room:join", { name: "Guest", color: "blue", roomCode: session.roomCode }));
    const lobby = await joined;
    assert.equal(new Set(lobby.players.map(player => player.color)).size, 2);
    assert.ok(!JSON.stringify(lobby).includes(session.resumeToken));
    assert.ok(!JSON.stringify(lobby).includes(guestAck.session!.resumeToken));

    const ready = ok(await send(host, "player:ready", { ready: true, expectedRevision: guestAck.revision }));
    const bothReady = ok(await send(guest, "player:ready", { ready: true, expectedRevision: ready.revision }));
    const started = nextSnapshot(guest, room => room.game !== null);
    ok(await send(host, "game:start", { expectedRevision: bothReady.revision }));
    const before = await started;
    const active = before.game!.activePlayerId === session.playerId ? host : guest;
    const waiting = active === host ? guest : host;
    assert.match(JSON.stringify(await send(waiting, "game:roll", { expectedRevision: before.revision })), /"code":"turn"/);
    assert.match(JSON.stringify(await send(active, "game:roll", { expectedRevision: before.revision - 1 })), /"code":"stale"/);
    const accepted = nextSnapshot(waiting, room => room.game?.phase === "await_move");
    const rollAck = ok(await send(active, "game:roll", { expectedRevision: before.revision }, "same-roll"));
    const rolled = await accepted;
    assert.equal(rolled.game!.dice, 6);
    const duplicate = ok(await send(active, "game:roll", { expectedRevision: before.revision }, "same-roll"));
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.revision, rollAck.revision);
    assert.match(JSON.stringify(await send(active, "game:move", { expectedRevision: rolled.revision, pieceId: "green-1" })), /"code":"move"/);
    const moved = nextSnapshot(waiting, room => room.game?.pieces.some(piece => piece.relativeIndex === 0) ?? false);
    ok(await send(active, "game:move", { expectedRevision: rolled.revision, pieceId: rolled.game!.legalMoves[0].pieceId }));
    const after = await moved;
    assert.equal(after.game!.activePlayerId, before.game!.activePlayerId);

    const message = new Promise<string>(resolve => guest.once("chat:message", entry => resolve(entry.text)));
    ok(await send(host, "chat:send", { text: "<起飞>" }));
    assert.equal(await message, "<起飞>");
    assert.match(JSON.stringify(await send(host, "chat:send", { text: "too fast" })), /"code":"rate"/);

    const left = nextSnapshot(guest, room => room.players.some(player => player.id === session.playerId && !player.connected));
    host.disconnect();
    await left;
    const restored = client();
    const rejoins = nextSnapshot(restored, room => room.players.every(player => player.connected));
    ok(await send(restored, "room:resume", session));
    const restoredRoom = await rejoins;
    assert.deepEqual(restoredRoom.game, after.game);
    assert.equal(restoredRoom.messages[0].text, "<起飞>");
    assert.equal(foreignSnapshots, 0);
    assert.notEqual(foreign.session!.roomCode, session.roomCode);
  } finally {
    for (const socket of clients) socket.disconnect();
    await server.close();
  }
});
