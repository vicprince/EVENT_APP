const {redisClient} = require('../config/redis');
const eventKeys = require('../utils/cacheKeys');
const logger = require('../utils/logger');
const EVENT_LIST_REGISTRY = 'events:list:keys';

// Redis is only a cache. No function here may throw: MongoDB stays the source of truth.
// isReady is checked first because node-redis queues commands while disconnected,
// which would leave requests hanging instead of falling back.


//so in summary .isReady helps us to know the status of Redis. if it is unavailable it fallsback to mongodb
const safely = async <T>(label: string, fallback: T, action: () => Promise<T>): Promise<T> => {
    if (!redisClient.isReady) return fallback;
    try {
        return await action();
    } catch (error: any) {
        logger.warn(`Redis ${label} failed`, { message: error.message });
        return fallback;
    }
};

//store data in redis
const setCache = (key:string, data:unknown, expiration=300) :Promise<void> =>
    safely('set', undefined, async () => {
        await redisClient.set(key, JSON.stringify(data), {EX:expiration});
    });

//store an event listing and register its key, both in one transaction
const setEventListCache = (key:string, data:unknown, expiration=300): Promise<void> =>
    safely('set list', undefined, async () => {
        await redisClient.multi()
            .set(key, JSON.stringify(data), {EX:expiration})
            .sAdd(EVENT_LIST_REGISTRY, key)
            .exec();
    });

//retrieve data from redis. null means "miss", including unreadable JSON
const getCache = (key:string) :Promise<any | null> =>
    safely('get', null, async () => {
        const cachedData = await redisClient.get(key);
        return cachedData ? JSON.parse(cachedData) : null;
    });

// delete cached key
const delCache = (key:string) :Promise<void> =>
    safely('delete', undefined, async () => {
        await redisClient.del(key);
    });

//invalidate all event listing caches
const invalidateEventLists = () :Promise<void> =>
    safely('invalidate lists', undefined, async () => {
        const keys = await redisClient.sMembers(EVENT_LIST_REGISTRY);
        await redisClient.del([...keys, EVENT_LIST_REGISTRY]);
    });

// invalidate one event and all event listings
const invalidateEventCache = async(id:string) :Promise<void> => {
    await delCache(eventKeys.byId(id));
    await invalidateEventLists();
}

module.exports = {
    setCache,getCache,delCache,invalidateEventLists,invalidateEventCache,setEventListCache
}