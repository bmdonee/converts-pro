import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {PDFDocument, rgb, StandardFonts} from 'pdf-lib';
import {buildFastifyApp} from '../src/api/app.js';
import {pool} from '../src/db/index.js';
import {initializeDatabaseAndSeed} from '../src/db/init.js';
import {processJobById} from '../src/worker/index.js';

function extractCookieHeader(setCookieHeader: string | string[] | undefined): string {
  if (!setCookieHeader) return '';
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return list.map((c) => c.split(';')[0]).join('; ');
}

interface BenchmarkMetric {
  operation: string;
  wallMs: number;
  cpuUserMs: number;
  rssDeltaKB: number;
}

async function runMeasuredJob(params: {
  app: Awaited<ReturnType<typeof buildFastifyApp>>;
  cookie: string;
  toolId: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
  settings?: Record<string, unknown>;
  benchmarks: BenchmarkMetric[];
  label: string;
}) {
  const {app, cookie, toolId, filename, mimeType, buffer, settings = {}, benchmarks, label} = params;
  await pool.query('DELETE FROM usage_counters');

  const initRes = await app.inject({
    method: 'POST',
    url: '/v1/uploads/initiate',
    headers: {cookie},
    payload: {toolId, filename, sizeBytes: Math.max(1, buffer.length), mimeType},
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
      idempotencyKey: `compat_${toolId}_${Date.now()}_${Math.random()}`,
    },
  });
  assert.equal(jobRes.statusCode, 202);
  const {jobId} = jobRes.json().data;

  const startCpu = process.cpuUsage();
  const startMem = process.memoryUsage().rss;
  const startWall = performance.now();

  await processJobById(jobId);

  const wallMs = Math.round(performance.now() - startWall);
  const cpuDiff = process.cpuUsage(startCpu);
  const cpuUserMs = Math.round((cpuDiff.user + cpuDiff.system) / 1000);
  const rssDeltaKB = Math.round((process.memoryUsage().rss - startMem) / 1024);

  benchmarks.push({operation: label, wallMs, cpuUserMs, rssDeltaKB});

  const statusRes = await app.inject({
    method: 'GET',
    url: `/v1/jobs/${jobId}`,
    headers: {cookie},
  });
  return statusRes.json().data;
}

async function buildSampleTablePdf(options: {pages: number; columns: number}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Courier);

  for (let p = 1; p <= options.pages; p++) {
    const page = pdfDoc.addPage([612, 792]);
    let y = 720;
    const headers = Array.from({length: options.columns}, (_, i) => `COL_${i + 1}`).join('    ');
    page.drawText(headers, {x: 50, y, size: 11, font, color: rgb(0, 0, 0)});
    y -= 24;

    for (let r = 1; r <= 6; r++) {
      const rowText = Array.from(
        {length: options.columns},
        (_, c) => `P${p}R${r}C${c + 1}_${(r * 125).toFixed(2)}`,
      ).join('    ');
      page.drawText(rowText, {x: 50, y, size: 10, font, color: rgb(0.1, 0.1, 0.1)});
      y -= 20;
    }
  }

  return Buffer.from(await pdfDoc.save());
}

