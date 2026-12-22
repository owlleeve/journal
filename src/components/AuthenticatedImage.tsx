import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  extractPrivatePublicIdFromSrc,
  fetchPrivateMediaBlobUrl,
  isAuthenticatedMedia,
} from '@/services/media';
import type { MediaAsset } from '@/types/journal';

interface AuthenticatedImageProps {
  asset?: MediaAsset | null;
  src?: string;
  alt: string;
  className?: string;
}

/**
 * Renders public Cloudinary images directly and fetches Private (`authenticated`)
 * images through `/api/cloudinary/private-media` using the Owner's Firebase ID token.
 */
export function AuthenticatedImage({ asset, src, alt, className }: AuthenticatedImageProps) {
  const { isOwner } = useAuth();
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const privatePublicId = asset
    ? isAuthenticatedMedia(asset)
      ? asset.publicId
      : null
    : extractPrivatePublicIdFromSrc(src);

  const publicUrl = !privatePublicId ? (asset?.secureUrl ?? src ?? null) : null;

  useEffect(() => {
    if (!privatePublicId) {
      setResolvedSrc(publicUrl);
      setFailed(false);
      return;
    }

    if (!isOwner) {
      setResolvedSrc(null);
      setFailed(true);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setFailed(false);

    fetchPrivateMediaBlobUrl(privatePublicId)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setResolvedSrc(url);
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedSrc(null);
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [privatePublicId, publicUrl, isOwner]);

  if (failed || !resolvedSrc) {
    return null;
  }

  return <img src={resolvedSrc} alt={alt} className={className} />;
}
