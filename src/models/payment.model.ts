import mongoose, { Document, Model, Schema, Types} from 'mongoose'

export interface IPayment extends Document {
    user: Types.ObjectId;
    event: Types.ObjectId;
    reference: string;
    amount:number;
    currency:string;
    status: "pending" | "successful" | "failed" | "refunded";
    paymentMethod: "paystack";
    paidAt?: Date | null;
}

const PaymentSchema: Schema<IPayment> = new Schema(
    {
        user: {
            type: Schema.Types.ObjectId,
            ref: "eventUser",
            required: true
        },
        event: {
            type: Schema.Types.ObjectId,
            ref: "Event",
            required: true
        },
        reference: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },
        amount: {
            type: Number,
            required: true,
            min: 1
        },
        currency: {
            type: String,
            required: true,
            default: "NGN",
            enum: ["NGN"]
        },
        status: {
            type: String,
            enum: ["pending", "successful", "failed", "reversed","abandoned",""],
            default: "pending"
        },
        paymentMethod: {
            type: String,
            enum: ["paystack"],
            default: "paystack"
        },
        paidAt: {
            type: Date,
            default: null
        }
    },    {
        timestamps: true
    }
)

// Retrieve a user's payment history, newest first.
PaymentSchema.index({ user: 1, createdAt: -1 });

// Retrieve payment records for an event by status.
PaymentSchema.index({ event: 1, status: 1 });


const PaymentModel: Model<IPayment> = mongoose.model<IPayment>(
    "Payment",
    PaymentSchema
);

export default PaymentModel;
