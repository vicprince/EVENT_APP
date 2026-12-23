"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { createClient } = require('redis');
const redisClient = createClient({
    url: process.env.REDIS_URL
});
redisClient.on("error", (error) => {
    console.log('Redis error:', error);
});
redisClient.on('connect', () => {
    console.log('Connecting to redis...');
});
redisClient.on('ready', () => {
    console.log('Redis is ready to receive command');
});
redisClient.on('reconnecting', () => {
    console.log('Recconecting to redis...');
});
const connectRedis = async () => {
    try {
        await redisClient.connect();
        console.log('Redis connected successfully');
    }
    catch (error) {
        console.log('Redis connection failed', error.message);
        throw error;
    }
};
module.exports = {
    redisClient, connectRedis
};
//# sourceMappingURL=redis.js.map