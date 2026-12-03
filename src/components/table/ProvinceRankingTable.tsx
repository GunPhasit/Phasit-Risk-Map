import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { HAZARD_BY_ID } from '../../data/hazardCatalog.ts';
import { SUB_INDICATOR_BY_ID } from '../../data/indicatorCatalog.ts';
import {
  getPaletteForDimension,
  MAP_DIMENSION_META,
  NA_RISK_STYLE,
  REGION6_LABELS,
  RISK_LEVEL_LIST,
} from '../../data/riskPalette.ts';
import { triggerCsvDownload } from '../../domain/csvExporter.ts';
import type {
  LayerSelection,
  MapDimension,
  ProvinceEvaluation,
  RegionFilterKey,
  RiskLevel,
  SubIndicatorId,
} from '../../types/risk.ts';
import { RiskBadge } from '../common/RiskBadge.tsx';

interface ProvinceRankingTableProps {
  evaluations: readonly ProvinceEvaluation[];
  activeDimension: MapDimension;
  activeLayer: LayerSelection;
  activeSubIndicator: SubIndicatorId | null;
  activePeriodId: string;
  activePeriodLabelTh: string;
  regionFilter: RegionFilterKey;
  compareCodes: readonly string[];
  onSelectProvince: (dopaCode: string) => void;
  onToggleCompare: (dopaCode: string) => void;
}

type SortKey = 'rank' | 'name' | 'score' | 'H' | 'E' | 'V' | 'C';

function useIsDesktopMd(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return isDesktop;
}

