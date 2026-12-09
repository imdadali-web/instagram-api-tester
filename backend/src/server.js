import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';

const config = loadConfig();
const app = createApp({ config });

app.listen(config.port, () => {
  console.log(`Backend server listening on port ${config.port} (mode: ${config.publishMode})`);
});
