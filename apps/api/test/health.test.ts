import { expect, it } from 'vitest';
import { app } from '../src/app.ts';

it('serves the health endpoint without cloud credentials', async () => {
  const response = await app.request('/v1/health');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});
