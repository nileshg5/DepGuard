import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { download, filenameFrom } from '../api/client.js';
import { saveFile } from './download.js';

beforeEach(() => {
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:one');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
});

describe('filenameFrom', () => {
  it('reads the quoted filename from Content-Disposition', () => {
    expect(filenameFrom('attachment; filename="depguard-shop-abc.md"')).toBe(
      'depguard-shop-abc.md',
    );
  });

  it('drops anything unsafe and falls back when the header is missing', () => {
    expect(filenameFrom('attachment; filename="../../evil name.md"')).toBe('....evilname.md');
    expect(filenameFrom(null)).toBe('download');
    expect(filenameFrom('attachment; filename=""')).toBe('download');
  });
});

describe('download', () => {
  it('sends the token only in the header and returns the blob with its filename', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response('a,b', {
          status: 200,
          headers: { 'content-disposition': 'attachment; filename="depguard-x-y.csv"' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await download('/api/projects/p1/scans/s1/export?format=csv', {
      token: 'secret-token',
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).not.toContain('secret-token');
    expect(init.headers.authorization).toBe('Bearer secret-token');
    expect(result.filename).toBe('depguard-x-y.csv');
    expect(await result.blob.text()).toBe('a,b');
  });

  it('throws an ApiError carrying the server code on failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'nope' } }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );

    await expect(download('/api/projects/p1/scans/s1/export?format=md')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });
});

describe('saveFile', () => {
  it('clicks a temporary link with the filename and releases the object URL', async () => {
    const clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      clicked.push({ download: this.download, href: this.href });
    });

    saveFile(new Blob(['x']), 'depguard-shop-s1.md');

    expect(clicked).toEqual([expect.objectContaining({ download: 'depguard-shop-s1.md' })]);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:one');
  });
});
