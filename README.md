# PokeDrop

PokeDrop is a small REST and MCP server that runs on a Tailscale-connected VPS and sends files to your devices through Taildrop.

It exposes:

- REST endpoints for large multipart uploads and inbox downloads.
- MCP Streamable HTTP tools for clients such as Poke, Clack, Cursor, or any MCP-compatible client.
- A shared Tailscale adapter that calls the local `tailscale file` CLI without shell string concatenation.

## Requirements

- Node.js 20 or newer.
- Tailscale installed and logged in on the VPS.
- Taildrop enabled in the Tailscale admin console.
- The target devices must be in the same tailnet and able to receive Taildrop files.

Linux receiving may require elevated permissions because `tailscaled` owns the Taildrop inbox. If `tailscale file get` fails under the service user, add a narrow sudoers rule for only the needed command or run PokeDrop under a user that can execute it safely.

## Setup

```powershell
npm install
Copy-Item .env.example .env
npm run build
npm start
```

On Linux:

```bash
npm install
cp .env.example .env
npm run build
npm start
```

Set `POKEDROP_TOKEN` to a long random value before exposing the service.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port. Defaults to `8787`. |
| `POKEDROP_TOKEN` | Bearer token required for REST and MCP routes in production. |
| `POKEDROP_PUBLIC_BASE_URL` | Optional public URL used when MCP returns download links for large received files. |
| `POKEDROP_TEMP_DIR` | Temporary upload/download staging directory. |
| `POKEDROP_INBOX_DIR` | Managed directory for files pulled from the VPS Taildrop inbox. |
| `POKEDROP_MAX_UPLOAD_BYTES` | Max REST upload size per file. |
| `POKEDROP_MAX_MCP_BYTES` | Max inline MCP file payload size. |
| `POKEDROP_MAX_URL_BYTES` | Max server-side URL download size. |
| `POKEDROP_ALLOWED_DEVICES` | Optional comma-separated device allowlist. |
| `POKEDROP_TAILSCALE_BIN` | Tailscale executable path. Defaults to `tailscale`. |

## REST API

All routes require:

```http
Authorization: Bearer <POKEDROP_TOKEN>
```

List devices:

```bash
curl -H "Authorization: Bearer $POKEDROP_TOKEN" \
  http://localhost:8787/devices
```

Send files to a device:

```bash
curl -H "Authorization: Bearer $POKEDROP_TOKEN" \
  -F "device=my-phone" \
  -F "files=@./photo.jpg" \
  http://localhost:8787/files/send
```

Sync files that were Taildropped to the VPS:

```bash
curl -X POST -H "Authorization: Bearer $POKEDROP_TOKEN" \
  http://localhost:8787/files/inbox/sync
```

List received files:

```bash
curl -H "Authorization: Bearer $POKEDROP_TOKEN" \
  http://localhost:8787/files/inbox
```

Download a received file:

```bash
curl -L -H "Authorization: Bearer $POKEDROP_TOKEN" \
  -o received-file \
  http://localhost:8787/files/inbox/<file-id>
```

## MCP

Configure your MCP client to use Streamable HTTP:

```json
{
  "mcpServers": {
    "pokedrop": {
      "url": "https://your-vps.example.com/mcp",
      "headers": {
        "Authorization": "Bearer your-long-token"
      }
    }
  }
}
```

Available tools:

- `list_devices`: list Taildrop-capable devices.
- `send_file_to_device`: send a small `base64` or `text` payload to a device.
- `send_url_to_device`: download a URL on the VPS and Taildrop it to a device.
- `sync_received_files`: pull pending files from the VPS Taildrop inbox.
- `list_received_files`: list files in the managed inbox.
- `get_received_file`: return base64 for small files or a REST download URL for larger files.

Use REST multipart upload for large files. MCP JSON/base64 is best for smaller files and automation.

## VPS Smoke Test

1. Run `tailscale status` on the VPS and verify the target device is online.
2. Run `tailscale file cp --targets` and confirm the target appears.
3. Start PokeDrop with your `.env`.
4. Call `GET /devices`.
5. Upload a small file with `POST /files/send`.
6. Taildrop a file from another device to the VPS.
7. Call `POST /files/inbox/sync`.
8. Call `GET /files/inbox` and download the synced file.

## Development

```bash
npm run typecheck
npm test
npm run dev
```
