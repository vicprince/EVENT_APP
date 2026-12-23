const EVENT_LIST_PREFIX = 'events:list:';
const TICKET_LIST_PREFIX = 'tickets:list:';
const eventKeys = {
    all: 'events:all',

    byId: (id:string) => `event:${id}`,

    search: (query: string) => `${EVENT_LIST_PREFIX}search:${query}`,

    listPrefix: EVENT_LIST_PREFIX
};

const TicketKeys = {
    all: 'tickets:all',

    byId: (id:string) => `ticket:${id}`,


    listPrefix: TICKET_LIST_PREFIX
};

module.exports = eventKeys,TicketKeys;