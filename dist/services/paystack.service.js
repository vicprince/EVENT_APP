"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initializeTransaction = initializeTransaction;
exports.verifyTransaction = verifyTransaction;
require('dotenv').config();
async function initializeTransaction(payload) {
    const { email, amount, reference, metadata } = payload;
    if (!email ||
        !reference ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) <= 0) {
        throw new Error("Invalid payment information");
    }
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    const baseUrl = process.env.BASE_URL;
    if (!secretKey || !baseUrl) {
        throw new Error("Missing Paystack environment variables");
    }
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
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
    });
    const result = await response.json();
    if (!response.ok || !result.status) {
        throw new Error(result.message || "Payment initialization failed");
    }
    return result;
}
async function verifyTransaction(reference) {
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
        const result = await response.json();
        console.log("Paystack response:", result);
        if (!response.ok || !result.status) {
            throw new Error(result.message || "Unable to verify transaction");
        }
        return result.data;
    }
    catch (error) {
        console.error("PAYSTACK VERIFICATION FAILURE");
        console.error("Message:", error.message);
        console.error("Cause:", error.cause);
        console.error("Full error:", error);
        throw error;
    }
}
//# sourceMappingURL=paystack.service.js.map