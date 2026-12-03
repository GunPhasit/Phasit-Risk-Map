import { useMemo } from 'react';
import {
  CAPACITY_LEVEL_STYLES,
  getPaletteForDimension,
  REGION6_LABELS,
  RISK_LEVEL_LIST,
  RISK_LEVEL_STYLES,
} from '../../data/riskPalette.ts';
import { scoreToRiskLevel } from '../../domain/riskCalculator.ts';
import type { MapDimension, ProvinceEvaluation } from '../../types/index.ts';

interface NationalBriefStripProps {
  evaluations: readonly ProvinceEvaluation[];
  activeDimension: MapDimension;
  activePeriodLabelTh: string;
  onSelectProvince: (dopaCode: string) => void;
  onOpenFullTable: () => void;
  onOpenDistrictWorkspace: () => void;
}

export function NationalBriefStrip({
  evaluations,
  activeDimension,
  activePeriodLabelTh,
  onSelectProvince,
  onOpenFullTable,
  onOpenDistrictWorkspace,
}: NationalBriefStripProps) {
  const palette = getPaletteForDimension(activeDimension);

  const stats = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let totalValid = 0;
    for (const ev of evaluations) {
      if (ev.level !== null) {
        counts[ev.level] += 1;
        totalValid += 1;
      }
    }

    const topRisk = [...evaluations]
      .filter((ev) => ev.score !== null)
      .sort((a, b) => (b.ddpmScore ?? 0) - (a.ddpmScore ?? 0))
      .slice(0, 5);

    const topCapacity = [...evaluations]
      .sort((a, b) => b.breakdown.effectiveCapacityScore - a.breakdown.effectiveCapacityScore)
      .slice(0, 5);

    return { counts, totalValid: Math.max(1, totalValid), topRisk, topCapacity };
  }, [evaluations]);

  return (
    <section
      aria-label="สรุปภาพรวม 77 จังหวัดแบบบรรณาธิการ"
      className="border-t border-[#E2DFD7] bg-white"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-10 space-y-8">
        {/* หัวเรื่อง + ลิงก์ไปหน้าตารางและหน้าบันทึก 928 อำเภอ */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DFD7] pb-5">
          <div>
            <p className="text-[13px] text-[#57534E] tabular-nums">
              ดัชนีสรุปรายจังหวัด / {activePeriodLabelTh}
            </p>
            <h2 className="font-editorial mt-1 text-[22px] sm:text-[24px] font-bold text-[#1C1917] leading-snug">
              อันดับเด่นระดับประเทศจาก 77 จังหวัด
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[14px]">
            <button
              type="button"
              onClick={onOpenDistrictWorkspace}
              className="font-semibold text-[#57534E] underline underline-offset-4 decoration-[#D6D2C8] hover:text-[#1C1917] hover:decoration-[#1C1917]"
            >
              เปิดแบบบันทึก 928 อำเภอ
            </button>
            <button
              type="button"
              onClick={onOpenFullTable}
              className="rounded-[2px] bg-[#1C1917] px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#33302E] transition-colors"
            >
              เปิดตารางครบ 77 จังหวัด
            </button>
          </div>
        </div>

        {/* แถบสัดส่วน 5 ระดับบางคม 6px + ตัวเลขสรุป */}
        <div className="space-y-2.5">
          <div
            className="flex h-[6px] w-full bg-[#EDEAE3] ring-1 ring-inset ring-black/5"
            role="img"
            aria-label="สัดส่วนจำนวนจังหวัดแยกตาม 5 ระดับคะแนน"
          >
            {RISK_LEVEL_LIST.map((lvl) => {
              const cnt = stats.counts[lvl];
              if (cnt === 0) return null;
              const pct = (cnt / stats.totalValid) * 100;
              return (
                <div
                  key={lvl}
                  title={`ระดับ ${lvl} (${palette[lvl].shortLabelTh}): ${cnt} จังหวัด`}
                  style={{ width: `${pct}%`, backgroundColor: palette[lvl].mapFill }}
                  className="h-full"
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] text-[#57534E]">
            {RISK_LEVEL_LIST.map((lvl) => (
              <span key={lvl} className="inline-flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-[4px] ring-1 ring-inset ring-black/15"
                  style={{ backgroundColor: palette[lvl].mapFill }}
                  aria-hidden="true"
                />
                <span>
                  ระดับ {lvl} {palette[lvl].shortLabelTh}
                </span>
                <span className="font-mono-data text-xs font-semibold text-[#1C1917]">
                  {stats.counts[lvl]}
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* ตาราง 2 คอลัมน์เปิดโล่งสไตล์ดัชนีหนังสือพิมพ์ (ไร้กล่องกรอบ) */}
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2">
          <div>
            <h3 className="font-editorial text-[16px] font-bold text-[#1C1917] pb-2.5 border-b border-[#1C1917]">
              5 จังหวัดความเสี่ยงสุทธิสูงสุด
            </h3>
            <ul className="divide-y divide-[#EDEAE3]">
              {stats.topRisk.map((ev, idx) => {
                const lvl = scoreToRiskLevel(ev.ddpmScore);
                const st = RISK_LEVEL_STYLES[lvl];
                return (
                  <li key={ev.province.dopaCode}>
                    <button
                      type="button"
                      onClick={() => onSelectProvince(ev.province.dopaCode)}
                      className="flex w-full items-center justify-between gap-3 py-3 px-2 -mx-2 text-left hover:bg-[#FAF9F6] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <span className="font-mono-data w-5 sm:w-6 text-xs text-[#57534E] shrink-0">
                          0{idx + 1}
                        </span>
                        <span
                          className="h-4 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                          style={{ backgroundColor: st.mapFill }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2.5">
                          <span className="block truncate text-[15px] font-semibold text-[#1C1917]">
                            {ev.province.nameTh}
                          </span>
                          <span className="block text-[13px] text-[#57534E] shrink-0">
                            {REGION6_LABELS[ev.province.region6]}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-baseline gap-2.5 sm:gap-3 shrink-0">
                        <span className="font-mono-data text-[15px] font-semibold text-[#1C1917]">
                          {ev.ddpmScore.toFixed(2)}
                        </span>
                        <span className="w-auto sm:w-20 text-right text-[13px] text-[#57534E]">
                          ระดับ {lvl}
                          <span className="hidden sm:inline"> {st.shortLabelTh}</span>
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <h3 className="font-editorial text-[16px] font-bold text-[#0F766E] pb-2.5 border-b border-[#0F766E]">
              5 จังหวัดศักยภาพความพร้อมสูงสุด
            </h3>
            <ul className="divide-y divide-[#EDEAE3]">
              {stats.topCapacity.map((ev, idx) => {
                const capScore = ev.breakdown.effectiveCapacityScore;
                const lvl = scoreToRiskLevel(capScore);
                const st = CAPACITY_LEVEL_STYLES[lvl];
                return (
                  <li key={ev.province.dopaCode}>
                    <button
                      type="button"
                      onClick={() => onSelectProvince(ev.province.dopaCode)}
                      className="flex w-full items-center justify-between gap-3 py-3 px-2 -mx-2 text-left hover:bg-[#FAF9F6] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                        <span className="font-mono-data w-5 sm:w-6 text-xs text-[#57534E] shrink-0">
                          0{idx + 1}
                        </span>
                        <span
                          className="h-4 w-[4px] shrink-0 ring-1 ring-inset ring-black/15"
                          style={{ backgroundColor: st.mapFill }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2.5">
                          <span className="block truncate text-[15px] font-semibold text-[#1C1917]">
                            {ev.province.nameTh}
                          </span>
                          <span className="block text-[13px] text-[#57534E] shrink-0">
                            {REGION6_LABELS[ev.province.region6]}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-baseline gap-2.5 sm:gap-3 shrink-0">
                        <span className="font-mono-data text-[15px] font-semibold text-[#0F766E]">
                          {capScore.toFixed(2)}
                        </span>
                        <span className="w-auto sm:w-20 text-right text-[13px] text-[#57534E]">
                          ระดับ {lvl}
                          <span className="hidden sm:inline"> {st.shortLabelTh}</span>
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
