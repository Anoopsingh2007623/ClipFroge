import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { VideoService } from './video';

describe('VideoService', () => {
  let service: VideoService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(VideoService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('sends each movie upload chunk with its upload ID and integrity hash', () => {
    service.uploadMovieChunk('00000000-0000-4000-8000-000000000000', 2, new Blob(['chunk']), 'a'.repeat(64))
      .subscribe();

    const request = http.expectOne(`${service.MOVIE_MAKER_URL}/upload/chunk`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('X-Upload-Id')).toBe('00000000-0000-4000-8000-000000000000');
    expect(request.request.headers.get('X-Chunk-Index')).toBe('2');
    expect(request.request.headers.get('X-Chunk-SHA256')).toBe('a'.repeat(64));
    request.flush({ success: true });
  });
});
