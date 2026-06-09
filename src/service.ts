import fs from 'node:fs/promises';
import path from 'node:path';
import { AppConfig } from './config.js';
import {
  createStoredFilename,
  ensureDirectory,
  listInboxFiles,
  readInboxFile,
  removeFiles,
  sanitizeFilename
} from './files.js';
import { HttpError } from './httpErrors.js';
import { TaildropReceiveResult, TaildropSendResult, TailscaleClient } from './tailscale.js';

export type SendExistingFilesInput = {
  device: string;
  files: string[];
};

export type SendContentInput = {
  device: string;
  filename: string;
  base64?: string;
  text?: string;
};

export type SendUrlInput = {
  device: string;
  url: string;
  filename?: string;
};

export class PokeDropService {
  constructor(
    private readonly config: AppConfig,
    private readonly tailscale: TailscaleClient
  ) {}

  async listDevices(): Promise<string[]> {
    const targets = await this.tailscale.listTargets();

    if (!this.config.allowedDevices) {
      return targets;
    }

    return targets.filter((target) => this.config.allowedDevices?.has(target));
  }

  async sendExistingFiles(input: SendExistingFilesInput): Promise<TaildropSendResult> {
    await this.assertAllowedDevice(input.device);

    if (input.files.length === 0) {
      throw new HttpError(400, 'At least one file is required.');
    }

    return this.tailscale.sendFiles(input.device, input.files);
  }

  async sendContent(input: SendContentInput): Promise<TaildropSendResult> {
    await this.assertAllowedDevice(input.device);
    await ensureDirectory(this.config.tempDir);

    const buffer = this.contentToBuffer(input);

    if (buffer.byteLength > this.config.maxMcpBytes) {
      throw new HttpError(413, `MCP file payload exceeds ${this.config.maxMcpBytes} bytes.`);
    }

    const filePath = path.join(this.config.tempDir, createStoredFilename(input.filename));

    await fs.writeFile(filePath, buffer);

    try {
      return await this.tailscale.sendFiles(input.device, [filePath]);
    } finally {
      await removeFiles([filePath]);
    }
  }

  async sendUrl(input: SendUrlInput): Promise<TaildropSendResult> {
    await this.assertAllowedDevice(input.device);
    await ensureDirectory(this.config.tempDir);

    const url = parseDownloadUrl(input.url);
    const response = await fetch(url);

    if (!response.ok) {
      throw new HttpError(400, `Download failed with status ${response.status}.`);
    }

    const contentLength = response.headers.get('content-length');
    if (contentLength && Number(contentLength) > this.config.maxUrlBytes) {
      throw new HttpError(413, `URL download exceeds ${this.config.maxUrlBytes} bytes.`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > this.config.maxUrlBytes) {
      throw new HttpError(413, `URL download exceeds ${this.config.maxUrlBytes} bytes.`);
    }

    const filename = input.filename ?? filenameFromUrl(url);
    const filePath = path.join(this.config.tempDir, createStoredFilename(filename));

    await fs.writeFile(filePath, buffer);

    try {
      return await this.tailscale.sendFiles(input.device, [filePath]);
    } finally {
      await removeFiles([filePath]);
    }
  }

  async syncReceivedFiles(): Promise<TaildropReceiveResult> {
    await ensureDirectory(this.config.inboxDir);
    return this.tailscale.receiveFiles(this.config.inboxDir);
  }

  async listReceivedFiles() {
    return listInboxFiles(this.config.inboxDir);
  }

  async getReceivedFile(id: string) {
    return readInboxFile(this.config.inboxDir, id);
  }

  receivedFileUrl(id: string): string | undefined {
    if (!this.config.publicBaseUrl) {
      return undefined;
    }

    return `${this.config.publicBaseUrl.replace(/\/$/, '')}/files/inbox/${encodeURIComponent(id)}`;
  }

  private contentToBuffer(input: SendContentInput): Buffer {
    if (input.base64 && input.text) {
      throw new HttpError(400, 'Provide either base64 or text, not both.');
    }

    if (input.base64) {
      return Buffer.from(input.base64, 'base64');
    }

    if (typeof input.text === 'string') {
      return Buffer.from(input.text, 'utf8');
    }

    throw new HttpError(400, 'Provide base64 or text content.');
  }

  private async assertAllowedDevice(device: string): Promise<void> {
    if (this.config.allowedDevices) {
      if (!this.config.allowedDevices.has(device)) {
        throw new HttpError(403, 'Device is not in POKEDROP_ALLOWED_DEVICES.');
      }
      return;
    }

    const devices = await this.listDevices();
    if (devices.length > 0 && !devices.includes(device)) {
      throw new HttpError(404, 'Device was not found in Taildrop targets.');
    }
  }
}

function parseDownloadUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, 'URL is invalid.');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new HttpError(400, 'Only http and https URLs are supported.');
  }

  return url;
}

function filenameFromUrl(url: URL): string {
  const basename = path.basename(url.pathname);
  return sanitizeFilename(basename || 'download');
}
