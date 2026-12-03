import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoArea, geoGraticule, geoMercator, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { feature, mesh } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { Minus, Plus, RotateCcw } from 'lucide-react';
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
        [34, 24],
        [MAP_WIDTH - 24, MAP_HEIGHT - 24],
      ],
      collection,
    );
    const mainPathGen = geoPath(mainProjection);

    // เส้นโครงข่ายพิกัด (Graticule 2 องศา) ครอบคลุมประเทศไทย
    const graticule = geoGraticule()
      .step([2, 2])
      .extent([
        [96, 4],
        [108, 22],
      ]);
    const graticuleD = mainPathGen(graticule()) ?? '';

    // คำนวณมาตราส่วนพิกเซลต่อ 100 กม. ที่ละติจูดกลางประเทศไทย (13°N)
    const pLeft = mainProjection([100, 13]) ?? [0, 0];
    const pRight = mainProjection([101, 13]) ?? [10, 0];
    const kmPerDegLonAt13N = 111.32 * Math.cos((13 * Math.PI) / 180); // ~108.47 กม.
    const pxPer100Km = (Math.abs(pRight[0] - pLeft[0]) / kmPerDegLonAt13N) * 100;

    // พิกัดชื่อทะเลสำหรับงานคราฟต์แผนที่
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

    // ตำแหน่งพิกัดในหน่วย viewBox เพื่อแปลงเป็นพิกเซลจริงผ่าน svgScale + offsetX/Y (ตรงเส้นกริดทุกหน้าจอ)
    const lonTicks = [98, 100, 102, 104].map((lon) => {
      const pt = mainProjection([lon, 20]) ?? [0, 0];
      return { label: `${lon}°E`, x: pt[0] };
    });
    const latTicks = [18, 14, 10, 6].map((lat) => {
      const pt = mainProjection([98, lat]) ?? [0, 0];
      return { label: `${lat}°N`, y: pt[1] };
    });

    return {
      collection,
      mainPathGen,
      mainPaths,
      bmaPaths,
      phuketPaths,
      internalBordersD: mainPathGen(internalBorders) ?? '',
      outerCoastlineD: mainPathGen(outerCoastline) ?? '',
      graticuleD,
      pxPer100Km,
      gulfPos,
      andamanPos,
      lonTicks,
      latTicks,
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
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
            vectorEffect="non-scaling-stroke"
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={ariaLabel}
            className="cursor-pointer transition-[fill] duration-200 outline-none focus-visible:stroke-[#0C2340] focus-visible:stroke-[3px]"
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
    <div className="atlas-plate relative flex flex-col overflow-hidden">
      {/* แถบหัวแผ่นแผนที่ (ไร้พื้นพาสเทล ไร้ไอคอนตกแต่งซ้ำ) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4DAE1] bg-white px-4 py-3">
        <div className="min-w-0">
          <h2
            id="map-heading"
            className="truncate text-[15px] sm:text-base font-bold tracking-[-0.01em] text-[#0C2340]"
          >
            {activeMapHeading}
          </h2>
          <p id="map-summary" className="text-xs text-[#526071] mt-0.5">
            {isCapacityMode
              ? 'เฉดสีมรกตยิ่งเข้ม แสดงว่าจังหวัดมีความพร้อมและศักยภาพรับมือสูงขึ้น'
              : 'คลิกจังหวัดบนแผนที่เพื่อดูรายละเอียด 4 ปัจจัย รายอำเภอ หรือจำลองเพิ่มศักยภาพ'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {simulatedCount > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#0D9488] bg-white px-2.5 py-1 text-xs font-semibold text-[#115E59] tabular-nums">
              <span>จำลองแผน {simulatedCount} จว.</span>
              <button
                type="button"
                onClick={onResetAllSimulations}
                className="underline hover:text-[#0C2340]"
              >
                คืนค่า
              </button>
            </div>
          )}

          <div className="inline-flex items-stretch divide-x divide-[#CBD3DC] rounded-[3px] border border-[#CBD3DC] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => zoomToCodes(BMA6_CODES, 80)}
              className="px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0C2340]"
              title="ขยายพื้นที่กรุงเทพมหานครและปริมณฑล 6 จังหวัด"
            >
              กทม.-ปริมณฑล
            </button>
            <button
              type="button"
              onClick={() => zoomToCodes(PHUKET_CODES, 140)}
              className="px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0C2340]"
              title="ขยายพื้นที่จังหวัดภูเก็ต"
            >
              ภูเก็ต
            </button>
          </div>

          <button
            type="button"
            onClick={onTogglePatternMode}
            aria-pressed={patternMode}
            className={`rounded-[3px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              patternMode
                ? 'border-[#0C2340] bg-[#0C2340] text-white'
                : 'border-[#CBD3DC] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
            title="แสดงลวดลายซ้อนทับสีแผนที่เพื่อช่วยแยกแยะระดับสี"
          >
            ลวดลายช่วยแยกสี
          </button>
        </div>
      </div>

      {/* แถบคำอธิบายสีแบบขั้นบันได (Stepped Legend Bar — ฝังชิดขอบด้านบนไม่ทับภาคเหนือ) */}
      <div
        role="group"
        aria-label={
          isCapacityMode
            ? 'แถบคำอธิบายระดับศักยภาพ 5 ระดับสีมรกต'
            : 'แถบคำอธิบายและกรองระดับสีความเสี่ยง 5 ระดับ'
        }
        className="border-b border-[#E5E9EE] bg-[#FAF9F7] px-4 py-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 text-xs">
          <span className="font-semibold text-[#111827]">
            {isCapacityMode ? 'ระดับศักยภาพ (1.00 - 5.00)' : 'ระดับคะแนนความเสี่ยง (1.00 - 5.00)'}
          </span>
          <div className="flex items-center gap-3">
            {levelCounts.naCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#526071] tabular-nums">
                <span
                  className="inline-block h-3 w-3 border border-[#94A3B8]"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(45deg, #E2E8F0, #E2E8F0 2.5px, #94A3B8 2.5px, #94A3B8 4px)',
                  }}
                  aria-hidden="true"
                />
                <span>ไม่เข้าข่าย ({levelCounts.naCount})</span>
              </span>
            )}
            {levelFilter !== null && (
              <button
                type="button"
                onClick={() => onChangeLevelFilter(null)}
                className="text-xs font-semibold text-[#0C2340] underline"
              >
                แสดงทุกระดับ
              </button>
            )}
          </div>
        </div>

        {/* แถบขั้นบันไดสี 5 ระดับต่อเนื่อง (คลิกเพื่อกรองจังหวัดได้ทันที) */}
        <div className="grid grid-cols-5 gap-1">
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
                  className={`group flex flex-col items-start text-left rounded-[2px] p-1 -m-1 transition-opacity ${
                    dimmed ? 'opacity-40 hover:opacity-80' : 'opacity-100'
                  }`}
                >
                  <span
                    className={`block h-2.5 w-full transition-all ${
                      active ? 'ring-2 ring-[#111827] ring-offset-1' : ''
                    }`}
                    style={{ backgroundColor: style.mapFill }}
                    aria-hidden="true"
                  />
                  <span className="mt-1 flex flex-wrap items-baseline gap-x-1 text-xs leading-tight tabular-nums">
                    <span className="font-semibold text-[#111827]">
                      <span className="hidden sm:inline">
                        {lvl}. {style.shortLabelTh}
                      </span>
                      <span className="sm:hidden">ระดับ {lvl}</span>
                    </span>
                    <span className="text-[#526071]">({levelCounts.counts[lvl]})</span>
                  </span>
                </button>
            );
          })}
        </div>
      </div>

      {/* พื้นที่แผนที่ SVG หลัก (Cartographic Plate Canvas) */}
      <div
        ref={canvasRef}
        className="relative w-full bg-[#EDF1F4] h-[52dvh] min-h-[390px] sm:h-[540px] lg:h-[575px] xl:h-[595px] select-none overflow-hidden"
        onMouseMove={handlePointerMove}
      >
        {/* ป้ายพิกัดภูมิศาสตร์ HTML >=12px ตรงเส้นกริดจริง เฉพาะจอ sm+ และเมื่อยังไม่ซูม */}
        {transform.k <= 1.05 && (
          <>
            <div
              aria-hidden="true"
              className="hidden sm:block pointer-events-none absolute inset-x-0 top-1 z-10"
            >
              {geoData.lonTicks.map((t) => (
                <span
                  key={t.label}
                  style={{
                    left: `${(viewportMetrics.offsetX + t.x * viewportMetrics.svgScale).toFixed(1)}px`,
                  }}
                  className="absolute -translate-x-1/2 text-xs text-[#526071] tabular-nums"
                >
                  {t.label}
                </span>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="hidden sm:block pointer-events-none absolute inset-y-0 left-1.5 z-10"
            >
              {geoData.latTicks.map((t) => (
                <span
                  key={t.label}
                  style={{
                    top: `${(viewportMetrics.offsetY + t.y * viewportMetrics.svgScale).toFixed(1)}px`,
                  }}
                  className="absolute -translate-y-1/2 text-xs text-[#526071] tabular-nums"
                >
                  {t.label}
                </span>
              ))}
            </div>
          </>
        )}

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
              <path d="M-2 6 L6 -2 M2 10 L10 2" stroke="rgba(15,23,42,0.32)" strokeWidth="1.3" />
            </pattern>
            <pattern id="risk-pattern-4" width="6" height="6" patternUnits="userSpaceOnUse">
              <path d="M-1 5 L5 -1 M1 7 L7 1" stroke="rgba(255,255,255,0.48)" strokeWidth="1.4" />
            </pattern>
            <pattern id="risk-pattern-5" width="7" height="7" patternUnits="userSpaceOnUse">
              <path d="M0 0 L7 7 M7 0 L0 7" stroke="rgba(255,255,255,0.52)" strokeWidth="1.3" />
            </pattern>
            {/* ลวดลายสำหรับ C (ศักยภาพ) */}
            <pattern id="cap-pattern-1" width="8" height="8" patternUnits="userSpaceOnUse">
              <circle cx="4" cy="4" r="1.1" fill="rgba(15,23,42,0.35)" />
            </pattern>
            <pattern id="cap-pattern-2" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 4 H8" stroke="rgba(15,23,42,0.28)" strokeWidth="1.2" />
            </pattern>
            <pattern id="cap-pattern-3" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M-2 6 L6 -2 M2 10 L10 2" stroke="rgba(15,23,42,0.28)" strokeWidth="1.2" />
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
            {/* เส้นโครงข่ายพิกัดภูมิศาสตร์บางๆ */}
            <path
              d={geoData.graticuleD}
              fill="none"
              stroke="#94A3B8"
              strokeOpacity={0.32}
              strokeWidth={0.65}
              strokeDasharray="2 3"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />

            {/* พื้นที่ 77 จังหวัด */}
            {renderProvincePaths(geoData.mainPaths, 0.7)}

            {/* เส้นแบ่งเขตจังหวัดภายใน */}
            <path
              d={geoData.internalBordersD}
              fill="none"
              stroke={isCapacityMode ? 'rgba(71,85,105,0.5)' : 'rgba(255,255,255,0.72)'}
              strokeWidth={0.65}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />

            {/* เส้นขอบประเทศและแนวชายฝั่งภายนอก (คมเข้มกว่าเส้นจังหวัดแบบแผนที่สิ่งพิมพ์) */}
            <path
              d={geoData.outerCoastlineD}
              fill="none"
              stroke="#334155"
              strokeWidth={1.35}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />

            {/* ชื่อทะเลหลัก (คำนวณขนาดจริง >=12px เสมอบนจอ sm+ และจางออกเมื่อซูมลึก) */}
            {transform.k <= 2.2 && (
              <g
                className="hidden sm:block"
                pointerEvents="none"
                opacity={Math.max(0.25, 1 - (transform.k - 1) * 0.5)}
              >
                <text
                  x={geoData.gulfPos[0]}
                  y={geoData.gulfPos[1]}
                  textAnchor="middle"
                  className="fill-[#526071] font-medium"
                  style={{
                    fontSize: `${(12.5 / Math.max(0.45, viewportMetrics.svgScale * transform.k)).toFixed(1)}px`,
                    letterSpacing: '0.06em',
                  }}
                >
                  อ่าวไทย
                </text>
                <text
                  x={geoData.andamanPos[0]}
                  y={geoData.andamanPos[1]}
                  textAnchor="middle"
                  className="fill-[#526071] font-medium"
                  style={{
                    fontSize: `${(12.2 / Math.max(0.45, viewportMetrics.svgScale * transform.k)).toFixed(1)}px`,
                    letterSpacing: '0.05em',
                  }}
                >
                  ทะเลอันดามัน
                </text>
              </g>
            )}
          </g>
        </svg>

        {/* กรอบขยาย Inset แบบเส้นคม 1px (จอ md+ วางมุมซ้ายล่าง ไม่ทับแนวฝั่งอันดามันที่ lg) */}
        <div className="hidden md:flex flex-col gap-2 absolute left-3 bottom-3 z-10 pointer-events-auto">
          <div className="w-[144px] xl:w-[172px] border border-[#64748B] bg-white">
            <div className="border-b border-[#CBD3DC] bg-[#F8F7F4] px-2 py-1">
              <span className="text-xs font-semibold text-[#0C2340]">กทม.-ปริมณฑล</span>
            </div>
            <svg viewBox="0 0 194 182" className="w-full h-[96px] xl:h-[108px] bg-[#EDF1F4]">
              {renderProvincePaths(geoData.bmaPaths, 1.0)}
            </svg>
          </div>

          <div className="w-[108px] xl:w-[122px] border border-[#64748B] bg-white">
            <div className="border-b border-[#CBD3DC] bg-[#F8F7F4] px-2 py-1">
              <span className="text-xs font-semibold text-[#0C2340]">ภูเก็ต</span>
            </div>
            <svg viewBox="0 0 132 132" className="w-full h-[64px] xl:h-[72px] bg-[#EDF1F4]">
              {renderProvincePaths(geoData.phuketPaths, 1.1)}
            </svg>
          </div>
        </div>

        {/* เข็มทิศ N + มาตราส่วนกิโลเมตร (ปรับตามระดับซูม — วางมุมขวาล่างในพื้นที่ทะเล) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3 bottom-3 z-10 flex items-end gap-3 bg-white/90 border border-[#CBD3DC] px-2.5 py-1.5"
        >
          <div className="flex flex-col items-center">
            <span className="text-xs font-bold leading-none text-[#0C2340]">N</span>
            <svg width="10" height="18" viewBox="0 0 10 18" className="mt-0.5">
              <path d="M5 1L8.5 15L5 12.2L1.5 15L5 1Z" fill="#0C2340" />
            </svg>
          </div>
          <div className="flex flex-col items-start">
            <div className="flex justify-between w-full text-xs text-[#334155] tabular-nums leading-none mb-1">
              <span>0</span>
              <span>{scaleBar.km} กม.</span>
            </div>
            <div
              className="flex h-1.5 border border-[#0C2340] overflow-hidden"
              style={{ width: `${Math.round(scaleBar.barPx)}px` }}
            >
              <span className="w-1/2 bg-[#0C2340]" />
              <span className="w-1/2 bg-white" />
            </div>
          </div>
        </div>

        {/* ปุ่มซูม +/-/Reset แบบกล่องเส้นบางต่อกัน */}
        <div className="absolute right-3 top-3 z-10 flex flex-col divide-y divide-[#D4DAE1] rounded-[2px] border border-[#CBD3DC] bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => stepZoom(1.45)}
            aria-label="ขยายแผนที่"
            className="flex h-9 w-9 items-center justify-center text-[#111827] hover:bg-[#F1F5F9]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => stepZoom(0.68)}
            aria-label="ย่อแผนที่"
            className="flex h-9 w-9 items-center justify-center text-[#111827] hover:bg-[#F1F5F9]"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            aria-label="แสดงภาพรวมทั้งประเทศ"
            title="แสดงภาพรวมทั้งประเทศ"
            className="flex h-9 w-9 items-center justify-center text-[#111827] hover:bg-[#F1F5F9]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Hover Callout แบบสิ่งพิมพ์คมชัด (>=12px ทุกบรรทัด) */}
        {hoveredEval && (
          <div
            role="status"
            aria-live="off"
            className="atlas-callout pointer-events-none absolute z-30 w-68 px-3 py-2.5"
            style={{
              left: Math.min(Math.max(12, tooltipPos.x + 14), Math.max(12, tooltipPos.width - 280)),
              top: Math.max(12, tooltipPos.y - 12),
            }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-bold text-sm text-[#0C2340] truncate">
                {hoveredEval.province.dopaCode === '10'
                  ? hoveredEval.province.nameTh
                  : `จังหวัด${hoveredEval.province.nameTh}`}
              </p>
              <span className="text-xs text-[#526071] shrink-0 tabular-nums">
                อันดับ {hoveredEval.rank}/77
              </span>
            </div>
            <p className="text-xs text-[#526071]">
              {REGION6_LABELS[hoveredEval.province.region6]}
              {hoveredEval.breakdown.isSimulated ? ' · จำลองแผน' : ''}
            </p>

            <div className="mt-2 flex items-center justify-between gap-2 border-y border-[#E5E9EE] py-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-[1px]"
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
              <span className="text-base font-bold text-[#0C2340] tabular-nums">
                {hoveredEval.score !== null ? hoveredEval.score.toFixed(2) : '—'}
              </span>
            </div>

            <p className="mt-1.5 text-xs text-[#334155] tabular-nums">
              ภัย {hoveredEval.breakdown.hazardCompositeScore.toFixed(1)} · ล่อแหลม{' '}
              {hoveredEval.breakdown.exposureScore.toFixed(1)} · เปราะบาง{' '}
              {hoveredEval.breakdown.vulnerabilityScore.toFixed(1)} ·{' '}
              <span className="font-semibold text-[#115E59]">
                ศักยภาพ {hoveredEval.breakdown.effectiveCapacityScore.toFixed(1)}
              </span>
            </p>
          </div>
        )}
      </div>

      {/* กรอบขยาย กทม. และภูเก็ตสำหรับจอมือถือ <md (วาง 2 คอลัมน์ใต้แผนที่ ไม่บังพื้นที่หลัก) */}
      <div className="md:hidden grid grid-cols-2 divide-x divide-[#D4DAE1] border-t border-[#D4DAE1] bg-white">
        <div>
          <div className="border-b border-[#E5E9EE] bg-[#F8F7F4] px-3 py-1.5 text-xs font-semibold text-[#0C2340]">
            กทม.-ปริมณฑล (6 จว.)
          </div>
          <svg viewBox="0 0 194 182" className="w-full h-[108px] bg-[#EDF1F4]">
            {renderProvincePaths(geoData.bmaPaths, 1.1)}
          </svg>
        </div>
        <div>
          <div className="border-b border-[#E5E9EE] bg-[#F8F7F4] px-3 py-1.5 text-xs font-semibold text-[#0C2340]">
            จังหวัดภูเก็ต
          </div>
          <svg viewBox="0 0 132 132" className="w-full h-[108px] bg-[#EDF1F4]">
            {renderProvincePaths(geoData.phuketPaths, 1.2)}
          </svg>
        </div>
      </div>
    </div>
  );
}
