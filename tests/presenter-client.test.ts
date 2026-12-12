import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';

describe('presenter requests', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('only declares a JSON body when the request actually sends one', async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ ok: true }));
    vi.stubGlobal('fetch', send);
    await api.deletePresenterParticipant('test-school', 'fixture-code', 'temporary-record');
    await api.issueExecutionProof('test-school', 'fixture-code');
    await api.bulkConfirmAttendance('test-school', 'fixture-code');
    await api.updatePresenterSettings('test-school', 'fixture-code', { mode: 'live' });

    for (const [, init] of send.mock.calls.slice(0, 3)) {
      expect(new Headers(init?.headers).has('content-type')).toBe(false);
      expect(init?.body).toBeUndefined();
    }
    const settings = send.mock.calls[3][1];
    expect(new Headers(settings?.headers).get('content-type')).toBe('application/json');
    expect(settings?.body).toBe('{"mode":"live"}');
  });

  it('downloads the CSV using the presenter header and preserves its original bytes', async () => {
    const content = new TextEncoder().encode('\uFEFF"اسم المشاركة"\r\n"اختبار"');
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(content));
    vi.stubGlobal('fetch', send);
    const file = await api.exportPresenterCsv('test-school', 'fixture-code');
    const [url, init] = send.mock.calls[0];
    expect(url).toBe('/api/presenter/test-school/export.csv');
    expect(new Headers(init?.headers).get('x-presenter-pin')).toBe('fixture-code');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(content);
  });
});
