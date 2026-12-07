import "dotenv/config";
import { createServer } from "node:http";
import { createApp } from "./app";
import { attachSocketServer } from "./socket";
import { startJobs } from "./jobs";

const port = Number(process.env.API_PORT ?? 4000);
const server = createServer(createApp());

attachSocketServer(server);
server.listen(port, () => console.log(`Gatherly API listening on ${port}`));
void startJobs().catch((error: unknown) => console.error("Background jobs failed to start", error));
