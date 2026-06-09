import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { HttpError } from './httpErrors.js';
import { assertSafeDeviceName } from './files.js';

const execFileAsync = promisify(execFile);

export type CommandResult = {
  stdout: string;
  stderr: string;
};

export type CommandRunner = (command: string, args: string[]) => Promise<CommandResult>;

export type TaildropSendResult = {
  device: string;
  files: string[];
  stdout: string;
  stderr: string;
};

export type TaildropReceiveResult = {
  inboxDir: string;
  stdout: string;
  stderr: string;
};

export class TailscaleClient {
  constructor(
    private readonly tailscaleBin: string,
    private readonly runner: CommandRunner = defaultRunner
  ) {}

  async listTargets(): Promise<string[]> {
    const result = await this.run(['file', 'cp', '--targets']);
    return parseTaildropTargets(result.stdout);
  }

  async sendFiles(device: string, files: string[]): Promise<TaildropSendResult> {
    const safeDevice = assertSafeDeviceName(device);

    if (files.length === 0) {
      throw new HttpError(400, 'At least one file is required.');
    }

    const result = await this.run([
      'file',
      'cp',
      '--update-interval=0',
      ...files,
      `${safeDevice}:`
    ]);

    return {
      device: safeDevice,
      files,
      stdout: result.stdout,
      stderr: result.stderr
    };
  }

  async receiveFiles(inboxDir: string): Promise<TaildropReceiveResult> {
    const result = await this.run([
      'file',
      'get',
      '--wait=false',
      '--conflict=rename',
      inboxDir
    ]);

    return {
      inboxDir,
      stdout: result.stdout,
      stderr: result.stderr
    };
  }

  private async run(args: string[]): Promise<CommandResult> {
    try {
      return await this.runner(this.tailscaleBin, args);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Tailscale error.';
      throw new HttpError(502, `Tailscale command failed: ${message}`);
    }
  }
}

export function parseTaildropTargets(stdout: string): string[] {
  const targets = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/\s+/)[0] ?? '')
    .map((target) => target.replace(/:$/, ''))
    .filter(Boolean);

  return [...new Set(targets)].sort((left, right) => left.localeCompare(right));
}

async function defaultRunner(command: string, args: string[]): Promise<CommandResult> {
  const { stdout, stderr } = await execFileAsync(command, args, {
    windowsHide: true,
    maxBuffer: 10 * 1024 * 1024
  });

  return { stdout, stderr };
}
