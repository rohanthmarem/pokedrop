import { Router } from 'express';
import multer from 'multer';
import { AppConfig } from './config.js';
import { createStoredFilename, removeFiles } from './files.js';
import { HttpError } from './httpErrors.js';
import { PokeDropService } from './service.js';

export function createRestRouter(service: PokeDropService, config: AppConfig): Router {
  const router = Router();
  const upload = multer({
    storage: multer.diskStorage({
      destination: config.tempDir,
      filename: (_req, file, callback) => {
        callback(null, createStoredFilename(file.originalname));
      }
    }),
    limits: {
      fileSize: config.maxUploadBytes,
      files: 32
    }
  });

  router.get('/health', (_req, res) => {
    res.json({ ok: true, name: 'pokedrop' });
  });

  router.get('/devices', async (_req, res) => {
    res.json({ devices: await service.listDevices() });
  });

  router.post('/files/send', upload.array('files'), async (req, res) => {
    const files = (req.files ?? []) as Express.Multer.File[];
    const filePaths = files.map((file) => file.path);

    try {
      const device = String(req.body.device ?? '');

      if (files.length === 0) {
        throw new HttpError(400, 'At least one file must be uploaded as field "files".');
      }

      const result = await service.sendExistingFiles({ device, files: filePaths });
      res.json({
        ok: true,
        device: result.device,
        fileCount: result.files.length,
        stdout: result.stdout,
        stderr: result.stderr
      });
    } finally {
      await removeFiles(filePaths);
    }
  });

  router.post('/files/inbox/sync', async (_req, res) => {
    const result = await service.syncReceivedFiles();
    res.json({
      ok: true,
      inboxDir: result.inboxDir,
      stdout: result.stdout,
      stderr: result.stderr
    });
  });

  router.get('/files/inbox', async (_req, res) => {
    res.json({ files: await service.listReceivedFiles() });
  });

  router.get('/files/inbox/:id', async (req, res) => {
    const { file, path } = await service.getReceivedFile(req.params.id);
    res.download(path, file.name);
  });

  return router;
}
