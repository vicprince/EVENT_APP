"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { redisClient } = require('../config/redis');
const eventKeys = require('../utils/cacheKeys');
const logger = require('../utils/logger');
const EVENT_LIST_REGISTRY = 'events:list:keys';
const safely = async (label, fallback, action) => {
    if (!redisClient.isReady)
        return fallback;
    try {
        return await action();
    }
    catch (error) {
        logger.warn(`Redis ${label} failed`, { message: error.message });
        return fallback;
    }
};
const setCache = (key, data, expiration = 300) => safely('set', undefined, async () => {
    await redisClient.set(key, JSON.stringify(data), { EX: expiration });
});
const setEventListCache = (key, data, expiration = 300) => safely('set list', undefined, async () => {
    await redisClient.multi()
        .set(key, JSON.stringify(data), { EX: expiration })
        .sAdd(EVENT_LIST_REGISTRY, key)
        .exec();
});
const getCache = (key) => safely('get', null, async () => {
    const cachedData = await redisClient.get(key);
    return cachedData ? JSON.parse(cachedData) : null;
});
const delCache = (key) => safely('delete', undefined, async () => {
    await redisClient.del(key);
});
const invalidateEventLists = () => safely('invalidate lists', undefined, async () => {
    const keys = await redisClient.sMembers(EVENT_LIST_REGISTRY);
    await redisClient.del([...keys, EVENT_LIST_REGISTRY]);
});
const invalidateEventCache = async (id) => {
    await delCache(eventKeys.byId(id));
    await invalidateEventLists();
};
module.exports = {
    setCache, getCache, delCache, invalidateEventLists, invalidateEventCache, setEventListCache
};
//# sourceMappingURL=cache.services.js.map