export function ProvinceRankingTable({
  evaluations,
  activeDimension,
  activeLayer,
  activeSubIndicator,
  activePeriodId,
  activePeriodLabelTh,
  regionFilter,
  compareCodes,
  onSelectProvince,
  onToggleCompare,
}: ProvinceRankingTableProps) {
  const isDesktop = useIsDesktopMd();
  const [tableSearch, setTableSearch] = useState('');
  const [selectedLevels, setSelectedLevels] = useState<RiskLevel[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortAsc, setSortAsc] = useState(true);

  const palette = getPaletteForDimension(activeDimension);
  const isCapacityMode = activeDimension === 'C';

  const toggleLevel = (lvl: RiskLevel) => {
    setSelectedLevels((prev) =>
      prev.includes(lvl) ? prev.filter((item) => item !== lvl) : [...prev, lvl],
    );
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === 'rank' || key === 'name');
    }
  };

  const ariaSortFor = (key: SortKey): 'ascending' | 'descending' | 'none' => {
    if (sortKey !== key) return 'none';
    return sortAsc ? 'ascending' : 'descending';
  };

  const filteredAndSorted = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = evaluations.filter((ev) => {
      const p = ev.province;
      const matchesRegion =
        regionFilter === 'all' ||
        (regionFilter === 'bma6' ? p.isBma6 : p.region6 === regionFilter);
      const matchesLevel =
        selectedLevels.length === 0 || (ev.level !== null && selectedLevels.includes(ev.level));
      const matchesQuery =
        !q ||
        p.nameTh.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.dopaCode.includes(q) ||
        p.shortAliases.some((a) => a.toLowerCase().includes(q));
      return matchesRegion && matchesLevel && matchesQuery;
    });

    return [...list].sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      switch (sortKey) {
        case 'rank':
          return (a.rank - b.rank) * dir;
        case 'name':
          return a.province.nameTh.localeCompare(b.province.nameTh, 'th') * dir;
        case 'score':
          return ((a.score ?? -1) - (b.score ?? -1)) * dir;
        case 'H':
          return (a.breakdown.hazardCompositeScore - b.breakdown.hazardCompositeScore) * dir;
        case 'E':
          return (a.breakdown.exposureScore - b.breakdown.exposureScore) * dir;
        case 'V':
          return (a.breakdown.vulnerabilityScore - b.breakdown.vulnerabilityScore) * dir;
        case 'C':
          return (
            (a.breakdown.effectiveCapacityScore - b.breakdown.effectiveCapacityScore) * dir
          );
      }
    });
  }, [evaluations, regionFilter, selectedLevels, tableSearch, sortKey, sortAsc]);

  const contextLabel = useMemo(() => {
    if (activeSubIndicator && SUB_INDICATOR_BY_ID[activeSubIndicator]) {
      return `${MAP_DIMENSION_META[activeDimension].shortNameTh}: ${SUB_INDICATOR_BY_ID[activeSubIndicator].shortNameTh}`;
    }
    if (activeDimension === 'R' || activeDimension === 'H') {
      const layerText =
        activeLayer === 'composite' ? 'รวม 10 ภัย' : HAZARD_BY_ID[activeLayer].shortNameTh;
      return `${MAP_DIMENSION_META[activeDimension].shortNameTh} · ${layerText}`;
    }
    return MAP_DIMENSION_META[activeDimension].nameTh;
  }, [activeDimension, activeLayer, activeSubIndicator]);

  return (
    <section
      aria-label="ตารางจัดอันดับ 77 จังหวัด ตามกรอบแผน ปภ. ชาติ พ.ศ. 2564-2570"
      className="atlas-plate overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4DAE1] bg-white px-5 py-4">
        <div>
          <h2 className="text-lg font-bold tracking-[-0.015em] text-[#0C2340]">
            ตารางจัดอันดับ 77 จังหวัด ({contextLabel})
          </h2>
          <p className="text-xs text-[#526071] tabular-nums mt-0.5">
            แสดงผล {filteredAndSorted.length} จาก 77 จังหวัด · {activePeriodLabelTh}
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            triggerCsvDownload(
              filteredAndSorted,
              `thailand-hevc-${activeDimension}-${activeLayer}`,
              activePeriodId,
            )
          }
          className="rounded-[3px] bg-[#0C2340] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#17375E] transition-colors"
        >
          ส่งออกไฟล์ CSV (ครบ 13 ตัวชี้วัด)
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E9EE] bg-[#FAF9F7] px-5 py-3">
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="กรองชื่อจังหวัดหรือคำย่อ..."
            aria-label="กรองชื่อจังหวัดในตาราง"
            className="h-9 w-full rounded-[3px] border border-[#CBD3DC] bg-white pl-8 pr-3 text-sm text-[#111827] placeholder:text-[#64748B] focus:border-[#0C2340]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-stretch divide-x divide-[#CBD3DC] rounded-[3px] border border-[#CBD3DC] bg-white overflow-hidden">
            {RISK_LEVEL_LIST.map((lvl) => {
              const st = palette[lvl];
              const active = selectedLevels.includes(lvl);
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => toggleLevel(lvl)}
                  aria-pressed={active}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? isCapacityMode
                        ? 'bg-[#0F766E] text-white font-semibold'
                        : 'bg-[#0C2340] text-white font-semibold'
                      : 'bg-white text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-[1px]"
                    style={{ backgroundColor: st.mapFill }}
                    aria-hidden="true"
                  />
                  <span className="tabular-nums">ระดับ {lvl}</span>
                </button>
              );
            })}
          </div>
          {selectedLevels.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedLevels([])}
              className="text-xs font-semibold text-[#0C2340] underline px-1.5"
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>
      </div>

      {isDesktop ? (
        <div className="overflow-x-auto max-h-[calc(100vh-260px)] overflow-y-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#F8F7F4] text-[#526071] border-b border-[#D4DAE1] text-xs">
              <tr>
                <th aria-sort={ariaSortFor('rank')} className="py-3 pl-5 pr-2 font-semibold w-16">
                  <button
                    type="button"
                    onClick={() => handleSort('rank')}
                    className={`group inline-flex items-center gap-1 hover:text-[#0C2340] ${sortKey === 'rank' ? 'text-[#0C2340]' : ''}`}
                  >
                    <span>อันดับ</span>
                    <span aria-hidden="true" className={sortKey === 'rank' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'rank' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th aria-sort={ariaSortFor('name')} className="py-3 px-2 font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className={`group inline-flex items-center gap-1 hover:text-[#0C2340] ${sortKey === 'name' ? 'text-[#0C2340]' : ''}`}
                  >
                    <span>จังหวัด</span>
                    <span aria-hidden="true" className={sortKey === 'name' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'name' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th className="py-3 px-2 font-semibold">ภูมิภาค</th>
                <th aria-sort={ariaSortFor('score')} className="py-3 px-2 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('score')}
                    className={`group inline-flex items-center gap-1 hover:text-[#0C2340] ${sortKey === 'score' ? 'text-[#0C2340]' : ''}`}
                  >
                    <span>คะแนนมิตินี้</span>
                    <span aria-hidden="true" className={sortKey === 'score' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'score' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th className="py-3 px-2 font-semibold">ระดับ</th>
                <th aria-sort={ariaSortFor('H')} className="py-3 px-2 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('H')}
                    className={`group inline-flex items-center gap-1 hover:text-[#0C2340] ${sortKey === 'H' ? 'text-[#0C2340]' : ''}`}
                  >
                    <span>ภัยคุกคาม</span>
                    <span aria-hidden="true" className={sortKey === 'H' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'H' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th aria-sort={ariaSortFor('E')} className="py-3 px-2 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('E')}
                    className={`group inline-flex items-center gap-1 hover:text-[#0C2340] ${sortKey === 'E' ? 'text-[#0C2340]' : ''}`}
                  >
                    <span>ล่อแหลม</span>
                    <span aria-hidden="true" className={sortKey === 'E' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'E' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th aria-sort={ariaSortFor('V')} className="py-3 px-2 font-semibold text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('V')}
                    className={`group inline-flex items-center gap-1 hover:text-[#0C2340] ${sortKey === 'V' ? 'text-[#0C2340]' : ''}`}
                  >
                    <span>เปราะบาง</span>
                    <span aria-hidden="true" className={sortKey === 'V' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'V' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th
                  aria-sort={ariaSortFor('C')}
                  className="py-3 px-2 font-semibold text-right text-[#115E59]"
                >
                  <button
                    type="button"
                    onClick={() => handleSort('C')}
                    className="group inline-flex items-center gap-1 hover:text-[#0F766E]"
                  >
                    <span>ศักยภาพ</span>
                    <span aria-hidden="true" className={sortKey === 'C' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                      {sortKey === 'C' ? (sortAsc ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
                <th className="py-3 pl-2 pr-5 font-semibold text-center">เปรียบเทียบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9EE]">
              {filteredAndSorted.map((ev) => {
                const barColor =
                  ev.level !== null ? palette[ev.level].mapFill : NA_RISK_STYLE.mapFill;
                const isCompared = compareCodes.includes(ev.province.dopaCode);
                const compareFull = compareCodes.length >= 3 && !isCompared;
                return (
                  <tr key={ev.province.dopaCode} className="hover:bg-[#F8F7F4] transition-colors">
                    <td className="py-3 pl-5 pr-2 font-bold text-[#64748B] tabular-nums">
                      {ev.rank}
                    </td>
                    <td className="py-3 px-2">
                      <button
                        type="button"
                        onClick={() => onSelectProvince(ev.province.dopaCode)}
                        className="flex items-center gap-2.5 text-left font-semibold text-[#0C2340] hover:underline"
                      >
                        <span
                          className="h-4 w-1 shrink-0"
                          style={{ backgroundColor: barColor }}
                          aria-hidden="true"
                        />
                        <span>{ev.province.nameTh}</span>
                        {ev.breakdown.isSimulated && (
                          <span className="border border-[#0D9488] px-1.5 py-0.2 text-xs font-semibold text-[#115E59]">
                            จำลอง
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-2 text-xs text-[#526071]">
                      {REGION6_LABELS[ev.province.region6]}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums">
                      <div className="inline-flex items-center gap-2">
                        <div className="hidden lg:block w-14 h-1.5 bg-[#E5E9EE] overflow-hidden">
                          {ev.score !== null && (
                            <div
                              className="h-full"
                              style={{
                                width: `${(ev.score / 5) * 100}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          )}
                        </div>
                        <span className="font-bold text-[#111827]">
                          {ev.score !== null ? ev.score.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <RiskBadge
                        level={ev.level}
                        dimension={activeDimension}
                        variant="tinted"
                        size="sm"
                        compact
                      />
                    </td>
                    <td className="py-3 px-2 text-right text-[#334155] tabular-nums">
                      {ev.breakdown.hazardCompositeScore.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right text-[#334155] tabular-nums">
                      {ev.breakdown.exposureScore.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right text-[#334155] tabular-nums">
                      {ev.breakdown.vulnerabilityScore.toFixed(2)}
                    </td>
                    <td className="py-3 px-2 text-right font-bold text-[#115E59] tabular-nums">
                      {ev.breakdown.effectiveCapacityScore.toFixed(2)}
                    </td>
                    <td className="py-3 pl-2 pr-5 text-center">
                      <button
                        type="button"
                        disabled={compareFull}
                        onClick={() => onToggleCompare(ev.province.dopaCode)}
                        className={`rounded-[3px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                          isCompared
                            ? 'border-[#0C2340] bg-[#0C2340] text-white'
                            : compareFull
                              ? 'border-[#E5E9EE] bg-[#F8F7F4] text-[#94A3B8] cursor-not-allowed'
                              : 'border-[#CBD3DC] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                        }`}
                      >
                        {isCompared ? 'เลือกแล้ว' : 'เทียบ'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="divide-y divide-[#E5E9EE]">
          {filteredAndSorted.map((ev) => {
            const barColor =
              ev.level !== null ? palette[ev.level].mapFill : NA_RISK_STYLE.mapFill;
            const isCompared = compareCodes.includes(ev.province.dopaCode);
            return (
              <div key={ev.province.dopaCode} className="flex items-center justify-between gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => onSelectProvince(ev.province.dopaCode)}
                  className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                >
                  <span
                    className="mt-0.5 h-10 w-1 shrink-0"
                    style={{ backgroundColor: barColor }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-[#64748B] tabular-nums">#{ev.rank}</span>
                      <span className="truncate text-sm font-semibold text-[#0C2340]">
                        {ev.province.nameTh}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#526071] tabular-nums">
                      {REGION6_LABELS[ev.province.region6]} · ภัย {ev.breakdown.hazardCompositeScore.toFixed(1)} ·{' '}
                      <span className="text-[#115E59] font-semibold">
                        ศักยภาพ {ev.breakdown.effectiveCapacityScore.toFixed(1)}
                      </span>
                    </p>
                  </div>
                </button>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[#111827] tabular-nums">
                      {ev.score !== null ? ev.score.toFixed(2) : 'N/A'}
                    </span>
                    <RiskBadge
                      level={ev.level}
                      dimension={activeDimension}
                      variant="tinted"
                      size="sm"
                      compact
                    />
                  </div>
                  <button
                    type="button"
                    disabled={compareCodes.length >= 3 && !isCompared}
                    onClick={() => onToggleCompare(ev.province.dopaCode)}
                    className={`min-h-[34px] text-xs font-semibold ${
                      isCompared ? 'text-[#0C2340] underline' : 'text-[#526071]'
                    }`}
                  >
                    {isCompared ? 'เลือกเทียบแล้ว' : '+ เปรียบเทียบ'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
