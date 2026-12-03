import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { getPaletteForDimension, NA_RISK_STYLE, REGION6_LABELS } from '../../data/riskPalette.ts';
import { THAILAND_DISTRICTS_CATALOG } from '../../data/thailandDistrictsCatalog.ts';
import { PROVINCE_BY_CODE } from '../../data/provincesRiskData.ts';
import type {
  AuthUser,
  MapDimension,
  ProvinceEvaluation,
  StorageMode,
} from '../../types/index.ts';

export type MainView = 'map' | 'table' | 'districts';

interface GovHeaderProps {
  evaluations: readonly ProvinceEvaluation[];
  activeDimension: MapDimension;
  activeView: MainView;
  authUser: AuthUser | null;
  dbConnected: boolean;
  storageMode: StorageMode | null;
  sandboxEditCount: number;
  onChangeView: (view: MainView) => void;
  onSelectProvince: (dopaCode: string) => void;
  onSelectDistrictFromSearch: (provinceCode: string, districtCode: string) => void;
  onOpenOfficerPortal: () => void;
}

const DISTRICT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '9011': ['หาดใหญ่', 'hat yai'],
  '2004': ['พัทยา', 'บางละมุง', 'pattaya'],
  '5709': ['แม่สาย', 'mae sai'],
  '6306': ['แม่สอด', 'mae sot'],
  '7707': ['หัวหิน', 'hua hin'],
  '8404': ['เกาะสมุย', 'สมุย', 'samui'],
  '8302': ['ป่าตอง', 'กะทู้', 'patong'],
  '1030': ['จตุจักร', 'หมอชิต'],
  '5001': ['ตัวเมืองเชียงใหม่', 'เมืองชม'],
};

function normalizeThaiQuery(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/^(จังหวัด|จ\.|อำเภอ|อ\.|เขต|ข\.)\s*/g, '')
    .replace(/\s+/g, '');
}

type SearchResultItem =
  | {
      kind: 'province';
      id: string;
      code: string;
      label: string;
      sublabel: string;
      scoreText: string;
      dotColor: string;
    }
  | {
      kind: 'district';
      id: string;
      provinceCode: string;
      districtCode: string;
      label: string;
      sublabel: string;
    };

