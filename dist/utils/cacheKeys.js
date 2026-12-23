"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const EVENT_LIST_PREFIX = 'events:list:';
const TICKET_LIST_PREFIX = 'tickets:list:';
const eventKeys = {
    all: 'events:all',
    byId: (id) => `event:${id}`,
    search: (query) => `${EVENT_LIST_PREFIX}search:${query}`,
    listPrefix: EVENT_LIST_PREFIX
};
const TicketKeys = {
    all: 'tickets:all',
    byId: (id) => `ticket:${id}`,
    listPrefix: TICKET_LIST_PREFIX
};
module.exports = eventKeys, TicketKeys;
//# sourceMappingURL=cacheKeys.js.map