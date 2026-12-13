import { handle } from '@hono/node-server/vercel';
import { createApp } from './app';

export default handle(createApp());
