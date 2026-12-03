import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { HAZARD_BY_ID } from '../../data/hazardCatalog.ts';
import { CAPACITY_INDICATORS } from '../../data/indicatorCatalog.ts';
import { CAPACITY_LEVEL_STYLES, RISK_LEVEL_STYLES } from '../../data/riskPalette.ts';
import { DISTRICT_GEO_CLASS_LABELS_TH } from '../../data/variableRubricCatalog.ts';
import { scoreToRiskLevel } from '../../domain/riskCalculator.ts';
import type { AuthUser, DistrictEvaluation } from '../../types/index.ts';
import { RiskBadge } from '../common/RiskBadge.tsx';

interface ProvinceDistrictsTabProps {
  provinceNameTh: string;
  periodLabelTh: string;
  districts: readonly DistrictEvaluation[];
  loading: boolean;
  authUser: AuthUser | null;
  onOpenDistrictEditor: (districtCode: string) => void;
}

export function ProvinceDistrictsTab({
  provinceNameTh,
  periodLabelTh,
  districts,
  loading,
  authUser,
  onOpenDistrictEditor,
}: ProvinceDistrictsTabProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'risk' | 'capacity' | 'name'>('risk');
  const [expandedCode, setExpandedCode] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? districts.filter(
          (d) =>
            d.district.fullNameTh.toLowerCase().includes(q) ||
            d.district.nameEn.toLowerCase().includes(q) ||
            d.district.code.includes(q),
        )
      : [...districts];

    list.sort((a, b) => {
      if (sortBy === 'risk') {
        if (b.ddpmScore !== a.ddpmScore) return b.ddpmScore - a.ddpmScore;
        return a.district.code.localeCompare(b.district.code);
      }
      if (sortBy === 'capacity') {
        if (b.capacityScore !== a.capacityScore) return b.capacityScore - a.capacityScore;
        return a.district.code.localeCompare(b.district.code);
      }
      return a.district.nameTh.localeCompare(b.district.nameTh, 'th');
    });
    return list;
  }, [districts, search, sortBy]);

  if (loading) {
    return (
      <div className="py-8 text-center text-[13px] text-[#57534E]">
        กำลังโหลดข้อมูลรายอำเภอของ{provinceNameTh}...
      </div>
    );
  }

  if (districts.length === 0) {
    return (
      <div className="border-y border-[#E2DFD7] py-5 text-center text-[13px] text-[#57534E]">
        ไม่พบรายการอำเภอในงวด {periodLabelTh}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search
            strokeWidth={1.5}
            className="pointer-events-none absolute left-1 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="ค้นหาชื่ออำเภอหรือรหัส 4 หลัก"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาอำเภอ/เขต หรือรหัส 4 หลัก"
            className="h-9 w-full border-b border-[#C7C3B9] bg-transparent pl-7 pr-2 text-[14px] text-[#1C1917] placeholder:text-[#78716C] focus:border-[#1C1917] focus:outline-none"
          />
        </div>

        <select
          aria-label="เรียงลำดับรายอำเภอ"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'risk' | 'capacity' | 'name')}
          className="h-9 rounded-[2px] border border-[#D6D2C8] bg-white px-2.5 text-[13px] text-[#1C1917]"
        >
          <option value="risk">เสี่ยงสูงสุด</option>
          <option value="capacity">ศักยภาพสูง</option>
          <option value="name">เรียง ก-ฮ</option>
        </select>
      </div>

      <div className="divide-y divide-[#EDEAE3] border-y border-[#E2DFD7]">
        {filtered.map((item) => {
          const isExpanded = expandedCode === item.district.code;
          const isOfficerAssigned =
            authUser?.role === 'district_officer' &&
            authUser.districtCode === item.district.code &&
            authUser.provinceCode === item.district.provinceCode;
          const riskStyle = RISK_LEVEL_STYLES[item.ddpmLevel];
          const delta = item.deltaFromPrevious;

          return (
            <div
              key={item.district.code}
              className={isOfficerAssigned ? 'border-l-[3px] border-l-[#0F766E]' : ''}
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => setExpandedCode(isExpanded ? null : item.district.code)}
                className="flex w-full items-center justify-between gap-2 px-2 py-3 text-left hover:bg-[#FAF9F6] transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-3.5 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                      style={{ backgroundColor: riskStyle.mapFill }}
                      aria-hidden="true"
                    />
                    <span className="text-[14px] font-semibold text-[#1C1917] truncate">
                      {item.district.fullNameTh}
                    </span>
                    {isOfficerAssigned && (
                      <span className="text-[13px] font-semibold text-[#0F766E]">
                        (พื้นที่รับผิดชอบ)
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 pl-3 text-[13px] text-[#57534E]">
                    {DISTRICT_GEO_CLASS_LABELS_TH[item.district.geoClass]} / ภัยเด่น{' '}
                    {HAZARD_BY_ID[item.dominantHazardId].shortNameTh}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <span className="font-mono-data text-[15px] font-semibold text-[#1C1917]">
                      {item.ddpmScore.toFixed(2)}
                    </span>
                    {delta !== null && Math.abs(delta) >= 0.01 && (
                      <p
                        className={`font-mono-data text-xs font-medium ${
                          delta < 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                        }`}
                      >
                        {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                      </p>
                    )}
                  </div>
                  <span
                    aria-hidden="true"
                    className="font-mono-data w-4 text-center text-sm text-[#78716C]"
                  >
                    {isExpanded ? '−' : '+'}
                  </span>
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-[#EDEAE3] bg-[#FAF9F6] px-3 py-3.5 space-y-3 text-[13px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <RiskBadge level={item.ddpmLevel} size="sm" compact />
                    <span className="text-[13px] text-[#57534E]">
                      รหัส <span className="font-mono-data text-xs">{item.district.code}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-4 divide-x divide-[#E2DFD7] border-y border-[#E2DFD7] py-2 text-center">
                    <div>
                      <p className="text-[13px] text-[#57534E]">ภัย</p>
                      <p className="font-mono-data text-sm font-semibold text-[#1C1917]">
                        {item.hazardCompositeScore.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[13px] text-[#57534E]">ล่อแหลม</p>
                      <p className="font-mono-data text-sm font-semibold text-[#1C1917]">
                        {item.exposureScore.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[13px] text-[#57534E]">เปราะบาง</p>
                      <p className="font-mono-data text-sm font-semibold text-[#1C1917]">
                        {item.vulnerabilityScore.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[13px] text-[#0F766E]">ศักยภาพ</p>
                      <p className="font-mono-data text-sm font-semibold text-[#0F766E]">
                        {item.capacityScore.toFixed(2)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[13px] font-semibold text-[#0F766E]">
                      ศักยภาพความพร้อมรายด้าน
                    </p>
                    {CAPACITY_INDICATORS.map((ind) => {
                      const val = item.metrics.capacityIndicators[ind.id];
                      const st = CAPACITY_LEVEL_STYLES[scoreToRiskLevel(val)];
                      return (
                        <div key={ind.id} className="flex items-center gap-2.5">
                          <span className="w-36 truncate text-[13px] text-[#44403C]">
                            {ind.shortNameTh}
                          </span>
                          <div className="flex-1 h-[4px] bg-[#E2DFD7]">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="font-mono-data w-10 text-right text-xs font-semibold text-[#0F766E]">
                            {val.toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between border-t border-[#E2DFD7] pt-2.5">
                    <span className="text-[13px] text-[#57534E] truncate">
                      {item.updatedBy}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenDistrictEditor(item.district.code)}
                      className="shrink-0 font-semibold text-[#1C1917] underline underline-offset-4 hover:text-[#1B365D]"
                    >
                      ปรับคะแนนอำเภอนี้
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
