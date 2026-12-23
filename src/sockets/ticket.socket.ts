import { Server, Socket } from "socket.io";

const logger = require("../utils/logger");
const { payTicketHandler } = require("../controllers/payment.controller");

function registerTicketSocket(io: Server): void {
  io.on("connection", (socket: Socket): void => {
    logger.info(`Connected ${socket.id}`);
    console.log(`Connected ${socket.id}`);

    const request = socket.request as any;

    console.log("========== SOCKET DEBUG ==========");
    console.log("Session ID:", request.sessionID);
    console.log("Session:", request.session);
    console.log("Passport session:", request.session?.passport);
    console.log("Passport user ID:", request.session?.passport?.user);
    console.log("Authenticated:", request.isAuthenticated?.());
    console.log("User:", request.user);
    console.log("Username:", request.user?.username);
    console.log("==================================");

    //payment
    socket.on("user:payTicket", async (payload, callback) => {
      const user = (socket.request as any).user;
      await payTicketHandler(user, payload, callback);
    });

    socket.on("disconnect", (): void => {
      logger.error("Socket disconnected", {
        socketId: `${socket.id}`,
      });
    });
  });
}

module.exports = registerTicketSocket;
