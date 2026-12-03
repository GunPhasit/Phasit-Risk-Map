import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoArea, geoMercator, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { feature, mesh } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import topoRaw from '../../data/thailand-provinces.topo.json';
import { HAZARD_BY_ID } from '../../data/hazardCatalog.ts';
import { SUB_INDICATOR_BY_ID } from '../../data/indicatorCatalog.ts';
import {
  getPaletteForDimension,
  MAP_DIMENSION_META,
  NA_RISK_STYLE,
  REGION6_LABELS,
  RISK_LEVEL_LIST,
} from '../../data/riskPalette.ts';
import type {
  LayerSelection,
  MapDimension,
  ProvinceEvaluation,
  RegionFilterKey,
  RiskLevel,
  SubIndicatorId,
} from '../../types/risk.ts';

interface ProvinceFeatureProps {
  dopaCode: string;
  isoCode: string;
  nameTh: string;
  nameEn: string;
}

type ProvinceFeature = Feature<Geometry, ProvinceFeatureProps>;
type ProvinceCollection = FeatureCollection<Geometry, ProvinceFeatureProps>;

interface ThailandRiskMapProps {
  evaluations: readonly ProvinceEvaluation[];
  activeDimension: MapDimension;
  activeLayer: LayerSelection;
  activeSubIndicator: SubIndicatorId | null;
  activePeriodLabelTh?: string;
  selectedProvinceCode: string | null;
  compareCodes: readonly string[];
  regionFilter: RegionFilterKey;
  levelFilter: RiskLevel | null;
  simulatedCount: number;
  patternMode: boolean;
  onTogglePatternMode: () => void;
  onResetAllSimulations: () => void;
  onChangeLevelFilter: (level: RiskLevel | null) => void;
  onSelectProvince: (dopaCode: string) => void;
}

const MAP_WIDTH = 620;
const MAP_HEIGHT = 820;

const BMA6_CODES = new Set(['10', '11', '12', '13', '73', '74']);
const PHUKET_CODES = new Set(['83']);

function rewindRingsIfInverted(rings: Position[][]): Position[][] {
  const area = geoArea({ type: 'Polygon', coordinates: rings });
  if (area > 2 * Math.PI) {
    return rings.map((ring) => [...ring].reverse());
  }
  return rings;
}

function rewindFeatureForD3(f: ProvinceFeature): ProvinceFeature {
  if (!f.geometry) return f;
  if (f.geometry.type === 'Polygon') {
    return {
      ...f,
      geometry: {
        ...f.geometry,
        coordinates: rewindRingsIfInverted(f.geometry.coordinates),
      },
    };
  }
  if (f.geometry.type === 'MultiPolygon') {
    return {
      ...f,
      geometry: {
        ...f.geometry,
        coordinates: f.geometry.coordinates.map((poly) => rewindRingsIfInverted(poly)),
      },
    };
  }
  return f;
}

