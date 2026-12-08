export const dynamic = 'force-dynamic';

function getBackendOrigin(): string {
  if (process.env.BACKEND_INTERNAL_URL) {
    return process.env.BACKEND_INTERNAL_URL.replace(/\/+$/, '');
  }
  return process.env.NODE_ENV === 'production'
    ? 'http://api:4080'
    : 'http://127.0.0.1:4080';
}

async function proxyToFastify(
  req: Request,
  context: {params: Promise<{path: string[]}>},
): Promise<Response> {
  const {path} = await context.params;
  const targetPath = path.join('/');
  const incomingUrl = new URL(req.url);
  const search = incomingUrl.search || '';
  const targetUrl = `${getBackendOrigin()}/${targetPath}${search}`;

  const headers = new Headers();
  req.headers.forEach((value: string, key: string) => {
    const lower = key.toLowerCase();
    if (lower !== 'host' && lower !== 'connection' && lower !== 'content-length') {
      headers.set(key, value);
    }
  });

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: bodyBuffer,
      redirect: 'manual',
      cache: 'no-store',
    });

    const responseHeaders = new Headers();
    upstreamRes.headers.forEach((value: string, key: string) => {
      const lower = key.toLowerCase();
      if (lower !== 'transfer-encoding' && lower !== 'content-encoding') {
        responseHeaders.set(key, value);
      }
    });

    const setCookies =
      typeof upstreamRes.headers.getSetCookie === 'function'
        ? upstreamRes.headers.getSetCookie()
        : [];
    if (setCookies.length > 0) {
      responseHeaders.delete('set-cookie');
      for (const sc of setCookies) {
        responseHeaders.append('set-cookie', sc);
      }
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error('[API Proxy Error]: Could not reach Fastify at', targetUrl, err);
    return Response.json(
      {
        requestId: 'proxy_err',
        error: {
          code: 'PROCESSING_FAILED',
          message: 'Backend API service is starting up or unreachable. Please retry in a few seconds.',
        },
      },
      {status: 502},
    );
  }
}

export const GET = proxyToFastify;
export const POST = proxyToFastify;
export const PUT = proxyToFastify;
export const PATCH = proxyToFastify;
export const DELETE = proxyToFastify;
export const OPTIONS = proxyToFastify;