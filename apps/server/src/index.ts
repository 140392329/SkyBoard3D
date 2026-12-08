import { createSkyboardServer } from "./app";

const { http, close } = createSkyboardServer();
const host = process.env.SKYBOARD_HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3001);
http.listen(port, host, () => console.log("SkyBoard 3D · http://" + host + ":" + port));
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());
