"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require('dotenv').config();
const mongoose = require('mongoose');
const logger = require('../utils/logger');
const MONGODB_URI = process.env.MONGODB_URI;
function connectToMongoDB() {
    mongoose.connect(MONGODB_URI);
    mongoose.connection.on('connected', () => {
        console.log('Connected to MongoDB successfully');
        logger.info('Connected to MongoDB successfully');
    });
    mongoose.connection.on('error', (error) => {
        console.error('Error connecting to MongoDB', error);
        logger.error('Error connecting to MongoDB', error);
    });
}
module.exports = { connectToMongoDB };
//# sourceMappingURL=db.js.map