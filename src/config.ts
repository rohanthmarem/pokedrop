import 'dotenv/config';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod/v4';

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(8787),
  POKEDROP_TOKEN: z.string().min(16).optional(),
  POKEDROP_PUBLIC_BASE_URL: z.string().url().optional(),
  POKEDROP_TEMP_DIR: z.string().default(path.join(os.tmpdir(), 'pokedrop')),
  POKEDROP_INBOX_DIR: z
    .string()
    .default(path.join(process.cwd(), 'data', 'inbox')),
  POKEDROP_MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(100 * 1024 * 1024),
  POKEDROP_MAX_MCP_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  POKEDROP_MAX_URL_BYTES: z.coerce.number().int().positive().default(50 * 1024 * 1024),
  POKEDROP_ALLOWED_DEVICES: z.string().optional(),
  POKEDROP_TAILSCALE_BIN: z.string().default('tailscale')
});

export type AppConfig = {
  nodeEnv: string;
  port: number;
  token?: string;
  publicBaseUrl?: string;
  tempDir: string;
  inboxDir: string;
  maxUploadBytes: number;
  maxMcpBytes: number;
  maxUrlBytes: number;
  allowedDevices?: Set<string>;
  tailscaleBin: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const nodeEnv = parsed.NODE_ENV ?? 'development';

  if (nodeEnv === 'production' && !parsed.POKEDROP_TOKEN) {
    throw new Error('POKEDROP_TOKEN is required in production.');
  }

  return {
    nodeEnv,
    port: parsed.PORT,
    token: parsed.POKEDROP_TOKEN,
    publicBaseUrl: parsed.POKEDROP_PUBLIC_BASE_URL,
    tempDir: path.resolve(parsed.POKEDROP_TEMP_DIR),
    inboxDir: path.resolve(parsed.POKEDROP_INBOX_DIR),
    maxUploadBytes: parsed.POKEDROP_MAX_UPLOAD_BYTES,
    maxMcpBytes: parsed.POKEDROP_MAX_MCP_BYTES,
    maxUrlBytes: parsed.POKEDROP_MAX_URL_BYTES,
    allowedDevices: parseAllowedDevices(parsed.POKEDROP_ALLOWED_DEVICES),
    tailscaleBin: parsed.POKEDROP_TAILSCALE_BIN
  };
}

function parseAllowedDevices(value?: string): Set<string> | undefined {
  const devices = value
    ?.split(',')
    .map((device) => device.trim())
    .filter(Boolean);

  return devices && devices.length > 0 ? new Set(devices) : undefined;
}
