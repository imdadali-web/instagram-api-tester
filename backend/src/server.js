import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';

const config = loadConfig();
const app = createApp({ config });

const server = app.listen(config.port, () => {
  console.log(`Backend server listening on port ${config.port} (mode: ${config.publishMode})`);
});

function shutdown() {
  app.locals.stopScheduler?.();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
