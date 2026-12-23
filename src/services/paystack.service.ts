require('dotenv').config();

// Expected initialization payload
interface InitializePaymentPayload {
    email: string;
    amount: number;
    reference: string;
    metadata?: Record<string, unknown>;
}

// Paystack initialization response
interface PaystackInitializeResponse {
    status: boolean;
    message: string;
    data: {
        authorization_url: string;
        access_code: string;
        reference: string;
    };
}

// Paystack verification response
interface PaystackVerifyResponse {
    status: boolean;
    message: string;
    data: {
        id: number;
        status: string;
        reference: string;
        amount: number;
        currency: string;
        paid_at: string | null;
        channel: string;
        metadata?: Record<string, unknown>;
    };
}

// Initialize transaction
async function initializeTransaction(
    payload: InitializePaymentPayload
): Promise<PaystackInitializeResponse> {

    const { email, amount, reference, metadata } = payload;

    if (
        !email ||
        !reference ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) <= 0
    ) {
        throw new Error("Invalid payment information");
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    const baseUrl = process.env.BASE_URL;

    if (!secretKey || !baseUrl) {
        throw new Error("Missing Paystack environment variables");
    }

    const response = await fetch(
        "https://api.paystack.co/transaction/initialize",
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${secretKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email,
                reference,
                amount: Math.round(Number(amount) * 100),
                currency: "NGN",
                metadata,
                callback_url: `${baseUrl}/payment/verify`
            })
        }
    );

    const result = await response.json() as PaystackInitializeResponse;

    if (!response.ok || !result.status) {
        throw new Error(
            result.message || "Payment initialization failed"
        );
    }

    return result;
}

// Verify transaction
// async function verifyTransaction(
//     reference: string
// ): Promise<PaystackVerifyResponse["data"]> {

//     if (!reference) {
//         throw new Error("Transaction reference is required");
//     }

//     const secretKey = process.env.PAYSTACK_SECRET_KEY;

//     if (!secretKey) {
//         throw new Error("Paystack secret key is missing");
//     }

//     const response = await fetch(
//         `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
//         {
//             method: "GET",
//             headers: {
//                 Authorization: `Bearer ${secretKey}`
//             }
//         }
//     );

//     const result = await response.json() as PaystackVerifyResponse;

//     if (!response.ok || !result.status) {
//         throw new Error(
//             result.message || "Unable to verify transaction"
//         );
//     }

//     return result.data;
// }
async function verifyTransaction(
    reference: string
): Promise<PaystackVerifyResponse["data"]> {

    if (!reference) {
        throw new Error("Transaction reference is required");
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    if (!secretKey) {
        throw new Error("Paystack secret key is missing");
    }

    const url = `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`;

    console.log("========== PAYSTACK VERIFICATION ==========");
    console.log("Verification URL:", url);
    console.log("Reference:", reference);
    console.log("Secret key exists:", Boolean(secretKey));

    try {
        const response = await fetch(url, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${secretKey}`
            }
        });

        console.log("HTTP Status:", response.status);

        const result = await response.json() as PaystackVerifyResponse;

        console.log("Paystack response:", result);

        if (!response.ok || !result.status) {
            throw new Error(result.message || "Unable to verify transaction");
        }

        return result.data;

    } catch (error: any) {
        console.error("PAYSTACK VERIFICATION FAILURE");
        console.error("Message:", error.message);
        console.error("Cause:", error.cause);
        console.error("Full error:", error);

        throw error;
    }
}

export {
    initializeTransaction,
    verifyTransaction
};
