import {buildFastifyApp} from './app.js';
import {env} from '../config/env.js';
import {initializeDatabaseAndSeed} from '../db/init.js';

async function start() {
  await initializeDatabaseAndSeed();
  const app = await buildFastifyApp();

  await app.listen({
    port: env.PORT,
    host: env.HOST,
  });

  app.log.info(`FileConvert Fastify API listening on http://${env.HOST}:${env.PORT}`);
}

start().catch((err) => {
  console.error('Failed to start Fastify API server:', err);
  process.exit(1);
});