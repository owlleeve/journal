import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyOwnerRequest } from '../_lib/auth.js';
import { getCloudinaryConfig, sanitizeSegment, signCloudinaryParams } from '../_lib/cloudinary.js';

interface VercelRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp,gif';
const ALLOWED_SCOPES = new Set([
  'site-landing',
  'site-avatar',
  'entry-cover',
  'entry-inline-public',
  'entry-cover-private',
  'entry-inline-private',
]);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  try {
    await verifyOwnerRequest(req.headers.authorization);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized.';
    const status = message.startsWith('Forbidden:') ? 403 : 401;
    res.status(status).json({ error: message });
    return;
  }

  try {
    const body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as Record<string, unknown>)
        : ((req.body ?? {}) as Record<string, unknown>);

    const scope = String(body.scope ?? '');
    if (!ALLOWED_SCOPES.has(scope)) {
      res.status(400).json({ error: 'Invalid upload scope.' });
      return;
    }

    // Server-side validation of file type and size before issuing a signature
    const mimeType = String(body.mimeType ?? '').toLowerCase();
    const fileSize = Number(body.fileSize ?? 0);
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Unsupported file type. Only image files are allowed.' });
      return;
    }
    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'File size must be greater than 0 and at most 5 MB.' });
      return;
    }

    const entryId = sanitizeSegment(String(body.entryId ?? ''));
    let folder = 'owlleeve/site';
    let deliveryType: 'upload' | 'authenticated' = 'upload';

    if (scope === 'entry-cover') {
      if (!entryId) {
        res.status(400).json({ error: 'entryId is required for entry-cover uploads.' });
        return;
      }
      folder = `owlleeve/covers/${entryId}`;
    } else if (scope === 'entry-inline-public') {
      if (!entryId) {
        res.status(400).json({ error: 'entryId is required for entry-inline-public uploads.' });
        return;
      }
      folder = `owlleeve/public-inline/${entryId}`;
    } else if (scope === 'entry-cover-private') {
      if (!entryId) {
        res.status(400).json({ error: 'entryId is required for entry-cover-private uploads.' });
        return;
      }
      folder = `owlleeve/private-covers/${entryId}`;
      deliveryType = 'authenticated';
    } else if (scope === 'entry-inline-private') {
      if (!entryId) {
        res.status(400).json({ error: 'entryId is required for entry-inline-private uploads.' });
        return;
      }
      folder = `owlleeve/private-inline/${entryId}`;
      deliveryType = 'authenticated';
    }

    const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
    const timestamp = Math.floor(Date.now() / 1000);

    const paramsToSign: Record<string, string | number> = {
      allowed_formats: ALLOWED_FORMATS,
      folder,
      timestamp,
    };
    if (deliveryType === 'authenticated') {
      paramsToSign.type = 'authenticated';
    }

    const signature = signCloudinaryParams(paramsToSign, apiSecret);

    res.status(200).json({
      cloudName,
      apiKey,
      timestamp,
      signature,
      folder,
      allowedFormats: ALLOWED_FORMATS,
      deliveryType,
      resourceType: 'image',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate upload signature.';
    res.status(500).json({ error: message });
  }
}
