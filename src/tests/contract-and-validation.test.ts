import test from 'node:test';
import assert from 'node:assert/strict';
import {BRAND_CONFIG, isFeatureEnabled} from '../config/brand';
import {getActiveTools, getAllTools, getToolById} from '../config/tools';
import {MockApiAdapter} from '../lib/mock-api/adapter';
import {
  calculateSavingsPercent,
  formatBytes,
  formatRemainingTime,
  isValidHexColor,
  parsePageRanges,
  validateBatchForTool,
  validateSingleFileForTool,
} from '../lib/tool-validation';

test('tool catalog respects conditional Searchable PDF feature flag', () => {
  assert.equal(isFeatureEnabled('ENABLE_SEARCHABLE_PDF'), false);
  const all = getAllTools();
  const active = getActiveTools();
  assert.ok(all.length >= 55);
  assert.equal(active.length, all.length - 3);
  assert.equal(active.some((t) => t.toolId === 'searchable-pdf'), false);
  assert.equal(BRAND_CONFIG.retentionHours, 1);
});

test('file validation rejects oversized, empty, and unsupported files clearly', () => {
  const pngToJpg = getToolById('png-to-jpg')!;
  const ok = validateSingleFileForTool({name: 'photo.png', size: 1024, type: 'image/png'}, pngToJpg);
  assert.equal(ok.valid, true);

  const empty = validateSingleFileForTool({name: 'empty.png', size: 0, type: 'image/png'}, pngToJpg);
  assert.equal(empty.valid, false);
  assert.equal(empty.code, 'UNSUPPORTED_FORMAT');

  const wrongExt = validateSingleFileForTool({name: 'doc.pdf', size: 1024, type: 'application/pdf'}, pngToJpg);
  assert.equal(wrongExt.valid, false);
  assert.equal(wrongExt.code, 'UNSUPPORTED_FORMAT');

  const tooBig = validateSingleFileForTool(
    {name: 'huge.png', size: 30 * 1024 * 1024, type: 'image/png'},
    pngToJpg,
  );
  assert.equal(tooBig.valid, false);
  assert.equal(tooBig.code, 'FILE_TOO_LARGE');
});

test('multi-file batch validation enforces minFiles and maxFiles for Merge PDF', () => {
  const mergePdf = getToolById('merge-pdf')!;
  const single = validateBatchForTool([{name: 'a.pdf', size: 1000, type: 'application/pdf'}], mergePdf);
  assert.equal(single.valid, false);

  const pair = validateBatchForTool(
    [
      {name: 'a.pdf', size: 1000, type: 'application/pdf'},
      {name: 'b.pdf', size: 2000, type: 'application/pdf'},
    ],
    mergePdf,
  );
  assert.equal(pair.valid, true);
});

test('page range parser validates bounds and formatting', () => {
  const valid = parsePageRanges('1-3, 5', 10);
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.pages, [1, 2, 3, 5]);

  const outOfBounds = parsePageRanges('1-12', 10);
  assert.equal(outOfBounds.valid, false);

  const inverted = parsePageRanges('5-2', 10);
  assert.equal(inverted.valid, false);
});

test('formatting helpers compute bytes, savings, hex colors, and countdown', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(calculateSavingsPercent(1000, 280), 72);
  assert.equal(isValidHexColor('#FFFFFF'), true);
  assert.equal(isValidHexColor('blue'), false);

  const future = new Date(Date.now() + 125_000).toISOString();
  const countdown = formatRemainingTime(future, Date.now());
  assert.equal(countdown.expired, false);
  assert.match(countdown.label, /02m 0[45]s remaining/);

  const past = new Date(Date.now() - 1000).toISOString();
  assert.equal(formatRemainingTime(past, Date.now()).expired, true);
});

test('MockApiAdapter executes upload -> job -> poll -> zip -> chaining -> immediate delete', async () => {
  const api = new MockApiAdapter();
  const init1 = await api.initiateUpload({
    toolId: 'pdf-to-jpg',
    filename: 'slides.pdf',
    sizeBytes: 250_000,
    mimeType: 'application/pdf',
  });
  await api.uploadToPresignedUrl(init1.presignedPutUrl, new Blob(['pdf']), init1.requiredHeaders);
  await api.completeUpload(init1.uploadId, {sizeBytes: 250_000, etag: 'e1'});

  const jobRes = await api.createJob({
    toolId: 'pdf-to-jpg',
    uploadIds: [init1.uploadId],
    settings: {pageRangeMode: 'ALL', dpi: 150},
    idempotencyKey: 'test-idem-1',
  });

  // Poll until completed
  let status = await api.getJob(jobRes.jobId);
  for (let i = 0; i < 6 && status.status !== 'completed'; i++) {
    status = await api.getJob(jobRes.jobId);
  }
  assert.equal(status.status, 'completed');
  assert.equal(status.isMockResult, true);
  assert.ok(status.outputs.length > 1);
  assert.ok(status.archiveOutput?.isArchive);

  // Chain first rendered JPG directly into image-compressor without re-uploading
  const chainedJob = await api.createJob({
    toolId: 'image-compressor',
    sourceJobOutputId: status.outputs[0].outputId,
    settings: {quality: 75, stripMetadata: true},
    idempotencyKey: 'test-idem-2',
  });
  let chainedStatus = await api.getJob(chainedJob.jobId);
  for (let i = 0; i < 6 && chainedStatus.status !== 'completed'; i++) {
    chainedStatus = await api.getJob(chainedJob.jobId);
  }
  assert.equal(chainedStatus.status, 'completed');
  assert.equal(chainedStatus.outputs.length, 1);

  // Immediate deletion
  const del = await api.deleteJob(chainedJob.jobId);
  assert.equal(del.status, 'cancelled');
  const afterDelete = await api.getJob(chainedJob.jobId);
  assert.equal(afterDelete.status, 'cancelled');
  assert.equal(afterDelete.outputs.length, 0);
});
