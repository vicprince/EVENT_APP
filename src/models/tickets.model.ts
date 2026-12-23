import mongoose, { Document, Model, Schema, Types } from "mongoose";

export type TicketStatus = "valid" | "used" | "cancelled";

export interface ITicket extends Document {
  user: Types.ObjectId;
  event: Types.ObjectId;
  payment: Types.ObjectId;
  ticketNumber: string; // human-readable code printed on the ticket
  token: string; // secret behind the QR code; excluded from queries by default
  status: TicketStatus;
  issuedAt: Date;
  checkedInAt?: Date | null;
  checkedInBy?: Types.ObjectId | null;
}

const TicketSchema = new Schema<ITicket>(
  {
    user: { type: Schema.Types.ObjectId, ref: "eventUser", required: true },
    event: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    // unique: a payment can only ever produce one ticket. This index is what makes
    // issuance idempotent when the callback and the webhook arrive together.
    payment: { type: Schema.Types.ObjectId, ref: "Payment", required: true, unique: true },
    ticketNumber: { type: String, required: true, unique: true, trim: true },
    // select:false so the token never leaks into a response by accident. Code that needs it
    // (rendering the owner's own QR, scanning) has to ask for it with .select("+token").
    token: { type: String, required: true, unique: true, select: false },
    status: { type: String, enum: ["valid", "used", "cancelled"], default: "valid" },
    issuedAt: { type: Date, default: Date.now },
    checkedInAt: { type: Date, default: null },
    checkedInBy: { type: Schema.Types.ObjectId, ref: "eventUser", default: null },
  },
  { timestamps: true },
);

// Attendee's Tickets page: their tickets, newest first.
TicketSchema.index({ user: 1, createdAt: -1 });

// Per-event counts (tickets scanned) and check-in lookups.
TicketSchema.index({ event: 1, status: 1 });

const TicketModel: Model<ITicket> = mongoose.model<ITicket>("Ticket", TicketSchema);
export default TicketModel;
