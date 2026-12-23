const { createClient } = require('redis');

const redisClient = createClient({
    url: process.env.REDIS_URL
});

//listen for redis errors
redisClient.on("error", (error:any)=>{
    console.log('Redis error:', error)
});

//listen for successful connections
redisClient.on('connect', () => {
    console.log('Connecting to redis...');
});

redisClient.on('ready', () => {
    console.log('Redis is ready to receive command');
});

redisClient.on('reconnecting', () => {
    console.log('Recconecting to redis...');
});

const connectRedis = async() => {
    try {
        await redisClient.connect();
        console.log('Redis connected successfully');
    } catch (error:any) {
        console.log('Redis connection failed', error.message);
        throw error;
        
    }
}

module.exports = {
    redisClient,connectRedis
}