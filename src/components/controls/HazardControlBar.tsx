import { ChevronLeft, ChevronRight } from 'lucide-react';
import { HAZARD_CATALOG } from '../../data/hazardCatalog.ts';
import { getSubIndicatorsForPillar } from '../../data/indicatorCatalog.ts';
import {
  MAP_DIMENSION_META,
  MAP_DIMENSIONS_ORDER,
  REGION_FILTER_OPTIONS,
} from '../../data/riskPalette.ts';
import type {
  CompositeMode,
  LayerSelection,
  MapDimension,
  RegionFilterKey,
  ReportingPeriod,
  SubIndicatorId,
} from '../../types/index.ts';

interface HazardControlBarProps {
  activeDimension: MapDimension;
  onChangeDimension: (dim: MapDimension) => void;
  activeLayer: LayerSelection;
  onChangeLayer: (layer: LayerSelection) => void;
  activeSubIndicator: SubIndicatorId | null;
  onChangeSubIndicator: (subId: SubIndicatorId | null) => void;
  compositeMode: CompositeMode;
  onChangeCompositeMode: (mode: CompositeMode) => void;
  regionFilter: RegionFilterKey;
  onChangeRegionFilter: (region: RegionFilterKey) => void;
  periods: readonly ReportingPeriod[];
  activePeriodId: string;
  onChangePeriod: (periodId: string) => void;
  onOpenMethodology: () => void;
}

const COMPOSITE_MODES: readonly {
  id: CompositeMode;
  labelTh: string;
  shortLabelTh: string;
  hintTh: string;
}[] = [
  {
    id: 'ddpm64',
    labelTh: 'เกณฑ์แผน ปภ. 64-70',
    shortLabelTh: 'เกณฑ์ ปภ.',
    hintTh: 'ประเมินความเสี่ยงสุทธิจากภัยคุกคาม ความล่อแหลม ความเปราะบาง และหักลดด้วยศักยภาพพื้นที่ พร้อมเกณฑ์เฝ้าระวังขั้นต่ำ',
  },
  {
    id: 'eoc',
    labelTh: 'ภัยสูงสุด EOC',
    shortLabelTh: 'ภัยสูงสุด EOC',
    hintTh: 'แสดงระดับภัยคุกคามสูงสุดของจังหวัดโดยไม่หักลดด้วยศักยภาพ เพื่อใช้เฝ้าระวังเชิงป้องกัน',
  },
  {
    id: 'gross',
    labelTh: 'ก่อนหักศักยภาพ',
    shortLabelTh: 'ก่อนหักศักยภาพ',
    hintTh: 'ประเมินความเสี่ยงเบื้องต้นจากภัย ความล่อแหลม และความเปราะบาง เพื่อเทียบผลช่วยลดความเสี่ยงของศักยภาพพื้นที่',
  },
];

