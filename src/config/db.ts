

require('dotenv').config();

const mongoose = require('mongoose');
const logger = require('../utils/logger');
const MONGODB_URI = process.env.MONGODB_URI;


//connect to mongodb
function connectToMongoDB() : void{
    mongoose.connect(MONGODB_URI);

    mongoose.connection.on('connected', (): void =>{
        console.log('Connected to MongoDB successfully')
        logger.info('Connected to MongoDB successfully')
    });

    // mongoose.connection.once('connected', startOverdueJob);

    mongoose.connection.on('error', (error: Error)=>{
        console.error('Error connecting to MongoDB', error);
        logger.error('Error connecting to MongoDB', error);
    })

}

module.exports = { connectToMongoDB };