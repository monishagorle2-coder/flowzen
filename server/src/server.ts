import http from "http";
import app from "./app";
import { env } from "./config/env";
import { initSocketServer } from "./sockets";

const httpServer = http.createServer(app);
const io = initSocketServer(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(`[Flowzen Server] Running in ${env.NODE_ENV} mode on port ${env.PORT}`);
});

export { httpServer, io };
export default httpServer;
