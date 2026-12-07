import {type FileConvertApi} from '@/contracts/api';
import {ProductionHttpAdapter} from '@/lib/api/http-adapter';
import {MockApiAdapter} from '@/lib/mock-api/adapter';

let cachedApi: FileConvertApi | null = null;

export function getApiMode(): 'mock' | 'live' {
  return process.env.NEXT_PUBLIC_API_MODE === 'live' ? 'live' : 'mock';
}

export function createFileConvertApi(mode: 'mock' | 'live' = getApiMode()): FileConvertApi {
  if (mode === 'live') {
    return new ProductionHttpAdapter();
  }
  return new MockApiAdapter();
}

export function getFileConvertApi(): FileConvertApi {
  if (!cachedApi) {
    cachedApi = createFileConvertApi();
  }
  return cachedApi;
}

export function resetFileConvertApiForTesting(): void {
  cachedApi = null;
}
