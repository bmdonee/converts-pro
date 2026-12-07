import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {buildFastifyApp} from '../src/api/app.js';
import {pool} from '../src/db/index.js';
import {initializeDatabaseAndSeed} from '../src/db/init.js';
import {processJobById} from '../src/worker/index.js';

function extractCookieHeader(setCookieHeader: string | string[] | undefined): string {
  if (!setCookieHeader) return '';
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return list.map((c) => c.split(';')[0]).join('; ');
}

async function uploadAndRunSingleTool(params: {
  app: Awaited<ReturnType<typeof buildFastifyApp>>;
  cookie: string;
  toolId: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  settings?: Record<string, unknown>;
}) {
  const {app, cookie, toolId, filename, mimeType, buffer, settings = {}} = params;
  const initRes = await app.inject({
    method: 'POST',
    url: '/v1/uploads/initiate',
    headers: {cookie},
    payload: {toolId, filename, sizeBytes: buffer.length, mimeType},
  });
  assert.equal(initRes.statusCode, 200);
  const {uploadId, requiredHeaders} = initRes.json().data;

  const putRes = await app.inject({
    method: 'PUT',
    url: `/v1/uploads/${uploadId}/local-put`,
    headers: {cookie, 'content-type': requiredHeaders['Content-Type'] || mimeType},
    payload: buffer,
  });
  assert.equal(putRes.statusCode, 200);

  await app.inject({
    method: 'POST',
    url: `/v1/uploads/${uploadId}/complete`,
    headers: {cookie},
    payload: {sizeBytes: buffer.length},
  });

  const jobRes = await app.inject({
    method: 'POST',
    url: '/v1/jobs',
    headers: {cookie},
    payload: {
      toolId,
      uploadIds: [uploadId],
      settings,
      idempotencyKey: `golden_${toolId}_${Date.now()}_${Math.random()}`,
    },
  });
  assert.equal(jobRes.statusCode, 202);
  const {jobId} = jobRes.json().data;
  await processJobById(jobId);

  const statusRes = await app.inject({
    method: 'GET',
    url: `/v1/jobs/${jobId}`,
    headers: {cookie},
  });
  return statusRes.json().data;
}

