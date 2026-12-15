import { isIP } from 'node:net';
import { handle, type LambdaContext, type LambdaEvent } from 'hono/aws-lambda';
import { createApp } from './app';
import { env } from './env';

type HttpApiEvent = Extract<LambdaEvent, { rawPath: string }>;

const handleRequest = handle(createApp());

export async function handler(event: HttpApiEvent, context?: LambdaContext) {
  if (env().NODE_ENV !== 'production') throw new Error('AWS Lambda requires NODE_ENV=production');
  if (event.version !== '2.0' || !isIP(event.requestContext?.http?.sourceIp ?? '')) {
    throw new Error('AWS Lambda requires an API Gateway HTTP API v2 event with a valid source IP');
  }
  if (context) context.callbackWaitsForEmptyEventLoop = false;

  const headers = Object.fromEntries(
    Object.entries(event.headers ?? {}).filter(([name]) => !['x-forwarded-for', 'x-real-ip'].includes(name.toLowerCase())),
  );
  headers['x-forwarded-for'] = event.requestContext.http.sourceIp;
  return handleRequest({ ...event, headers }, context);
}
