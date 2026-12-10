import React from 'react';
import {resolveScenerySlot} from '../../../data/assets';
import type {AssetSlot, SeasonType, SiteBrandConfig, TimeOfDay} from '../../../types/cafe';
import {SafeImage} from '../../common/SafeImage';

interface BackgroundLayerProps {
  scene: 'exterior' | 'interior';
  timeOfDay: TimeOfDay;
  season: SeasonType;
  brand: SiteBrandConfig;
  assets: Record<string, AssetSlot>;
  weatherEffectsEnabled?: boolean;
  animationsEnabled?: boolean;
}

const SEASON_PARTICLE_POINTS = [
  {left: '6%', top: '6%', delay: '0s', alt: false, size: 'md'},
  {left: '14%', top: '18%', delay: '1.1s', alt: true, size: 'sm'},
  {left: '23%', top: '9%', delay: '2.2s', alt: false, size: 'md'},
  {left: '31%', top: '14%', delay: '0.6s', alt: true, size: 'lg'},
  {left: '40%', top: '4%', delay: '3.0s', alt: false, size: 'sm'},
  {left: '49%', top: '15%', delay: '1.6s', alt: true, size: 'md'},
  {left: '58%', top: '7%', delay: '2.7s', alt: false, size: 'lg'},
  {left: '67%', top: '19%', delay: '0.9s', alt: true, size: 'sm'},
  {left: '76%', top: '10%', delay: '2.0s', alt: false, size: 'md'},
  {left: '85%', top: '14%', delay: '3.4s', alt: true, size: 'md'},
  {left: '93%', top: '5%', delay: '1.4s', alt: false, size: 'sm'},
] as const;

const SeasonalWeatherLayer: React.FC<{
  season: SeasonType;
  timeOfDay: TimeOfDay;
}> = ({season, timeOfDay}) => {
  const isEvening = timeOfDay === 'evening';

  if (season === 'summer') {
    if (!isEvening) {
      return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* Warm summer morning sunbeams */}
          <div
            style={{transform: 'skewX(-18deg)'}}
            className="absolute -top-8 left-[8%] h-[130%] w-[14%] bg-gradient-to-b from-[#FFF6CE]/22 via-[#FFE9A6]/10 to-transparent"
          />
          <div
            style={{transform: 'skewX(-18deg)'}}
            className="absolute -top-8 left-[32%] h-[130%] w-[10%] bg-gradient-to-b from-[#FFF6CE]/16 via-[#FFE9A6]/8 to-transparent"
          />
          <div
            style={{transform: 'skewX(-18deg)'}}
            className="absolute -top-8 left-[62%] h-[130%] w-[12%] bg-gradient-to-b from-[#FFF6CE]/14 via-[#FFE9A6]/6 to-transparent"
          />
        </div>
      );
    }

    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Summer evening fireflies */}
        {SEASON_PARTICLE_POINTS.map((pt, i) => (
          <span
            key={`firefly-${i}`}
            style={{left: pt.left, top: `${18 + ((i * 11) % 52)}%`, animationDelay: pt.delay}}
            className="animate-firefly absolute block h-1.5 w-1.5 rounded-none bg-[#E7FA88] shadow-[0_0_6px_#E7FA88]"
          />
        ))}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {SEASON_PARTICLE_POINTS.map((pt, i) => {
        const animClass = pt.alt ? 'animate-season-b' : 'animate-season-a';

        if (season === 'spring') {
          const sizeClass =
            pt.size === 'lg' ? 'h-2 w-2.5' : pt.size === 'md' ? 'h-1.5 w-2' : 'h-1.5 w-1.5';
          const colorClass = pt.alt
            ? isEvening
              ? 'bg-[#FFC8D9]/85'
              : 'bg-[#FFDCE7]'
            : isEvening
              ? 'bg-[#FF9BB9]/90'
              : 'bg-[#FFA6C1]';
          return (
            <span
              key={`spring-${i}`}
              style={{
                left: pt.left,
                top: pt.top,
                animationDelay: pt.delay,
                transform: pt.alt ? 'rotate(-18deg)' : 'rotate(20deg)',
              }}
              className={`absolute block rounded-none ${sizeClass} ${colorClass} ${animClass}`}
            />
          );
        }

        if (season === 'autumn') {
          const sizeClass =
            pt.size === 'lg' ? 'h-2.5 w-2' : pt.size === 'md' ? 'h-2 w-1.5' : 'h-1.5 w-1.5';
          const colorClass = pt.alt ? 'bg-[#E59E35]' : 'bg-[#D35E24]';
          return (
            <span
              key={`autumn-${i}`}
              style={{
                left: pt.left,
                top: pt.top,
                animationDelay: pt.delay,
                transform: pt.alt ? 'rotate(24deg)' : 'rotate(-20deg)',
              }}
              className={`absolute block rounded-none ${sizeClass} ${colorClass} ${animClass}`}
            />
          );
        }

        // winter
        const sizeClass = pt.size === 'lg' ? 'h-2 w-2' : 'h-1.5 w-1.5';
        const colorClass = pt.alt ? 'bg-[#DCEFFF]' : 'bg-[#FFFFFF]';
        return (
          <span
            key={`winter-${i}`}
            style={{left: pt.left, top: pt.top, animationDelay: pt.delay}}
            className={`absolute block rounded-none ${sizeClass} ${colorClass} ${animClass}`}
          />
        );
      })}
    </div>
  );
};

