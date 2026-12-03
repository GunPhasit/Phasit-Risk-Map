import {
  Activity,
  Biohazard,
  CloudLightning,
  Droplets,
  Factory,
  Flame,
  Layers,
  Mountain,
  Sun,
  ThermometerSun,
  Waves,
} from 'lucide-react';
import { getPaletteForDimension, NA_RISK_STYLE } from '../../data/riskPalette.ts';
import type { LayerSelection, MapDimension, RiskLevel } from '../../types/risk.ts';

interface RiskBadgeProps {
  level: RiskLevel | null;
  dimension?: MapDimension;
  variant?: 'solid' | 'tinted';
  size?: 'sm' | 'md' | 'lg';
  showLevelNumber?: boolean;
  compact?: boolean;
}

export function RiskBadge({
  level,
  dimension = 'R',
  variant = 'solid',
  size = 'md',
  showLevelNumber = true,
  compact = false,
}: RiskBadgeProps) {
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-0.5 text-xs gap-1.5'
      : size === 'lg'
        ? 'px-2.5 py-1 text-sm gap-2 font-semibold'
        : 'px-2 py-0.5 text-xs gap-1.5 font-medium';

  if (level === null) {
    return (
      <span
        className={`inline-flex items-center rounded-[2px] border border-[#CBD3DC] bg-[#F8F7F4] text-[#526071] leading-tight ${sizeClass}`}
      >
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 border border-[#94A3B8]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, #E2E8F0, #E2E8F0 2px, #94A3B8 2px, #94A3B8 3.5px)',
          }}
          aria-hidden="true"
        />
        <span>{compact ? 'N/A' : 'ไม่เข้าข่าย (N/A)'}</span>
      </span>
    );
  }

  const palette = getPaletteForDimension(dimension);
  const style = palette[level];
  const isSolid = variant === 'solid';

  if (isSolid) {
    return (
      <span
        className={`inline-flex items-center rounded-[2px] font-semibold leading-tight ${sizeClass}`}
        style={{ backgroundColor: style.badgeBg, color: style.badgeText }}
      >
        <span aria-hidden="true" className="text-[0.85em]">
          {style.symbol}
        </span>
        <span className="tabular-nums">
          {showLevelNumber ? `ระดับ ${level} ` : ''}
          {compact ? style.shortLabelTh : style.labelTh}
        </span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded-[2px] border border-[#D4DAE1] bg-white text-[#111827] leading-tight ${sizeClass}`}
    >
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-[1px]"
        style={{ backgroundColor: style.mapFill }}
        aria-hidden="true"
      />
      <span className="tabular-nums font-medium">
        {showLevelNumber ? `ระดับ ${level} ` : ''}
        {compact ? style.shortLabelTh : style.labelTh}
      </span>
    </span>
  );
}

interface HazardIconProps {
  layer: LayerSelection;
  className?: string;
}

export function HazardIcon({ layer, className = 'w-4 h-4 shrink-0' }: HazardIconProps) {
  switch (layer) {
    case 'composite':
      return <Layers className={className} aria-hidden="true" />;
    case 'flood':
      return <Droplets className={className} aria-hidden="true" />;
    case 'pm25_wildfire':
      return <Flame className={className} aria-hidden="true" />;
    case 'drought':
      return <Sun className={className} aria-hidden="true" />;
    case 'windstorm':
      return <CloudLightning className={className} aria-hidden="true" />;
    case 'landslide':
      return <Mountain className={className} aria-hidden="true" />;
    case 'toxic_pollution':
      return <Factory className={className} aria-hidden="true" />;
    case 'heatwave':
      return <ThermometerSun className={className} aria-hidden="true" />;
    case 'epidemic':
      return <Biohazard className={className} aria-hidden="true" />;
    case 'earthquake':
      return <Activity className={className} aria-hidden="true" />;
    case 'tsunami_coastal':
      return <Waves className={className} aria-hidden="true" />;
  }
}

export { NA_RISK_STYLE };
