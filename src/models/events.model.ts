import mongoose, { Document, Model, Schema, Types } from "mongoose";

export type EventStatus = "open" | "closed";

export interface IEvent extends Document {
  title: string;
  description: string;
  location: string;
  startDate: Date;
  endDate: Date;
  price: number; // 0 = free
  capacity: number;
  coverImage?: string | null; // optional image URL shown on the card
  status: EventStatus;
  createdBy: Types.ObjectId;
}

const EventSchema = new Schema<IEvent>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    location: { type: String, required: true, trim: true, maxlength: 200 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    price: { type: Number, required: true, min: 0, default: 0 },
    capacity: { type: Number, required: true, min: 1 },
    coverImage: { type: String, trim: true, default: null },
    status: { type: String, enum: ["open", "closed"], default: "open" },
    createdBy: { type: Schema.Types.ObjectId, ref: "eventUser", required: true },
  },
  { timestamps: true },
);

// Indexes match the list/search queries
EventSchema.index({ status: 1, startDate: 1 });
EventSchema.index({ createdBy: 1, createdAt: -1 });

const EventModel: Model<IEvent> = mongoose.model<IEvent>("Event", EventSchema);
export default EventModel;
