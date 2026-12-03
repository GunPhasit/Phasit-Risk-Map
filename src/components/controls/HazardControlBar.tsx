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
  hintTh: string;
}[] = [
  {
    id: 'ddpm64',
    labelTh: 'เกณฑ์แผน ปภ. 64–70',
    hintTh: 'ประเมินความเสี่ยงสุทธิจากภัยคุกคาม ความล่อแหลม ความเปราะบาง และหักลดด้วยศักยภาพพื้นที่ พร้อมเกณฑ์เฝ้าระวังขั้นต่ำ',
  },
  {
    id: 'eoc',
    labelTh: 'ภัยสูงสุด EOC',
    hintTh: 'แสดงระดับภัยคุกคามสูงสุดของจังหวัดโดยไม่หักลดด้วยศักยภาพ เพื่อใช้เฝ้าระวังเชิงป้องกัน',
  },
  {
    id: 'gross',
    labelTh: 'ก่อนหักศักยภาพ',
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
      className="border-b border-[#E2DFD7] bg-[#FAF9F6]"
    >
      {/* แถวบน: เลือกมิติ 5 ปัจจัย + ตัวเลือกเกณฑ์คำนวณ ภาค และงวดข้อมูล (ไร้กล่องซ้อน) */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 px-4 sm:px-6">
        <div
          role="group"
          aria-label="เลือกมิติปัจจัยความเสี่ยงตามแผน ปภ. ชาติ 2564-2570"
          className="flex items-stretch gap-5 sm:gap-6 overflow-x-auto no-scrollbar max-w-full"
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
                className={`shrink-0 border-b-2 min-h-[40px] py-2 text-[14px] transition-colors ${
                  active
                    ? isCap
                      ? 'border-[#0F766E] font-bold text-[#0F766E]'
                      : 'border-[#1C1917] font-bold text-[#1C1917]'
                    : 'border-transparent font-normal text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                {meta.shortNameTh}
              </button>
            );
          })}
        </div>

        {/* ตัวควบคุมรองแบบเรียบกระชับ (บน 390px พับลงบรรทัดใหม่พร้อมขนาดแตะสบาย) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-1.5 text-[13px]">
          {activeDimension === 'R' && (
            <label className="inline-flex items-center gap-1.5 text-[#57534E]">
              <span className="sr-only">เกณฑ์คำนวณความเสี่ยงสุทธิ</span>
              <select
                aria-label="เลือกเกณฑ์การคำนวณความเสี่ยงสุทธิ"
                value={compositeMode}
                onChange={(e) => onChangeCompositeMode(e.target.value as CompositeMode)}
                className="h-9 sm:h-8 rounded-[2px] border border-[#D6D2C8] bg-white px-2.5 text-[13px] font-semibold text-[#1C1917] focus:border-[#1C1917]"
              >
                {COMPOSITE_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.labelTh}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div>
            <label htmlFor="region-filter-select" className="sr-only">
              กรองตามภูมิภาค
            </label>
            <select
              id="region-filter-select"
              value={regionFilter}
              onChange={(e) => onChangeRegionFilter(e.target.value as RegionFilterKey)}
              className="h-9 sm:h-8 rounded-[2px] border border-[#D6D2C8] bg-white px-2.5 text-[13px] text-[#1C1917] focus:border-[#1C1917]"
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
              className="inline-flex h-9 sm:h-8 items-center divide-x divide-[#D6D2C8] rounded-[2px] border border-[#D6D2C8] bg-white"
            >
              <button
                type="button"
                disabled={!canStepPrev}
                onClick={() => canStepPrev && onChangePeriod(periods[activePeriodIdx - 1].periodId)}
                aria-label="งวดข้อมูลก่อนหน้า"
                className="font-mono-data flex h-full w-8 sm:w-7 items-center justify-center text-sm text-[#1C1917] hover:bg-[#F3F2EE] disabled:opacity-30"
              >
                ‹
              </button>
              <label htmlFor="period-switcher-select" className="sr-only">
                เลือกงวดข้อมูล
              </label>
              <select
                id="period-switcher-select"
                value={activePeriodId}
                onChange={(e) => onChangePeriod(e.target.value)}
                className="h-full bg-white px-2 text-[13px] font-semibold text-[#1C1917] tabular-nums max-w-[155px] sm:max-w-[195px]"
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
                className="font-mono-data flex h-full w-8 sm:w-7 items-center justify-center text-sm text-[#1C1917] hover:bg-[#F3F2EE] disabled:opacity-30"
              >
                ›
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenMethodology}
            className="min-h-[36px] px-1 text-[13px] font-semibold text-[#57534E] underline underline-offset-4 decoration-[#D6D2C8] hover:text-[#1C1917] hover:decoration-[#1C1917]"
          >
            ระเบียบวิธี
          </button>
        </div>
      </div>

      {/* แถวล่างบางเฉียบ: รายชื่อ 10 สาธารณภัย หรือตัวชี้วัดย่อย แบบข้อความเรียงแถวเดียว */}
      <nav
        aria-label={showHazardRibbon ? 'เลือกประเภทสาธารณภัย' : 'เลือกตัวชี้วัดย่อยบนแผนที่'}
        className="border-t border-[#EDEAE3] bg-white px-4 sm:px-6"
      >
        {showHazardRibbon ? (
          <div className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => onChangeLayer('composite')}
              aria-pressed={activeLayer === 'composite'}
              className={`shrink-0 border-b-2 min-h-[40px] sm:min-h-[38px] py-2 text-[13px] transition-colors ${
                activeLayer === 'composite'
                  ? 'border-[#1C1917] font-bold text-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              ภาพรวม 10 ภัย
            </button>

            <span className="my-2.5 w-px shrink-0 bg-[#E2DFD7]" aria-hidden="true" />

            {HAZARD_CATALOG.map((hazard) => {
              const active = activeLayer === hazard.id;
              return (
                <button
                  key={hazard.id}
                  type="button"
                  onClick={() => onChangeLayer(hazard.id)}
                  aria-pressed={active}
                  title={`${hazard.nameTh} (น้ำหนัก ${(hazard.weight * 100).toFixed(0)}%)`}
                  className={`shrink-0 border-b-2 min-h-[40px] sm:min-h-[38px] py-2 text-[13px] transition-colors ${
                    active
                      ? 'border-[#1C1917] font-bold text-[#1C1917]'
                      : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {hazard.shortNameTh}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => onChangeSubIndicator(null)}
              aria-pressed={activeSubIndicator === null}
              className={`shrink-0 border-b-2 min-h-[40px] sm:min-h-[38px] py-2 text-[13px] transition-colors ${
                activeSubIndicator === null
                  ? activeDimension === 'C'
                    ? 'border-[#0F766E] font-bold text-[#0F766E]'
                    : 'border-[#1C1917] font-bold text-[#1C1917]'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              รวมทุกตัวชี้วัด ({pillarSubIndicators.length})
            </button>

            <span className="my-2.5 w-px shrink-0 bg-[#E2DFD7]" aria-hidden="true" />

            {pillarSubIndicators.map((ind) => {
              const active = activeSubIndicator === ind.id;
              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => onChangeSubIndicator(ind.id)}
                  aria-pressed={active}
                  title={`${ind.nameTh} (น้ำหนัก ${(ind.weight * 100).toFixed(0)}%)`}
                  className={`inline-flex shrink-0 items-baseline gap-1.5 border-b-2 min-h-[40px] sm:min-h-[38px] py-2 text-[13px] transition-colors ${
                    active
                      ? activeDimension === 'C'
                        ? 'border-[#0F766E] font-bold text-[#0F766E]'
                        : 'border-[#1C1917] font-bold text-[#1C1917]'
                      : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  <span>{ind.shortNameTh}</span>
                  <span className="font-mono-data text-xs text-[#78716C]">
                    {(ind.weight * 100).toFixed(0)}%
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </nav>
    </section>
  );
}
