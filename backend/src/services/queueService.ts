import PgBoss from 'pg-boss';
import {env} from '../config/env.js';

export const CONVERSION_QUEUE_NAME = 'fileconvert-jobs';

let bossInstance: PgBoss | null = null;

export async function getQueueBoss(): Promise<PgBoss> {
  if (!bossInstance) {
    const boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      retryLimit: 1,
      expireInMinutes: 15,
      archiveCompletedAfterSeconds: 3600,
      deleteAfterHours: 2,
    });
    await boss.start();
    await boss.createQueue(CONVERSION_QUEUE_NAME);
    bossInstance = boss;
  }
  return bossInstance;
}

export async function enqueueConversionJob(
  jobId: string,
  priority = 1,
): Promise<string | null> {
  const boss = await getQueueBoss();
  return boss.send(
    CONVERSION_QUEUE_NAME,
    {jobId},
    {
      singletonKey: jobId,
      priority,
      retryLimit: 0,
    },
  );
}