/**
 * Layer 1: Background & Scenery Layer
 * - Exterior: Renders `assets/backgrounds/exterior.png` with day/night ambient lighting,
 *   warm evening window/lantern glow, and seasonal outdoor weather.
 * - Interior: Renders real panoramic `assets/scenery/{season}_{day|night}.png` and outdoor
 *   seasonal weather *behind* the true RGBA transparent windows of `interior_frame.png`.
 */
export const BackgroundLayer: React.FC<BackgroundLayerProps> = ({
  scene,
  timeOfDay,
  season,
  brand,
  assets,
  weatherEffectsEnabled = true,
  animationsEnabled = true,
}) => {
  const isEvening = timeOfDay === 'evening';
  const scenerySlot = resolveScenerySlot(assets, timeOfDay, season);

  if (scene === 'exterior') {
    const exteriorFilter = isEvening
      ? 'brightness(0.70) contrast(1.09) saturate(0.92)'
      : season === 'autumn'
        ? 'brightness(1.01) sepia(0.08) saturate(1.06)'
        : season === 'winter'
          ? 'brightness(1.02) saturate(0.94)'
          : 'brightness(1.02) saturate(1.04)';

    return (
      <div className="absolute inset-0 z-0 overflow-hidden bg-[#1D120D]">
        {/* Exterior Architecture PNG */}
        <div
          className="h-full w-full transition-all duration-500"
          style={{filter: exteriorFilter}}
        >
          <SafeImage
            src={assets.cafeExterior?.src}
            alt={`${brand.brandName} 외관 (${season} · ${timeOfDay})`}
            fallbackTitle={brand.brandName}
            pixelArt
            className="h-full w-full object-cover"
          />
        </div>

        {/* Twilight night wash + seasonal outdoor tone */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-colors duration-500 ${
            isEvening
              ? 'bg-gradient-to-b from-[#0E1733]/46 via-[#1B1D36]/24 to-[#140D09]/26'
              : season === 'winter'
                ? 'bg-gradient-to-b from-[#E3F2FF]/16 via-transparent to-transparent'
                : season === 'autumn'
                  ? 'bg-gradient-to-b from-[#FFE6BF]/14 via-transparent to-transparent'
                  : 'bg-transparent'
          }`}
        />

        {/* Evening warm interior window & lantern illumination on exterior */}
        {isEvening && (
          <div
            aria-hidden="true"
            className={`${animationsEnabled ? 'animate-window-glow ' : ''}pointer-events-none absolute inset-0`}
          >
            {/* Iron streetlamp left */}
            <div
              style={{left: '2.5%', top: '32%', width: '5%', height: '14%'}}
              className="absolute rounded-full bg-[#FFE08A]/50 blur-md"
            />
            {/* Top signboard bulbs */}
            <div
              style={{left: '48%', top: '2%', width: '4%', height: '6%'}}
              className="absolute rounded-full bg-[#FFE699]/60 blur-sm"
            />
            <div
              style={{left: '31%', top: '12%', width: '4%', height: '6%'}}
              className="absolute rounded-full bg-[#FFE699]/55 blur-sm"
            />
            <div
              style={{left: '65%', top: '12%', width: '4%', height: '6%'}}
              className="absolute rounded-full bg-[#FFE699]/55 blur-sm"
            />
            {/* Facade sconces beside door */}
            <div
              style={{left: '38%', top: '50%', width: '4.5%', height: '10%'}}
              className="absolute rounded-full bg-[#FFD97D]/45 blur-md"
            />
            <div
              style={{left: '57.5%', top: '50%', width: '4.5%', height: '10%'}}
              className="absolute rounded-full bg-[#FFD97D]/45 blur-md"
            />
            {/* Left & Right 1F arched bay windows + Center entrance doors */}
            <div
              style={{left: '13%', top: '48%', width: '23%', height: '31%'}}
              className="absolute bg-[#FFD478]/20 blur-md"
            />
            <div
              style={{left: '43.5%', top: '42%', width: '13%', height: '40%'}}
              className="absolute bg-[#FFD77D]/24 blur-md"
            />
            <div
              style={{left: '63%', top: '48%', width: '23%', height: '31%'}}
              className="absolute bg-[#FFD478]/20 blur-md"
            />
          </div>
        )}

        {/* Outdoor seasonal weather */}
        {weatherEffectsEnabled && animationsEnabled && (
          <SeasonalWeatherLayer season={season} timeOfDay={timeOfDay} />
        )}
      </div>
    );
  }

  // INTERIOR SCENE: Panoramic Scenery + Outdoor Weather BEHIND interior_frame.png transparent windows
  return (
    <div className="absolute inset-0 z-0 overflow-hidden bg-[#1D120D]">
      {/* Z-0: Real seasonal & day/night street scenery positioned across all transparent window openings */}
      <div
        style={{left: '0%', top: '0%', width: '100%', height: '69%'}}
        className="absolute overflow-hidden transition-opacity duration-500"
      >
        <SafeImage
          src={scenerySlot?.src}
          alt={scenerySlot?.label || `창밖 풍경 (${season} · ${timeOfDay})`}
          fallbackTitle="SCENERY"
          pixelArt
          className="h-full w-full object-cover object-center transition-all duration-500"
        />
        {isEvening && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[#0A1128]/20"
          />
        )}
      </div>

      {/* Z-1: Outdoor seasonal particles (petals, sunbeams/fireflies, leaves, snow) OUTSIDE the windows */}
      {weatherEffectsEnabled && animationsEnabled && (
        <div
          style={{left: '0%', top: '0%', width: '100%', height: '68%'}}
          className="pointer-events-none absolute z-[1] overflow-hidden"
        >
          <SeasonalWeatherLayer season={season} timeOfDay={timeOfDay} />
        </div>
      )}

      {/* Z-2: Transparent-window interior architectural frame */}
      <div
        className="relative z-[2] h-full w-full transition-all duration-500"
        style={
          isEvening
            ? {filter: 'brightness(0.86) contrast(1.05)'}
            : {filter: 'brightness(1.02) contrast(1.01)'}
        }
      >
        <SafeImage
          src={assets.cafeInterior?.src}
          alt={`${brand.brandName} 내부 (${season} · ${timeOfDay})`}
          fallbackTitle={brand.brandName}
          pixelArt
          loading="eager"
          className="h-full w-full object-cover"
        />
      </div>

      {/* Z-3: Interior daylight rays or evening lamp & sconce illumination */}
      {isEvening ? (
        <div
          aria-hidden="true"
          className={`${animationsEnabled ? 'animate-window-glow ' : ''}pointer-events-none absolute inset-0 z-[3]`}
        >
          {/* Ambient warm night glaze */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#131936]/24 via-transparent to-[#1B100A]/22" />
          {/* 3 Pendant ceiling lights */}
          <div
            style={{left: '26%', top: '10%', width: '11%', height: '18%'}}
            className="absolute rounded-full bg-[#FFE18C]/32 blur-lg"
          />
          <div
            style={{left: '44.5%', top: '11%', width: '11%', height: '18%'}}
            className="absolute rounded-full bg-[#FFE18C]/32 blur-lg"
          />
          <div
            style={{left: '57.5%', top: '11%', width: '11%', height: '18%'}}
            className="absolute rounded-full bg-[#FFE18C]/32 blur-lg"
          />
          {/* 3 Wall sconces */}
          <div
            style={{left: '17%', top: '34%', width: '7%', height: '13%'}}
            className="absolute rounded-full bg-[#FFD978]/36 blur-md"
          />
          <div
            style={{left: '44.5%', top: '33%', width: '7%', height: '13%'}}
            className="absolute rounded-full bg-[#FFD978]/36 blur-md"
          />
          <div
            style={{left: '79%', top: '34%', width: '7%', height: '13%'}}
            className="absolute rounded-full bg-[#FFD978]/36 blur-md"
          />
          {/* 2F mezzanine lantern glow */}
          <div
            style={{left: '87%', top: '2%', width: '11%', height: '15%'}}
            className="absolute rounded-full bg-[#FFDF88]/30 blur-md"
          />
        </div>
      ) : (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[3]">
          {/* Morning sunlight streaming across the left floor */}
          <div
            style={{left: '2%', top: '28%', width: '36%', height: '68%', transform: 'skewX(-16deg)'}}
            className="absolute bg-gradient-to-br from-[#FFF6D4]/16 via-[#FFEAB3]/8 to-transparent"
          />
        </div>
      )}
    </div>
  );
};
