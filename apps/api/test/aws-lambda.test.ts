import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LambdaContext, LambdaEvent } from 'hono/aws-lambda';

const config = vi.hoisted(() => ({ nodeEnv: 'production' }));
vi.mock('../src/env', () => ({ env: () => ({ NODE_ENV: config.nodeEnv }) }));
vi.mock('../src/app', async () => {
  const { Hono } = await import('hono');
  const { clientIp } = await import('../src/lib/http');
  return {
    createApp: () => new Hono()
      .get('/ip', (c) => c.json({ ip: clientIp(c), query: c.req.query('q') }))
      .post('/echo', async (c) => c.json(await c.req.json())),
  };
});

import { handler } from '../src/aws-lambda';

type HttpApiEvent = Extract<LambdaEvent, { rawPath: string }>;

function event(): HttpApiEvent {
  return {
    version: '2.0', routeKey: '$default', rawPath: '/ip', rawQueryString: 'q=hello',
    headers: { host: 'example.invalid', 'x-forwarded-for': '203.0.113.1', 'X-Real-IP': '203.0.113.2' },
    body: null, isBase64Encoded: false,
    requestContext: {
      accountId: 'test', apiId: 'test', authentication: null, authorizer: {}, domainName: 'example.invalid',
      domainPrefix: 'test', http: { method: 'GET', path: '/ip', protocol: 'HTTP/1.1', sourceIp: '192.0.2.1', userAgent: 'test' },
      requestId: 'test', routeKey: '$default', stage: '$default', time: 'test', timeEpoch: 0,
    },
  };
}

describe('AWS HTTP API adapter', () => {
  beforeEach(() => { config.nodeEnv = 'production'; });

  it('uses the trusted gateway source IP instead of forwarded headers', async () => {
    const result = await handler(event());
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ ip: '192.0.2.1', query: 'hello' });
  });

  it('forwards a base64-encoded JSON request and permits connection reuse', async () => {
    const request = event();
    request.rawPath = '/echo';
    request.requestContext.http.method = 'POST';
    request.headers['content-type'] = 'application/json';
    request.body = Buffer.from('{"value":"test"}').toString('base64');
    request.isBase64Encoded = true;
    const context: LambdaContext = {
      callbackWaitsForEmptyEventLoop: true, functionName: 'test', functionVersion: '1',
      invokedFunctionArn: 'test', memoryLimitInMB: '128', awsRequestId: 'test',
      logGroupName: 'test', logStreamName: 'test', getRemainingTimeInMillis: () => 1000,
    };
    const result = await handler(request, context);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ value: 'test' });
    expect(context.callbackWaitsForEmptyEventLoop).toBe(false);
  });

  it('rejects invalid gateway identity and non-production configuration', async () => {
    const request = event();
    request.requestContext.http.sourceIp = 'invalid';
    await expect(handler(request)).rejects.toThrow('valid source IP');
    config.nodeEnv = 'development';
    await expect(handler(event())).rejects.toThrow('NODE_ENV=production');
  });
});
