import type {FastifyInstance} from 'fastify';
import {and, asc, eq, inArray} from 'drizzle-orm';
import {z} from 'zod';
import {db} from '../db/index.js';
import {
  jobInputs,
  jobOutputs,
  jobs,
  uploads,
  workflowRuns,
  workflowSteps,
} from '../db/schema.js';
import {BACKEND_TOOLS, getActiveToolSpec} from '../config/tools.js';
import {requireActor} from '../api/actor.js';
import {AppError} from '../api/errors.js';
import {assertQuotaAvailable} from './usageService.js';
import {processJobById} from '../worker/index.js';

const createWorkflowSchema = z.object({
  uploadIds: z.array(z.string().min(1)).min(1).max(20),
  steps: z
    .array(
      z.object({
        toolId: z.string().min(1),
        settings: z.record(z.string(), z.unknown()).optional().default({}),
      }),
    )
    .min(2)
    .max(3),
});

async function executeWorkflowRunSequentially(workflowId: string): Promise<void> {
  const [run] = await db.select().from(workflowRuns).where(eq(workflowRuns.id, workflowId)).limit(1);
  if (!run || run.status === 'failed' || run.status === 'completed') return;

  const steps = await db
    .select()
    .from(workflowSteps)
    .where(eq(workflowSteps.workflowRunId, run.id))
    .orderBy(asc(workflowSteps.stepOrder));

  const firstChildJobId = steps[0]?.childJobId;
  if (!firstChildJobId) return;

  await db
    .update(workflowRuns)
    .set({status: 'processing', currentStep: 1, updatedAt: new Date()})
    .where(eq(workflowRuns.id, run.id));

  let currentJobId = firstChildJobId;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    await db
      .update(workflowRuns)
      .set({currentStep: step.stepOrder, updatedAt: new Date()})
      .where(eq(workflowRuns.id, run.id));

    await db
      .update(workflowSteps)
      .set({status: 'processing', childJobId: currentJobId})
      .where(eq(workflowSteps.id, step.id));

    // Process current child job
    await processJobById(currentJobId);

    const [finishedJob] = await db.select().from(jobs).where(eq(jobs.id, currentJobId)).limit(1);
    if (!finishedJob || finishedJob.status !== 'completed') {
      const errCode = finishedJob?.errorCode || 'PROCESSING_FAILED';
      const errMsg = finishedJob?.errorMessage || `Step ${step.stepOrder} (${step.toolId}) failed.`;

      await db
        .update(workflowSteps)
        .set({status: 'failed', errorCode: errCode})
        .where(eq(workflowSteps.id, step.id));

      await db
        .update(workflowRuns)
        .set({
          status: 'failed',
          errorCode: errCode,
          errorMessage: errMsg,
          updatedAt: new Date(),
        })
        .where(eq(workflowRuns.id, run.id));
      return;
    }

    await db
      .update(workflowSteps)
      .set({status: 'completed'})
      .where(eq(workflowSteps.id, step.id));

    // If there is a next step, create its child job chained from the primary output of currentJobId
    const nextStep = steps[i + 1];
    if (nextStep) {
      const outRows = await db
        .select()
        .from(jobOutputs)
        .where(eq(jobOutputs.jobId, currentJobId))
        .orderBy(asc(jobOutputs.sequenceOrder));

      const primaryOut = outRows.find((o) => !o.isArchive && o.uploadId) || outRows[0];
      if (!primaryOut || !primaryOut.uploadId) {
        await db
          .update(workflowRuns)
          .set({
            status: 'failed',
            errorCode: 'PROCESSING_FAILED',
            errorMessage: `Step ${step.stepOrder} did not produce a chainable output file for Step ${nextStep.stepOrder}.`,
            updatedAt: new Date(),
          })
          .where(eq(workflowRuns.id, run.id));
        return;
      }

      const [nextJob] = await db
        .insert(jobs)
        .values({
          ownerUserId: run.ownerUserId,
          guestSessionId: run.guestSessionId,
          toolId: nextStep.toolId,
          settings: nextStep.settings,
          status: 'queued',
          stage: `Recipe Step ${nextStep.stepOrder}`,
          originalTotalBytes: primaryOut.sizeBytes,
          idempotencyKey: `wf_${run.id}_step_${nextStep.stepOrder}`,
          expiresAt: run.expiresAt,
        })
        .returning();

      await db.insert(jobInputs).values({
        jobId: nextJob.id,
        uploadId: primaryOut.uploadId,
        sequenceOrder: 1,
      });

      currentJobId = nextJob.id;
    }
  }

  await db
    .update(workflowRuns)
    .set({
      status: 'completed',
      finalJobId: currentJobId,
      updatedAt: new Date(),
    })
    .where(eq(workflowRuns.id, run.id));
}

