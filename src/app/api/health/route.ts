/** Reports whether the deployment is configured, without echoing any secret. */
import { envStatus } from '@/config/env';
import { CATALOGUE } from '@/config/catalogue';
import { MODELS, THRESHOLDS } from '@/config/pipeline';

export const runtime = 'nodejs';

export function GET(): Response {
  const keys = envStatus();
  return Response.json({
    ready: Object.values(keys).every(Boolean),
    keys,
    models: MODELS,
    thresholds: THRESHOLDS,
    products: CATALOGUE.map(({ id, name, material }) => ({ id, name, material })),
  });
}
