import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { HttpError } from './httpErrors.js';

export type InboxFile = {
  id: string;
  name: string;
  size: number;
  modifiedAt: string;
  createdAt: string;
};

export async function ensureDirectory(directory: string): Promise<void> {
  await fs.mkdir(directory, { recursive: true });
}

export function sanitizeFilename(filename: string): string {
  const basename = path.basename(filename).replace(/[\x00-\x1f\x7f]/g, '');
  const sanitized = basename.replace(/[<>:"/\\|?*]+/g, '_').trim();

  if (!sanitized || sanitized === '.' || sanitized === '..') {
    return 'file';
  }

  return sanitized.slice(0, 255);
}

export function createStoredFilename(originalName: string): string {
  return `${randomUUID()}-${sanitizeFilename(originalName)}`;
}

export function assertSafeDeviceName(device: string): string {
  const trimmed = device.trim();

  if (!trimmed) {
    throw new HttpError(400, 'Device is required.');
  }

  if (trimmed.includes(':') || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    throw new HttpError(400, 'Device must be a Tailscale hostname or IP without a trailing colon.');
  }

  return trimmed;
}

export function resolveInboxFilePath(inboxDir: string, id: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(id)) {
    throw new HttpError(400, 'Invalid file id.');
  }

  const resolved = path.resolve(inboxDir, id);
  const root = path.resolve(inboxDir);

  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new HttpError(400, 'Invalid file path.');
  }

  return resolved;
}

export async function listInboxFiles(inboxDir: string): Promise<InboxFile[]> {
  await ensureDirectory(inboxDir);
  const entries = await fs.readdir(inboxDir, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const filePath = path.join(inboxDir, entry.name);
        const stats = await fs.stat(filePath);

        return {
          id: entry.name,
          name: displayNameFromStoredName(entry.name),
          size: stats.size,
          modifiedAt: stats.mtime.toISOString(),
          createdAt: stats.birthtime.toISOString()
        };
      })
  );

  return files.sort((left, right) => right.modifiedAt.localeCompare(left.modifiedAt));
}

export async function readInboxFile(inboxDir: string, id: string): Promise<{ file: InboxFile; path: string }> {
  const filePath = resolveInboxFilePath(inboxDir, id);
  const stats = await fs.stat(filePath).catch(() => undefined);

  if (!stats?.isFile()) {
    throw new HttpError(404, 'File not found.');
  }

  return {
    path: filePath,
    file: {
      id,
      name: displayNameFromStoredName(id),
      size: stats.size,
      modifiedAt: stats.mtime.toISOString(),
      createdAt: stats.birthtime.toISOString()
    }
  };
}

export async function removeFiles(paths: string[]): Promise<void> {
  await Promise.all(paths.map((filePath) => fs.rm(filePath, { force: true }).catch(() => undefined)));
}

function displayNameFromStoredName(name: string): string {
  return name.replace(/^[0-9a-fA-F-]{36}-/, '');
}
