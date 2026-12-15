import { createApp } from './app';
import { setRuntimeEnvVars } from './env';

interface HyperdriveBinding {
  connectionString: string;
}

interface WorkerBindings {
  DB: HyperdriveBinding;
  [key: string]: unknown;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

const app = createApp();

function configureRuntime(bindings: WorkerBindings) {
  if (!bindings.DB?.connectionString) throw new Error('Cloudflare Hyperdrive binding DB is required');
  const variables = Object.fromEntries(
    Object.entries(bindings).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
  setRuntimeEnvVars({ ...variables, DATABASE_URL: bindings.DB.connectionString });
}

export default {
  fetch(request: Request, bindings: WorkerBindings) {
    configureRuntime(bindings);
    return app.fetch(request, bindings);
  },

  scheduled(_controller: unknown, bindings: WorkerBindings, context: WorkerExecutionContext) {
    configureRuntime(bindings);
    const secret = bindings.CRON_SECRET;
    if (typeof secret !== 'string' || secret.length < 16) throw new Error('CRON_SECRET must be configured for the daily job');
    const request = new Request('https://chaloride-api.internal/v1/public/jobs/daily', {
      headers: { authorization: `Bearer ${secret}` },
    });
    context.waitUntil(Promise.resolve(app.fetch(request, bindings)).then((response) => {
      if (!response.ok) throw new Error(`Daily job failed with status ${response.status}`);
    }));
  },
};
