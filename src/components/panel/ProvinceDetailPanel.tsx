import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Phone } from 'lucide-react';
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

  // ==================== มุมมองเริ่มต้น: ภาพรวมระดับประเทศแบบบรรณาธิการ ====================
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
        className="atlas-plate flex flex-col divide-y divide-[#E5E9EE]"
      >
        <div className="p-5">
          <p className="text-xs font-semibold text-[#526071] tabular-nums">
            ภาพรวม 77 จังหวัด · {activePeriodLabelTh}
          </p>
          <h2 className="mt-1 text-lg font-bold tracking-[-0.015em] text-[#0C2340] leading-snug">
            {subTitle}
          </h2>
          <p className="mt-1.5 text-[13px] text-[#526071] leading-relaxed">
            เลือกจังหวัดบนแผนที่เพื่อดูรายละเอียด 4 ปัจจัย ข้อมูลรายอำเภอ และจำลองแผนเพิ่มศักยภาพ
          </p>
        </div>

        {/* ค่าเฉลี่ย 4 ปัจจัยแบบตารางเส้นบาง (ไร้กล่องพาสเทล) */}
        <div>
          <p className="px-5 pt-3.5 pb-2 text-xs font-semibold text-[#526071]">
            ค่าเฉลี่ยระดับประเทศทั้ง 4 ปัจจัย (คลิกเพื่อสลับแผนที่)
          </p>
          <div className="grid grid-cols-4 divide-x divide-[#E5E9EE] border-t border-[#E5E9EE] text-center">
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
                  className={`border-t-[3px] py-3 px-1.5 transition-colors ${
                    active ? 'bg-[#F1F5F9]' : 'bg-white hover:bg-[#F8F7F4]'
                  }`}
                >
                  <p className="text-xs text-[#526071]">{box.label}</p>
                  <p
                    className={`mt-1 text-lg font-bold tabular-nums leading-none ${
                      box.isCap ? 'text-[#115E59]' : 'text-[#0C2340]'
                    }`}
                  >
                    {box.val.toFixed(2)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* การกระจายตัว 5 ระดับแบบแถวตัวเลขคมชัด */}
        <div className="p-5 space-y-2.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-semibold text-[#111827]">
              {isCapacityMode ? 'จำนวนจังหวัดตามระดับศักยภาพ' : 'จำนวนจังหวัดตามระดับความเสี่ยง'}
            </span>
            <span className="text-[#526071] tabular-nums">
              เฉลี่ย <strong className="text-[#0C2340]">{nationalSummary.avgScore.toFixed(2)}</strong> / 5.00
            </span>
          </div>

          <ul className="divide-y divide-[#E5E9EE] border-y border-[#E5E9EE]">
            {RISK_LEVEL_LIST.slice()
              .reverse()
              .map((lvl) => {
                const st = palette[lvl];
                const cnt = nationalSummary.counts[lvl];
                const pct = (cnt / Math.max(1, evaluations.length)) * 100;
                return (
                  <li
                    key={lvl}
                    className="flex items-center justify-between gap-3 py-2 text-xs tabular-nums"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="h-3 w-3 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: st.mapFill }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[#111827]">
                        ระดับ {lvl} {st.shortLabelTh}
                      </span>
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="w-20 h-1.5 bg-[#E5E9EE] overflow-hidden">
                        <div
                          className="h-full"
                          style={{ width: `${pct}%`, backgroundColor: st.mapFill }}
                        />
                      </div>
                      <span className="w-12 text-right font-bold text-[#0C2340]">
                        {cnt} จว.
                      </span>
                    </div>
                  </li>
                );
              })}
          </ul>
        </div>

        {/* ปุ่มเปิดแบบบันทึกคะแนน 928 อำเภอ (เรียบสงบแบบราชการ ไม่มีกล่องโปรโมตสีเข้ม) */}
        <div className="p-5 space-y-2.5 bg-[#FAF9F7]">
          <p className="text-xs font-semibold text-[#111827]">แบบบันทึกคะแนนรายอำเภอ (928 แห่ง)</p>
          <p className="text-xs text-[#526071] leading-relaxed">
            ปรับคะแนนตัวแปรครบ 23 รายการในระดับอำเภอและเขต เพื่อคำนวณผลรวมระดับจังหวัดตามเกณฑ์ 7 รูปแบบ
          </p>
          <button
            type="button"
            onClick={() => onOpenDistrictEditor('50')}
            className="w-full rounded-[3px] border border-[#0C2340] bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2340] hover:bg-[#0C2340] hover:text-white transition-colors"
          >
            เปิดแบบบันทึกคะแนน 928 อำเภอ/เขต
          </button>
        </div>

        {/* สายด่วน 24 ชม. แบบเส้นบางเรียบ */}
        <div className="grid grid-cols-2 divide-x divide-[#E5E9EE]">
          {CORE_HOTLINES.map((h) => (
            <a
              key={h.number}
              href={`tel:${h.number}`}
              className="flex items-center gap-2.5 px-4 py-3 hover:bg-[#F8F7F4] transition-colors"
            >
              <Phone className="h-4 w-4 text-[#526071] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0C2340] tabular-nums leading-none">
                  {h.number}
                </p>
                <p className="truncate text-xs text-[#526071] mt-0.5">{h.agency}</p>
              </div>
            </a>
          ))}
        </div>
      </aside>
    );
  }

  // ==================== มุมมองเจาะลึกรายจังหวัด (3 แท็บเรียบคม) ====================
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
      className="atlas-plate flex flex-col overflow-hidden"
    >
      {/* แถบนำทางย้อนกลับ + ปุ่มเทียบ/แชร์ */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E9EE] bg-[#FAF9F7] px-4 py-2 text-xs">
        <button
          type="button"
          onClick={() => {
            setGuidanceHazardOverride(null);
            setActiveTab('overview');
            onSelectProvince(null);
          }}
          className="font-semibold text-[#0C2340] hover:underline"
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
                ? 'text-[#0C2340] underline'
                : compareFull
                  ? 'text-[#94A3B8] cursor-not-allowed'
                  : 'text-[#526071] hover:text-[#0C2340]'
            }`}
          >
            {isCompared ? `เทียบแล้ว (${compareCodes.length}/3)` : 'เปรียบเทียบ'}
          </button>
          <span className="text-[#CBD3DC]" aria-hidden="true">
            |
          </span>
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="font-semibold text-[#526071] hover:text-[#0C2340]"
          >
            {copiedLink ? 'คัดลอกลิงก์แล้ว' : 'แชร์ลิงก์'}
          </button>
        </div>
      </div>

      {/* ส่วนหัวจังหวัด: ชื่อ + ตัวเลขความเสี่ยงสุทธิขนาดสิ่งพิมพ์ */}
      <div className="px-4 py-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-[-0.015em] text-[#0C2340] leading-tight truncate">
            {provinceTitle}
          </h2>
          <p className="mt-1 text-xs text-[#526071] tabular-nums">
            {REGION6_LABELS[province.region6]} · อันดับที่ {selectedEvaluation.rank} จาก 77 จังหวัด
          </p>
        </div>

        <div className="flex flex-col items-end shrink-0 tabular-nums">
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-[#0C2340] leading-none">
              {heroScore !== null ? heroScore.toFixed(2) : 'N/A'}
            </span>
            <span className="text-xs text-[#64748B]">/ 5</span>
          </div>
          <div className="mt-1.5">
            <RiskBadge level={heroLevel} variant="solid" size="sm" compact />
          </div>
        </div>
      </div>

      {/* แถบ 4 ปัจจัย H/E/V/C แบบเส้นคม (สีเฉพาะแถบด้านบน 3px เท่านั้น) */}
      <div className="grid grid-cols-4 divide-x divide-[#E5E9EE] border-y border-[#D4DAE1] text-center">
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
              className={`border-t-[3px] py-2.5 px-1 transition-colors ${
                isAct ? 'bg-[#F1F5F9]' : 'bg-white hover:bg-[#F8F7F4]'
              }`}
            >
              <p className="text-xs text-[#526071] leading-none">{item.label}</p>
              <p
                className={`mt-1 text-base font-bold tabular-nums leading-none ${
                  item.isCap ? 'text-[#115E59]' : 'text-[#0C2340]'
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
        className="grid grid-cols-3 border-b border-[#D4DAE1] bg-[#FAF9F7]"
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
              className={`border-b-2 px-2 py-2.5 text-xs sm:text-[13px] font-semibold transition-colors tabular-nums ${
                active
                  ? tab.id === 'simulate'
                    ? 'border-[#0D9488] text-[#115E59] bg-white'
                    : 'border-[#0C2340] text-[#0C2340] bg-white'
                  : 'border-transparent text-[#526071] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* เนื้อหาแท็บ */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[530px]">
        {activeTab === 'overview' && (
          <>
            <p className="text-[13px] leading-relaxed text-[#334155]">
              {selectedEvaluation.summaryTh}
            </p>

            <div className="flex items-center justify-between border-y border-[#E5E9EE] py-2.5 text-xs">
              <span className="text-[#526071]">แบบบันทึกตัวแปรระดับ{unit}</span>
              <button
                type="button"
                onClick={() => onOpenDistrictEditor(province.dopaCode)}
                className="font-semibold text-[#0C2340] underline hover:text-[#1D4ED8]"
              >
                กรอกคะแนนราย{unit}ของ{provinceTitle} →
              </button>
            </div>

            {/* Accordion 4 ปัจจัยเส้นบางเรียบ (ไร้กล่องซ้อน) */}
            <div className="divide-y divide-[#E5E9EE] border-y border-[#D4DAE1]">
              {/* ภัยคุกคาม 10 ประเภท */}
              <div>
                <button
                  type="button"
                  onClick={() => setOpenAccordion(openAccordion === 'H' ? 'C' : 'H')}
                  aria-expanded={openAccordion === 'H'}
                  className="flex w-full items-center justify-between py-2.5 text-left hover:bg-[#F8F7F4]"
                >
                  <span className="text-[13px] font-semibold text-[#0C2340]">
                    ภัยคุกคาม 10 ประเภท
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#0C2340] tabular-nums">
                    {bd.hazardCompositeScore.toFixed(2)}
                    {openAccordion === 'H' ? (
                      <ChevronUp className="h-4 w-4 text-[#64748B]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#64748B]" />
                    )}
                  </span>
                </button>
                {openAccordion === 'H' && (
                  <div className="pb-3 pt-1 space-y-1.5">
                    {sortedHazards.map((h) => {
                      const entry = province.hazards[h.id];
                      const lvl = entry.score !== null ? scoreToRiskLevel(entry.score) : null;
                      const barColor =
                        lvl !== null ? RISK_LEVEL_STYLES[lvl].mapFill : NA_RISK_STYLE.mapFill;
                      const isSel = activeLayer === h.id && (activeDimension === 'R' || activeDimension === 'H');
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => onChangeLayer(h.id)}
                          className={`flex w-full items-center gap-2.5 px-1.5 py-1 text-left transition-colors ${
                            isSel ? 'bg-[#F1F5F9] font-semibold' : 'hover:bg-[#F8F7F4]'
                          }`}
                        >
                          <span className="w-32 truncate text-xs text-[#111827]">{h.shortNameTh}</span>
                          <div className="flex-1 h-1.5 bg-[#E5E9EE] overflow-hidden">
                            {entry.score !== null && (
                              <div
                                className="h-full"
                                style={{ width: `${(entry.score / 5) * 100}%`, backgroundColor: barColor }}
                              />
                            )}
                          </div>
                          <span className="w-10 text-right text-xs font-bold text-[#0C2340] tabular-nums">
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
                  className="flex w-full items-center justify-between py-2.5 text-left hover:bg-[#F8F7F4]"
                >
                  <span className="text-[13px] font-semibold text-[#115E59]">
                    ศักยภาพความพร้อม (5 ตัวชี้วัด)
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#115E59] tabular-nums">
                    {bd.effectiveCapacityScore.toFixed(2)}
                    {openAccordion === 'C' ? (
                      <ChevronUp className="h-4 w-4 text-[#64748B]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#64748B]" />
                    )}
                  </span>
                </button>
                {openAccordion === 'C' && (
                  <div className="pb-3 pt-1 space-y-1.5">
                    {CAPACITY_INDICATORS.map((ind) => {
                      const val = bd.effectiveCapacityIndicators[ind.id];
                      const st = CAPACITY_LEVEL_STYLES[scoreToRiskLevel(val)];
                      const activeSub = activeDimension === 'C' && activeSubIndicator === ind.id;
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => onChangeDimension('C', ind.id)}
                          className={`flex w-full items-center gap-2.5 px-1.5 py-1 text-left transition-colors ${
                            activeSub ? 'bg-[#F1F5F9] font-semibold' : 'hover:bg-[#F8F7F4]'
                          }`}
                        >
                          <span className="w-36 truncate text-xs text-[#111827]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-1.5 bg-[#E5E9EE] overflow-hidden">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs font-bold text-[#115E59] tabular-nums">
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
                  className="flex w-full items-center justify-between py-2.5 text-left hover:bg-[#F8F7F4]"
                >
                  <span className="text-[13px] font-semibold text-[#0C2340]">
                    ความล่อแหลม (4 ตัวชี้วัด)
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#0C2340] tabular-nums">
                    {bd.exposureScore.toFixed(2)}
                    {openAccordion === 'E' ? (
                      <ChevronUp className="h-4 w-4 text-[#64748B]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#64748B]" />
                    )}
                  </span>
                </button>
                {openAccordion === 'E' && (
                  <div className="pb-3 pt-1 space-y-1.5">
                    {EXPOSURE_INDICATORS.map((ind) => {
                      const val = province.exposureIndicators[ind.id];
                      const st = RISK_LEVEL_STYLES[scoreToRiskLevel(val)];
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => onChangeDimension('E', ind.id)}
                          className="flex w-full items-center gap-2.5 px-1.5 py-1 text-left hover:bg-[#F8F7F4]"
                        >
                          <span className="w-36 truncate text-xs text-[#111827]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-1.5 bg-[#E5E9EE] overflow-hidden">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs font-bold text-[#0C2340] tabular-nums">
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
                  className="flex w-full items-center justify-between py-2.5 text-left hover:bg-[#F8F7F4]"
                >
                  <span className="text-[13px] font-semibold text-[#0C2340]">
                    ความเปราะบาง (4 ตัวชี้วัด)
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#0C2340] tabular-nums">
                    {bd.vulnerabilityScore.toFixed(2)}
                    {openAccordion === 'V' ? (
                      <ChevronUp className="h-4 w-4 text-[#64748B]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#64748B]" />
                    )}
                  </span>
                </button>
                {openAccordion === 'V' && (
                  <div className="pb-3 pt-1 space-y-1.5">
                    {VULNERABILITY_INDICATORS.map((ind) => {
                      const val = province.vulnerabilityIndicators[ind.id];
                      const st = RISK_LEVEL_STYLES[scoreToRiskLevel(val)];
                      return (
                        <button
                          key={ind.id}
                          type="button"
                          onClick={() => onChangeDimension('V', ind.id)}
                          className="flex w-full items-center gap-2.5 px-1.5 py-1 text-left hover:bg-[#F8F7F4]"
                        >
                          <span className="w-36 truncate text-xs text-[#111827]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-1.5 bg-[#E5E9EE] overflow-hidden">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs font-bold text-[#0C2340] tabular-nums">
                            {val.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* ส่วนกางดูเพิ่มเติม: แนวโน้มรายงวด + จุดเฝ้าระวังรายอำเภอ */}
            {(provinceTrend.length >= 2 || province.districtDiagnostics) && (
              <details className="border-b border-[#E5E9EE] pb-3">
                <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-semibold text-[#0C2340]">
                  <span>แนวโน้มรายงวดและจุดเฝ้าระวังราย{unit}</span>
                  <ChevronDown className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                </summary>
                <div className="mt-3 space-y-3">
                  {province.districtDiagnostics && (
                    <div className="grid grid-cols-2 divide-x divide-[#E5E9EE] border border-[#E5E9EE] text-xs tabular-nums">
                      <div className="p-2.5">
                        <p className="text-[#526071]">ช่วงความเสี่ยงราย{unit}</p>
                        <p className="font-bold text-[#0C2340]">
                          {province.districtDiagnostics.riskMin.toFixed(2)} -{' '}
                          {province.districtDiagnostics.riskMax.toFixed(2)}
                        </p>
                        <p className="text-[#526071] truncate mt-0.5">
                          สูงสุด: {province.districtDiagnostics.highestRiskDistrict.fullNameTh}
                        </p>
                      </div>
                      <div className="p-2.5">
                        <p className="text-[#526071]">ช่วงศักยภาพราย{unit}</p>
                        <p className="font-bold text-[#115E59]">
                          {province.districtDiagnostics.capacityMin.toFixed(2)} -{' '}
                          {province.districtDiagnostics.capacityMax.toFixed(2)}
                        </p>
                        <p className="text-[#526071] truncate mt-0.5">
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

            {/* ส่วนกางดูเพิ่มเติม: แนวทางปฏิบัติ 3 ระยะ และค่าเทียบเคียง */}
            <details className="pb-1">
              <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-semibold text-[#0C2340]">
                <span>แนวทางปฏิบัติ 3 ระยะ และค่าเทียบเคียง</span>
                <ChevronDown className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
              </summary>
              <div className="mt-3 space-y-3 text-xs">
                <div className="flex items-center gap-2">
                  <label htmlFor="guidance-hazard-select" className="text-[#526071] shrink-0">
                    เลือกภัย:
                  </label>
                  <select
                    id="guidance-hazard-select"
                    value={currentGuidanceHazardId}
                    onChange={(e) => setGuidanceHazardOverride(e.target.value as HazardId)}
                    className="flex-1 h-8 rounded-[3px] border border-[#CBD3DC] bg-white px-2 text-xs font-medium text-[#111827]"
                  >
                    {HAZARD_CATALOG.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.nameTh}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2.5">
                  {(
                    [
                      { title: 'ก่อนเกิดภัย', items: currentGuidanceDef.guidance.before, accent: '#0C2340' },
                      { title: 'ขณะเกิดภัย', items: currentGuidanceDef.guidance.during, accent: '#D97706' },
                      { title: 'หลังเกิดภัย', items: currentGuidanceDef.guidance.after, accent: '#0D9488' },
                    ] as const
                  ).map((phase) => (
                    <div
                      key={phase.title}
                      style={{ borderLeftColor: phase.accent }}
                      className="border-l-2 pl-3 space-y-1"
                    >
                      <p className="font-semibold text-[#0C2340]">{phase.title}</p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#334155] leading-relaxed">
                        {phase.items.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {benchmarks && (
                  <div className="grid grid-cols-3 divide-x divide-[#E5E9EE] border border-[#E5E9EE] text-center tabular-nums">
                    <div className="p-2">
                      <p className="text-[#526071]">จังหวัดนี้</p>
                      <p className="font-bold text-[#0C2340]">
                        {selectedEvaluation.score?.toFixed(2) ?? 'N/A'}
                      </p>
                    </div>
                    <div className="p-2">
                      <p className="text-[#526071]">เฉลี่ยภาค</p>
                      <p className="font-bold text-[#111827]">{benchmarks.regionAvg.toFixed(2)}</p>
                    </div>
                    <div className="p-2">
                      <p className="text-[#526071]">เฉลี่ยประเทศ</p>
                      <p className="font-bold text-[#111827]">{benchmarks.countryAvg.toFixed(2)}</p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E5E9EE]">
                  <button
                    type="button"
                    onClick={onOpenChangelog}
                    className="font-medium text-[#0C2340] underline"
                  >
                    ประวัติการปรับปรุง
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReportModal(provinceTitle)}
                    className="font-medium text-[#526071] hover:text-[#111827] underline"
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
            <div className="border border-[#D4DAE1] border-l-[3px] border-l-[#0D9488] bg-white p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#115E59]">
                  จำลองเพิ่มศักยภาพเฉพาะ{provinceTitle}
                </span>
                {bd.isSimulated && (
                  <button
                    type="button"
                    onClick={() => onUpdateCapacityOverride(province.dopaCode, null)}
                    className="text-xs font-semibold text-[#0C2340] underline"
                  >
                    คืนค่าเริ่มต้น
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 divide-x divide-[#E5E9EE] border-t border-[#E5E9EE] pt-2.5 text-center tabular-nums">
                <div>
                  <p className="text-xs text-[#526071]">เดิม</p>
                  <p className="text-lg font-bold text-[#334155]">
                    {bd.baseDdpmScore !== null ? bd.baseDdpmScore.toFixed(2) : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#115E59]">หลังปรับแผน</p>
                  <p className="text-lg font-bold text-[#0C2340]">
                    {bd.ddpmScore !== null ? bd.ddpmScore.toFixed(2) : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#526071]">ส่วนต่าง</p>
                  <p
                    className={`text-lg font-bold ${
                      bd.simulationDeltaR < 0
                        ? 'text-[#0F766E]'
                        : bd.simulationDeltaR > 0
                          ? 'text-[#DC2626]'
                          : 'text-[#526071]'
                    }`}
                  >
                    {bd.simulationDeltaR > 0 ? '+' : ''}
                    {bd.simulationDeltaR.toFixed(2)}
                  </p>
                </div>
              </div>

              {bd.guardrailApplied && (
                <p className="border-l-2 border-[#D97706] pl-2.5 text-xs text-[#334155]">
                  ภัยคุกคามอยู่ในเกณฑ์สูงมาก ระบบคงคะแนนเฝ้าระวังขั้นต่ำไว้ที่{' '}
                  <strong className="tabular-nums">{bd.guardrailFloor.toFixed(2)}</strong>
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={applyPresetCellAndTraining}
                className="rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0C2340] hover:bg-[#F1F5F9]"
              >
                เพิ่ม Cell Broadcast และอบรม (+1.0)
              </button>
              <button
                type="button"
                onClick={applyPresetModelProvince}
                className="rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0C2340] hover:bg-[#F1F5F9]"
              >
                เกณฑ์จังหวัดต้นแบบ
              </button>
            </div>

            <div className="divide-y divide-[#E5E9EE] border-y border-[#E5E9EE]">
              {CAPACITY_INDICATORS.map((ind) => {
                const baseVal = province.capacityIndicators[ind.id];
                const currentVal = bd.effectiveCapacityIndicators[ind.id];
                const diff = +(currentVal - baseVal).toFixed(2);
                return (
                  <div key={ind.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <label htmlFor={`sim-slider-${ind.id}`} className="font-semibold text-[#111827]">
                        {ind.shortNameTh}
                      </label>
                      <span className="font-bold text-[#115E59] tabular-nums">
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
