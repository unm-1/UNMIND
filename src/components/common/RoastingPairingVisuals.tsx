import React from 'react';
import {ROAST_LEVEL_OPTIONS, type RoastLevelMeta} from '../../utils/roastingPairing';

interface CoffeeBeanSvgProps {
  fillColor: string;
  creaseColor: string;
  borderColor?: string;
  className?: string;
  opacity?: number;
}

export const CoffeeBeanSvg: React.FC<CoffeeBeanSvgProps> = ({
  fillColor,
  creaseColor,
  borderColor,
  className = 'h-4 w-4',
  opacity = 1,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
    style={{opacity}}
  >
    <ellipse
      cx="12"
      cy="12"
      rx="7.5"
      ry="9.5"
      transform="rotate(-18 12 12)"
      fill={fillColor}
      stroke={borderColor ?? creaseColor}
      strokeWidth="1.5"
    />
    <path
      d="M9.8 4.4C11.9 8.2 10.1 11.9 12.1 15.2C13.1 17 13.7 18.2 13.4 19.6"
      stroke={creaseColor}
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

interface RoastBeanVisualProps {
  roast: RoastLevelMeta;
  showScale?: boolean;
  compact?: boolean;
}

export const RoastBeanVisual: React.FC<RoastBeanVisualProps> = ({
  roast,
  showScale = false,
  compact = false,
}) => {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5">
        <CoffeeBeanSvg
          fillColor={roast.beanColor}
          creaseColor={roast.beanCreaseColor}
          borderColor={roast.beanBorderColor}
          className={compact ? 'h-4 w-4 shrink-0' : 'h-5 w-5 shrink-0'}
        />
        <span
          className={`font-mono-tabular font-bold text-[#302019] dark:text-[#F8EEDD] ${
            compact ? 'text-[11px]' : 'text-xs'
          }`}
        >
          {roast.label}
        </span>
      </span>

      {showScale && (
        <span
          className="inline-flex items-center gap-0.5"
          aria-label={`로스팅 ${roast.levelNumber}단계 / 6단계`}
        >
          {ROAST_LEVEL_OPTIONS.map((opt) => {
            const active = opt.levelNumber <= roast.levelNumber;
            return (
              <CoffeeBeanSvg
                key={opt.code}
                fillColor={active ? opt.beanColor : '#DCC3A3'}
                creaseColor={active ? opt.beanCreaseColor : '#AC9578'}
                borderColor={active ? opt.beanBorderColor : '#C7AF92'}
                className="h-3.5 w-3.5"
                opacity={active ? 1 : 0.38}
              />
            );
          })}
        </span>
      )}
    </span>
  );
};

interface FlavorBeanDotsProps {
  value: number;
  max?: number;
  size?: 'sm' | 'md';
}

export const FlavorBeanDots: React.FC<FlavorBeanDotsProps> = ({
  value,
  max = 5,
  size = 'md',
}) => {
  const clamped = Math.max(1, Math.min(max, Math.round(value)));
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {Array.from({length: max}, (_, i) => {
          const filled = i + 1 <= clamped;
          return (
            <CoffeeBeanSvg
              key={i}
              fillColor={filled ? '#713D16' : '#DCC3A3'}
              creaseColor={filled ? '#361B0B' : '#B59E82'}
              borderColor={filled ? '#563016' : '#C9B297'}
              className={iconClass}
              opacity={filled ? 1 : 0.35}
            />
          );
        })}
      </span>
      <span className="font-mono-tabular text-xs font-semibold text-[#713D16] dark:text-[#DCC3A3]">
        {clamped}/{max}
      </span>
    </span>
  );
};
