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
      aria-label="สรุปภาพรวม 77 จังหวัดแบบกระชับ"
      className="atlas-plate overflow-hidden"
    >
      {/* หัวตารางสรุป + ปุ่มไปหน้าตารางเต็มและหน้าแบบบันทึก 928 อำเภอ (ไม่ซ้ำตัวกรองบนแผนที่) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4DAE1] bg-white px-5 py-3.5">
        <div>
          <h2 className="text-[15px] sm:text-base font-bold text-[#0C2340]">
            สรุปอันดับเด่น 77 จังหวัด ({activePeriodLabelTh})
          </h2>
          <p className="text-xs text-[#526071] mt-0.5">
            เลือกดูรายจังหวัดจากรายการด้านล่าง หรือเปิดตาราง 77 จังหวัดเพื่อจัดลำดับและส่งออกไฟล์ CSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenDistrictWorkspace}
            className="rounded-[3px] border border-[#CBD3DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#0C2340] hover:bg-[#F1F5F9] transition-colors"
          >
            แบบบันทึก 928 อำเภอ
          </button>
          <button
            type="button"
            onClick={onOpenFullTable}
            className="rounded-[3px] bg-[#0C2340] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#17375E] transition-colors"
          >
            เปิดตารางครบ 77 จังหวัด →
          </button>
        </div>
      </div>

      {/* แถบสัดส่วน 5 ระดับบางคม 8px (ไร้ปุ่มแคปซูลซ้ำซ้อน) */}
      <div
        className="flex h-2 w-full bg-[#E5E9EE]"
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

      {/* ตาราง 2 คอลัมน์เส้นบางคม */}
      <div className="grid grid-cols-1 divide-y divide-[#D4DAE1] md:grid-cols-2 md:divide-y-0 md:divide-x">
        <div className="p-5">
          <h3 className="text-xs font-bold tracking-wide text-[#526071] pb-2 border-b border-[#E5E9EE]">
            5 จังหวัดความเสี่ยงสุทธิสูงสุด
          </h3>
          <ul className="divide-y divide-[#E5E9EE]">
            {stats.topRisk.map((ev, idx) => {
              const lvl = scoreToRiskLevel(ev.ddpmScore);
              const st = RISK_LEVEL_STYLES[lvl];
              return (
                <li key={ev.province.dopaCode}>
                  <button
                    type="button"
                    onClick={() => onSelectProvince(ev.province.dopaCode)}
                    className="flex w-full items-center justify-between gap-2 py-2.5 px-1.5 -mx-1.5 text-left hover:bg-[#F8F7F4] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-xs font-bold text-[#64748B] tabular-nums">
                        {idx + 1}.
                      </span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: st.mapFill }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13px] font-semibold text-[#0C2340]">
                        {ev.province.nameTh}
                      </span>
                      <span className="text-xs text-[#526071] shrink-0">
                        {REGION6_LABELS[ev.province.region6]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span className="text-sm font-bold text-[#111827]">
                        {ev.ddpmScore.toFixed(2)}
                      </span>
                      <span className="w-16 text-right text-xs text-[#526071]">
                        ระดับ {lvl}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="p-5">
          <h3 className="text-xs font-bold tracking-wide text-[#115E59] pb-2 border-b border-[#E5E9EE]">
            5 จังหวัดศักยภาพความพร้อมสูงสุด
          </h3>
          <ul className="divide-y divide-[#E5E9EE]">
            {stats.topCapacity.map((ev, idx) => {
              const capScore = ev.breakdown.effectiveCapacityScore;
              const lvl = scoreToRiskLevel(capScore);
              const st = CAPACITY_LEVEL_STYLES[lvl];
              return (
                <li key={ev.province.dopaCode}>
                  <button
                    type="button"
                    onClick={() => onSelectProvince(ev.province.dopaCode)}
                    className="flex w-full items-center justify-between gap-2 py-2.5 px-1.5 -mx-1.5 text-left hover:bg-[#F8F7F4] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-xs font-bold text-[#64748B] tabular-nums">
                        {idx + 1}.
                      </span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: st.mapFill }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13px] font-semibold text-[#0C2340]">
                        {ev.province.nameTh}
                      </span>
                      <span className="text-xs text-[#526071] shrink-0">
                        {REGION6_LABELS[ev.province.region6]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span className="text-sm font-bold text-[#115E59]">
                        {capScore.toFixed(2)}
                      </span>
                      <span className="w-16 text-right text-xs text-[#526071]">
                        ระดับ {lvl}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