export function HazardControlBar({
  activeDimension,
  onChangeDimension,
  activeLayer,
  onChangeLayer,
  activeSubIndicator,
  onChangeSubIndicator,
  compositeMode,
  onChangeCompositeMode,
  regionFilter,
  onChangeRegionFilter,
  periods,
  activePeriodId,
  onChangePeriod,
  onOpenMethodology,
}: HazardControlBarProps) {
  const showHazardRibbon = activeDimension === 'R' || activeDimension === 'H';
  const pillarSubIndicators =
    activeDimension === 'E' || activeDimension === 'V' || activeDimension === 'C'
      ? getSubIndicatorsForPillar(activeDimension)
      : [];
  const activePeriodIdx = periods.findIndex((p) => p.periodId === activePeriodId);
  const canStepPrev = activePeriodIdx > 0;
  const canStepNext = activePeriodIdx >= 0 && activePeriodIdx < periods.length - 1;

  return (
    <section
      aria-label="แถบควบคุมมิติความเสี่ยง ประเภทสาธารณภัย ตัวชี้วัดย่อย ภูมิภาค และงวดข้อมูล"
      className="border-b border-[#D4DAE1] bg-white"
    >
      {/* แถวที่ 1: แท็บ 5 มิติแบบเส้นใต้เรียบ + ตัวกรองภาค งวดข้อมูล และระเบียบวิธี */}
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4">
        <div
          role="group"
          aria-label="เลือกมิติปัจจัยความเสี่ยงตามแผน ปภ. ชาติ 2564-2570"
          className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto no-scrollbar max-w-full"
        >
          {MAP_DIMENSIONS_ORDER.map((dim) => {
            const meta = MAP_DIMENSION_META[dim];
            const active = activeDimension === dim;
            const isCap = dim === 'C';
            return (
              <button
                key={dim}
                type="button"
                onClick={() => onChangeDimension(dim)}
                aria-pressed={active}
                title={`${meta.nameTh} (${meta.directionTagTh})`}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-[13px] font-semibold transition-colors ${
                  active
                    ? isCap
                      ? 'border-[#0D9488] text-[#115E59]'
                      : 'border-[#0C2340] text-[#0C2340]'
                    : 'border-transparent text-[#526071] hover:text-[#111827]'
                }`}
              >
                {isCap && (
                  <span className="h-2 w-2 rounded-[1px] bg-[#0D9488]" aria-hidden="true" />
                )}
                <span>{meta.shortNameTh}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 py-1.5">
          {activeDimension === 'R' && (
            <div
              role="group"
              aria-label="เลือกเกณฑ์การคำนวณความเสี่ยงสุทธิ"
              className="inline-flex items-stretch divide-x divide-[#CBD3DC] rounded-[3px] border border-[#CBD3DC] bg-white overflow-hidden"
            >
              {COMPOSITE_MODES.map((m) => {
                const selected = compositeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeCompositeMode(m.id)}
                    aria-pressed={selected}
                    title={m.hintTh}
                    className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-[#0C2340] text-white font-semibold'
                        : 'bg-white text-[#334155] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <span className="hidden xl:inline">{m.labelTh}</span>
                    <span className="xl:hidden">{m.shortLabelTh}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <label htmlFor="region-filter-select" className="sr-only">
              กรองตามภูมิภาค
            </label>
            <select
              id="region-filter-select"
              value={regionFilter}
              onChange={(e) => onChangeRegionFilter(e.target.value as RegionFilterKey)}
              className="h-8 rounded-[3px] border border-[#CBD3DC] bg-white px-2 text-xs font-medium text-[#111827] hover:border-[#94A3B8]"
            >
              {REGION_FILTER_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.labelTh}
                </option>
              ))}
            </select>
          </div>

          {periods.length > 0 && (
            <div
              role="group"
              aria-label="เลือกงวดข้อมูล"
              className="inline-flex h-8 items-center divide-x divide-[#CBD3DC] rounded-[3px] border border-[#CBD3DC] bg-white text-xs focus-within:ring-2 focus-within:ring-[#0C2340]"
            >
              <button
                type="button"
                disabled={!canStepPrev}
                onClick={() => canStepPrev && onChangePeriod(periods[activePeriodIdx - 1].periodId)}
                aria-label="งวดข้อมูลก่อนหน้า"
                className="flex h-full w-7 items-center justify-center text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <label htmlFor="period-switcher-select" className="sr-only">
                เลือกงวดข้อมูล
              </label>
              <select
                id="period-switcher-select"
                value={activePeriodId}
                onChange={(e) => onChangePeriod(e.target.value)}
                className="h-full bg-white px-2 text-xs font-semibold text-[#0C2340] tabular-nums max-w-[155px] sm:max-w-[195px]"
              >
                {periods.map((p) => (
                  <option key={p.periodId} value={p.periodId}>
                    {p.labelTh}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!canStepNext}
                onClick={() => canStepNext && onChangePeriod(periods[activePeriodIdx + 1].periodId)}
                aria-label="งวดข้อมูลถัดไป"
                className="flex h-full w-7 items-center justify-center text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenMethodology}
            className="h-8 rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0C2340]"
          >
            ระเบียบวิธี
          </button>
        </div>
      </div>

      {/* แถวที่ 2: แถบข้อความเลือกชั้นข้อมูล 10 สาธารณภัย หรือตัวชี้วัดย่อย (ไร้ปุ่มแคปซูล ไร้ไอคอนรกตา) */}
      <nav
        aria-label={showHazardRibbon ? 'เลือกประเภทสาธารณภัย' : 'เลือกตัวชี้วัดย่อยบนแผนที่'}
        className="border-t border-[#E5E9EE] bg-[#F8F7F4]"
      >
        <div className="mx-auto max-w-[1440px] px-4">
          {showHazardRibbon ? (
            <div className="flex items-stretch gap-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => onChangeLayer('composite')}
                aria-pressed={activeLayer === 'composite'}
                className={`shrink-0 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
                  activeLayer === 'composite'
                    ? 'border-[#0C2340] text-[#0C2340] bg-white'
                    : 'border-transparent text-[#526071] hover:text-[#111827]'
                }`}
              >
                ภาพรวม 10 ภัย
              </button>

              <span className="my-2 w-px shrink-0 bg-[#D4DAE1]" aria-hidden="true" />

              {HAZARD_CATALOG.map((hazard) => {
                const active = activeLayer === hazard.id;
                return (
                  <button
                    key={hazard.id}
                    type="button"
                    onClick={() => onChangeLayer(hazard.id)}
                    aria-pressed={active}
                    title={`${hazard.nameTh} (น้ำหนัก ${(hazard.weight * 100).toFixed(0)}%)`}
                    className={`shrink-0 border-b-2 px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'border-[#0C2340] font-semibold text-[#0C2340] bg-white'
                        : 'border-transparent font-medium text-[#526071] hover:text-[#111827]'
                    }`}
                  >
                    {hazard.shortNameTh}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-stretch gap-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => onChangeSubIndicator(null)}
                aria-pressed={activeSubIndicator === null}
                className={`shrink-0 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors ${
                  activeSubIndicator === null
                    ? activeDimension === 'C'
                      ? 'border-[#0D9488] text-[#115E59] bg-white'
                      : 'border-[#0C2340] text-[#0C2340] bg-white'
                    : 'border-transparent text-[#526071] hover:text-[#111827]'
                }`}
              >
                รวมทุกตัวชี้วัด ({pillarSubIndicators.length})
              </button>

              <span className="my-2 w-px shrink-0 bg-[#D4DAE1]" aria-hidden="true" />

              {pillarSubIndicators.map((ind) => {
                const active = activeSubIndicator === ind.id;
                return (
                  <button
                    key={ind.id}
                    type="button"
                    onClick={() => onChangeSubIndicator(ind.id)}
                    aria-pressed={active}
                    title={`${ind.nameTh} (น้ำหนัก ${(ind.weight * 100).toFixed(0)}%)`}
                    className={`inline-flex shrink-0 items-center gap-1 border-b-2 px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? activeDimension === 'C'
                          ? 'border-[#0D9488] font-semibold text-[#115E59] bg-white'
                          : 'border-[#0C2340] font-semibold text-[#0C2340] bg-white'
                        : 'border-transparent font-medium text-[#526071] hover:text-[#111827]'
                    }`}
                  >
                    <span>{ind.shortNameTh}</span>
                    <span className="text-[#64748B] tabular-nums">
                      {(ind.weight * 100).toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>
    </section>
  );
}