export function ThailandRiskMap({
  evaluations,
  activeDimension,
  activeLayer,
  activeSubIndicator,
  activePeriodLabelTh,
  selectedProvinceCode,
  compareCodes,
  regionFilter,
  levelFilter,
  simulatedCount,
  patternMode,
  onTogglePatternMode,
  onResetAllSimulations,
  onChangeLevelFilter,
  onSelectProvince,
}: ThailandRiskMapProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [transform, setTransform] = useState<ZoomTransform>(() => zoomIdentity);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 620,
    height: 575,
  });
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number; width: number }>({
    x: 0,
    y: 0,
    width: 600,
  });

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const palette = getPaletteForDimension(activeDimension);
  const isCapacityMode = activeDimension === 'C';

  const evalByCode = useMemo(() => {
    const map = new Map<string, ProvinceEvaluation>();
    for (const ev of evaluations) {
      map.set(ev.province.dopaCode, ev);
    }
    return map;
  }, [evaluations]);

  const compareSet = useMemo(() => new Set(compareCodes), [compareCodes]);

  const geoData = useMemo(() => {
    const topology = topoRaw as unknown as Parameters<typeof feature>[0] & {
      objects: { provinces: Parameters<typeof feature>[1] };
    };
    const rawCollection = feature(
      topology,
      topology.objects.provinces,
    ) as unknown as ProvinceCollection;
    const collection: ProvinceCollection = {
      type: 'FeatureCollection',
      features: rawCollection.features.map(rewindFeatureForD3),
    };

    const provObj = topology.objects.provinces as unknown as Parameters<typeof mesh>[1];
    // แยกเส้นแบ่งเขตจังหวัดภายใน ออกจากเส้นขอบประเทศและแนวชายฝั่งภายนอกเพื่อความคมชัดแบบแผนที่สิ่งพิมพ์
    const internalBorders = mesh(topology, provObj, (a, b) => a !== b);
    const outerCoastline = mesh(topology, provObj, (a, b) => a === b);

    const mainProjection = geoMercator().fitExtent(
      [
        [28, 18],
        [MAP_WIDTH - 24, MAP_HEIGHT - 18],
      ],
      collection,
    );
    const mainPathGen = geoPath(mainProjection);

    // คำนวณมาตราส่วนพิกเซลต่อ 100 กม. ที่ละติจูดกลางประเทศไทย (13°N)
    const pLeft = mainProjection([100, 13]) ?? [0, 0];
    const pRight = mainProjection([101, 13]) ?? [10, 0];
    const kmPerDegLonAt13N = 111.32 * Math.cos((13 * Math.PI) / 180); // ~108.47 กม.
    const pxPer100Km = (Math.abs(pRight[0] - pLeft[0]) / kmPerDegLonAt13N) * 100;

    // พิกัดชื่อทะเลสำหรับงานแผนที่สะอาดแบบสิ่งพิมพ์
    const gulfPos = mainProjection([101.35, 10.7]) ?? [350, 560];
    const andamanPos = mainProjection([97.55, 8.6]) ?? [110, 640];

    // กรอบขยาย กทม.-ปริมณฑล และภูเก็ต
    const bmaCollection: ProvinceCollection = {
      type: 'FeatureCollection',
      features: collection.features.filter((f) => BMA6_CODES.has(f.properties.dopaCode)),
    };
    const bmaProjection = geoMercator().fitExtent(
      [
        [12, 16],
        [182, 166],
      ],
      bmaCollection,
    );
    const bmaPathGen = geoPath(bmaProjection);

    const phuketCollection: ProvinceCollection = {
      type: 'FeatureCollection',
      features: collection.features.filter((f) => PHUKET_CODES.has(f.properties.dopaCode)),
    };
    const phuketProjection = geoMercator().fitExtent(
      [
        [20, 14],
        [112, 118],
      ],
      phuketCollection,
    );
    const phuketPathGen = geoPath(phuketProjection);

    const mainPaths = collection.features.map((f) => ({
      dopaCode: f.properties.dopaCode,
      d: mainPathGen(f) ?? '',
    }));

    const bmaPaths = bmaCollection.features.map((f) => ({
      dopaCode: f.properties.dopaCode,
      d: bmaPathGen(f) ?? '',
      centroid: bmaPathGen.centroid(f),
    }));

    const phuketPaths = phuketCollection.features.map((f) => ({
      dopaCode: f.properties.dopaCode,
      d: phuketPathGen(f) ?? '',
    }));

    return {
      collection,
      mainPathGen,
      mainPaths,
      bmaPaths,
      phuketPaths,
      internalBordersD: mainPathGen(internalBorders) ?? '',
      outerCoastlineD: mainPathGen(outerCoastline) ?? '',
      pxPer100Km,
      gulfPos,
      andamanPos,
    };
  }, []);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const behavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 9])
      .translateExtent([
        [-120, -120],
        [MAP_WIDTH + 120, MAP_HEIGHT + 120],
      ])
      .on('zoom', (event) => {
        setTransform(event.transform);
      });

    zoomBehaviorRef.current = behavior;
    select(svgEl).call(behavior);

    return () => {
      select(svgEl).on('.zoom', null);
    };
  }, []);

  const zoomToCodes = useCallback(
    (codes: ReadonlySet<string>, padding = 48) => {
      const svgEl = svgRef.current;
      const behavior = zoomBehaviorRef.current;
      if (!svgEl || !behavior) return;

      const matched = geoData.collection.features.filter((f) =>
        codes.has(f.properties.dopaCode),
      );
      if (matched.length === 0) return;

      const subCollection: ProvinceCollection = {
        type: 'FeatureCollection',
        features: matched as ProvinceFeature[],
      };
      const [[x0, y0], [x1, y1]] = geoData.mainPathGen.bounds(subCollection);
      const dx = Math.max(12, x1 - x0);
      const dy = Math.max(12, y1 - y0);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const scale = Math.max(
        1,
        Math.min(7.5, Math.min((MAP_WIDTH - padding * 2) / dx, (MAP_HEIGHT - padding * 2) / dy)),
      );
      const tx = MAP_WIDTH / 2 - scale * cx;
      const ty = MAP_HEIGHT / 2 - scale * cy;

      select(svgEl).call(behavior.transform, zoomIdentity.translate(tx, ty).scale(scale));
    },
    [geoData],
  );

  const resetZoom = useCallback(() => {
    const svgEl = svgRef.current;
    const behavior = zoomBehaviorRef.current;
    if (!svgEl || !behavior) return;
    select(svgEl).call(behavior.transform, zoomIdentity);
  }, []);

  const stepZoom = useCallback((factor: number) => {
    const svgEl = svgRef.current;
    const behavior = zoomBehaviorRef.current;
    if (!svgEl || !behavior) return;
    select(svgEl).call(behavior.scaleBy, factor);
  }, []);

  useEffect(() => {
    if (regionFilter === 'all') {
      resetZoom();
      return;
    }
    const matchingCodes = new Set(
      evaluations
        .filter((ev) =>
          regionFilter === 'bma6'
            ? ev.province.isBma6
            : ev.province.region6 === regionFilter,
        )
        .map((ev) => ev.province.dopaCode),
    );
    zoomToCodes(matchingCodes, 64);
  }, [regionFilter, evaluations, zoomToCodes, resetZoom]);

  const getFillAndOpacity = (dopaCode: string) => {
    const ev = evalByCode.get(dopaCode);
    if (!ev) {
      return {
        baseFill: NA_RISK_STYLE.mapFill,
        patternId: NA_RISK_STYLE.patternId,
        dimmed: false,
        isNa: true,
        isSimulated: false,
      };
    }

    const matchesRegion =
      regionFilter === 'all' ||
      (regionFilter === 'bma6' ? ev.province.isBma6 : ev.province.region6 === regionFilter);

    const matchesLevel = levelFilter === null || ev.level === levelFilter;
    const dimmed = !matchesRegion || !matchesLevel;

    if (ev.level === null) {
      return {
        baseFill: NA_RISK_STYLE.mapFill,
        patternId: NA_RISK_STYLE.patternId,
        dimmed,
        isNa: true,
        isSimulated: ev.breakdown.isSimulated,
      };
    }

    const style = palette[ev.level];
    return {
      baseFill: style.mapFill,
      patternId: style.patternId,
      dimmed,
      isNa: false,
      isSimulated: ev.breakdown.isSimulated,
    };
  };

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltipPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      width: rect.width,
    });
  };

  const hoveredEval = hoveredCode ? evalByCode.get(hoveredCode) ?? null : null;

  const levelCounts = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let naCount = 0;
    for (const ev of evaluations) {
      if (ev.level === null) naCount += 1;
      else counts[ev.level] += 1;
    }
    return { counts, naCount };
  }, [evaluations]);

  // อัตราส่วนจริงระหว่าง SVG viewBox (620×820) กับพิกเซลบนหน้าจอ (xMidYMid meet)
  const viewportMetrics = useMemo(() => {
    const svgScale = Math.min(canvasSize.width / MAP_WIDTH, canvasSize.height / MAP_HEIGHT);
    const offsetX = (canvasSize.width - MAP_WIDTH * svgScale) / 2;
    const offsetY = (canvasSize.height - MAP_HEIGHT * svgScale) / 2;
    return { svgScale, offsetX, offsetY };
  }, [canvasSize.width, canvasSize.height]);

  // คำนวณมาตราส่วนระยะทางแบบไดนามิกเป็นพิกเซลจริงบนหน้าจอตาม svgScale × transform.k
  const scaleBar = useMemo(() => {
    const candidatesKm = [20, 50, 100, 200, 300, 500];
    const targetPx = 88;
    const pxPer100KmCss = geoData.pxPer100Km * viewportMetrics.svgScale * transform.k;
    let bestKm = 200;
    let bestDiff = Infinity;
    for (const km of candidatesKm) {
      const px = (km / 100) * pxPer100KmCss;
      const diff = Math.abs(px - targetPx);
      if (px >= 38 && px <= 130 && diff < bestDiff) {
        bestDiff = diff;
        bestKm = km;
      }
    }
    const barPx = Math.max(42, Math.min(130, (bestKm / 100) * pxPer100KmCss));
    return { km: bestKm, barPx };
  }, [geoData.pxPer100Km, viewportMetrics.svgScale, transform.k]);

  const activeMapHeading = useMemo(() => {
    if (activeDimension === 'R') {
      return activeLayer === 'composite'
        ? 'แผนที่ความเสี่ยงสุทธิรวม 10 สาธารณภัย'
        : `แผนที่ความเสี่ยงสุทธิ: ${HAZARD_BY_ID[activeLayer].nameTh}`;
    }
    if (activeDimension === 'H') {
      return activeLayer === 'composite'
        ? 'แผนที่ระดับภัยคุกคามรวม 10 สาธารณภัย'
        : `แผนที่ระดับภัยคุกคาม: ${HAZARD_BY_ID[activeLayer].nameTh}`;
    }
    const dimMeta = MAP_DIMENSION_META[activeDimension];
    if (activeSubIndicator && SUB_INDICATOR_BY_ID[activeSubIndicator]) {
      return `แผนที่${dimMeta.nameTh}: ${SUB_INDICATOR_BY_ID[activeSubIndicator].shortNameTh}`;
    }
    return `แผนที่${dimMeta.nameTh}`;
  }, [activeDimension, activeLayer, activeSubIndicator]);

  const defaultBorderStroke = isCapacityMode ? 'rgba(71,85,105,0.65)' : 'rgba(255,255,255,0.8)';

  const renderProvincePaths = (
    items: readonly { dopaCode: string; d: string }[],
    strokeBaseWidth: number,
  ) =>
    items.map(({ dopaCode, d }) => {
      const ev = evalByCode.get(dopaCode);
      const { baseFill, patternId, dimmed, isNa, isSimulated } = getFillAndOpacity(dopaCode);
      const isSelected = selectedProvinceCode === dopaCode;
      const isHovered = hoveredCode === dopaCode;
      const isCompared = compareSet.has(dopaCode);

      const ariaLabel = ev
        ? `${ev.province.dopaCode === '10' ? ev.province.nameTh : `จังหวัด${ev.province.nameTh}`} ${
            ev.level !== null
              ? `ระดับ ${ev.level} ${palette[ev.level].shortLabelTh} คะแนน ${ev.score?.toFixed(2)} จาก 5.00`
              : 'ไม่เข้าข่ายเชิงภูมิศาสตร์ N/A'
          } กด Enter เพื่อดูรายละเอียด`
        : dopaCode;

      const strokeColor = isSelected
        ? '#111827'
        : isSimulated
          ? '#0D9488'
          : isHovered
            ? '#111827'
            : isCompared
              ? '#0C2340'
              : defaultBorderStroke;

      const strokeWidth = isSelected
        ? strokeBaseWidth * 2.8
        : isSimulated
          ? strokeBaseWidth * 2.5
          : isHovered
            ? strokeBaseWidth * 2.2
            : isCompared
              ? strokeBaseWidth * 2.4
              : strokeBaseWidth;

      const dashArray = isSimulated || (isCompared && !isSelected) ? '4 2' : undefined;

      return (
        <g
          key={dopaCode}
          style={{ opacity: dimmed && !isSelected && !isHovered ? 0.16 : 1 }}
          className="transition-opacity duration-200"
        >
          <path
            d={d}
            fill={baseFill}
            fillOpacity={isSelected || isHovered ? 1 : 0.92}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
            vectorEffect="non-scaling-stroke"
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={ariaLabel}
            className="cursor-pointer transition-[fill,fill-opacity] duration-200 outline-none focus-visible:stroke-[#1C1917] focus-visible:stroke-[3px]"
            onMouseEnter={() => setHoveredCode(dopaCode)}
            onMouseLeave={() => setHoveredCode((prev) => (prev === dopaCode ? null : prev))}
            onFocus={() => setHoveredCode(dopaCode)}
            onBlur={() => setHoveredCode((prev) => (prev === dopaCode ? null : prev))}
            onClick={() => onSelectProvince(dopaCode)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectProvince(dopaCode);
              }
            }}
          />
          {(isNa || patternMode) && (
            <path d={d} fill={`url(#${patternId})`} pointerEvents="none" />
          )}
        </g>
      );
    });

  return (
    <div className="relative flex flex-col bg-[#F3F2EE]">
      {/* ส่วนหัวและแถบสีแบบไร้กรอบ (Frameless NYT/Punch Up Style บนพื้นกระดาษแผนที่ ไม่บังภาคเหนือทุกขนาดจอ) */}
      <div className="px-4 sm:px-6 pt-4 pb-2 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h2
              id="map-heading"
              className="font-editorial text-[20px] sm:text-[22px] font-bold tracking-[-0.015em] text-[#1C1917] leading-snug"
            >
              {activeMapHeading}
            </h2>
            <p id="map-summary" className="text-[13px] text-[#57534E] mt-0.5">
              {activePeriodLabelTh ? `งวด ${activePeriodLabelTh} / ` : ''}
              {isCapacityMode
                ? 'เฉดมรกตเข้มแสดงระดับศักยภาพและความพร้อมที่สูงขึ้น'
                : 'คลิกจังหวัดบนแผนที่เพื่อดูรายละเอียดรายอำเภอและจำลองแผน'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
            {simulatedCount > 0 && (
              <span className="inline-flex items-center gap-2 font-semibold text-[#0F766E] tabular-nums">
                <span>จำลองแผน {simulatedCount} จว.</span>
                <button
                  type="button"
                  onClick={onResetAllSimulations}
                  className="underline underline-offset-4 text-[#1C1917]"
                >
                  คืนค่า
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={() => zoomToCodes(BMA6_CODES, 80)}
              className="text-[#57534E] underline underline-offset-4 decoration-[#D6D2C8] hover:text-[#1C1917] hover:decoration-[#1C1917]"
              title="ขยายพื้นที่กรุงเทพมหานครและปริมณฑล 6 จังหวัด"
            >
              ซูม กทม.-ปริมณฑล
            </button>
            <button
              type="button"
              onClick={() => zoomToCodes(PHUKET_CODES, 140)}
              className="text-[#57534E] underline underline-offset-4 decoration-[#D6D2C8] hover:text-[#1C1917] hover:decoration-[#1C1917]"
              title="ขยายพื้นที่จังหวัดภูเก็ต"
            >
              ภูเก็ต
            </button>
            <button
              type="button"
              onClick={onTogglePatternMode}
              aria-pressed={patternMode}
              className={`rounded-[2px] border px-2 py-0.5 text-[13px] font-semibold transition-colors ${
                patternMode
                  ? 'border-[#1C1917] bg-[#1C1917] text-white'
                  : 'border-[#D6D2C8] bg-white/80 text-[#44403C] hover:border-[#1C1917] hover:text-[#1C1917]'
              }`}
              title="แสดงลวดลายซ้อนทับสีแผนที่เพื่อช่วยแยกแยะระดับสี"
            >
              ลายเส้นแยกสี
            </button>
          </div>
        </div>

        {/* แถบสีต่อเนื่อง 5 ระดับแบบไร้กล่อง (คลิกเพื่อกรองจังหวัดตามระดับ) */}
        <div
          role="group"
          aria-label={
            isCapacityMode
              ? 'แถบคำอธิบายระดับศักยภาพ 5 ระดับสีมรกต'
              : 'แถบคำอธิบายและกรองระดับสีความเสี่ยง 5 ระดับ'
          }
          className="space-y-1.5"
        >
          <div className="grid grid-cols-5 gap-[2px]">
            {RISK_LEVEL_LIST.map((lvl) => {
              const style = palette[lvl];
              const active = levelFilter === lvl;
              const dimmed = levelFilter !== null && !active;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onChangeLevelFilter(active ? null : lvl)}
                  aria-pressed={active}
                  aria-label={`กรองระดับ ${lvl}: ${style.shortLabelTh} (${levelCounts.counts[lvl]} จังหวัด)`}
                  title={`ระดับ ${lvl}: ${style.shortLabelTh} (${levelCounts.counts[lvl]} จังหวัด)`}
                  className={`group flex flex-col items-start text-left py-1 transition-opacity ${
                    dimmed ? 'opacity-35 hover:opacity-80' : 'opacity-100'
                  }`}
                >
                  <span
                    className={`block h-[7px] w-full ring-1 ring-inset ring-black/10 transition-all ${
                      active ? 'ring-2 ring-[#1C1917] ring-offset-1 ring-offset-[#F3F2EE]' : ''
                    }`}
                    style={{ backgroundColor: style.mapFill }}
                    aria-hidden="true"
                  />
                  <span className="mt-1.5 flex flex-wrap items-baseline gap-x-1 leading-tight">
                    <span className="text-[13px] font-semibold text-[#1C1917]">
                      <span className="hidden sm:inline">
                        {lvl} {style.shortLabelTh}
                      </span>
                      <span className="sm:hidden">ระดับ {lvl}</span>
                    </span>
                    <span className="font-mono-data text-xs text-[#57534E]">
                      ({levelCounts.counts[lvl]})
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {(levelCounts.naCount > 0 || levelFilter !== null) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#57534E]">
              {levelCounts.naCount > 0 ? (
                <span className="inline-flex items-center gap-2">
                  <span
                    className="inline-block h-3 w-3 border border-[#94A3B8]"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(45deg, #E2E8F0, #E2E8F0 2.5px, #94A3B8 2.5px, #94A3B8 4px)',
                    }}
                    aria-hidden="true"
                  />
                  <span>ไม่เข้าข่าย ({levelCounts.naCount} จังหวัดไร้ชายฝั่ง)</span>
                </span>
              ) : (
                <span />
              )}
              {levelFilter !== null && (
                <button
                  type="button"
                  onClick={() => onChangeLevelFilter(null)}
                  className="font-semibold text-[#1C1917] underline underline-offset-4"
                >
                  ล้างตัวกรอง แสดงครบ 77 จังหวัด
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* พื้นที่แผนที่ SVG สะอาดไร้กริดและเข็มทิศรกตา */}
      <div
        ref={canvasRef}
        className="relative w-full bg-[#F3F2EE] h-[54dvh] min-h-[410px] sm:h-[560px] lg:h-[calc(100vh-215px)] lg:min-h-[460px] lg:max-h-[760px] select-none overflow-hidden"
        onMouseMove={handlePointerMove}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          role="group"
          aria-labelledby="map-heading map-summary"
          className="h-full w-full touch-pan-y cursor-grab active:cursor-grabbing"
        >
          <defs>
            {/* ลวดลายสำหรับ R/H/E/V */}
            <pattern id="risk-pattern-1" width="8" height="8" patternUnits="userSpaceOnUse">
              <circle cx="4" cy="4" r="1.1" fill="rgba(255,255,255,0.45)" />
            </pattern>
            <pattern id="risk-pattern-2" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 4 H8" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
            </pattern>
            <pattern id="risk-pattern-3" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M-2 6 L6 -2 M2 10 L10 2" stroke="rgba(28,25,23,0.32)" strokeWidth="1.3" />
            </pattern>
            <pattern id="risk-pattern-4" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M-1 5 L5 -1 M1 7 L7 1" stroke="rgba(255,255,255,0.48)" strokeWidth="1.4" />
            </pattern>
            <pattern id="risk-pattern-5" width="7" height="7" patternUnits="userSpaceOnUse">
              <path d="M0 0 L7 7 M7 0 L0 7" stroke="rgba(255,255,255,0.52)" strokeWidth="1.3" />
            </pattern>
            {/* ลวดลายสำหรับ C (ศักยภาพ) */}
            <pattern id="cap-pattern-1" width="8" height="8" patternUnits="userSpaceOnUse">
              <circle cx="4" cy="4" r="1.1" fill="rgba(28,25,23,0.35)" />
            </pattern>
            <pattern id="cap-pattern-2" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 4 H8" stroke="rgba(28,25,23,0.28)" strokeWidth="1.2" />
            </pattern>
            <pattern id="cap-pattern-3" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M-2 6 L6 -2 M2 10 L10 2" stroke="rgba(28,25,23,0.28)" strokeWidth="1.2" />
            </pattern>
            <pattern id="cap-pattern-4" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M-1 5 L5 -1 M1 7 L7 1" stroke="rgba(255,255,255,0.42)" strokeWidth="1.3" />
            </pattern>
            <pattern id="cap-pattern-5" width="7" height="7" patternUnits="userSpaceOnUse">
              <path d="M0 0 L7 7 M7 0 L0 7" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
            </pattern>
            <pattern id="risk-pattern-na" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M-2 6 L6 -2 M2 10 L10 2" stroke="#94A3B8" strokeWidth="1.2" />
            </pattern>
          </defs>

          <g transform={transform.toString()}>
            {/* พื้นที่ 77 จังหวัด */}
            {renderProvincePaths(geoData.mainPaths, 0.7)}

            {/* เส้นแบ่งเขตจังหวัดภายในบางนุ่ม */}
            <path
              d={geoData.internalBordersD}
              fill="none"
              stroke={isCapacityMode ? 'rgba(87,83,78,0.42)' : 'rgba(243,242,238,0.85)'}
              strokeWidth={0.75}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />

            {/* แนวชายฝั่งและพรมแดนรอบนอก */}
            <path
              d={geoData.outerCoastlineD}
              fill="none"
              stroke="#78716C"
              strokeWidth={1.1}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />

            {/* ชื่อทะเลหลักแบบบรรณาธิการ (>=12px จริงบน sm+ ผ่านเกณฑ์ WCAG AA บน #F3F2EE) */}
            {transform.k <= 2.2 && (
              <g
                className="hidden sm:block"
                pointerEvents="none"
                opacity={Math.max(0.4, 0.95 - (transform.k - 1) * 0.4)}
              >
                <text
                  x={geoData.gulfPos[0]}
                  y={geoData.gulfPos[1]}
                  textAnchor="middle"
                  className="font-editorial fill-[#57534E]"
                  style={{
                    fontSize: `${(13 / Math.max(0.45, viewportMetrics.svgScale * transform.k)).toFixed(1)}px`,
                    letterSpacing: '0.06em',
                  }}
                >
                  อ่าวไทย
                </text>
                <text
                  x={geoData.andamanPos[0]}
                  y={geoData.andamanPos[1]}
                  textAnchor="middle"
                  className="font-editorial fill-[#57534E]"
                  style={{
                    fontSize: `${(12.5 / Math.max(0.45, viewportMetrics.svgScale * transform.k)).toFixed(1)}px`,
                    letterSpacing: '0.05em',
                  }}
                >
                  ทะเลอันดามัน
                </text>
              </g>
            )}
          </g>
        </svg>

        {/* กรอบขยาย กทม. และภูเก็ตแบบเส้นบางไร้กล่องทึบ (ระบุชัดว่าขยายต่างมาตราส่วน) */}
        <div className="hidden md:flex flex-col gap-3 absolute left-5 bottom-4 z-10 pointer-events-auto">
          <div className="w-[144px] xl:w-[168px]">
            <p className="text-[13px] font-semibold text-[#1C1917] mb-1">
              กทม.-ปริมณฑล <span className="font-normal text-[#57534E]">(ขยาย)</span>
            </p>
            <svg
              viewBox="0 0 194 182"
              className="w-full h-[94px] xl:h-[106px] border border-[#D6D2C8] bg-[#F3F2EE]"
            >
              {renderProvincePaths(geoData.bmaPaths, 1.0)}
            </svg>
          </div>

          <div className="w-[106px] xl:w-[118px]">
            <p className="text-[13px] font-semibold text-[#1C1917] mb-1">
              ภูเก็ต <span className="font-normal text-[#57534E]">(ขยาย)</span>
            </p>
            <svg
              viewBox="0 0 132 132"
              className="w-full h-[64px] xl:h-[70px] border border-[#D6D2C8] bg-[#F3F2EE]"
            >
              {renderProvincePaths(geoData.phuketPaths, 1.1)}
            </svg>
          </div>
        </div>

        {/* มาตราส่วนระยะทางเส้นบาง 1px ปรับตามระดับซูม (ไร้กล่องขาว/เข็มทิศรกตา) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-5 bottom-4 z-10 flex flex-col items-end"
        >
          <div
            className="font-mono-data flex justify-between text-xs text-[#57534E] leading-none mb-1"
            style={{ width: `${Math.round(scaleBar.barPx)}px` }}
          >
            <span>0</span>
            <span>{scaleBar.km} กม.</span>
          </div>
          <div
            className="h-1.5 border-b border-x border-[#57534E]"
            style={{ width: `${Math.round(scaleBar.barPx)}px` }}
          />
        </div>

        {/* ปุ่มซูมตัวอักษร + / − / 1:1 (แตะง่าย 40px บนมือถือ ไร้ไอคอน Lucide) */}
        <div className="absolute right-4 sm:right-5 top-3 z-10 flex flex-col divide-y divide-[#D6D2C8] rounded-[2px] border border-[#D6D2C8] bg-white/95 overflow-hidden">
          <button
            type="button"
            onClick={() => stepZoom(1.45)}
            aria-label="ขยายแผนที่"
            className="font-mono-data flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center text-base font-medium text-[#1C1917] hover:bg-[#F3F2EE]"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => stepZoom(0.68)}
            aria-label="ย่อแผนที่"
            className="font-mono-data flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center text-base font-medium text-[#1C1917] hover:bg-[#F3F2EE]"
          >
            −
          </button>
          <button
            type="button"
            onClick={resetZoom}
            aria-label="แสดงภาพรวมทั้งประเทศ"
            title="แสดงภาพรวมทั้งประเทศ"
            className="font-mono-data flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center text-xs font-medium text-[#57534E] hover:bg-[#F3F2EE] hover:text-[#1C1917]"
          >
            1:1
          </button>
        </div>

        {/* Hover Callout แบบสิ่งพิมพ์คมชัด */}
        {hoveredEval && (
          <div
            role="status"
            aria-live="off"
            className="atlas-callout pointer-events-none absolute z-30 w-72 px-3.5 py-3"
            style={{
              left: Math.min(Math.max(12, tooltipPos.x + 14), Math.max(12, tooltipPos.width - 296)),
              top: Math.max(12, tooltipPos.y - 12),
            }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-editorial font-bold text-[16px] text-[#1C1917] truncate">
                {hoveredEval.province.dopaCode === '10'
                  ? hoveredEval.province.nameTh
                  : `จังหวัด${hoveredEval.province.nameTh}`}
              </p>
              <span className="font-mono-data text-xs text-[#57534E] shrink-0">
                #{hoveredEval.rank}/77
              </span>
            </div>
            <p className="text-[13px] text-[#57534E]">
              {REGION6_LABELS[hoveredEval.province.region6]}
              {hoveredEval.breakdown.isSimulated ? ' (จำลองแผน)' : ''}
            </p>

            <div className="mt-2 flex items-center justify-between gap-2 border-y border-[#EDEAE3] py-2">
              <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#1C1917]">
                <span
                  className="inline-block h-3.5 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                  style={{
                    backgroundColor:
                      hoveredEval.level !== null
                        ? palette[hoveredEval.level].mapFill
                        : NA_RISK_STYLE.mapFill,
                  }}
                />
                <span>
                  {hoveredEval.level !== null
                    ? `ระดับ ${hoveredEval.level} ${palette[hoveredEval.level].shortLabelTh}`
                    : 'ไม่เข้าข่าย (N/A)'}
                </span>
              </span>
              <span className="font-mono-data text-[17px] font-semibold text-[#1C1917]">
                {hoveredEval.score !== null ? hoveredEval.score.toFixed(2) : '—'}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-1 text-center">
              <div>
                <p className="text-[13px] text-[#57534E]">ภัย</p>
                <p className="font-mono-data text-xs font-semibold text-[#1C1917]">
                  {hoveredEval.breakdown.hazardCompositeScore.toFixed(1)}
                </p>
              </div>
              <div>
                <p className="text-[13px] text-[#57534E]">ล่อแหลม</p>
                <p className="font-mono-data text-xs font-semibold text-[#1C1917]">
                  {hoveredEval.breakdown.exposureScore.toFixed(1)}
                </p>
              </div>
              <div>
                <p className="text-[13px] text-[#57534E]">เปราะบาง</p>
                <p className="font-mono-data text-xs font-semibold text-[#1C1917]">
                  {hoveredEval.breakdown.vulnerabilityScore.toFixed(1)}
                </p>
              </div>
              <div>
                <p className="text-[13px] text-[#0F766E]">ศักยภาพ</p>
                <p className="font-mono-data text-xs font-semibold text-[#0F766E]">
                  {hoveredEval.breakdown.effectiveCapacityScore.toFixed(1)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* กรอบขยาย กทม. และภูเก็ตสำหรับจอมือถือ <md */}
      <div className="md:hidden grid grid-cols-2 divide-x divide-[#D6D2C8] border-t border-[#D6D2C8] bg-[#F3F2EE]">
        <div className="p-3">
          <p className="text-[13px] font-semibold text-[#1C1917] mb-1">
            กทม.-ปริมณฑล <span className="font-normal text-[#57534E]">(ขยาย)</span>
          </p>
          <svg viewBox="0 0 194 182" className="w-full h-[104px] bg-[#F3F2EE]">
            {renderProvincePaths(geoData.bmaPaths, 1.1)}
          </svg>
        </div>
        <div className="p-3">
          <p className="text-[13px] font-semibold text-[#1C1917] mb-1">
            จังหวัดภูเก็ต <span className="font-normal text-[#57534E]">(ขยาย)</span>
          </p>
          <svg viewBox="0 0 132 132" className="w-full h-[104px] bg-[#F3F2EE]">
            {renderProvincePaths(geoData.phuketPaths, 1.2)}
          </svg>
        </div>
      </div>
    </div>
  );
}
