import { describe, expect, it } from 'vitest';
import { CommandRunner, parseTaildropTargets, TailscaleClient } from '../src/tailscale.js';

describe('TailscaleClient', () => {
  it('parses target output into unique device names', () => {
    expect(parseTaildropTargets('phone:\nlaptop\nphone:\n tablet   extra\n')).toEqual([
      'laptop',
      'phone',
      'tablet'
    ]);
  });

  it('builds send command arguments without shell concatenation', async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const runner: CommandRunner = async (command, args) => {
      calls.push({ command, args });
      return { stdout: '', stderr: '' };
    };
    const client = new TailscaleClient('tailscale', runner);

    await client.sendFiles('phone', ['/tmp/a.txt', '/tmp/b.txt']);

    expect(calls).toEqual([
      {
        command: 'tailscale',
        args: ['file', 'cp', '--update-interval=0', '/tmp/a.txt', '/tmp/b.txt', 'phone:']
      }
    ]);
  });

  it('uses non-blocking receive with conflict renaming', async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const runner: CommandRunner = async (command, args) => {
      calls.push({ command, args });
      return { stdout: '', stderr: '' };
    };
    const client = new TailscaleClient('tailscale', runner);

    await client.receiveFiles('/var/lib/pokedrop/inbox');

    expect(calls[0]).toEqual({
      command: 'tailscale',
      args: ['file', 'get', '--wait=false', '--conflict=rename', '/var/lib/pokedrop/inbox']
    });
  });
});
