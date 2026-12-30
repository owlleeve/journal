import { useEffect, useState, type CSSProperties } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  extractPrivatePublicIdFromSrc,
  fetchPrivateMediaBlobUrl,
  isAuthenticatedMedia,
} from '@/services/media';
import type { MediaAsset, PreviewMediaAsset } from '@/types/journal';

export interface CoverFrameLike {
  focalX?: number;
  focalY?: number;
  zoom?: number;
}

export function getCoverImageStyle(frame?: CoverFrameLike | null): CSSProperties | undefined {
  if (!frame) return undefined;
  const hasFocal = typeof frame.focalX === 'number' || typeof frame.focalY === 'number';
  const hasZoom = typeof frame.zoom === 'number' && frame.zoom > 1;
  if (!hasFocal && !hasZoom) return undefined;
  const x = typeof frame.focalX === 'number' ? Math.min(100, Math.max(0, frame.focalX)) : 50;
  const y = typeof frame.focalY === 'number' ? Math.min(100, Math.max(0, frame.focalY)) : 50;
  const zoom = typeof frame.zoom === 'number' ? Math.min(2, Math.max(1, frame.zoom)) : 1;
  return {
    objectPosition: `${x}% ${y}%`,
    ...(zoom > 1 ? { transform: `scale(${zoom})`, transformOrigin: `${x}% ${y}%` } : {}),
  };
}

interface AuthenticatedImageProps {
  asset?: MediaAsset | PreviewMediaAsset | null;
  src?: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Renders public Cloudinary images directly and fetches Private (`authenticated`)
 * images through `/api/cloudinary/private-media` using the Owner's Firebase ID token.
 */
export function AuthenticatedImage({ asset, src, alt, className, style }: AuthenticatedImageProps) {
  const { isOwner } = useAuth();

  const privatePublicId =
    asset && 'publicId' in asset
      ? isAuthenticatedMedia(asset)
        ? asset.publicId
        : null
      : extractPrivatePublicIdFromSrc(src);

  const publicUrl = !privatePublicId ? (asset?.secureUrl ?? src ?? null) : null;
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => publicUrl);
  const [failed, setFailed] = useState(false);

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

  const frameStyle = getCoverImageStyle(asset);
  const mergedStyle = frameStyle || style ? { ...frameStyle, ...style } : undefined;

  return <img src={resolvedSrc} alt={alt} className={className} style={mergedStyle} decoding="async" />;
}
