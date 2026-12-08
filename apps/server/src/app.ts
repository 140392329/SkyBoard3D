import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server } from "socket.io";
import type { ClientEvents, ServerEvents } from "@skyboard/protocol";
import { installRooms } from "./rooms";
import type { ClientData } from "./rooms";

export function createSkyboardServer(options?: Parameters<typeof installRooms>[1]) {
  const app = express();
  app.disable("x-powered-by");
  app.get("/health", (_request, response) => response.json({ ok: true }));
  app.use(express.static(fileURLToPath(new URL("../../web/dist/", import.meta.url))));
  const http = createServer(app);
  const io = new Server<ClientEvents, ServerEvents, Record<string, never>, ClientData>(http, {
    maxHttpBufferSize: 8192,
    allowRequest: (request, done) => {
      const origin = request.headers.origin;
      if (!origin) {
        done(null, true);
        return;
      }
      try {
        const url = new URL(origin);
        done(null, url.host === request.headers.host && (url.protocol === "https:" || url.protocol === "http:"));
      } catch {
        done("Invalid origin", false);
      }
    }
  });
  const dispose = installRooms(io, options);
  return { http, close: async () => { dispose(); await io.close(); } };
}
