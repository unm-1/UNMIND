import React, {useEffect, useState} from 'react';
import {PixelSteamingCup} from '../pixel/PixelSprites';

interface SafeImageProps {
  src?: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
  pixelArt?: boolean;
  loading?: 'lazy' | 'eager';
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  fallbackTitle,
  className = '',
  pixelArt = false,
  loading = 'lazy',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <span
        className={`flex flex-col items-center justify-center gap-3 bg-[#EFE3CE] p-6 text-center text-[#713D16] dark:bg-[#2A1C16] dark:text-[#DCC3A3] ${className}`}
        role="img"
        aria-label={alt}
      >
        <PixelSteamingCup className="h-10 w-10" animate={false} />
        <span className="font-pixel text-sm tracking-wide">{fallbackTitle}</span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`${pixelArt ? 'pixel-art' : ''} ${className}`}
    />
  );
};
