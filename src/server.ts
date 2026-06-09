import express, { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { AppConfig, loadConfig } from './config.js';
import { ensureDirectory } from './files.js';
import { isHttpError } from './httpErrors.js';
import { createPokeDropMcpServer } from './mcp.js';
import { createRestRouter } from './rest.js';
import { PokeDropService } from './service.js';
import { TailscaleClient } from './tailscale.js';

export async function createApp(config: AppConfig = loadConfig()) {
  await ensureDirectory(config.tempDir);
  await ensureDirectory(config.inboxDir);

  const app = express();
  const tailscale = new TailscaleClient(config.tailscaleBin);
  const service = new PokeDropService(config, tailscale);
  const transports = new Map<string, StreamableHTTPServerTransport>();

  app.use(express.json({ limit: Math.ceil(config.maxMcpBytes * 1.5) }));
  app.use(authenticate(config));
  app.use(createRestRouter(service, config));

  app.post('/mcp', async (req, res) => {
    const sessionId = getHeader(req, 'mcp-session-id');

    try {
      const existingTransport = sessionId ? transports.get(sessionId) : undefined;
      if (existingTransport) {
        await existingTransport.handleRequest(req, res, req.body);
        return;
      }

      if (!sessionId && isInitializeRequest(req.body)) {
        let transport: StreamableHTTPServerTransport;
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (initializedSessionId) => {
            transports.set(initializedSessionId, transport);
          }
        });

        transport.onclose = () => {
          const closedSessionId = transport.sessionId;
          if (closedSessionId) {
            transports.delete(closedSessionId);
          }
        };

        const server = createPokeDropMcpServer(service, config);
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      res.status(400).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Bad Request: invalid or missing MCP session.'
        },
        id: null
      });
    } catch (error) {
      sendMcpError(res, error);
    }
  });

  app.get('/mcp', async (req, res) => {
    const sessionId = getHeader(req, 'mcp-session-id');
    const transport = sessionId ? transports.get(sessionId) : undefined;

    if (!transport) {
      res.status(400).send('Invalid or missing MCP session ID.');
      return;
    }

    await transport.handleRequest(req, res);
  });

  app.delete('/mcp', async (req, res) => {
    const sessionId = getHeader(req, 'mcp-session-id');
    const transport = sessionId ? transports.get(sessionId) : undefined;

    if (!transport) {
      res.status(400).send('Invalid or missing MCP session ID.');
      return;
    }

    await transport.handleRequest(req, res);
  });

  app.use(errorHandler);

  return { app, config, service, transports };
}

function authenticate(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!config.token) {
      next();
      return;
    }

    const authorization = req.header('authorization') ?? '';
    const expected = `Bearer ${config.token}`;

    if (authorization !== expected) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    next();
  };
}

function getHeader(req: Request, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];

  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function sendMcpError(res: Response, error: unknown): void {
  const message = error instanceof Error ? error.message : 'Internal server error.';

  if (!res.headersSent) {
    res.status(isHttpError(error) ? error.status : 500).json({
      jsonrpc: '2.0',
      error: {
        code: -32603,
        message
      },
      id: null
    });
  }
}

function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    return;
  }

  if (isHttpError(error)) {
    res.status(error.status).json({ error: error.message });
    return;
  }

  const message = error instanceof Error ? error.message : 'Internal server error.';
  res.status(500).json({ error: message });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { app, config, transports } = await createApp();
  const server = app.listen(config.port, () => {
    console.log(`PokeDrop listening on port ${config.port}`);
  });

  const shutdown = async () => {
    for (const transport of transports.values()) {
      await transport.close().catch(() => undefined);
    }
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
