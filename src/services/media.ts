import imageCompression from 'browser-image-compression';
import { getOwnerIdToken } from '@/lib/firebase';
import type {
  EntryAttachment,
  EntryVisibility,
  MediaAsset,
  MediaDeliveryType,
  MediaScope,
} from '@/types/journal';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_DIMENSION = 1200; // ~1200px max dimension
export const PRIVATE_MEDIA_ENDPOINT = '/api/cloudinary/private-media';

interface SignUploadResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  allowedFormats: string;
  deliveryType: MediaDeliveryType;
  resourceType: 'image';
}

interface CloudinaryUploadResponse {
  public_id: string;
  secure_url: string;
  resource_type: string;
  type?: string;
  error?: { message?: string };
}

export function buildPrivateMediaProxyPath(publicId: string): string {
  return `${PRIVATE_MEDIA_ENDPOINT}?publicId=${encodeURIComponent(publicId)}`;
}

export function extractPrivatePublicIdFromSrc(src: string | undefined | null): string | null {
  if (!src) return null;
  if (!src.startsWith(PRIVATE_MEDIA_ENDPOINT)) return null;
  try {
    const parsed = new URL(src, 'http://localhost');
    return parsed.searchParams.get('publicId');
  } catch {
    return null;
  }
}

export function isAuthenticatedMedia(asset: MediaAsset | null | undefined): boolean {
  if (!asset) return false;
  return (
    asset.deliveryType === 'authenticated' ||
    asset.scope === 'entry-cover-private' ||
    asset.scope === 'entry-inline-private' ||
    asset.publicId.startsWith('owlleeve/private-')
  );
}

/**
 * Fetches an authenticated Private photo from the Vercel proxy endpoint using
 * the logged-in Owner's Firebase ID token and returns an in-memory object URL.
 */
export async function fetchPrivateMediaBlobUrl(publicId: string): Promise<string> {
  const requestMedia = async (forceRefresh: boolean) => {
    const idToken = await getOwnerIdToken(forceRefresh);
    return fetch(buildPrivateMediaProxyPath(publicId), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });
  };

  let res = await requestMedia(false);
  if (res.status === 401) {
    res = await requestMedia(true);
  }

  if (!res.ok) {
    throw new Error(`Unable to load private media (${res.status}).`);
  }

  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function validateImageFile(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return 'Only image files (WebP, JPEG, PNG) are supported.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image exceeds the 5 MB maximum file size limit.';
  }
  return null;
}

async function compressImageForUpload(file: File): Promise<File> {
  if (file.type === 'image/gif') return file;
  const targetType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  try {
    const compressed = await imageCompression(file, {
      maxSizeMB: 1.5,
      maxWidthOrHeight: MAX_IMAGE_DIMENSION,
      useWebWorker: true,
      fileType: targetType,
      initialQuality: 0.84,
    });
    if (compressed.size > MAX_IMAGE_BYTES) {
      throw new Error('Compressed image still exceeds 5 MB. Please choose a smaller file.');
    }
    return compressed;
  } catch (err) {
    if (err instanceof Error && err.message.includes('5 MB')) throw err;
    return file;
  }
}

