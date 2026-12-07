import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {PDFDocument} from 'pdf-lib';
import {buildFastifyApp} from '../src/api/app.js';
import {pool} from '../src/db/index.js';
import {initializeDatabaseAndSeed} from '../src/db/init.js';
import {processJobById} from '../src/worker/index.js';
import {runOneHourExpiryCleanup} from '../src/worker/cleanupScheduler.js';

function extractCookieHeader(setCookieHeader: string | string[] | undefined): string {
  if (!setCookieHeader) return '';
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return list.map((c) => c.split(';')[0]).join('; ');
}

test('End-to-end backend lifecycle: guest isolation, magic-byte guard, image conversion, tool chaining, split PDF ZIP, and 1-hour expiry', async () => {
  await initializeDatabaseAndSeed();
  await pool.query('DELETE FROM usage_counters');
  const app = await buildFastifyApp();

  try {
    // 1. Health check
    const healthRes = await app.inject({method: 'GET', url: '/v1/health'});
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.json().data.status, 'ok');

    // 2. Create Guest A and Guest B sessions
    const guestARes = await app.inject({method: 'POST', url: '/v1/guest/sessions', payload: {}});
    assert.equal(guestARes.statusCode, 200);
    const cookieA = extractCookieHeader(guestARes.headers['set-cookie']);
    assert.ok(cookieA.includes('fc_guest_token='));

    const guestBRes = await app.inject({method: 'POST', url: '/v1/guest/sessions', payload: {}});
    const cookieB = extractCookieHeader(guestBRes.headers['set-cookie']);

    // 3. Generate a real 64x64 PNG buffer using Sharp
    const realPngBuffer = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: {r: 79, g: 70, b: 229, alpha: 0.5},
      },
    })
      .png()
      .toBuffer();

    // 4. Initiate & upload real PNG for png-to-jpg as Guest A
    const initRes = await app.inject({
      method: 'POST',
      url: '/v1/uploads/initiate',
      headers: {cookie: cookieA},
      payload: {
        toolId: 'png-to-jpg',
        filename: 'test-graphic.png',
        sizeBytes: realPngBuffer.length,
        mimeType: 'image/png',
      },
    });
    assert.equal(initRes.statusCode, 200);
    const {uploadId} = initRes.json().data;

    const putRes = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${uploadId}/local-put`,
      headers: {cookie: cookieA, 'content-type': 'image/png'},
      payload: realPngBuffer,
    });
    assert.equal(putRes.statusCode, 200);

    const completeRes = await app.inject({
      method: 'POST',
      url: `/v1/uploads/${uploadId}/complete`,
      headers: {cookie: cookieA},
      payload: {sizeBytes: realPngBuffer.length},
    });
    assert.equal(completeRes.statusCode, 200);

    // 5. Security Test: Guest B cannot create a job using Guest A's uploadId
    const crossOwnerJob = await app.inject({
      method: 'POST',
      url: '/v1/jobs',
      headers: {cookie: cookieB},
      payload: {
        toolId: 'png-to-jpg',
        uploadIds: [uploadId],
        settings: {backgroundColor: '#FFFFFF'},
        idempotencyKey: 'cross-owner-attempt',
      },
    });
    assert.equal(crossOwnerJob.statusCode, 400);

    // 6. Guest A creates the png-to-jpg job and worker processes it
    const createJobRes = await app.inject({
      method: 'POST',
      url: '/v1/jobs',
      headers: {cookie: cookieA},
      payload: {
        toolId: 'png-to-jpg',
        uploadIds: [uploadId],
        settings: {backgroundColor: '#FFFFFF', stripMetadata: true},
        idempotencyKey: 'idem-png-to-jpg-1',
      },
    });
    assert.equal(createJobRes.statusCode, 202);
    const {jobId} = createJobRes.json().data;

    await processJobById(jobId);

    const jobStatusRes = await app.inject({
      method: 'GET',
      url: `/v1/jobs/${jobId}`,
      headers: {cookie: cookieA},
    });
    assert.equal(jobStatusRes.statusCode, 200);
    const jobData = jobStatusRes.json().data;
    assert.equal(jobData.status, 'completed');
    assert.equal(jobData.outputs.length, 1);
    assert.equal(jobData.outputs[0].mimeType, 'image/jpeg');

    // 7. Security Test: Guest B cannot read or download Guest A's completed job
    const unauthorizedPoll = await app.inject({
      method: 'GET',
      url: `/v1/jobs/${jobId}`,
      headers: {cookie: cookieB},
    });
    assert.equal(unauthorizedPoll.statusCode, 404);

    // 8. Tool Chaining Test: Chain outputId from png-to-jpg directly into image-resizer without re-uploading
    const chainedRes = await app.inject({
      method: 'POST',
      url: '/v1/jobs',
      headers: {cookie: cookieA},
      payload: {
        toolId: 'image-resizer',
        sourceJobOutputId: jobData.outputs[0].outputId,
        settings: {width: 32, height: 32, lockAspectRatio: true},
        idempotencyKey: 'idem-chain-resize-1',
      },
    });
    assert.equal(chainedRes.statusCode, 202);
    const chainedJobId = chainedRes.json().data.jobId;
    await processJobById(chainedJobId);

    const chainedStatus = (
      await app.inject({
        method: 'GET',
        url: `/v1/jobs/${chainedJobId}`,
        headers: {cookie: cookieA},
      })
    ).json().data;
    assert.equal(chainedStatus.status, 'completed');
    assert.deepEqual(chainedStatus.outputs[0].dimensions, {width: 32, height: 32});

    // 9. Hostile Input Test: Spoofed magic bytes (plain text disguised as .png) fails with INVALID_FILE_SIGNATURE
    const spoofBuffer = Buffer.from('<?php echo "not an image"; ?>', 'utf8');
    const spoofInit = (
      await app.inject({
        method: 'POST',
        url: '/v1/uploads/initiate',
        headers: {cookie: cookieA},
        payload: {
          toolId: 'png-to-jpg',
          filename: 'spoof.png',
          sizeBytes: spoofBuffer.length,
          mimeType: 'image/png',
        },
      })
    ).json().data;

    await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${spoofInit.uploadId}/local-put`,
      headers: {cookie: cookieA, 'content-type': 'image/png'},
      payload: spoofBuffer,
    });
    await app.inject({
      method: 'POST',
      url: `/v1/uploads/${spoofInit.uploadId}/complete`,
      headers: {cookie: cookieA},
      payload: {sizeBytes: spoofBuffer.length},
    });
    const spoofJob = (
      await app.inject({
        method: 'POST',
        url: '/v1/jobs',
        headers: {cookie: cookieA},
        payload: {
          toolId: 'png-to-jpg',
          uploadIds: [spoofInit.uploadId],
          settings: {},
          idempotencyKey: 'idem-spoof-1',
        },
      })
    ).json().data;

    await processJobById(spoofJob.jobId);
    const spoofResult = (
      await app.inject({
        method: 'GET',
        url: `/v1/jobs/${spoofJob.jobId}`,
        headers: {cookie: cookieA},
      })
    ).json().data;
    assert.equal(spoofResult.status, 'failed');
    assert.equal(spoofResult.errorCode, 'INVALID_FILE_SIGNATURE');

    // 10. Multi-Output Split PDF + Bundled .ZIP Archive Test (as Guest B)
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage([300, 400]);
    pdfDoc.addPage([300, 400]);
    pdfDoc.addPage([300, 400]);
    const pdfBuffer = Buffer.from(await pdfDoc.save());

    const pdfInit = (
      await app.inject({
        method: 'POST',
        url: '/v1/uploads/initiate',
        headers: {cookie: cookieB},
        payload: {
          toolId: 'split-pdf',
          filename: 'three-pages.pdf',
          sizeBytes: pdfBuffer.length,
          mimeType: 'application/pdf',
        },
      })
    ).json().data;

    await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${pdfInit.uploadId}/local-put`,
      headers: {cookie: cookieB, 'content-type': 'application/pdf'},
      payload: pdfBuffer,
    });
    await app.inject({
      method: 'POST',
      url: `/v1/uploads/${pdfInit.uploadId}/complete`,
      headers: {cookie: cookieB},
      payload: {sizeBytes: pdfBuffer.length},
    });

    const splitJob = (
      await app.inject({
        method: 'POST',
        url: '/v1/jobs',
        headers: {cookie: cookieB},
        payload: {
          toolId: 'split-pdf',
          uploadIds: [pdfInit.uploadId],
          settings: {pageRangeMode: 'INDIVIDUAL'},
          idempotencyKey: 'idem-split-pdf-1',
        },
      })
    ).json().data;

    await processJobById(splitJob.jobId);
    const splitStatus = (
      await app.inject({
        method: 'GET',
        url: `/v1/jobs/${splitJob.jobId}`,
        headers: {cookie: cookieB},
      })
    ).json().data;

    assert.equal(splitStatus.status, 'completed');
    assert.equal(splitStatus.outputs.length, 3);
    assert.ok(splitStatus.archiveOutput);
    assert.equal(splitStatus.archiveOutput.isArchive, true);

    // 11. Retention Cleanup Test: Advance clock by 61 minutes and prove downloads return 410 JOB_EXPIRED
    const futureClock = new Date(Date.now() + 61 * 60 * 1000);
    const cleanupMetrics = await runOneHourExpiryCleanup(futureClock);
    assert.ok(cleanupMetrics.expiredJobsCount >= 1);

    const expiredDownload = await app.inject({
      method: 'GET',
      url: `/v1/jobs/${splitJob.jobId}/download-url?archive=true`,
      headers: {cookie: cookieB},
    });
    assert.equal(expiredDownload.statusCode, 410);
    assert.equal(expiredDownload.json().error.code, 'JOB_EXPIRED');
  } finally {
    await app.close();
  }
});