import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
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
      <div className="py-8 text-center text-xs text-[#526071]">
        กำลังโหลดข้อมูลรายอำเภอของ{provinceNameTh}...
      </div>
    );
  }

  if (districts.length === 0) {
    return (
      <div className="border border-[#E5E9EE] bg-[#FAF9F7] p-4 text-center text-xs text-[#526071]">
        ไม่พบรายการอำเภอในงวด {periodLabelTh}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="ค้นหาชื่ออำเภอหรือรหัส 4 หลัก"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาอำเภอ/เขต หรือรหัส 4 หลัก"
            className="h-9 w-full rounded-[3px] border border-[#CBD3DC] bg-white pl-8 pr-2.5 text-xs text-[#111827] placeholder:text-[#64748B] focus:border-[#0C2340]"
          />
        </div>

        <select
          aria-label="เรียงลำดับรายอำเภอ"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'risk' | 'capacity' | 'name')}
          className="h-9 rounded-[3px] border border-[#CBD3DC] bg-white px-2 text-xs font-medium text-[#111827]"
        >
          <option value="risk">เสี่ยงสูงสุด</option>
          <option value="capacity">ศักยภาพสูง</option>
          <option value="name">เรียง ก-ฮ</option>
        </select>
      </div>

      <div className="divide-y divide-[#E5E9EE] border-y border-[#D4DAE1] bg-white">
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
              className={isOfficerAssigned ? 'border-l-[3px] border-l-[#0D9488]' : ''}
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => setExpandedCode(isExpanded ? null : item.district.code)}
                className="flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-left hover:bg-[#F8F7F4] transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                      style={{ backgroundColor: riskStyle.mapFill }}
                      aria-hidden="true"
                    />
                    <span className="text-[13px] font-semibold text-[#0C2340] truncate">
                      {item.district.fullNameTh}
                    </span>
                    {isOfficerAssigned && (
                      <span className="border border-[#0D9488] px-1.5 py-0.2 text-xs font-semibold text-[#115E59]">
                        พื้นที่รับผิดชอบของท่าน
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#526071] tabular-nums">
                    {DISTRICT_GEO_CLASS_LABELS_TH[item.district.geoClass]} · ภัยเด่น:{' '}
                    {HAZARD_BY_ID[item.dominantHazardId].shortNameTh}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <div className="text-right">
                    <span className="text-sm font-bold text-[#0C2340]">
                      {item.ddpmScore.toFixed(2)}
                    </span>
                    {delta !== null && Math.abs(delta) >= 0.01 && (
                      <p
                        className={`text-xs font-medium ${
                          delta < 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                        }`}
                      >
                        {delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                      </p>
                    )}
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4 text-[#64748B]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#64748B]" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-[#E5E9EE] bg-[#FAF9F7] px-3 py-3 space-y-3 text-xs">
                  <div className="grid grid-cols-4 divide-x divide-[#E5E9EE] border border-[#E5E9EE] bg-white text-center tabular-nums">
                    <div className="py-1.5 px-1">
                      <p className="text-[#526071]">ภัย</p>
                      <p className="font-bold text-[#0C2340]">{item.hazardCompositeScore.toFixed(2)}</p>
                    </div>
                    <div className="py-1.5 px-1">
                      <p className="text-[#526071]">ล่อแหลม</p>
                      <p className="font-bold text-[#0C2340]">{item.exposureScore.toFixed(2)}</p>
                    </div>
                    <div className="py-1.5 px-1">
                      <p className="text-[#526071]">เปราะบาง</p>
                      <p className="font-bold text-[#0C2340]">{item.vulnerabilityScore.toFixed(2)}</p>
                    </div>
                    <div className="py-1.5 px-1">
                      <p className="text-[#115E59]">ศักยภาพ</p>
                      <p className="font-bold text-[#115E59]">{item.capacityScore.toFixed(2)}</p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {CAPACITY_INDICATORS.map((ind) => {
                      const val = item.metrics.capacityIndicators[ind.id];
                      const st = CAPACITY_LEVEL_STYLES[scoreToRiskLevel(val)];
                      return (
                        <div key={ind.id} className="flex items-center gap-2 text-xs">
                          <span className="w-36 truncate text-[#334155]">{ind.shortNameTh}</span>
                          <div className="flex-1 h-1.5 bg-[#E5E9EE] overflow-hidden">
                            <div
                              className="h-full"
                              style={{ width: `${(val / 5) * 100}%`, backgroundColor: st.mapFill }}
                            />
                          </div>
                          <span className="w-9 text-right font-semibold text-[#115E59] tabular-nums">
                            {val.toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <RiskBadge level={item.ddpmLevel} size="sm" compact />
                    <button
                      type="button"
                      onClick={() => onOpenDistrictEditor(item.district.code)}
                      className="rounded-[3px] bg-[#0C2340] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#17375E] transition-colors"
                    >
                      กรอกคะแนนอำเภอนี้ →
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
