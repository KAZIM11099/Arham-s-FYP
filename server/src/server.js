require('dotenv').config();
if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'development';
}

require('./config/env');
const app = require('./app');
const connectDB = require('./config/db');
const { createServer } = require('node:http');
const { initSocket } = require('./realtime/socket');
const logError = require('./utils/logError');

const port = process.env.PORT || 5000;

async function startServer() {
  await connectDB();
  const httpServer = createServer(app);
  initSocket(httpServer);
  httpServer.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

startServer().catch((error) => {
  logError('Failed to start server', error);
  process.exitCode = 1;
});
