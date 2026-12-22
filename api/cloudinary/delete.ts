import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyOwnerRequest } from '../_lib/auth.js';
import { getCloudinaryConfig, signCloudinaryParams } from '../_lib/cloudinary.js';

interface VercelRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

const VALID_PUBLIC_ID =
  /^owlleeve\/(site|covers|public-inline|private-covers|private-inline)\/[a-zA-Z0-9_/-]+$/;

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

    const publicId = String(body.publicId ?? '').trim();
    if (!publicId || publicId.includes('..') || !VALID_PUBLIC_ID.test(publicId)) {
      res.status(400).json({
        error: 'Invalid publicId. Deletion is strictly limited to owlleeve/ image folders.',
      });
      return;
    }

    const isAuthenticatedAsset =
      publicId.startsWith('owlleeve/private-covers/') ||
      publicId.startsWith('owlleeve/private-inline/');

    const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
    const timestamp = Math.floor(Date.now() / 1000);

    const paramsToSign: Record<string, string | number> = {
      invalidate: 'true',
      public_id: publicId,
      timestamp,
    };
    if (isAuthenticatedAsset) {
      paramsToSign.type = 'authenticated';
    }

    const signature = signCloudinaryParams(paramsToSign, apiSecret);

    const formParams: Record<string, string> = {
      public_id: publicId,
      timestamp: String(timestamp),
      api_key: apiKey,
      signature,
      invalidate: 'true',
    };
    if (isAuthenticatedAsset) {
      formParams.type = 'authenticated';
    }

    const destroyRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(formParams).toString(),
      }
    );

    const destroyData = (await destroyRes.json()) as {
      result?: string;
      error?: { message?: string };
    };
    if (!destroyRes.ok) {
      res.status(502).json({
        error: destroyData.error?.message || 'Cloudinary destroy request failed.',
      });
      return;
    }

    res.status(200).json({ ok: true, result: destroyData.result ?? 'ok' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete Cloudinary asset.';
    res.status(500).json({ error: message });
  }
}