test('Area C Complete Compatibility & Benchmark System: Multi-sample AVIF, Multi-page PDF Tables, Corrupt/Empty/Large Inputs, Ledger Refunds, and CPU/RAM Benchmarks', async () => {
  await initializeDatabaseAndSeed();
  await pool.query('DELETE FROM usage_counters');
  const app = await buildFastifyApp();
  const benchmarks: BenchmarkMetric[] = [];

  try {
    const guestRes = await app.inject({method: 'POST', url: '/v1/guest/sessions', payload: {}});
    const cookie = extractCookieHeader(guestRes.headers['set-cookie']);

    // =========================================================================
    // 1. MULTI-SAMPLE AVIF COMPATIBILITY MATRIX (RGB, Alpha, Odd-Dimensions)
    // =========================================================================
    const avifSample1_Rgb = await sharp({
      create: {width: 120, height: 90, channels: 3, background: {r: 220, g: 60, b: 40}},
    })
      .avif({quality: 75})
      .toBuffer();

    const avifSample2_Alpha = await sharp({
      create: {width: 96, height: 96, channels: 4, background: {r: 30, g: 144, b: 255, alpha: 0.5}},
    })
      .avif({quality: 80})
      .toBuffer();

    const avifSample3_OddWide = await sharp({
      create: {width: 213, height: 67, channels: 3, background: {r: 16, g: 185, b: 129}},
    })
      .avif({quality: 70})
      .toBuffer();

    const avifJob1 = await runMeasuredJob({
      app,
      cookie,
      toolId: 'avif-to-jpg',
      filename: 'sample1-rgb.avif',
      mimeType: 'image/avif',
      buffer: avifSample1_Rgb,
      benchmarks,
      label: 'AVIF-to-JPG (Sample 1: RGB 120x90)',
    });
    assert.equal(avifJob1.status, 'completed');
    assert.deepEqual(avifJob1.outputs[0].dimensions, {width: 120, height: 90});

    const avifJob2 = await runMeasuredJob({
      app,
      cookie,
      toolId: 'avif-to-png',
      filename: 'sample2-alpha.avif',
      mimeType: 'image/avif',
      buffer: avifSample2_Alpha,
      benchmarks,
      label: 'AVIF-to-PNG (Sample 2: Alpha 96x96)',
    });
    assert.equal(avifJob2.status, 'completed');
    assert.deepEqual(avifJob2.outputs[0].dimensions, {width: 96, height: 96});

    const avifJob3 = await runMeasuredJob({
      app,
      cookie,
      toolId: 'avif-to-jpg',
      filename: 'sample3-odd.avif',
      mimeType: 'image/avif',
      buffer: avifSample3_OddWide,
      benchmarks,
      label: 'AVIF-to-JPG (Sample 3: Odd 213x67)',
    });
    assert.equal(avifJob3.status, 'completed');
    assert.deepEqual(avifJob3.outputs[0].dimensions, {width: 213, height: 67});

    // =========================================================================
    // 2. PDF-TO-EXCEL (TABLE EXTRACTOR) MULTI-SCENARIO TESTS
    //    (Simple 2-Col Table vs. Multi-Page 4-Col Financial Table)
    // =========================================================================
    const simpleTablePdf = await buildSampleTablePdf({pages: 1, columns: 2});
    const tableJob1 = await runMeasuredJob({
      app,
      cookie,
      toolId: 'pdf-table-extractor',
      filename: 'simple-table.pdf',
      mimeType: 'application/pdf',
      buffer: simpleTablePdf,
      benchmarks,
      label: 'PDF-Table-Extractor (1-Page, 2-Column)',
    });
    assert.equal(tableJob1.status, 'completed');
    assert.equal(tableJob1.outputs.length, 2); // Both .XLSX and .CSV generated
    assert.ok(tableJob1.extractedText.includes('COL_1,COL_2'));

    const multiPageTablePdf = await buildSampleTablePdf({pages: 3, columns: 4});
    const tableJob2 = await runMeasuredJob({
      app,
      cookie,
      toolId: 'pdf-table-extractor',
      filename: 'multi-page-4col.pdf',
      mimeType: 'application/pdf',
      buffer: multiPageTablePdf,
      benchmarks,
      label: 'PDF-Table-Extractor (3-Page, 4-Column)',
    });
    assert.equal(tableJob2.status, 'completed');
    assert.ok(tableJob2.extractedText.includes('COL_1,COL_2,COL_3,COL_4'));
    assert.ok(tableJob2.extractedText.includes('P3R6C4_750.00'));

    // =========================================================================
    // 3. EMPTY, CORRUPTED, SPOOFED & OVERSIZED BOUNDARY TESTS + LEDGER REFUND
    // =========================================================================
    // 3A. Oversized File (Exceeds 25 MB Free Cap) -> Rejected at Initiate
    const oversizedInit = await app.inject({
      method: 'POST',
      url: '/v1/uploads/initiate',
      headers: {cookie},
      payload: {
        toolId: 'avif-to-jpg',
        filename: 'huge.avif',
        sizeBytes: 30 * 1024 * 1024,
        mimeType: 'image/avif',
      },
    });
    assert.equal(oversizedInit.statusCode, 400);
    assert.equal(oversizedInit.json().error.code, 'FILE_TOO_LARGE');

    // 3B. Empty (0-byte) Upload on Local-Put -> Rejected with 400
    const emptyInit = (
      await app.inject({
        method: 'POST',
        url: '/v1/uploads/initiate',
        headers: {cookie},
        payload: {
          toolId: 'png-to-jpg',
          filename: 'zero.png',
          sizeBytes: 100,
          mimeType: 'image/png',
        },
      })
    ).json().data;

    const emptyPut = await app.inject({
      method: 'PUT',
      url: `/v1/uploads/${emptyInit.uploadId}/local-put`,
      headers: {cookie, 'content-type': 'image/png'},
      payload: Buffer.alloc(0),
    });
    assert.equal(emptyPut.statusCode, 400);

    // 3C. Corrupted / Truncated JPEG Buffer -> Fails safely & triggers Usage Ledger Refund
    const corruptJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
    const corruptJob = await runMeasuredJob({
      app,
      cookie,
      toolId: 'jpg-to-png',
      filename: 'corrupt.jpg',
      mimeType: 'image/jpeg',
      buffer: corruptJpg,
      benchmarks,
      label: 'Corrupt Truncated JPEG Guard & Refund',
    });
    assert.equal(corruptJob.status, 'failed');

    // Verify usage_ledger marked this failed job as 'refunded'
    const billingRes = await app.inject({
      method: 'GET',
      url: '/v1/billing/overview',
      headers: {cookie},
    });
    assert.equal(billingRes.statusCode, 200);
    const ledgerEntries = billingRes.json().data.ledger as Array<{jobId: string; status: string}>;
    const refundedEntry = ledgerEntries.find((l) => l.jobId === corruptJob.jobId);
    assert.ok(refundedEntry);
    assert.equal(refundedEntry.status, 'refunded');

    console.table(benchmarks);
  } finally {
    await app.close();
  }
});