async function requestUploadSignature(
  scope: MediaScope,
  file: File,
  entryId?: string
): Promise<SignUploadResponse> {
  const idToken = await getOwnerIdToken();
  const res = await fetch('/api/cloudinary/sign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      scope,
      entryId,
      mimeType: file.type || 'image/webp',
      fileSize: file.size,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<SignUploadResponse> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Failed to obtain upload signature (${res.status}).`);
  }

  if (
    !data.cloudName ||
    !data.apiKey ||
    !data.signature ||
    !data.timestamp ||
    !data.folder ||
    !data.allowedFormats ||
    !data.deliveryType
  ) {
    throw new Error('Incomplete Cloudinary signature response from server.');
  }

  return data as SignUploadResponse;
}

async function uploadSignedToCloudinary(
  file: File,
  scope: MediaScope,
  entryId?: string
): Promise<MediaAsset> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const compressed = await compressImageForUpload(file);
  const signed = await requestUploadSignature(scope, compressed, entryId);

  const formData = new FormData();
  formData.append('file', compressed);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  formData.append('folder', signed.folder);
  formData.append('allowed_formats', signed.allowedFormats);
  if (signed.deliveryType === 'authenticated') {
    formData.append('type', 'authenticated');
  }

  const uploadRes = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  const result = (await uploadRes.json().catch(() => ({}))) as CloudinaryUploadResponse;
  if (!uploadRes.ok || !result.public_id) {
    throw new Error(result.error?.message || 'Cloudinary image upload failed.');
  }

  const isPrivate = signed.deliveryType === 'authenticated';
  if (!isPrivate && !result.secure_url) {
    throw new Error('Cloudinary did not return a secure URL for public upload.');
  }

  return {
    provider: 'cloudinary',
    publicId: result.public_id,
    // For private authenticated assets, store the protected proxy path (never a public Cloudinary URL)
    secureUrl: isPrivate ? buildPrivateMediaProxyPath(result.public_id) : result.secure_url,
    resourceType: 'image',
    deliveryType: signed.deliveryType,
    scope,
    alt: file.name,
  };
}

export async function uploadEntryCover(
  entryId: string,
  file: File,
  visibility: EntryVisibility = 'public'
): Promise<MediaAsset> {
  const scope: MediaScope = visibility === 'private' ? 'entry-cover-private' : 'entry-cover';
  return uploadSignedToCloudinary(file, scope, entryId);
}

/**
 * Re-uploads an authenticated Private cover as a Public cover while preserving
 * alt text and focal/zoom framing, then cleans up the old private asset.
 */
export async function promotePrivateCoverToPublic(
  entryId: string,
  asset: MediaAsset
): Promise<MediaAsset> {
  const requestMedia = async (forceRefresh: boolean) => {
    const idToken = await getOwnerIdToken(forceRefresh);
    return fetch(buildPrivateMediaProxyPath(asset.publicId), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });
  };

  let res = await requestMedia(false);
  if (res.status === 401) {
    res = await requestMedia(true);
  }
  if (!res.ok) {
    throw new Error(`Unable to read private cover for public conversion (${res.status}).`);
  }

  const blob = await res.blob();
  const mime = blob.type || 'image/webp';
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('png') ? 'png' : 'webp';
  const filename = asset.alt || `cover.${ext}`;
  const file = new File([blob], filename, { type: mime });

  const promoted = await uploadEntryCover(entryId, file, 'public');
  const withFraming: MediaAsset = {
    ...promoted,
    alt: asset.alt ?? promoted.alt,
    ...(typeof asset.focalX === 'number' ? { focalX: asset.focalX } : {}),
    ...(typeof asset.focalY === 'number' ? { focalY: asset.focalY } : {}),
    ...(typeof asset.zoom === 'number' ? { zoom: asset.zoom } : {}),
  };

  void deleteMediaAsset(asset.publicId).catch(() => {});
  return withFraming;
}

export async function uploadEntryInlineImage(
  entryId: string,
  visibility: EntryVisibility,
  file: File
): Promise<EntryAttachment> {
  const scope: 'entry-inline-public' | 'entry-inline-private' =
    visibility === 'private' ? 'entry-inline-private' : 'entry-inline-public';

  const uploaded = await uploadSignedToCloudinary(file, scope, entryId);
  return {
    provider: 'cloudinary',
    publicId: uploaded.publicId,
    secureUrl: uploaded.secureUrl,
    resourceType: 'image',
    deliveryType: uploaded.deliveryType,
    scope,
    name: file.name,
  };
}

export async function uploadSiteAsset(
  kind: 'landing' | 'avatar',
  file: File
): Promise<MediaAsset> {
  const scope: MediaScope = kind === 'landing' ? 'site-landing' : 'site-avatar';
  return uploadSignedToCloudinary(file, scope);
}

/**
 * Deletes an unused Cloudinary image (both public `upload` and private `authenticated`)
 * via the authenticated Vercel endpoint.
 */
export async function deleteMediaAsset(publicId: string | null | undefined): Promise<void> {
  if (!publicId || !publicId.startsWith('owlleeve/')) return;
  const idToken = await getOwnerIdToken();
  const res = await fetch('/api/cloudinary/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ publicId }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to delete media asset (${res.status}).`);
  }
}
