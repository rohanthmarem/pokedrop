import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { AppConfig } from '../src/config.js';
import { PokeDropService } from '../src/service.js';
import { CommandRunner, TailscaleClient } from '../src/tailscale.js';

const tempRoots: string[] = [];

describe('PokeDropService', () => {
  afterEach(async () => {
    await Promise.all(tempRoots.map((root) => fs.rm(root, { recursive: true, force: true })));
    tempRoots.length = 0;
  });

  it('uses allowed devices without querying Taildrop targets', async () => {
    const calls: string[][] = [];
    const runner: CommandRunner = async (_command, args) => {
      calls.push(args);
      return { stdout: '', stderr: '' };
    };
    const service = new PokeDropService(
      createConfig({ allowedDevices: new Set(['phone']) }),
      new TailscaleClient('tailscale', runner)
    );

    await service.sendContent({ device: 'phone', filename: 'note.txt', text: 'hello' });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.at(-1)).toBe('phone:');
  });

  it('rejects devices outside the allowlist', async () => {
    const service = new PokeDropService(
      createConfig({ allowedDevices: new Set(['phone']) }),
      new TailscaleClient('tailscale', async () => ({ stdout: '', stderr: '' }))
    );

    await expect(
      service.sendContent({ device: 'laptop', filename: 'note.txt', text: 'hello' })
    ).rejects.toThrow('Device is not in POKEDROP_ALLOWED_DEVICES.');
  });
});

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const root = path.join(os.tmpdir(), `pokedrop-test-${randomUUID()}`);
  tempRoots.push(root);

  return {
    nodeEnv: 'test',
    port: 8787,
    tempDir: path.join(root, 'tmp'),
    inboxDir: path.join(root, 'inbox'),
    maxUploadBytes: 1024 * 1024,
    maxMcpBytes: 1024 * 1024,
    maxUrlBytes: 1024 * 1024,
    tailscaleBin: 'tailscale',
    ...overrides
  };
}
