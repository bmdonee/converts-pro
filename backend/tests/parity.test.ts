import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {BACKEND_TOOLS} from '../src/config/tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Frontend src/config/tools.ts, Backend BACKEND_TOOLS, and docs/TOOL-CATALOG.csv are 100% synchronized', async () => {
  const backendIds = Object.keys(BACKEND_TOOLS).sort();

  // 1. Parse toolId entries from Frontend src/config/tools.ts
  const frontendToolsPath = path.resolve(__dirname, '../../src/config/tools.ts');
  const frontendSource = await fs.readFile(frontendToolsPath, 'utf8');
  const frontendMatches = Array.from(frontendSource.matchAll(/toolId:\s*'([^']+)'/g));
  const frontendIds = frontendMatches.map((m) => m[1]).sort();

  assert.deepEqual(
    frontendIds,
    backendIds,
    'Frontend TOOL_CATALOG and Backend BACKEND_TOOLS must contain the exact same toolIds',
  );

  // 2. Parse docs/TOOL-CATALOG.csv and verify every row matches Backend & Frontend
  const csvPath = path.resolve(__dirname, '../../docs/TOOL-CATALOG.csv');
  const csvContent = await fs.readFile(csvPath, 'utf8');
  const lines = csvContent
    .trim()
    .split('\n')
    .slice(1)
    .filter(Boolean);

  const csvIds: string[] = [];
  for (const line of lines) {
    const toolId = line.split(',')[0].trim();
    csvIds.push(toolId);
    assert.ok(BACKEND_TOOLS[toolId], `CSV toolId "${toolId}" missing in BACKEND_TOOLS`);
  }

  assert.deepEqual(
    csvIds.sort(),
    frontendIds,
    'docs/TOOL-CATALOG.csv toolIds must match Frontend and Backend registries',
  );
});