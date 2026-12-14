import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

test('webhook POST requests require a valid configured Telegram secret', async () => {
  const health = await worker.fetch(new Request('https://worker.test/'), {});
  assert.equal(health.status, 200);

  const missing = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"update_id":1}',
  }), {});
  assert.equal(missing.status, 503);

  const invalidConfiguration = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"update_id":1}',
  }), { WEBHOOK_SECRET: 'invalid secret with spaces' });
  assert.equal(invalidConfiguration.status, 503);

  const mismatch = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'wrong-secret' }, body: '{"update_id":1}',
  }), { WEBHOOK_SECRET: 'correct_secret-123' });
  assert.equal(mismatch.status, 401);

  const authenticatedInvalidJson = await worker.fetch(new Request('https://worker.test/', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'correct_secret-123' }, body: '{',
  }), { WEBHOOK_SECRET: 'correct_secret-123' });
  assert.equal(authenticatedInvalidJson.status, 400);
});
