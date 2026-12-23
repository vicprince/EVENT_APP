

require('dotenv').config()
const {Server} = require('socket.io')
const http = require("http");
const app = require('./app');
const PORT = process.env.PORT;
const DB = require('./config/db');
const passport = require('passport');
const server = http.createServer(app);
const logger = require('./utils/logger')
const registerTicketSocket = require('./sockets/ticket.socket');
const sessionMiddleware = require('./config/session')
const io = new Server(server);
const { connectRedis } = require('./config/redis');

//give sockets the same login session 
io.engine.use(sessionMiddleware);
io.engine.use(passport.initialize());
io.engine.use(passport.session());

async function startServer(){
    try {
        await DB.connectToMongoDB();
        //if t=redis is down the application still runs
        try {
            await connectRedis();
            logger.info('Redis connection established');
        } catch (error: unknown) {
            logger.warn('Redis unavailable. Continuing without cache.', {
                message: error instanceof Error ? error.message : String(error)
            });
        }
        registerTicketSocket(io);
        server.listen(PORT, ():void =>{
            console.log(`Server listening on PORT ${PORT}`)
        })
        
    } catch (error: unknown) {
        if(error instanceof Error){
            logger.error('Application startup failed', error.message);
        }
        else{
            logger.error('Application startup failed', error)
        }
        process.exit(1);
        
    }
}

startServer();