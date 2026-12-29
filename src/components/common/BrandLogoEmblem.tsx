import React from 'react';

interface BrandLogoEmblemProps {
  src?: string;
  alt?: string;
  sizeClass?: string;
}

/**
 * Renders the UNMIND COFFEE emblem logo cleanly cropped inside a crisp ring frame.
 * Admin-configured logo URLs passed via `src` take precedence over the default asset.
 */
export const BrandLogoEmblem: React.FC<BrandLogoEmblemProps> = ({
  src = '/assets/aistudio/unmind-logo-v2_7638a799.png',
  alt = 'UNMIND COFFEE 엠블럼 로고',
  sizeClass = 'h-9 w-9',
}) => {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#713D16] bg-[#5D2E0C] dark:border-[#AC7D55] ${sizeClass}`}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
      />
    </span>
  );
};
