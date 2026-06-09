import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertSafeDeviceName, resolveInboxFilePath, sanitizeFilename } from '../src/files.js';
import { HttpError } from '../src/httpErrors.js';

describe('file safety helpers', () => {
  it('sanitizes dangerous filenames', () => {
    expect(sanitizeFilename('../secret.txt')).toBe('secret.txt');
    expect(sanitizeFilename('bad:name?.txt')).toBe('bad_name_.txt');
    expect(sanitizeFilename('\0')).toBe('file');
  });

  it('rejects unsafe inbox ids', () => {
    expect(() => resolveInboxFilePath('/tmp/inbox', '../secret.txt')).toThrow(HttpError);
    expect(() => resolveInboxFilePath('/tmp/inbox', 'nested/file.txt')).toThrow(HttpError);
  });

  it('resolves safe inbox ids inside the inbox directory', () => {
    const resolved = resolveInboxFilePath('/tmp/inbox', 'hello.txt');
    expect(resolved).toBe(path.resolve('/tmp/inbox/hello.txt'));
  });

  it('accepts device hostnames without scp syntax', () => {
    expect(assertSafeDeviceName('phone')).toBe('phone');
    expect(() => assertSafeDeviceName('phone:')).toThrow(HttpError);
    expect(() => assertSafeDeviceName('foo/bar')).toThrow(HttpError);
  });
});
