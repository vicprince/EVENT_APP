import { randomBytes, randomInt } from "node:crypto";
import QRCode from "qrcode";

// 32 random bytes = 256 bits, base64url encoded (43 characters). Not guessable, not derivable
// from anything about the attendee or payment, and nothing sensitive is stored in it.
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// Ticket numbers are for humans (printed on the ticket, read out at the door), so the alphabet
// leaves out characters that are easy to confuse: 0/O and 1/I.
const NUMBER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const NUMBER_LENGTH = 8;

export const generateTicketToken = (): string =>
  randomBytes(TOKEN_BYTES).toString("base64url");

// e.g. TKT-7K2Q-9XMD. randomInt is unbiased, unlike Math.random() or a modulo on random bytes.
export const generateTicketNumber = (): string => {
  let code = "";
  for (let i = 0; i < NUMBER_LENGTH; i++) {
    code += NUMBER_ALPHABET[randomInt(NUMBER_ALPHABET.length)];
  }
  return `TKT-${code.slice(0, 4)}-${code.slice(4)}`;
};

// Cheap shape check for scanned input. Besides rejecting garbage QR codes early, requiring a
// string stops a JSON body like { "token": { "$ne": null } } from ever reaching a query.
export const isWellFormedToken = (value: unknown): value is string =>
  typeof value === "string" && TOKEN_PATTERN.test(value);

// The QR image contains only the token. Error correction "M" with a 480px render stays
// readable when the ticket is downloaded, screenshotted or shared.
export const generateQrDataUrl = (token: string): Promise<string> =>
  QRCode.toDataURL(token, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 480,
    color: { dark: "#000000", light: "#ffffff" },
  });
