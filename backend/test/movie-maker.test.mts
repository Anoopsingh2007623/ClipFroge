import express from 'express';
import type { Server } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const chunkSize = 8 * 1024 * 1024;
let storageDir = '';
let server: Server | undefined;
let baseUrl = '';

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(os.tmpdir(), 'clipforge-movie-maker-'));
  process.env.CLIPFORGE_MOVIE_MAKER_DIR = storageDir;
  const { default: movieMakerRoutes } = await import('../src/routes/movie-maker.routes');
  const app = express();
  app.use(express.json());
  app.use('/api/movie-maker', movieMakerRoutes);
  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start.');
  baseUrl = `http://127.0.0.1:${address.port}/api/movie-maker`;
});

afterAll(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) => {
      server?.close(error => error ? reject(error) : resolve());
    });
  }
  if (storageDir) await rm(storageDir, { recursive: true, force: true });
  delete process.env.CLIPFORGE_MOVIE_MAKER_DIR;
});

describe('Movie Maker resumable uploads', () => {
  it('rejects unsupported extensions and files larger than 6 GiB', async () => {
    const badFormat = await fetch(`${baseUrl}/upload/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileName: 'movie.exe', size: 20 })
    });
    expect(badFormat.status).toBe(400);

    const tooLarge = await fetch(`${baseUrl}/upload/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileName: 'movie.mp4', size: 6 * 1024 ** 3 + 1 })
    });
    expect(tooLarge.status).toBe(413);

    const maximum = await fetch(`${baseUrl}/upload/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileName: 'maximum.avi', size: 6 * 1024 ** 3 })
    });
    expect(maximum.status).toBe(201);
    await expect(maximum.json()).resolves.toMatchObject({
      success: true,
      totalChunks: 768
    });
  });

  it('persists acknowledged chunk hashes so an interrupted upload can resume', async () => {
    const initialized = await fetch(`${baseUrl}/upload/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fileName: 'movie.mkv', size: chunkSize + 2 })
    });
    expect(initialized.status).toBe(201);
    const { uploadId } = await initialized.json() as { uploadId: string };
    const data = Buffer.alloc(chunkSize, 7);
    const sha256 = createHash('sha256').update(data).digest('hex');

    const rejected = await fetch(`${baseUrl}/upload/chunk`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'x-upload-id': uploadId,
        'x-chunk-index': '0',
        'x-chunk-sha256': '0'.repeat(64)
      },
      body: data
    });
    expect(rejected.status).toBe(422);

    const accepted = await fetch(`${baseUrl}/upload/chunk`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'x-upload-id': uploadId,
        'x-chunk-index': '0',
        'x-chunk-sha256': sha256
      },
      body: data
    });
    expect(accepted.status).toBe(200);

    const resumed = await fetch(`${baseUrl}/upload/${uploadId}/status`);
    const status = await resumed.json() as {
      uploadedBytes: number;
      receivedChunks: number[];
      totalChunks: number;
    };
    expect(status.uploadedBytes).toBe(chunkSize);
    expect(status.receivedChunks).toEqual([0]);
    expect(status.totalChunks).toBe(2);

    const duplicate = await fetch(`${baseUrl}/upload/chunk`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'x-upload-id': uploadId,
        'x-chunk-index': '0',
        'x-chunk-sha256': sha256
      },
      body: data
    });
    expect(duplicate.status).toBe(200);
    await expect(duplicate.json()).resolves.toMatchObject({ duplicate: true });

    const incomplete = await fetch(`${baseUrl}/upload/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uploadId })
    });
    expect(incomplete.status).toBe(409);
    await expect(incomplete.json()).resolves.toMatchObject({ missingChunks: [1] });
  });
});
