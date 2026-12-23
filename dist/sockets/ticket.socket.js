"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const logger = require("../utils/logger");
const { payTicketHandler } = require("../controllers/payment.controller");
function registerTicketSocket(io) {
    io.on("connection", (socket) => {
        logger.info(`Connected ${socket.id}`);
        console.log(`Connected ${socket.id}`);
        const request = socket.request;
        console.log("========== SOCKET DEBUG ==========");
        console.log("Session ID:", request.sessionID);
        console.log("Session:", request.session);
        console.log("Passport session:", request.session?.passport);
        console.log("Passport user ID:", request.session?.passport?.user);
        console.log("Authenticated:", request.isAuthenticated?.());
        console.log("User:", request.user);
        console.log("Username:", request.user?.username);
        console.log("==================================");
        socket.on("user:payTicket", async (payload, callback) => {
            const user = socket.request.user;
            await payTicketHandler(user, payload, callback);
        });
        socket.on("disconnect", () => {
            logger.error("Socket disconnected", {
                socketId: `${socket.id}`,
            });
        });
    });
}
module.exports = registerTicketSocket;
//# sourceMappingURL=ticket.socket.js.map