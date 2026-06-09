import fs from 'node:fs/promises';
import * as z from 'zod/v4';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AppConfig } from './config.js';
import { PokeDropService } from './service.js';

export function createPokeDropMcpServer(service: PokeDropService, config: AppConfig): McpServer {
  const server = new McpServer({
    name: 'pokedrop',
    version: '0.1.0'
  });

  server.registerTool(
    'list_devices',
    {
      title: 'List Taildrop Devices',
      description: 'List devices that can receive Taildrop files from this VPS.',
      inputSchema: {}
    },
    async () => textResult({ devices: await service.listDevices() })
  );

  server.registerTool(
    'send_file_to_device',
    {
      title: 'Send File To Device',
      description: 'Send a small base64 or text file to a Tailscale device using Taildrop.',
      inputSchema: {
        device: z.string().min(1).describe('Tailscale device hostname or IP, without trailing colon.'),
        filename: z.string().min(1).describe('Filename to use for the transferred file.'),
        base64: z.string().optional().describe('Base64-encoded file content.'),
        text: z.string().optional().describe('Plain UTF-8 text content.')
      }
    },
    async (input) => {
      const result = await service.sendContent(input);
      return textResult({
        ok: true,
        device: result.device,
        fileCount: result.files.length,
        stdout: result.stdout,
        stderr: result.stderr
      });
    }
  );

  server.registerTool(
    'send_url_to_device',
    {
      title: 'Send URL To Device',
      description: 'Download a URL on the VPS and send it to a Tailscale device using Taildrop.',
      inputSchema: {
        device: z.string().min(1).describe('Tailscale device hostname or IP, without trailing colon.'),
        url: z.string().url().describe('HTTP or HTTPS URL to download server-side.'),
        filename: z.string().min(1).optional().describe('Optional filename override.')
      }
    },
    async (input) => {
      const result = await service.sendUrl(input);
      return textResult({
        ok: true,
        device: result.device,
        fileCount: result.files.length,
        stdout: result.stdout,
        stderr: result.stderr
      });
    }
  );

  server.registerTool(
    'sync_received_files',
    {
      title: 'Sync Received Taildrop Files',
      description: 'Move pending Taildrop files received by the VPS into the managed PokeDrop inbox.',
      inputSchema: {}
    },
    async () => {
      const result = await service.syncReceivedFiles();
      return textResult({
        ok: true,
        inboxDir: result.inboxDir,
        stdout: result.stdout,
        stderr: result.stderr
      });
    }
  );

  server.registerTool(
    'list_received_files',
    {
      title: 'List Received Files',
      description: 'List files in the managed PokeDrop inbox.',
      inputSchema: {}
    },
    async () => textResult({ files: await service.listReceivedFiles() })
  );

  server.registerTool(
    'get_received_file',
    {
      title: 'Get Received File',
      description: 'Return metadata and base64 content for a received file, or a REST download URL if it is too large.',
      inputSchema: {
        id: z.string().min(1).describe('Inbox file id returned by list_received_files.')
      }
    },
    async ({ id }) => {
      const { file, path } = await service.getReceivedFile(id);
      const downloadUrl = service.receivedFileUrl(id);

      if (file.size > config.maxMcpBytes) {
        return textResult({
          file,
          downloadUrl,
          base64: null,
          note: `File exceeds MCP inline limit of ${config.maxMcpBytes} bytes.`
        });
      }

      const base64 = (await fs.readFile(path)).toString('base64');
      return textResult({ file, downloadUrl, base64 });
    }
  );

  return server;
}

function textResult(value: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(value, null, 2)
      }
    ]
  };
}