export async function registerWorkflowRoutes(app: FastifyInstance): Promise<void> {
  app.post('/v1/workflows', async (req, reply) => {
    const parsed = createWorkflowSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('UNSUPPORTED_FORMAT', 'A recipe requires 1–20 input files and 2 to 3 steps.', 400);
    }

    for (const step of parsed.data.steps) {
      const spec = getActiveToolSpec(step.toolId);
      if (!spec) {
        throw new AppError('UNSUPPORTED_FORMAT', `Tool "${step.toolId}" is not available.`, 400);
      }
    }

    const actor = await requireActor(req, reply);
    await assertQuotaAvailable(actor, {checkConcurrency: true});

    const ownerUploadFilter =
      actor.actorType === 'user' && actor.userId
        ? eq(uploads.ownerUserId, actor.userId)
        : eq(uploads.guestSessionId, actor.guestSessionId!);

    const foundUploads = await db
      .select()
      .from(uploads)
      .where(and(ownerUploadFilter, inArray(uploads.id, parsed.data.uploadIds)));

    if (foundUploads.length !== parsed.data.uploadIds.length) {
      throw new AppError('JOB_NOT_FOUND', 'One or more uploaded input files were not found.', 400);
    }

    const totalBytes = foundUploads.reduce((sum, u) => sum + u.sizeBytes, 0);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const firstStep = parsed.data.steps[0];

    const createdRun = await db.transaction(async (tx) => {
      const [firstChildJob] = await tx
        .insert(jobs)
        .values({
          ownerUserId: actor.userId,
          guestSessionId: actor.guestSessionId,
          toolId: firstStep.toolId,
          settings: firstStep.settings,
          status: 'queued',
          stage: 'Recipe Step 1',
          originalTotalBytes: totalBytes,
          idempotencyKey: `wf_init_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          expiresAt,
        })
        .returning();

      for (let idx = 0; idx < parsed.data.uploadIds.length; idx++) {
        await tx.insert(jobInputs).values({
          jobId: firstChildJob.id,
          uploadId: parsed.data.uploadIds[idx],
          sequenceOrder: idx + 1,
        });
      }

      const [run] = await tx
        .insert(workflowRuns)
        .values({
          ownerKey: actor.ownerKey,
          ownerUserId: actor.userId,
          guestSessionId: actor.guestSessionId,
          status: 'queued',
          currentStep: 1,
          totalSteps: parsed.data.steps.length,
          expiresAt,
        })
        .returning();

      for (let idx = 0; idx < parsed.data.steps.length; idx++) {
        const s = parsed.data.steps[idx];
        await tx.insert(workflowSteps).values({
          workflowRunId: run.id,
          stepOrder: idx + 1,
          toolId: s.toolId,
          settings: s.settings,
          childJobId: idx === 0 ? firstChildJob.id : null,
          status: 'queued',
        });
      }

      return run;
    });

    // Execute recipe steps asynchronously in the background
    executeWorkflowRunSequentially(createdRun.id).catch((err) => {
      console.error('Workflow execution error:', err);
    });

    return reply.status(202).send({
      requestId: req.id,
      data: {
        workflowId: createdRun.id,
        status: createdRun.status,
        currentStep: createdRun.currentStep,
        totalSteps: createdRun.totalSteps,
        expiresAt: createdRun.expiresAt.toISOString(),
      },
    });
  });

  app.get('/v1/workflows/:id', async (req, reply) => {
    const {id} = req.params as {id: string};
    const actor = await requireActor(req, reply);

    const [run] = await db
      .select()
      .from(workflowRuns)
      .where(and(eq(workflowRuns.id, id), eq(workflowRuns.ownerKey, actor.ownerKey)))
      .limit(1);

    if (!run) {
      throw new AppError('JOB_NOT_FOUND', 'Workflow run not found.', 404);
    }

    const stepsRows = await db
      .select()
      .from(workflowSteps)
      .where(eq(workflowSteps.workflowRunId, run.id))
      .orderBy(asc(workflowSteps.stepOrder));

    let finalJobSummary = null;
    if (run.finalJobId) {
      const [fJob] = await db.select().from(jobs).where(eq(jobs.id, run.finalJobId)).limit(1);
      if (fJob) {
        const outRows = await db
          .select()
          .from(jobOutputs)
          .where(eq(jobOutputs.jobId, fJob.id))
          .orderBy(asc(jobOutputs.sequenceOrder));

        const nonArchive = outRows
          .filter((o) => !o.isArchive)
          .map((o) => ({
            outputId: o.id,
            ...(o.uploadId ? {uploadId: o.uploadId} : {}),
            filename: o.filename,
            mimeType: o.mimeType,
            sizeBytes: o.sizeBytes,
            sequenceOrder: o.sequenceOrder,
            isArchive: false,
            ...(o.width && o.height ? {dimensions: {width: o.width, height: o.height}} : {}),
          }));

        const arch = outRows.find((o) => o.isArchive);
        finalJobSummary = {
          jobId: fJob.id,
          toolId: fJob.toolId,
          status: fJob.status,
          stage: fJob.stage,
          progress: fJob.progress,
          createdAt: fJob.createdAt.toISOString(),
          expiresAt: fJob.expiresAt.toISOString(),
          originalTotalBytes: fJob.originalTotalBytes,
          inputSummary: [],
          outputs: nonArchive,
          ...(arch
            ? {
                archiveOutput: {
                  outputId: arch.id,
                  filename: arch.filename,
                  mimeType: arch.mimeType,
                  sizeBytes: arch.sizeBytes,
                  sequenceOrder: arch.sequenceOrder,
                  isArchive: true,
                },
              }
            : {}),
          ...(fJob.extractedText ? {extractedText: fJob.extractedText} : {}),
        };
      }
    }

    return {
      requestId: req.id,
      data: {
        workflowId: run.id,
        status: run.expiresAt.getTime() <= Date.now() ? 'expired' : run.status,
        currentStep: run.currentStep,
        totalSteps: run.totalSteps,
        steps: stepsRows.map((s) => ({
          stepOrder: s.stepOrder,
          toolId: s.toolId,
          toolTitle: BACKEND_TOOLS[s.toolId]?.title || s.toolId,
          childJobId: s.childJobId,
          status: s.status,
          errorCode: s.errorCode,
        })),
        finalJob: finalJobSummary,
        errorCode: run.errorCode,
        errorMessage: run.errorMessage,
        createdAt: run.createdAt.toISOString(),
        expiresAt: run.expiresAt.toISOString(),
      },
    };
  });
}