export function GovHeader({
  evaluations,
  activeDimension,
  activeView,
  authUser,
  dbConnected,
  storageMode,
  sandboxEditCount,
  onChangeView,
  onSelectProvince,
  onSelectDistrictFromSearch,
  onOpenOfficerPortal,
}: GovHeaderProps) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const palette = getPaletteForDimension(activeDimension);

  const searchGroups = useMemo(() => {
    const raw = query.trim().toLowerCase();
    const norm = normalizeThaiQuery(query);
    if (!raw) {
      return {
        provinces: [] as SearchResultItem[],
        districts: [] as SearchResultItem[],
        flat: [] as SearchResultItem[],
      };
    }

    const matchedProvinces: SearchResultItem[] = evaluations
      .filter((ev) => {
        const p = ev.province;
        return (
          p.nameTh.toLowerCase().includes(raw) ||
          normalizeThaiQuery(p.nameTh).includes(norm) ||
          p.nameEn.toLowerCase().includes(raw) ||
          p.dopaCode.includes(raw) ||
          p.isoCode.toLowerCase().includes(raw) ||
          p.shortAliases.some((a) => a.toLowerCase().includes(raw))
        );
      })
      .slice(0, 4)
      .map((ev) => ({
        kind: 'province' as const,
        id: `prov-${ev.province.dopaCode}`,
        code: ev.province.dopaCode,
        label: ev.province.dopaCode === '10' ? ev.province.nameTh : `จังหวัด${ev.province.nameTh}`,
        sublabel: REGION6_LABELS[ev.province.region6],
        scoreText: ev.score !== null ? ev.score.toFixed(2) : 'N/A',
        dotColor: ev.level !== null ? palette[ev.level].mapFill : NA_RISK_STYLE.mapFill,
      }));

    const matchedDistricts: SearchResultItem[] = THAILAND_DISTRICTS_CATALOG.filter((d) => {
      const prov = PROVINCE_BY_CODE[d.provinceCode];
      const aliases = DISTRICT_ALIASES[d.code] ?? [];
      return (
        d.fullNameTh.toLowerCase().includes(raw) ||
        d.nameTh.toLowerCase().includes(raw) ||
        normalizeThaiQuery(d.nameTh).includes(norm) ||
        d.nameEn.toLowerCase().includes(raw) ||
        d.code.includes(raw) ||
        aliases.some((a) => a.includes(raw) || a.includes(norm)) ||
        (prov && `${d.nameTh}${prov.nameTh}`.toLowerCase().includes(norm))
      );
    })
      .slice(0, 8)
      .map((d) => {
        const prov = PROVINCE_BY_CODE[d.provinceCode];
        const provLabel = prov ? (prov.dopaCode === '10' ? prov.nameTh : `จ.${prov.nameTh}`) : '';
        return {
          kind: 'district' as const,
          id: `dist-${d.code}`,
          provinceCode: d.provinceCode,
          districtCode: d.code,
          label: d.fullNameTh,
          sublabel: `${provLabel} ${d.code}`,
        };
      });

    return {
      provinces: matchedProvinces,
      districts: matchedDistricts,
      flat: [...matchedProvinces, ...matchedDistricts],
    };
  }, [evaluations, query, palette]);

  const handleSelectResult = (item: SearchResultItem) => {
    setQuery('');
    setDropdownOpen(false);
    setActiveIndex(-1);
    if (item.kind === 'province') {
      onSelectProvince(item.code);
      if (activeView !== 'map') onChangeView('map');
    } else {
      onSelectDistrictFromSearch(item.provinceCode, item.districtCode);
    }
  };

  const storageStatus = useMemo(() => {
    if (!dbConnected) {
      return {
        label: 'ค่าฐานจำลองในเครื่อง',
        title: 'แสดงชุดค่าฐานจำลอง 77 จังหวัด 928 อำเภอในเครื่อง',
      };
    }
    if (storageMode === 'netlify-blobs-sqlite' || storageMode === 'local-sqlite') {
      return {
        label: 'ฐานข้อมูลถาวร 928 อำเภอ',
        title:
          storageMode === 'netlify-blobs-sqlite'
            ? 'เชื่อมต่อฐานข้อมูล SQLite พร้อมบันทึกถาวรผ่าน Netlify Blobs'
            : 'เชื่อมต่อฐานข้อมูล SQLite ในเครื่อง',
      };
    }
    return {
      label: 'ฐานข้อมูลสาธิต',
      title: 'ฐานข้อมูลทำงานในพื้นที่ชั่วคราวของเซิร์ฟเวอร์คลาวด์',
    };
  }, [dbConnected, storageMode]);

  return (
    <header className="md:sticky md:top-0 z-40 bg-white border-b border-[#E2DFD7]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:border focus:border-[#1C1917] focus:bg-white focus:px-3 py-2 focus:text-sm focus:font-semibold focus:text-[#1C1917]"
      >
        ข้ามไปยังเนื้อหาหลักและแผนที่ความเสี่ยง
      </a>

      {/* Masthead ชั้นเดียวแบบงานสิ่งพิมพ์/Data Journalism — ไร้โลโก้ SVG ปลอม ไร้แถบประกาศซ้อน */}
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-4 xl:gap-x-6 gap-y-2 px-4 sm:px-6 pt-3 pb-0 lg:py-0 lg:h-[72px]">
        {/* ชื่อระบบด้วยฟอนต์เซอริฟไทย (Noto Serif Thai) คู่บรรทัดย่อยสถานะข้อมูลและสายด่วน */}
        <div className="py-1 lg:py-0 min-w-0">
          <h1 className="font-editorial truncate text-[18px] sm:text-[19px] xl:text-[20px] font-bold tracking-[-0.015em] leading-snug text-[#1C1917]">
            แผนที่ความเสี่ยงสาธารณภัยแห่งประเทศไทย
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-[#57534E] leading-tight">
            <span className="hidden 2xl:inline">แผน ปภ. แห่งชาติ 2564–2570</span>
            <span aria-hidden="true" className="hidden 2xl:inline text-[#D6D2C8]">
              /
            </span>
            <span title={storageStatus.title} className="truncate">
              ค่าฐานจำลอง 77 จังหวัด ({storageStatus.label})
            </span>
            <span aria-hidden="true" className="hidden 2xl:inline text-[#D6D2C8]">
              /
            </span>
            <a
              href="tel:1784"
              className="hidden 2xl:inline font-semibold text-[#1C1917] hover:underline tabular-nums"
            >
              สายด่วน ปภ. 1784
            </a>
          </p>
        </div>

        {/* เมนู 3 มุมมองแบบเส้นใต้เรียบ */}
        <nav
          aria-label="มุมมองหลักของระบบ"
          className="order-3 lg:order-2 flex w-full lg:w-auto lg:h-full items-stretch gap-5 lg:gap-4 xl:gap-6 border-t border-[#EDEAE3] lg:border-t-0 overflow-x-auto no-scrollbar shrink-0"
        >
          {(
            [
              { id: 'map' as const, label: 'แผนที่', shortLabel: 'แผนที่' },
              { id: 'table' as const, label: 'ตาราง 77 จังหวัด', shortLabel: 'ตาราง 77 จว.' },
              { id: 'districts' as const, label: 'บันทึก 928 อำเภอ', shortLabel: '928 อำเภอ' },
            ] as const
          ).map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex shrink-0 items-center gap-1.5 min-h-[42px] py-2.5 lg:py-0 text-[14px] xl:text-[15px] border-b-2 transition-colors ${
                  active
                    ? 'border-[#1C1917] font-bold text-[#1C1917]'
                    : 'border-transparent font-normal text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
                {item.id === 'districts' && sandboxEditCount > 0 && (
                  <span className="font-mono-data inline-flex h-5 min-w-[20px] items-center justify-center rounded-[2px] bg-[#0F766E] px-1 text-xs font-semibold text-white">
                    {sandboxEditCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* ค้นหาแบบเส้นล่างบาง + ลิงก์สำหรับเจ้าหน้าที่ (ไร้ไอคอนแม่กุญแจ) */}
        <div className="order-2 lg:order-3 flex items-center gap-3 xl:gap-4 ml-auto lg:ml-0 py-1 lg:py-0 shrink-0">
          <div ref={searchBoxRef} className="relative w-44 sm:w-52 lg:w-44 xl:w-56">
            <label htmlFor="global-location-search" className="sr-only">
              ค้นหาจังหวัดหรืออำเภอ เช่น เชียงใหม่ แม่สาย หาดใหญ่ เขตจตุจักร
            </label>
            <Search
              strokeWidth={1.5}
              className="pointer-events-none absolute left-1 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]"
              aria-hidden="true"
            />
            <input
              id="global-location-search"
              type="text"
              role="combobox"
              aria-expanded={dropdownOpen && query.trim().length > 0}
              aria-controls="global-location-listbox"
              aria-activedescendant={
                activeIndex >= 0 && searchGroups.flat[activeIndex]
                  ? searchGroups.flat[activeIndex].id
                  : undefined
              }
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
                setActiveIndex(-1);
              }}
              onKeyDown={(e) => {
                const total = searchGroups.flat.length;
                if (e.key === 'ArrowDown' && total > 0) {
                  e.preventDefault();
                  setDropdownOpen(true);
                  setActiveIndex((prev) => (prev + 1) % total);
                } else if (e.key === 'ArrowUp' && total > 0) {
                  e.preventDefault();
                  setActiveIndex((prev) => (prev <= 0 ? total - 1 : prev - 1));
                } else if (e.key === 'Enter' && activeIndex >= 0 && searchGroups.flat[activeIndex]) {
                  e.preventDefault();
                  handleSelectResult(searchGroups.flat[activeIndex]);
                } else if (e.key === 'Escape') {
                  setDropdownOpen(false);
                  setActiveIndex(-1);
                }
              }}
              placeholder="ค้นหาจังหวัด หรืออำเภอ..."
              className="h-9 w-full border-b border-[#C7C3B9] bg-transparent pl-7 pr-6 text-[14px] text-[#1C1917] placeholder:text-[#78716C] focus:border-[#1C1917] focus:outline-none transition-colors"
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setDropdownOpen(false);
                  setActiveIndex(-1);
                }}
                aria-label="ล้างคำค้นหา"
                className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-[#57534E] hover:text-[#1C1917]"
              >
                <X strokeWidth={1.5} className="h-3.5 w-3.5" />
              </button>
            )}

            {dropdownOpen && query.trim().length > 0 && (
              <div
                id="global-location-listbox"
                role="listbox"
                aria-label="ผลการค้นหาจังหวัดและอำเภอ"
                className="atlas-callout absolute right-0 sm:left-0 sm:right-0 top-full z-50 mt-1.5 w-72 sm:w-auto max-h-80 overflow-y-auto py-1 text-[#1C1917]"
              >
                {searchGroups.flat.length === 0 ? (
                  <p className="px-3 py-2.5 text-[13px] text-[#57534E]">
                    ไม่พบจังหวัดหรืออำเภอที่ตรงกับ "{query}"
                  </p>
                ) : (
                  <>
                    {searchGroups.provinces.length > 0 && (
                      <div role="group" aria-label="จังหวัด">
                        <p className="px-3 py-1.5 text-[13px] font-semibold text-[#57534E] bg-[#FAF9F6] border-b border-[#EDEAE3]">
                          จังหวัด (ดูบนแผนที่)
                        </p>
                        {searchGroups.provinces.map((item, idx) => {
                          if (item.kind !== 'province') return null;
                          const highlighted = activeIndex === idx;
                          return (
                            <button
                              key={item.id}
                              id={item.id}
                              role="option"
                              aria-selected={highlighted}
                              type="button"
                              onClick={() => handleSelectResult(item)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[14px] ${
                                highlighted ? 'bg-[#F3F2EE]' : 'hover:bg-[#FAF9F6]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-3.5 w-[3px] shrink-0"
                                  style={{ backgroundColor: item.dotColor }}
                                  aria-hidden="true"
                                />
                                <span className="truncate font-semibold text-[#1C1917]">{item.label}</span>
                                <span className="text-[13px] text-[#57534E] shrink-0">{item.sublabel}</span>
                              </div>
                              <span className="font-mono-data shrink-0 text-xs font-semibold text-[#1C1917]">
                                {item.scoreText}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {searchGroups.districts.length > 0 && (
                      <div role="group" aria-label="อำเภอและเขต">
                        <p className="px-3 py-1.5 text-[13px] font-semibold text-[#57534E] bg-[#FAF9F6] border-y border-[#EDEAE3]">
                          อำเภอ/เขต (เปิดแบบบันทึกคะแนน)
                        </p>
                        {searchGroups.districts.map((item, dIdx) => {
                          if (item.kind !== 'district') return null;
                          const flatIdx = searchGroups.provinces.length + dIdx;
                          const highlighted = activeIndex === flatIdx;
                          return (
                            <button
                              key={item.id}
                              id={item.id}
                              role="option"
                              aria-selected={highlighted}
                              type="button"
                              onClick={() => handleSelectResult(item)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[14px] ${
                                highlighted ? 'bg-[#F3F2EE]' : 'hover:bg-[#FAF9F6]'
                              }`}
                            >
                              <span className="truncate font-semibold text-[#1C1917]">{item.label}</span>
                              <span className="shrink-0 text-[13px] text-[#57534E] tabular-nums">
                                {item.sublabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenOfficerPortal}
            className={`inline-flex min-h-[40px] sm:min-h-[38px] shrink-0 items-center gap-1.5 rounded-[2px] border px-3 text-[13px] font-semibold transition-colors ${
              authUser
                ? 'border-[#0F766E] bg-white text-[#0F766E] hover:bg-[#FAF9F6]'
                : 'border-[#1C1917] bg-white text-[#1C1917] hover:bg-[#1C1917] hover:text-white'
            }`}
          >
            {authUser ? (
              <>
                <span className="h-2 w-2 bg-[#0F766E] shrink-0" aria-hidden="true" />
                <span className="hidden md:inline max-w-[140px] truncate">
                  {authUser.districtNameTh ??
                    (authUser.provinceNameTh
                      ? authUser.provinceCode === '10'
                        ? 'ปภ.กทม.'
                        : `ปภ.จ.${authUser.provinceNameTh}`
                      : 'ส่วนกลาง ปภ.')}
                </span>
                <span className="md:hidden">เจ้าหน้าที่</span>
              </>
            ) : (
              <span>สำหรับเจ้าหน้าที่</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
