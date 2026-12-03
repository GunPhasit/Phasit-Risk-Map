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
      return `${MAP_DIMENSION_META[activeDimension].shortNameTh} / ${layerText}`;
    }
    return MAP_DIMENSION_META[activeDimension].nameTh;
  }, [activeDimension, activeLayer, activeSubIndicator]);

  return (
    <section
      aria-label="ตารางจัดอันดับ 77 จังหวัด ตามกรอบแผน ปภ. ชาติ พ.ศ. 2564-2570"
      className="bg-white"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DFD7] px-4 sm:px-6 py-5">
          <div>
            <p className="text-[13px] text-[#57534E] tabular-nums">
              แสดงผล {filteredAndSorted.length} จาก 77 จังหวัด / {activePeriodLabelTh}
            </p>
            <h2 className="font-editorial mt-1 text-[22px] sm:text-[24px] font-bold tracking-[-0.015em] text-[#1C1917]">
              ตารางจัดอันดับ 77 จังหวัด ({contextLabel})
            </h2>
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
            className="rounded-[2px] bg-[#1C1917] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#33302E] transition-colors"
          >
            ส่งออกไฟล์ CSV (ครบ 13 ตัวชี้วัด)
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD7] bg-[#FAF9F6] px-4 sm:px-6 py-3">
          <div className="relative w-full sm:w-72">
            <Search
              strokeWidth={1.5}
              className="pointer-events-none absolute left-1 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="กรองชื่อจังหวัดหรือคำย่อ..."
              aria-label="กรองชื่อจังหวัดในตาราง"
              className="h-9 w-full border-b border-[#C7C3B9] bg-transparent pl-7 pr-2 text-[14px] text-[#1C1917] placeholder:text-[#78716C] focus:border-[#1C1917] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-stretch divide-x divide-[#D6D2C8] rounded-[2px] border border-[#D6D2C8] bg-white overflow-hidden">
              {RISK_LEVEL_LIST.map((lvl) => {
                const st = palette[lvl];
                const active = selectedLevels.includes(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => toggleLevel(lvl)}
                    aria-pressed={active}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 px-2.5 py-1 text-[13px] transition-colors ${
                      active
                        ? isCapacityMode
                          ? 'bg-[#0F766E] text-white font-semibold'
                          : 'bg-[#1C1917] text-white font-semibold'
                        : 'bg-white text-[#44403C] hover:bg-[#F3F2EE]'
                    }`}
                  >
                    <span
                      className="inline-block h-3 w-[4px] ring-1 ring-inset ring-black/15"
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
                className="text-[13px] font-semibold text-[#1C1917] underline underline-offset-4 px-1.5"
              >
                ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>

        {isDesktop ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead className="bg-[#FAF9F6] text-[#57534E] border-b border-[#E2DFD7] text-[13px]">
                <tr>
                  <th aria-sort={ariaSortFor('rank')} className="py-3 pl-6 pr-2 font-semibold w-16">
                    <button
                      type="button"
                      onClick={() => handleSort('rank')}
                      className={`group inline-flex items-center gap-1 hover:text-[#1C1917] ${sortKey === 'rank' ? 'text-[#1C1917]' : ''}`}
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
                      className={`group inline-flex items-center gap-1 hover:text-[#1C1917] ${sortKey === 'name' ? 'text-[#1C1917]' : ''}`}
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
                      className={`group inline-flex items-center gap-1 hover:text-[#1C1917] ${sortKey === 'score' ? 'text-[#1C1917]' : ''}`}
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
                      className={`group inline-flex items-center gap-1 hover:text-[#1C1917] ${sortKey === 'H' ? 'text-[#1C1917]' : ''}`}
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
                      className={`group inline-flex items-center gap-1 hover:text-[#1C1917] ${sortKey === 'E' ? 'text-[#1C1917]' : ''}`}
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
                      className={`group inline-flex items-center gap-1 hover:text-[#1C1917] ${sortKey === 'V' ? 'text-[#1C1917]' : ''}`}
                    >
                      <span>เปราะบาง</span>
                      <span aria-hidden="true" className={sortKey === 'V' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                        {sortKey === 'V' ? (sortAsc ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  </th>
                  <th
                    aria-sort={ariaSortFor('C')}
                    className="py-3 px-2 font-semibold text-right text-[#0F766E]"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort('C')}
                      className="group inline-flex items-center gap-1 hover:text-[#115E59]"
                    >
                      <span>ศักยภาพ</span>
                      <span aria-hidden="true" className={sortKey === 'C' ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}>
                        {sortKey === 'C' ? (sortAsc ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  </th>
                  <th className="py-3 pl-2 pr-6 font-semibold text-center">เปรียบเทียบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDEAE3]">
                {filteredAndSorted.map((ev) => {
                  const barColor =
                    ev.level !== null ? palette[ev.level].mapFill : NA_RISK_STYLE.mapFill;
                  const isCompared = compareCodes.includes(ev.province.dopaCode);
                  const compareFull = compareCodes.length >= 3 && !isCompared;
                  return (
                    <tr key={ev.province.dopaCode} className="hover:bg-[#FAF9F6] transition-colors">
                      <td className="font-mono-data py-3 pl-6 pr-2 text-xs font-semibold text-[#78716C]">
                        {String(ev.rank).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectProvince(ev.province.dopaCode)}
                          className="flex items-center gap-2.5 text-left font-semibold text-[#1C1917] hover:underline underline-offset-4"
                        >
                          <span
                            className="h-4 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                            style={{ backgroundColor: barColor }}
                            aria-hidden="true"
                          />
                          <span>{ev.province.nameTh}</span>
                          {ev.breakdown.isSimulated && (
                            <span className="text-[13px] font-semibold text-[#0F766E]">(จำลอง)</span>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-2 text-[13px] text-[#57534E]">
                        {REGION6_LABELS[ev.province.region6]}
                      </td>
                      <td className="py-3 px-2 text-right">
                        <div className="inline-flex items-center gap-2.5">
                          <div className="hidden lg:block w-14 h-[5px] bg-[#EDEAE3]">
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
                          <span className="font-mono-data text-sm font-semibold text-[#1C1917]">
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
                      <td className="font-mono-data py-3 px-2 text-right text-[13px] text-[#44403C]">
                        {ev.breakdown.hazardCompositeScore.toFixed(2)}
                      </td>
                      <td className="font-mono-data py-3 px-2 text-right text-[13px] text-[#44403C]">
                        {ev.breakdown.exposureScore.toFixed(2)}
                      </td>
                      <td className="font-mono-data py-3 px-2 text-right text-[13px] text-[#44403C]">
                        {ev.breakdown.vulnerabilityScore.toFixed(2)}
                      </td>
                      <td className="font-mono-data py-3 px-2 text-right text-[13px] font-semibold text-[#0F766E]">
                        {ev.breakdown.effectiveCapacityScore.toFixed(2)}
                      </td>
                      <td className="py-3 pl-2 pr-6 text-center">
                        <button
                          type="button"
                          disabled={compareFull}
                          onClick={() => onToggleCompare(ev.province.dopaCode)}
                          className={`rounded-[2px] border px-2.5 py-1 text-[13px] font-semibold transition-colors ${
                            isCompared
                              ? 'border-[#1C1917] bg-[#1C1917] text-white'
                              : compareFull
                                ? 'border-[#EDEAE3] bg-[#FAF9F6] text-[#A8A29E] cursor-not-allowed'
                                : 'border-[#D6D2C8] bg-white text-[#44403C] hover:border-[#1C1917] hover:text-[#1C1917]'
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
          <div className="divide-y divide-[#EDEAE3]">
            {filteredAndSorted.map((ev) => {
              const barColor =
                ev.level !== null ? palette[ev.level].mapFill : NA_RISK_STYLE.mapFill;
              const isCompared = compareCodes.includes(ev.province.dopaCode);
              return (
                <div key={ev.province.dopaCode} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => onSelectProvince(ev.province.dopaCode)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    <span
                      className="mt-0.5 h-10 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                      style={{ backgroundColor: barColor }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono-data text-xs font-semibold text-[#78716C]">
                          #{ev.rank}
                        </span>
                        <span className="truncate text-[15px] font-semibold text-[#1C1917]">
                          {ev.province.nameTh}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-[#57534E]">
                        {REGION6_LABELS[ev.province.region6]} / ภัย{' '}
                        <span className="font-mono-data">{ev.breakdown.hazardCompositeScore.toFixed(1)}</span> /{' '}
                        <span className="text-[#0F766E] font-semibold">
                          ศักยภาพ <span className="font-mono-data">{ev.breakdown.effectiveCapacityScore.toFixed(1)}</span>
                        </span>
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-data text-[15px] font-semibold text-[#1C1917]">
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
                      className={`min-h-[36px] text-[13px] font-semibold ${
                        isCompared ? 'text-[#1C1917] underline underline-offset-4' : 'text-[#57534E]'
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
      </div>
    </section>
  );
}
