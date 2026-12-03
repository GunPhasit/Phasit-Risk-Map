import { useMemo, useState } from 'react';
import { CORE_HOTLINES, HAZARD_BY_ID, HAZARD_CATALOG } from '../../data/hazardCatalog.ts';
import {
  CAPACITY_INDICATORS,
  EXPOSURE_INDICATORS,
  SUB_INDICATOR_BY_ID,
  VULNERABILITY_INDICATORS,
} from '../../data/indicatorCatalog.ts';
import {
  CAPACITY_LEVEL_STYLES,
  getPaletteForDimension,
  MAP_DIMENSION_META,
  NA_RISK_STYLE,
  REGION6_LABELS,
  RISK_LEVEL_LIST,
  RISK_LEVEL_STYLES,
} from '../../data/riskPalette.ts';
import { scoreToRiskLevel } from '../../domain/riskCalculator.ts';
import type {
  AuthUser,
  CapacityIndicatorId,
  CapacityOverrides,
  DistrictEvaluation,
  HazardId,
  LayerSelection,
  MapDimension,
  ProvinceEvaluation,
  ProvinceTrendPoint,
  SubIndicatorId,
} from '../../types/index.ts';
import { RiskBadge } from '../common/RiskBadge.tsx';
import { ProvinceDistrictsTab } from './ProvinceDistrictsTab.tsx';
import { ProvinceTrendChart } from './ProvinceTrendChart.tsx';

interface ProvinceDetailPanelProps {
  evaluations: readonly ProvinceEvaluation[];
  selectedEvaluation: ProvinceEvaluation | null;
  activeDimension: MapDimension;
  activeLayer: LayerSelection;
  activeSubIndicator: SubIndicatorId | null;
  activePeriodId: string;
  activePeriodLabelTh: string;
  provinceDistricts: readonly DistrictEvaluation[];
  districtsLoading: boolean;
  provinceTrend: readonly ProvinceTrendPoint[];
  authUser: AuthUser | null;
  compareCodes: readonly string[];
  onSelectProvince: (dopaCode: string | null) => void;
  onSelectPeriod: (periodId: string) => void;
  onChangeDimension: (dim: MapDimension, subId?: SubIndicatorId | null) => void;
  onChangeLayer: (layer: LayerSelection) => void;
  onToggleCompare: (dopaCode: string) => void;
  onUpdateCapacityOverride: (dopaCode: string, overrides: CapacityOverrides | null) => void;
  onOpenDistrictEditor: (provinceCode: string, districtCode?: string) => void;
  onOpenChangelog: () => void;
  onOpenReportModal: (provinceNameTh?: string) => void;
}

type DetailTab = 'overview' | 'districts' | 'simulate';