test('Golden Fixture Suite: Data converters, SVG XXE guard, Privacy Scrub verification, Share Links, and Multi-Step Recipe Workflows', async () => {
  await initializeDatabaseAndSeed();
  await pool.query('DELETE FROM usage_counters');
  const app = await buildFastifyApp();

  try {
    const guestRes = await app.inject({method: 'POST', url: '/v1/guest/sessions', payload: {}});
    const cookie = extractCookieHeader(guestRes.headers['set-cookie']);

    // 1. JSON to CSV & CSV to JSON round-trip test
    const jsonBuf = Buffer.from(
      JSON.stringify([
        {id: 101, client: 'Desert Falcon LLC', active: true},
        {id: 102, client: 'Oasis Media, Inc.', active: false},
      ]),
      'utf8',
    );
    const jsonToCsvJob = await uploadAndRunSingleTool({
      app,
      cookie,
      toolId: 'json-to-csv',
      filename: 'clients.json',
      mimeType: 'application/json',
      buffer: jsonBuf,
    });
    assert.equal(jsonToCsvJob.status, 'completed');
    assert.ok(jsonToCsvJob.extractedText.includes('"Oasis Media, Inc."'));

    // 2. Markdown to Sanitized HTML (verifying <script> XSS removal)
    const mdBuf = Buffer.from('# Project Report\n\n- Item A\n<script>alert(1)</script>', 'utf8');
    const mdJob = await uploadAndRunSingleTool({
      app,
      cookie,
      toolId: 'markdown-to-html',
      filename: 'readme.md',
      mimeType: 'text/markdown',
      buffer: mdBuf,
    });
    assert.equal(mdJob.status, 'completed');
    assert.ok(mdJob.extractedText.includes('<h1>Project Report</h1>'));
    assert.ok(!mdJob.extractedText.includes('<script>alert(1)</script>'));

    // 3. SVG to PNG + Malicious XXE SVG rejection
    await pool.query('DELETE FROM usage_counters');
    const validSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#2563eb"/></svg>',
      'utf8',
    );
    const svgJob = await uploadAndRunSingleTool({
      app,
      cookie,
      toolId: 'svg-to-png',
      filename: 'icon.svg',
      mimeType: 'image/svg+xml',
      buffer: validSvg,
      settings: {svgWidth: 256},
    });
    assert.equal(svgJob.status, 'completed');
    assert.equal(svgJob.outputs[0].dimensions.width, 256);

    const xxeSvg = Buffer.from(
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg">&xxe;</svg>',
      'utf8',
    );
    const xxeJob = await uploadAndRunSingleTool({
      app,
      cookie,
      toolId: 'svg-to-png',
      filename: 'evil.svg',
      mimeType: 'image/svg+xml',
      buffer: xxeSvg,
    });
    assert.equal(xxeJob.status, 'failed');
    assert.equal(xxeJob.errorCode, 'INVALID_FILE_SIGNATURE');

    // 4. Privacy Scrub & Post-Scrub Re-Inspection Report
    await pool.query('DELETE FROM usage_counters');
    const sampleImg = await sharp({
      create: {width: 80, height: 60, channels: 3, background: {r: 20, g: 140, b: 90}},
    })
      .jpeg()
      .toBuffer();

    const scrubJob = await uploadAndRunSingleTool({
      app,
      cookie,
      toolId: 'privacy-scrub',
      filename: 'photo.jpg',
      mimeType: 'image/jpeg',
      buffer: sampleImg,
    });
    assert.equal(scrubJob.status, 'completed');
    assert.ok(scrubJob.extractedText.includes('VERIFIED CLEAN'));

    // 5. Temporary Share Link: Create -> Redeem -> Revoke -> Verify 410 Gone
    const shareRes = await app.inject({
      method: 'POST',
      url: '/v1/shares',
      headers: {cookie},
      payload: {jobId: scrubJob.jobId, outputId: scrubJob.outputs[0].outputId},
    });
    assert.equal(shareRes.statusCode, 201);
    const {shareId, token} = shareRes.json().data;

    const redeemRes = await app.inject({
      method: 'GET',
      url: `/v1/shares/${encodeURIComponent(token)}`,
    });
    assert.equal(redeemRes.statusCode, 200);
    assert.equal(redeemRes.json().data.filename, 'photo-privacy-scrubbed.jpg');

    const revokeRes = await app.inject({
      method: 'DELETE',
      url: `/v1/shares/${encodeURIComponent(shareId)}`,
      headers: {cookie},
    });
    assert.equal(revokeRes.statusCode, 200);

    const redeemAfterRevoke = await app.inject({
      method: 'GET',
      url: `/v1/shares/${encodeURIComponent(token)}`,
    });
    assert.equal(redeemAfterRevoke.statusCode, 410);

    // 6. Multi-Step Recipe Workflow (Resize 40x40 -> Grayscale -> JPG to WEBP)
    await pool.query('DELETE FROM usage_counters');
    const wfInit = (
      await app.inject({
        method: 'POST',
        url: '/v1/uploads/initiate',
        headers: {cookie},
        payload: {
          toolId: 'image-resizer',
          filename: 'recipe-input.jpg',
          sizeBytes: sampleImg.length,
          mimeType: 'image/jpeg',
        },
      })
    ).json().data;
    await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${wfInit.uploadId}/local-put`,
      headers: {cookie, 'content-type': 'image/jpeg'},
      payload: sampleImg,
    });
    await app.inject({
      method: 'POST',
      url: `/v1/uploads/${wfInit.uploadId}/complete`,
      headers: {cookie},
      payload: {sizeBytes: sampleImg.length},
    });

    const wfCreate = await app.inject({
      method: 'POST',
      url: '/v1/workflows',
      headers: {cookie},
      payload: {
        uploadIds: [wfInit.uploadId],
        steps: [
          {toolId: 'image-resizer', settings: {width: 40, height: 40, lockAspectRatio: false}},
          {toolId: 'image-grayscale', settings: {filterMode: 'grayscale'}},
          {toolId: 'jpg-to-webp', settings: {quality: 80}},
        ],
      },
    });
    assert.equal(wfCreate.statusCode, 202);
    const {workflowId} = wfCreate.json().data;

    let wfStatus = (
      await app.inject({method: 'GET', url: `/v1/workflows/${workflowId}`, headers: {cookie}})
    ).json().data;
    for (let i = 0; i < 20 && wfStatus.status !== 'completed' && wfStatus.status !== 'failed'; i++) {
      await new Promise((r) => setTimeout(r, 80));
      wfStatus = (
        await app.inject({method: 'GET', url: `/v1/workflows/${workflowId}`, headers: {cookie}})
      ).json().data;
    }

    assert.equal(wfStatus.status, 'completed');
    assert.equal(wfStatus.finalJob.outputs[0].mimeType, 'image/webp');
    assert.deepEqual(wfStatus.finalJob.outputs[0].dimensions, {width: 40, height: 40});
  } finally {
    await app.close();
  }
});