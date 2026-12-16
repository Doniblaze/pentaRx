import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import check, { checkPhoto } from '../api/check';

// Eight-pixel JPEG of the app icon. No private photos or real API calls are needed.
const image = 'data:image/jpeg;base64,/9j/2wBDACgcHiMeGSgjISMtKygwPGRBPDc3PHtYXUlkkYCZlo+AjIqgtObDoKrarYqMyP/L2u71////m8H////6/+b9//j/2wBDASstLTw1PHZBQXb4pYyl+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAbEAACAgMBAAAAAAAAAAAAAAAAARFBBBIk0f/EABUBAQEAAAAAAAAAAAAAAAAAAAAD/8QAFREBAQAAAAAAAAAAAAAAAAAAADH/2gAMAwEAAhEDEQA/AJ8rwVMbpVb8AATr/9k=';
const provider = vi.fn<typeof fetch>();

async function submit(body: unknown = { image }, method = 'POST', headers = {}, stream = false, handler = check) {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    method, headers: { 'content-type': 'application/json', ...headers }, body: stream ? undefined : body,
  });
  const res = { statusCode: 0, setHeader: vi.fn(), end: vi.fn() };
  await handler(req as unknown as IncomingMessage, res as unknown as ServerResponse);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  expect(res.end).toHaveBeenCalledTimes(1);
  return { status: res.statusCode, body: JSON.parse(res.end.mock.calls[0][0]) };
}

function reply(value: unknown, finish = 'stop') {
  provider.mockResolvedValueOnce(Response.json({
    choices: [{ finish_reason: finish, message: { content: JSON.stringify(value) } }],
  }));
}

beforeEach(() => {
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
  vi.stubEnv('OPENROUTER_MODEL', '');
  vi.stubGlobal('fetch', provider);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  provider.mockReset();
});

describe('photo screening', () => {
  it('sends one image and a strict schema to the server-selected vision model', async () => {
    const result = { view: 'clear', signs: ['swollen_face', 'drooping_wing'] };
    reply(result);
    expect(await submit({ image, model: 'client-choice', prompt: 'client-text' }, 'POST', {}, true))
      .toEqual({ status: 200, body: result });
    expect(provider).toHaveBeenCalledTimes(1);
    const [endpoint, options] = provider.mock.calls[0];
    expect(endpoint).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    const payload = JSON.parse(String(options?.body));
    expect(payload.model).toBe('openai/gpt-4.1-mini');
    expect(payload.response_format.json_schema.strict).toBe(true);
    expect(payload.messages[1].content[1]).toEqual({ type: 'image_url', image_url: { url: image } });
    expect(options?.body).not.toContain('client-text');
  });

  it.each(['clear', 'no_chicken', 'blurry', 'uncertain', 'crowded'])('keeps the %s result distinct', async view => {
    const result = { view, signs: [] };
    reply(result);
    expect(await submit()).toEqual({ status: 200, body: result });
  });

  it('refuses requests without a key instead of giving a default result', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    const { status, body } = await submit();
    expect(status).toBe(503);
    expect(body.error).toContain('OpenRouter');
    expect(provider).not.toHaveBeenCalled();
  });

  it('uses the current local server settings without persisting them into the next restart', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');
    const local = (key: string) => submit({ image }, 'POST', {}, true, (req, res) =>
      checkPhoto(req, res, { OPENROUTER_API_KEY: key, OPENROUTER_MODEL: 'test/vision' }));
    expect((await local('')).status).toBe(503);
    reply({ view: 'clear', signs: [] });
    expect((await local('new-key')).status).toBe(200);
    const [, options] = provider.mock.calls[0];
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer new-key' });
    expect(JSON.parse(String(options?.body)).model).toBe('test/vision');
    expect(process.env.OPENROUTER_API_KEY).toBe('');
    expect((await local('')).status).toBe(503);
  });

  it('rejects invalid, external, oversized and cross-site inputs before using the provider', async () => {
    expect((await submit({}, 'GET')).status).toBe(405);
    expect((await submit({}, 'POST', { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await submit({ image }, 'POST', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await submit({ image }, 'POST', { 'content-length': '5000000' })).status).toBe(413);
    for (const input of [{}, { image: 42 }, { image: 'https://example.org/bird' }, { image: image.slice(0, -12) }]) {
      expect((await submit(input)).status).toBe(400);
    }
    expect(provider).not.toHaveBeenCalled();
  });

  it('rejects inconsistent, arbitrary or incomplete results', async () => {
    for (const result of [
      null, {}, { view: 'healthy', signs: [] }, { view: 'clear', signs: ['arbitrary text'] },
      { view: 'clear', signs: ['injury', 'injury'] }, { view: 'no_chicken', signs: ['discharge'] },
      { view: 'clear', signs: [], advice: 'arbitrary text' }, { view: 'clear', signs: ['__proto__'] },
    ]) {
      reply(result);
      expect((await submit()).status).toBe(502);
    }
    reply({ view: 'clear', signs: [] }, 'length');
    expect((await submit()).status).toBe(502);
  });

  it('handles provider errors without leaking upstream details', async () => {
    provider.mockResolvedValueOnce(new Response('internal detail', { status: 401 }));
    const denied = await submit();
    expect(denied.status).toBe(503);
    expect(denied.body.error).not.toContain('internal detail');
    provider.mockResolvedValueOnce(new Response('', { status: 429 }));
    expect((await submit()).status).toBe(429);
    provider.mockRejectedValueOnce(new Error('network'));
    expect((await submit()).status).toBe(502);
  });
});
