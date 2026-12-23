"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateQrDataUrl = exports.isWellFormedToken = exports.generateTicketNumber = exports.generateTicketToken = void 0;
const node_crypto_1 = require("node:crypto");
const qrcode_1 = __importDefault(require("qrcode"));
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const NUMBER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const NUMBER_LENGTH = 8;
const generateTicketToken = () => (0, node_crypto_1.randomBytes)(TOKEN_BYTES).toString("base64url");
exports.generateTicketToken = generateTicketToken;
const generateTicketNumber = () => {
    let code = "";
    for (let i = 0; i < NUMBER_LENGTH; i++) {
        code += NUMBER_ALPHABET[(0, node_crypto_1.randomInt)(NUMBER_ALPHABET.length)];
    }
    return `TKT-${code.slice(0, 4)}-${code.slice(4)}`;
};
exports.generateTicketNumber = generateTicketNumber;
const isWellFormedToken = (value) => typeof value === "string" && TOKEN_PATTERN.test(value);
exports.isWellFormedToken = isWellFormedToken;
const generateQrDataUrl = (token) => qrcode_1.default.toDataURL(token, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 480,
    color: { dark: "#000000", light: "#ffffff" },
});
exports.generateQrDataUrl = generateQrDataUrl;
//# sourceMappingURL=qr.service.js.map