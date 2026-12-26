const BACKEND_ORIGIN = (process.env.OPENWA_BACKEND_URL || 'http://187.127.147.96:2785').replace(/\/+$/, '');

const SKIP_REQ_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'upgrade',
  'accept-encoding',
  'x-forwarded-host',
  'x-forwarded-port',
  'x-forwarded-proto',
  'x-vercel-id',
  'x-vercel-deployment-url',
  'x-vercel-forwarded-for',
  'x-vercel-ip-as-number',
  'x-vercel-ip-city',
  'x-vercel-ip-continent',
  'x-vercel-ip-country',
  'x-vercel-ip-country-region',
  'x-vercel-ip-latitude',
  'x-vercel-ip-longitude',
  'x-vercel-ip-postal-code',
  'x-vercel-ip-timezone',
  'x-vercel-ja4-digest',
  'x-vercel-oidc-token',
  'x-vercel-proxied-for',
  'x-vercel-proxy-signature',
  'x-vercel-proxy-signature-ts',
]);

const SKIP_RES_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'keep-alive',
  'set-cookie',
]);

export default {
  async fetch(request) {
    const incomingUrl = new URL(request.url);
    const params = new URLSearchParams(incomingUrl.searchParams);
    const rawPath = params.get('__path');
    params.delete('__path');

    const targetPath = rawPath ? (rawPath.startsWith('/') ? rawPath : `/${rawPath}`) : incomingUrl.pathname;
    const qs = params.toString();
    const targetUrl = `${BACKEND_ORIGIN}${targetPath}${qs ? `?${qs}` : ''}`;

    const headers = new Headers();
    for (const [key, value] of request.headers.entries()) {
      if (!SKIP_REQ_HEADERS.has(key.toLowerCase())) {
        headers.set(key, value);
      }
    }

    const method = request.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const body = hasBody ? await request.arrayBuffer() : undefined;

    try {
      const upstream = await fetch(targetUrl, {
        method,
        headers,
        body: body && body.byteLength > 0 ? body : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(25000),
      });

      const resHeaders = new Headers();
      for (const [key, value] of upstream.headers.entries()) {
        if (!SKIP_RES_HEADERS.has(key.toLowerCase())) {
          resHeaders.set(key, value);
        }
      }

      if (typeof upstream.headers.getSetCookie === 'function') {
        for (const cookie of upstream.headers.getSetCookie()) {
          resHeaders.append('set-cookie', cookie);
        }
      } else {
        const setCookie = upstream.headers.get('set-cookie');
        if (setCookie) {
          resHeaders.append('set-cookie', setCookie);
        }
      }

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: resHeaders,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({
          statusCode: 502,
          message: 'Failed to reach OpenWA backend',
          error: err instanceof Error ? err.message : String(err),
        }),
        {
          status: 502,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        },
      );
    }
  },
};
