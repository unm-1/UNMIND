import React from 'react';

interface BrandLogoEmblemProps {
  src?: string;
  alt?: string;
  sizeClass?: string;
}

/**
 * Renders the circular Starbucks-inspired Jerry mouse emblem logo cleanly cropped
 * inside a crisp ring frame so no dark outer square corners appear.
 */
export const BrandLogoEmblem: React.FC<BrandLogoEmblemProps> = ({
  src = 'https://raw.githubusercontent.com/unm-1/unmind-coffee-assets/main/assets/brand/logo.png',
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