export function ProvinceDetailPanel({
  evaluations,
  selectedEvaluation,
  activeDimension,
  activeLayer,
  activeSubIndicator,
  activePeriodId,
  activePeriodLabelTh,
  provinceDistricts,
  districtsLoading,
  provinceTrend,
  authUser,
  compareCodes,
  onSelectProvince,
  onSelectPeriod,
  onChangeDimension,
  onChangeLayer,
  onToggleCompare,
  onUpdateCapacityOverride,
  onOpenDistrictEditor,
  onOpenChangelog,
  onOpenReportModal,
}: ProvinceDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [openAccordion, setOpenAccordion] = useState<'H' | 'E' | 'V' | 'C'>('H');
  const [copiedLink, setCopiedLink] = useState(false);
  const [guidanceHazardOverride, setGuidanceHazardOverride] = useState<HazardId | null>(null);

  const palette = getPaletteForDimension(activeDimension);
  const isCapacityMode = activeDimension === 'C';

  const nationalSummary = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    let validCount = 0;
    let sumH = 0;
    let sumE = 0;
    let sumV = 0;
    let sumC = 0;

    for (const ev of evaluations) {
      sumH += ev.breakdown.hazardCompositeScore;
      sumE += ev.breakdown.exposureScore;
      sumV += ev.breakdown.vulnerabilityScore;
      sumC += ev.breakdown.effectiveCapacityScore;
      if (ev.level !== null && ev.score !== null) {
        counts[ev.level] += 1;
        sum += ev.score;
        validCount += 1;
      }
    }

    const n = Math.max(1, evaluations.length);
    return {
      counts,
      avgScore: validCount > 0 ? sum / validCount : 0,
      avgH: sumH / n,
      avgE: sumE / n,
      avgV: sumV / n,
      avgC: sumC / n,
    };
  }, [evaluations]);

  const benchmarks = useMemo(() => {
    if (!selectedEvaluation) return null;
    const regionPeers = evaluations.filter(
      (ev) => ev.province.region6 === selectedEvaluation.province.region6 && ev.score !== null,
    );
    const countryPeers = evaluations.filter((ev) => ev.score !== null);
    const regionAvg =
      regionPeers.length > 0
        ? regionPeers.reduce((acc, ev) => acc + (ev.score ?? 0), 0) / regionPeers.length
        : 0;
    const countryAvg =
      countryPeers.length > 0
        ? countryPeers.reduce((acc, ev) => acc + (ev.score ?? 0), 0) / countryPeers.length
        : 0;
    return { regionAvg, countryAvg };
  }, [evaluations, selectedEvaluation]);

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  // ==================== มุมมองเริ่มต้น: ภาพรวมระดับประเทศแบบสิ่งพิมพ์ ====================
  if (!selectedEvaluation) {
    const dimMeta = MAP_DIMENSION_META[activeDimension];
    const subTitle =
      activeSubIndicator && SUB_INDICATOR_BY_ID[activeSubIndicator]
        ? SUB_INDICATOR_BY_ID[activeSubIndicator].nameTh
        : activeDimension === 'R' || activeDimension === 'H'
          ? activeLayer === 'composite'
            ? `${dimMeta.nameTh} (รวม 10 ภัย)`
            : `${dimMeta.nameTh}: ${HAZARD_BY_ID[activeLayer].nameTh}`
          : dimMeta.nameTh;

    return (
      <aside
        aria-label="สรุปภาพรวมความเสี่ยงสาธารณภัยระดับประเทศ"
        className="flex flex-col divide-y divide-[#EDEAE3] bg-white"
      >
        <div className="px-5 sm:px-6 py-6">
          <p className="text-[13px] text-[#57534E] tabular-nums">
            ภาพรวม 77 จังหวัด / {activePeriodLabelTh}
          </p>
          <h2 className="font-editorial mt-1.5 text-[22px] font-bold tracking-[-0.015em] text-[#1C1917] leading-snug">
            {subTitle}
          </h2>
          <p className="mt-2 text-[14px] text-[#57534E] leading-relaxed">
            เลือกจังหวัดบนแผนที่เพื่อดูรายละเอียด 4 ปัจจัย ข้อมูลรายอำเภอ และจำลองแผนเพิ่มศักยภาพ
          </p>
        </div>

        {/* ค่าเฉลี่ย 4 ปัจจัยแบบเส้นคั่นบาง (ไร้กล่องการ์ด) */}
        <div>
          <p className="px-5 sm:px-6 pt-4 pb-2 text-[13px] text-[#57534E]">
            ค่าเฉลี่ยระดับประเทศทั้ง 4 ปัจจัย (คลิกเพื่อสลับมิติบนแผนที่)
          </p>
          <div className="grid grid-cols-4 divide-x divide-[#EDEAE3] border-t border-[#E2DFD7] text-center">
            {(
              [
                { dim: 'H' as const, label: 'ภัยคุกคาม', val: nationalSummary.avgH, isCap: false },
                { dim: 'E' as const, label: 'ล่อแหลม', val: nationalSummary.avgE, isCap: false },
                { dim: 'V' as const, label: 'เปราะบาง', val: nationalSummary.avgV, isCap: false },
                { dim: 'C' as const, label: 'ศักยภาพ', val: nationalSummary.avgC, isCap: true },
              ] as const
            ).map((box) => {
              const active = activeDimension === box.dim;
              const lvl = scoreToRiskLevel(box.val);
              const accent = box.isCap
                ? CAPACITY_LEVEL_STYLES[lvl].mapFill
                : RISK_LEVEL_STYLES[lvl].mapFill;
              return (
                <button
                  key={box.dim}
                  type="button"
                  onClick={() => onChangeDimension(box.dim, null)}
                  style={{ borderTopColor: accent }}
                  className={`border-t-[3px] py-3.5 px-1.5 transition-colors ${
                    active ? 'bg-[#F3F2EE]' : 'bg-white hover:bg-[#FAF9F6]'
                  }`}
                >
                  <p className="text-[13px] text-[#57534E]">{box.label}</p>
                  <p
                    className={`font-mono-data mt-1 text-[19px] font-semibold leading-none ${
                      box.isCap ? 'text-[#0F766E]' : 'text-[#1C1917]'
                    }`}
                  >
                    {box.val.toFixed(2)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* การกระจายตัว 5 ระดับ */}
        <div className="px-5 sm:px-6 py-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[14px] font-semibold text-[#1C1917]">
              {isCapacityMode ? 'จำนวนจังหวัดตามระดับศักยภาพ' : 'จำนวนจังหวัดตามระดับความเสี่ยง'}
            </span>
            <span className="text-[13px] text-[#57534E]">
              เฉลี่ย{' '}
              <strong className="font-mono-data text-[#1C1917]">
                {nationalSummary.avgScore.toFixed(2)}
              </strong>{' '}
              / 5.00
            </span>
          </div>

          <ul className="divide-y divide-[#EDEAE3] border-y border-[#E2DFD7]">
            {RISK_LEVEL_LIST.slice()
              .reverse()
              .map((lvl) => {
                const st = palette[lvl];
                const cnt = nationalSummary.counts[lvl];
                const pct = (cnt / Math.max(1, evaluations.length)) * 100;
                return (
                  <li
                    key={lvl}
                    className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="h-3.5 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                        style={{ backgroundColor: st.mapFill }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#1C1917]">
                        ระดับ {lvl} {st.shortLabelTh}
                      </span>
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="w-20 h-[4px] bg-[#EDEAE3]">
                        <div
                          className="h-full"
                          style={{ width: `${pct}%`, backgroundColor: st.mapFill }}
                        />
                      </div>
                      <span className="font-mono-data w-12 text-right text-xs font-semibold text-[#1C1917]">
                        {cnt} จว.
                      </span>
                    </div>
                  </li>
                );
              })}
          </ul>
        </div>

        {/* ทางเข้าแบบบันทึกคะแนน 928 อำเภอ */}
        <div className="px-5 sm:px-6 py-5 space-y-2.5 bg-[#FAF9F6]">
          <h3 className="font-editorial text-[16px] font-bold text-[#1C1917]">
            แบบบันทึกคะแนนรายอำเภอ (928 แห่ง)
          </h3>
          <p className="text-[13px] text-[#57534E] leading-relaxed">
            ปรับคะแนนตัวแปรครบ 23 รายการในระดับอำเภอและเขต เพื่อคำนวณผลรวมระดับจังหวัดตามเกณฑ์ 7 รูปแบบ
          </p>
          <button
            type="button"
            onClick={() => onOpenDistrictEditor('50')}
            className="mt-1 inline-flex items-center rounded-[2px] border border-[#1C1917] bg-white px-4 py-2 text-[13px] font-semibold text-[#1C1917] hover:bg-[#1C1917] hover:text-white transition-colors"
          >
            เปิดแบบบันทึกคะแนน 928 อำเภอ/เขต
          </button>
        </div>

        {/* สายด่วน 24 ชม. แบบตัวอักษรเรียบ (ไร้ไอคอนโทรศัพท์) */}
        <div className="grid grid-cols-2 divide-x divide-[#EDEAE3]">
          {CORE_HOTLINES.map((h) => (
            <a
              key={h.number}
              href={`tel:${h.number}`}
              className="px-5 sm:px-6 py-4 hover:bg-[#FAF9F6] transition-colors"
            >
              <p className="font-mono-data text-[18px] font-semibold text-[#1C1917] leading-none">
                {h.number}
              </p>
              <p className="truncate text-[13px] text-[#57534E] mt-1">{h.agency}</p>
            </a>
          ))}
        </div>
      </aside>
    );
  }

  // ==================== มุมมองเจาะลึกรายจังหวัด (Full-Height Editorial Sheet) ====================
  const province = selectedEvaluation.province;
  const provinceTitle = province.dopaCode === '10' ? province.nameTh : `จังหวัด${province.nameTh}`;
  const isCompared = compareCodes.includes(province.dopaCode);
  const compareFull = compareCodes.length >= 3 && !isCompared;
  const bd = selectedEvaluation.breakdown;
  const heroScore = bd.ddpmScore;
  const heroLevel = heroScore !== null ? scoreToRiskLevel(heroScore) : null;

  const sortedHazards = [...HAZARD_CATALOG].sort((a, b) => {
    const sa = province.hazards[a.id].score;
    const sb = province.hazards[b.id].score;
    if (sa === null && sb === null) return 0;
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sb - sa;
  });

  const defaultGuidanceHazard: HazardId =
    activeLayer !== 'composite' ? activeLayer : bd.dominantHazardId;
  const currentGuidanceHazardId = guidanceHazardOverride ?? defaultGuidanceHazard;
  const currentGuidanceDef = HAZARD_BY_ID[currentGuidanceHazardId];

  const handleSliderChange = (indId: CapacityIndicatorId, value: number) => {
    onUpdateCapacityOverride(province.dopaCode, {
      ...bd.effectiveCapacityIndicators,
      [indId]: value,
    });
  };

  const applyPresetCellAndTraining = () => {
    onUpdateCapacityOverride(province.dopaCode, {
      ...bd.effectiveCapacityIndicators,
      c_cell_broadcast: Math.min(5.0, +(province.capacityIndicators.c_cell_broadcast + 1.0).toFixed(2)),
      c_ddpm_training: Math.min(5.0, +(province.capacityIndicators.c_ddpm_training + 1.0).toFixed(2)),
    });
  };

  const applyPresetModelProvince = () => {
    onUpdateCapacityOverride(province.dopaCode, {
      c_cell_broadcast: 4.8,
      c_ddpm_training: 4.5,
      c_medical_ems: 4.5,
      c_eoc_machinery: 4.5,
      c_local_plan_budget: 4.5,
    });
  };

  const unit = province.dopaCode === '10' ? 'เขต' : 'อำเภอ';

  return (
    <aside
      aria-label={`ข้อมูลความเสี่ยงเจาะลึก ${provinceTitle}`}
      className="flex flex-col bg-white"
    >
      {/* แถบนำทางย้อนกลับ + เทียบ/แชร์ */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EDEAE3] px-5 sm:px-6 py-3 text-[13px]">
        <button
          type="button"
          onClick={() => {
            setGuidanceHazardOverride(null);
            setActiveTab('overview');
            onSelectProvince(null);
          }}
          className="font-semibold text-[#57534E] hover:text-[#1C1917]"
        >
          ← ภาพรวมประเทศ
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={compareFull}
            onClick={() => onToggleCompare(province.dopaCode)}
            className={`font-semibold transition-colors ${
              isCompared
                ? 'text-[#1C1917] underline underline-offset-4'
                : compareFull
                  ? 'text-[#A8A29E] cursor-not-allowed'
                  : 'text-[#57534E] hover:text-[#1C1917]'
            }`}
          >
            {isCompared ? `เทียบแล้ว (${compareCodes.length}/3)` : 'เปรียบเทียบ'}
          </button>
          <span className="text-[#D6D2C8]" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="font-semibold text-[#57534E] hover:text-[#1C1917]"
          >
            {copiedLink ? 'คัดลอกลิงก์แล้ว' : 'แชร์ลิงก์'}
          </button>
        </div>
      </div>

      {/* ส่วนหัวจังหวัด: ชื่อ Noto Serif Thai ขนาดใหญ่ + ตัวเลขคะแนนเด่น 38px */}
      <div className="px-5 sm:px-6 py-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] text-[#57534E] tabular-nums">
            {REGION6_LABELS[province.region6]} / อันดับที่ {selectedEvaluation.rank} จาก 77
          </p>
          <h2 className="font-editorial mt-1 text-[26px] sm:text-[28px] font-bold tracking-[-0.015em] text-[#1C1917] leading-tight">
            {provinceTitle}
          </h2>
          <div className="mt-2">
            <RiskBadge level={heroLevel} variant="tinted" size="md" compact />
          </div>
        </div>

        <div className="flex flex-col items-end shrink-0 pt-2">
          <div className="flex items-baseline gap-1">
            <span className="font-editorial text-[38px] font-bold tracking-tight text-[#1C1917] leading-none tabular-nums">
              {heroScore !== null ? heroScore.toFixed(2) : 'N/A'}
            </span>
            <span className="font-mono-data text-xs text-[#78716C]">/5</span>
          </div>
          <span className="mt-1 text-[13px] text-[#57534E]">ความเสี่ยงสุทธิ</span>
        </div>
      </div>

      {/* แถบ 4 ปัจจัย H/E/V/C แบบตารางเส้นบาง */}
      <div className="grid grid-cols-4 divide-x divide-[#EDEAE3] border-y border-[#E2DFD7] text-center">
        {(
          [
            {
              dim: 'H' as const,
              label: 'ภัยคุกคาม',
              val: bd.hazardActiveScore ?? bd.hazardCompositeScore,
              isCap: false,
            },
            { dim: 'E' as const, label: 'ล่อแหลม', val: bd.exposureScore, isCap: false },
            { dim: 'V' as const, label: 'เปราะบาง', val: bd.vulnerabilityScore, isCap: false },
            {
              dim: 'C' as const,
              label: 'ศักยภาพ',
              val: bd.effectiveCapacityScore,
              isCap: true,
            },
          ] as const
        ).map((item) => {
          const lvl = scoreToRiskLevel(item.val);
          const st = item.isCap ? CAPACITY_LEVEL_STYLES[lvl] : RISK_LEVEL_STYLES[lvl];
          const isAct = activeDimension === item.dim;
          return (
            <button
              key={item.dim}
              type="button"
              onClick={() => {
                onChangeDimension(item.dim, null);
                setOpenAccordion(item.dim);
                setActiveTab('overview');
              }}
              style={{ borderTopColor: st.mapFill }}
              className={`border-t-[3px] py-3 px-1 transition-colors ${
                isAct ? 'bg-[#F3F2EE]' : 'bg-white hover:bg-[#FAF9F6]'
              }`}
            >
              <p className="text-[13px] text-[#57534E] leading-none">{item.label}</p>
              <p
                className={`font-mono-data mt-1.5 text-[17px] font-semibold leading-none ${
                  item.isCap ? 'text-[#0F766E]' : 'text-[#1C1917]'
                }`}
              >
                {item.val.toFixed(2)}
              </p>
            </button>
          );
        })}
      </div>

      {/* 3 แท็บเส้นใต้เรียบ */}
      <div
        role="tablist"
        aria-label="หมวดข้อมูลรายละเอียดจังหวัด"
        className="grid grid-cols-3 border-b border-[#E2DFD7] bg-[#FAF9F6]"
      >
        {(
          [
            { id: 'overview' as const, label: 'ภาพรวม' },
            {
              id: 'districts' as const,
              label:
                provinceDistricts.length > 0
                  ? `ราย${unit} (${provinceDistricts.length})`
                  : `ราย${unit}`,
            },
            {
              id: 'simulate' as const,
              label: bd.isSimulated ? 'จำลองแผน *' : 'จำลองแผน',
            },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 min-h-[42px] px-2 py-2.5 text-[14px] transition-colors tabular-nums ${
                active
                  ? tab.id === 'simulate'
                    ? 'border-[#0F766E] font-bold text-[#0F766E] bg-white'
                    : 'border-[#1C1917] font-bold text-[#1C1917] bg-white'
                  : 'border-transparent text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* เนื้อหาแท็บ (เลื่อนไหลตามหน้าเว็บธรรมชาติ ไร้กล่องสกรอลล์ซ้อน) */}
      <div className="px-5 sm:px-6 py-5 space-y-5">
        {activeTab === 'overview' && (
          <>
            <p className="text-[14px] leading-relaxed text-[#44403C]">
              {selectedEvaluation.summaryTh}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#EDEAE3] py-3 text-[13px]">
              <span className="text-[#57534E]">แบบบันทึกตัวแปรระดับ{unit}</span>
              <button
                type="button"
                onClick={() => onOpenDistrictEditor(province.dopaCode)}
                className="font-semibold text-[#1C1917] underline underline-offset-4 hover:text-[#1B365D]"
              >
                กรอกคะแนนราย{unit}ของ{provinceTitle} →
              </button>
            </div>

            {/* Accordion 4 ปัจจัยเส้นบาง (ใช้ + / − แทน Chevron Lucide) */}
            <div className="divide-y divide-[#EDEAE3] border-y border-[#E2DFD7]">
              {/* ภัยคุกคาม 10 ประเภท */}
              <div>
                <button
                  type="button"
                  onClick={() => setOpenAccordion(openAccordion === 'H' ? 'C' : 'H')}
                  aria-expanded={openAccordion === 'H'}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-[#FAF9F6]"
                >
                  <span className="text-[14px] font-semibold text-[#1C1917]">
                    ภัยคุกคาม 10 ประเภท
                  </span>
                  <span className="font-mono-data flex items-center gap-2.5 text-sm font-semibold text-[#1C1917]">
                    <span>{bd.hazardCompositeScore.toFixed(2)}</span>
                    <span aria-hidden="true" className="w-4 text-center text-[#78716C]">
                      {openAccordion === 'H' ? '−' : '+'}
                    </span>
                  </span>
                </button>
                {openAccordion === 'H' && (
                  <div className="pb-3.5 pt-1 space-y-1.5">
                    {sortedHazards.map((h) => {
                      const entry = province.hazards[h.id];
                      const lvl = entry.score !== null ? scoreToRiskLevel(entry.score) : null;
                      const barColor =
                        lvl !== null ? RISK_LEVEL_STYLES[lvl].mapFill : NA_RISK_STYLE.mapFill;
                      const isSel =
                        activeLayer === h.id && (activeDimension === 'R' || activeDimension === 'H');
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => onChangeLayer(h.id)}
                          className={`flex w-full items-center gap-3 px-1.5 py-1.5 text-left transition-colors ${
                            isSel ? 'bg-[#F3F2EE] font-semibold' : 'hover:bg-[#FAF9F6]'
                          }`}
                        >
                          <span className="w-36 truncate text-[13px] text-[#1C1917]">
                            {h.shortNameTh}
                          </span>
                          <div className="flex-1 h-[5px] bg-[#EDEAE3]">
                            {entry.score !== null && (
                              <div
                                className="h-full"
                                style={{
                                  width: `${(entry.score / 5) * 100}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            )}
                          </div>
                          <span className="font-mono-data w-11 text-right text-xs font-semibold text-[#1C1917]">
                            {entry.score !== null ? entry.score.toFixed(2) : 'N/A'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ศักยภาพ 5 ตัวชี้วัด */}
              <div>
                <button
                  type="button"
                  onClick={() => setOpenAccordion(openAccordion === 'C' ? 'H' : 'C')}
                  aria-expanded={openAccordion === 'C'}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-[#FAF9F6]"
                >
                  <span className="text-[14px] font-semibold text-[#0F766E]">
                    ศักยภาพความพร้อม (5 ตัวชี้วัด)
                  </span>
                  <span className="font-mono-data flex items-center gap-2.5 text-sm font-semibold text-[#0F766E]">
                    <span>{bd.effectiveCapacityScore.toFixed(2)}</span>
                    <span aria-hidden="true" className="w-4 text-center text-[#78716C]">
                      {openAccordion === 'C' ? '−' : '+'}
                    </span>
                  </span>
                </button>
                {openAccordion === 'C' && (
                  <div className="pb-3.5 pt-1 space-y-1.5">
                    {CAPACITY_INDICATORS.map((ind) => {
                      const val = bd.effectiveCapacityIndicators[ind.id];
                      const st = CAPACITY_LEVEL_STYLES[scoreToRiskLevel(val)];
                      const activeSub = activeDimension === 'C' && activeSubIndicator === ind.id;
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => onChangeDimension('C', ind.id)}
                          className={`flex w-full items-center gap-3 px-1.5 py-1.5 text-left transition-colors ${
                            activeSub ? 'bg-[#F3F2EE] font-semibold' : 'hover:bg-[#FAF9F6]'
                          }`}
                        >
                          <span className="w-36 truncate text-[13px] text-[#1C1917]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-[5px] bg-[#EDEAE3]">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="font-mono-data w-11 text-right text-xs font-semibold text-[#0F766E]">
                            {val.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ความล่อแหลม 4 ตัวชี้วัด */}
              <div>
                <button
                  type="button"
                  onClick={() => setOpenAccordion(openAccordion === 'E' ? 'H' : 'E')}
                  aria-expanded={openAccordion === 'E'}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-[#FAF9F6]"
                >
                  <span className="text-[14px] font-semibold text-[#1C1917]">
                    ความล่อแหลม (4 ตัวชี้วัด)
                  </span>
                  <span className="font-mono-data flex items-center gap-2.5 text-sm font-semibold text-[#1C1917]">
                    <span>{bd.exposureScore.toFixed(2)}</span>
                    <span aria-hidden="true" className="w-4 text-center text-[#78716C]">
                      {openAccordion === 'E' ? '−' : '+'}
                    </span>
                  </span>
                </button>
                {openAccordion === 'E' && (
                  <div className="pb-3.5 pt-1 space-y-1.5">
                    {EXPOSURE_INDICATORS.map((ind) => {
                      const val = province.exposureIndicators[ind.id];
                      const st = RISK_LEVEL_STYLES[scoreToRiskLevel(val)];
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => onChangeDimension('E', ind.id)}
                          className="flex w-full items-center gap-3 px-1.5 py-1.5 text-left hover:bg-[#FAF9F6]"
                        >
                          <span className="w-36 truncate text-[13px] text-[#1C1917]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-[5px] bg-[#EDEAE3]">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="font-mono-data w-11 text-right text-xs font-semibold text-[#1C1917]">
                            {val.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ความเปราะบาง 4 ตัวชี้วัด */}
              <div>
                <button
                  type="button"
                  onClick={() => setOpenAccordion(openAccordion === 'V' ? 'H' : 'V')}
                  aria-expanded={openAccordion === 'V'}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-[#FAF9F6]"
                >
                  <span className="text-[14px] font-semibold text-[#1C1917]">
                    ความเปราะบาง (4 ตัวชี้วัด)
                  </span>
                  <span className="font-mono-data flex items-center gap-2.5 text-sm font-semibold text-[#1C1917]">
                    <span>{bd.vulnerabilityScore.toFixed(2)}</span>
                    <span aria-hidden="true" className="w-4 text-center text-[#78716C]">
                      {openAccordion === 'V' ? '−' : '+'}
                    </span>
                  </span>
                </button>
                {openAccordion === 'V' && (
                  <div className="pb-3.5 pt-1 space-y-1.5">
                    {VULNERABILITY_INDICATORS.map((ind) => {
                      const val = province.vulnerabilityIndicators[ind.id];
                      const st = RISK_LEVEL_STYLES[scoreToRiskLevel(val)];
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => onChangeDimension('V', ind.id)}
                          className="flex w-full items-center gap-3 px-1.5 py-1.5 text-left hover:bg-[#FAF9F6]"
                        >
                          <span className="w-36 truncate text-[13px] text-[#1C1917]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-[5px] bg-[#EDEAE3]">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="font-mono-data w-11 text-right text-xs font-semibold text-[#1C1917]">
                            {val.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* แนวโน้มรายงวดและจุดเฝ้าระวังรายอำเภอ */}
            {(provinceTrend.length >= 2 || province.districtDiagnostics) && (
              <details className="group border-b border-[#EDEAE3] pb-4">
                <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center justify-between text-[14px] font-semibold text-[#1C1917]">
                  <span>แนวโน้มรายงวดและจุดเฝ้าระวังราย{unit}</span>
                  <span aria-hidden="true" className="font-mono-data w-4 text-center text-sm text-[#78716C]">
                    <span className="group-open:hidden">+</span>
                    <span className="hidden group-open:inline">−</span>
                  </span>
                </summary>
                <div className="mt-3 space-y-3">
                  {province.districtDiagnostics && (
                    <div className="grid grid-cols-2 divide-x divide-[#EDEAE3] border-y border-[#E2DFD7] py-2.5 text-[13px]">
                      <div className="pr-3">
                        <p className="text-[#57534E]">ช่วงความเสี่ยงราย{unit}</p>
                        <p className="font-mono-data font-semibold text-[#1C1917]">
                          {province.districtDiagnostics.riskMin.toFixed(2)}–
                          {province.districtDiagnostics.riskMax.toFixed(2)}
                        </p>
                        <p className="text-[#57534E] truncate mt-0.5">
                          สูงสุด: {province.districtDiagnostics.highestRiskDistrict.fullNameTh}
                        </p>
                      </div>
                      <div className="pl-3">
                        <p className="text-[#57534E]">ช่วงศักยภาพราย{unit}</p>
                        <p className="font-mono-data font-semibold text-[#0F766E]">
                          {province.districtDiagnostics.capacityMin.toFixed(2)}–
                          {province.districtDiagnostics.capacityMax.toFixed(2)}
                        </p>
                        <p className="text-[#57534E] truncate mt-0.5">
                          ควรเสริม: {province.districtDiagnostics.priorityCapacityDistrict.fullNameTh}
                        </p>
                      </div>
                    </div>
                  )}
                  <ProvinceTrendChart
                    trend={provinceTrend}
                    activePeriodId={activePeriodId}
                    onSelectPeriod={onSelectPeriod}
                  />
                </div>
              </details>
            )}

            {/* แนวทางปฏิบัติ 3 ระยะ และค่าเทียบเคียง */}
            <details className="group pb-1">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center justify-between text-[14px] font-semibold text-[#1C1917]">
                <span>แนวทางปฏิบัติ 3 ระยะ และค่าเทียบเคียง</span>
                <span aria-hidden="true" className="font-mono-data w-4 text-center text-sm text-[#78716C]">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">−</span>
                </span>
              </summary>
              <div className="mt-3 space-y-4 text-[13px]">
                <div className="flex items-center gap-2">
                  <label htmlFor="guidance-hazard-select" className="text-[#57534E] shrink-0">
                    เลือกภัย:
                  </label>
                  <select
                    id="guidance-hazard-select"
                    value={currentGuidanceHazardId}
                    onChange={(e) => setGuidanceHazardOverride(e.target.value as HazardId)}
                    className="flex-1 h-9 rounded-[2px] border border-[#D6D2C8] bg-white px-2.5 text-[13px] font-medium text-[#1C1917]"
                  >
                    {HAZARD_CATALOG.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.nameTh}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-3">
                  {(
                    [
                      { title: 'ก่อนเกิดภัย', items: currentGuidanceDef.guidance.before, accent: '#1C1917' },
                      { title: 'ขณะเกิดภัย', items: currentGuidanceDef.guidance.during, accent: '#D97706' },
                      { title: 'หลังเกิดภัย', items: currentGuidanceDef.guidance.after, accent: '#0F766E' },
                    ] as const
                  ).map((phase) => (
                    <div
                      key={phase.title}
                      style={{ borderLeftColor: phase.accent }}
                      className="border-l-2 pl-3.5 space-y-1"
                    >
                      <p className="font-semibold text-[#1C1917]">{phase.title}</p>
                      <ul className="list-disc pl-4 space-y-1 text-[#44403C] leading-relaxed">
                        {phase.items.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {benchmarks && (
                  <div className="grid grid-cols-3 divide-x divide-[#EDEAE3] border-y border-[#E2DFD7] py-2.5 text-center">
                    <div>
                      <p className="text-[#57534E]">จังหวัดนี้</p>
                      <p className="font-mono-data text-sm font-semibold text-[#1C1917]">
                        {selectedEvaluation.score?.toFixed(2) ?? 'N/A'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#57534E]">เฉลี่ยภาค</p>
                      <p className="font-mono-data text-sm font-semibold text-[#1C1917]">
                        {benchmarks.regionAvg.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#57534E]">เฉลี่ยประเทศ</p>
                      <p className="font-mono-data text-sm font-semibold text-[#1C1917]">
                        {benchmarks.countryAvg.toFixed(2)}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenChangelog}
                    className="font-semibold text-[#1C1917] underline underline-offset-4"
                  >
                    ประวัติการปรับปรุง
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReportModal(provinceTitle)}
                    className="text-[#57534E] hover:text-[#1C1917] underline underline-offset-4"
                  >
                    แจ้งข้อมูลคลาดเคลื่อน
                  </button>
                </div>
              </div>
            </details>
          </>
        )}

        {activeTab === 'districts' && (
          <ProvinceDistrictsTab
            provinceNameTh={provinceTitle}
            periodLabelTh={activePeriodLabelTh}
            districts={provinceDistricts}
            loading={districtsLoading}
            authUser={authUser}
            onOpenDistrictEditor={(districtCode) =>
              onOpenDistrictEditor(province.dopaCode, districtCode)
            }
          />
        )}

        {activeTab === 'simulate' && (
          <div className="space-y-4">
            <div className="border-y border-[#E2DFD7] border-l-[3px] border-l-[#0F766E] pl-4 py-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-[#0F766E]">
                  จำลองเพิ่มศักยภาพเฉพาะ{provinceTitle}
                </span>
                {bd.isSimulated && (
                  <button
                    type="button"
                    onClick={() => onUpdateCapacityOverride(province.dopaCode, null)}
                    className="text-[13px] font-semibold text-[#1C1917] underline underline-offset-4"
                  >
                    คืนค่าเริ่มต้น
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 divide-x divide-[#EDEAE3] pt-1 text-center">
                <div>
                  <p className="text-[13px] text-[#57534E]">เดิม</p>
                  <p className="font-mono-data text-[20px] font-semibold text-[#57534E]">
                    {bd.baseDdpmScore !== null ? bd.baseDdpmScore.toFixed(2) : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[#0F766E]">หลังปรับแผน</p>
                  <p className="font-mono-data text-[20px] font-semibold text-[#1C1917]">
                    {bd.ddpmScore !== null ? bd.ddpmScore.toFixed(2) : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-[13px] text-[#57534E]">ส่วนต่าง</p>
                  <p
                    className={`font-mono-data text-[20px] font-semibold ${
                      bd.simulationDeltaR < 0
                        ? 'text-[#0F766E]'
                        : bd.simulationDeltaR > 0
                          ? 'text-[#DC2626]'
                          : 'text-[#57534E]'
                    }`}
                  >
                    {bd.simulationDeltaR > 0 ? '+' : ''}
                    {bd.simulationDeltaR.toFixed(2)}
                  </p>
                </div>
              </div>

              {bd.guardrailApplied && (
                <p className="border-l-2 border-[#D97706] pl-3 text-[13px] text-[#44403C]">
                  ภัยคุกคามอยู่ในเกณฑ์สูงมาก ระบบคงคะแนนเฝ้าระวังขั้นต่ำไว้ที่{' '}
                  <strong className="font-mono-data">{bd.guardrailFloor.toFixed(2)}</strong>
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={applyPresetCellAndTraining}
                className="rounded-[2px] border border-[#D6D2C8] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#1C1917] hover:bg-[#FAF9F6]"
              >
                เพิ่ม Cell Broadcast และอบรม (+1.0)
              </button>
              <button
                type="button"
                onClick={applyPresetModelProvince}
                className="rounded-[2px] border border-[#D6D2C8] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#1C1917] hover:bg-[#FAF9F6]"
              >
                เกณฑ์จังหวัดต้นแบบ
              </button>
            </div>

            <div className="divide-y divide-[#EDEAE3] border-y border-[#E2DFD7]">
              {CAPACITY_INDICATORS.map((ind) => {
                const baseVal = province.capacityIndicators[ind.id];
                const currentVal = bd.effectiveCapacityIndicators[ind.id];
                const diff = +(currentVal - baseVal).toFixed(2);
                return (
                  <div key={ind.id} className="py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <label htmlFor={`sim-slider-${ind.id}`} className="font-semibold text-[#1C1917]">
                        {ind.shortNameTh}
                      </label>
                      <span className="font-mono-data text-xs font-semibold text-[#0F766E]">
                        {currentVal.toFixed(2)}
                        {diff !== 0 && (
                          <span className={`ml-1.5 ${diff > 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'}`}>
                            ({diff > 0 ? '+' : ''}
                            {diff.toFixed(2)})
                          </span>
                        )}
                      </span>
                    </div>
                    <input
                      id={`sim-slider-${ind.id}`}
                      type="range"
                      min={1.0}
                      max={5.0}
                      step={0.05}
                      value={currentVal}
                      onChange={(e) => handleSliderChange(ind.id, parseFloat(e.target.value))}
                      className="atlas-range atlas-range-cap w-full"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
