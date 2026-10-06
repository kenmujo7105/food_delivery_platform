const mongoose = require('mongoose');
const config = require('../config');

async function connect(retries = 20) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 3000 });
      console.log('[db] connected to MongoDB');
      return;
    } catch (err) {
      console.warn(`[db] connection failed (${attempt}/${retries}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Cannot connect to MongoDB');
}

const isConnected = () => mongoose.connection.readyState === 1;

module.exports = { connect, isConnected, mongoose };
