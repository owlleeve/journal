import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyOwnerRequest } from '../_lib/auth.js';
import { getCloudinaryConfig, signAuthenticatedDeliveryUrl } from '../_lib/cloudinary.js';

interface VercelRequest extends IncomingMessage {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  send: (body: Buffer | string) => void;
}

const VALID_PRIVATE_PUBLIC_ID =
  /^owlleeve\/(private-covers|private-inline)\/[a-zA-Z0-9_/-]+$/;

/**
 * Authenticated proxy for Private entry images stored in Cloudinary (`type=authenticated`).
 * - Strictly verifies Firebase ID Token + OWNER_UID on every request.
 * - Guests (even with the exact URL) always receive 401/403.
 * - Computes Cloudinary's signed delivery URL strictly on the server and streams image bytes
 *   with `Cache-Control: private, no-store` so signed Cloudinary URLs never leak to the client.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  try {
    await verifyOwnerRequest(req.headers.authorization);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized.';
    const status = message.startsWith('Forbidden:') ? 403 : 401;
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json({ error: message });
    return;
  }

  try {
    const rawParam = req.query?.publicId;
    const publicId = (Array.isArray(rawParam) ? rawParam[0] : rawParam ?? '').trim();

    if (!publicId || publicId.includes('..') || !VALID_PRIVATE_PUBLIC_ID.test(publicId)) {
      res.status(400).json({ error: 'Invalid private media publicId.' });
      return;
    }

    const { cloudName, apiSecret } = getCloudinaryConfig();
    const signedUrl = signAuthenticatedDeliveryUrl(cloudName, publicId, apiSecret);

    const upstream = await fetch(signedUrl);
    if (!upstream.ok) {
      res.status(upstream.status === 404 ? 404 : 502).json({
        error: `Failed to fetch private image from Cloudinary (${upstream.status}).`,
      });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/webp';
    const arrayBuffer = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(buffer);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to retrieve private media.';
    res.status(500).json({ error: message });
  }
}
