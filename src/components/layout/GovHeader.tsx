import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Lock, Phone, Search, X } from 'lucide-react';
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

/**
 * ตราสัญลักษณ์ลายเส้นเรขาคณิตเฉพาะระบบแผนที่ความเสี่ยงประเทศไทย
 * ออกแบบแทนไอคอนสำเร็จรูปเพื่ออัตลักษณ์แบบสิ่งพิมพ์แผนที่ราชการ
 */
function AtlasInstitutionalEmblem() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="1.5" y="1.5" width="29" height="29" rx="1.5" stroke="#0C2340" strokeWidth="1.5" />
      <line x1="16" y1="5" x2="16" y2="27" stroke="#CBD3DC" strokeWidth="1" />
      <line x1="5" y1="16" x2="27" y2="16" stroke="#CBD3DC" strokeWidth="1" />
      <path d="M16 6.5L19.5 16L16 25.5L12.5 16L16 6.5Z" stroke="#0C2340" strokeWidth="1.35" />
      <path d="M16 6.5L19.5 16H12.5L16 6.5Z" fill="#0C2340" />
      <circle cx="16" cy="16" r="1.6" fill="#FFFFFF" />
    </svg>
  );
}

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
  const [bannerExpanded, setBannerExpanded] = useState(false);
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
          sublabel: `${provLabel} · รหัส ${d.code}`,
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
        dotColor: '#64748B',
        title: 'แสดงชุดค่าฐานจำลอง 77 จังหวัด 928 อำเภอในเครื่อง',
      };
    }
    if (storageMode === 'netlify-blobs-sqlite' || storageMode === 'local-sqlite') {
      return {
        label: 'ฐานข้อมูลถาวร 928 อำเภอ',
        dotColor: '#0D9488',
        title:
          storageMode === 'netlify-blobs-sqlite'
            ? 'เชื่อมต่อฐานข้อมูล SQLite พร้อมบันทึกถาวรผ่าน Netlify Blobs'
            : 'เชื่อมต่อฐานข้อมูล SQLite ในเครื่อง',
      };
    }
    return {
      label: 'ฐานข้อมูลสาธิตชั่วคราว',
      dotColor: '#D97706',
      title: 'ฐานข้อมูลทำงานในพื้นที่ชั่วคราวของเซิร์ฟเวอร์คลาวด์',
    };
  }, [dbConnected, storageMode]);

  return (
    <header className="md:sticky md:top-0 z-40 bg-white border-b border-[#D4DAE1]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:border focus:border-[#0C2340] focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#111827]"
      >
        ข้ามไปยังเนื้อหาหลักและแผนที่ความเสี่ยง
      </a>

      {/* เส้นคาดบนทางการ 3px */}
      <div className="h-[3px] w-full bg-[#0C2340]" aria-hidden="true" />

      {/* แถบเมตาดาต้าเอกสารราชการพื้นกระดาษอ่อน (ไร้สีกรมท่าเข้ม/ทอง) */}
      <div
        role="note"
        aria-label="ประกาศชี้แจงสถานะข้อมูลจำลองและฐานข้อมูล"
        className="bg-[#F8F7F4] border-b border-[#E5E9EE] text-[#526071]"
      >
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-1.5 text-xs">
          <p className={`${bannerExpanded ? '' : 'truncate'} min-w-0 leading-snug`}>
            <span className="font-semibold text-[#111827]">แผน ปภ. ชาติ พ.ศ. 2564-2570</span>
            {' · '}ค่าฐานจำลองเชิงสถิติ 77 จังหวัด 928 อำเภอ/เขต ใช้เพื่อการวางแผน มิใช่ประกาศแจ้งเตือนภัยขณะเกิดเหตุ
          </p>

          <div className="flex items-center gap-3 shrink-0 tabular-nums">
            <span
              title={storageStatus.title}
              className="hidden lg:inline-flex items-center gap-1.5 text-xs text-[#334155]"
            >
              <span
                className="h-2 w-2 rounded-[1px]"
                style={{ backgroundColor: storageStatus.dotColor }}
                aria-hidden="true"
              />
              <span>{storageStatus.label}</span>
            </span>

            <span className="hidden lg:inline text-[#CBD3DC]" aria-hidden="true">
              |
            </span>

            <a
              href="tel:1784"
              className="hidden sm:inline-flex items-center gap-1 font-semibold text-[#0C2340] hover:underline"
            >
              <Phone className="h-3.5 w-3.5 text-[#526071]" aria-hidden="true" />
              <span>สายด่วน ปภ. 1784</span>
            </a>

            <button
              type="button"
              onClick={() => setBannerExpanded((v) => !v)}
              className="sm:hidden inline-flex items-center gap-0.5 text-xs font-medium text-[#0C2340]"
              aria-expanded={bannerExpanded}
            >
              {bannerExpanded ? 'ย่อ' : 'รายละเอียด'}
              {bannerExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* แถบหัวเว็บพื้นขาวสไตล์ National Atlas */}
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 pt-2.5 pb-0 lg:py-0">
        {/* อัตลักษณ์ระบบ */}
        <div className="flex items-center gap-3 py-1 lg:py-2.5 min-w-0">
          <AtlasInstitutionalEmblem />
          <div className="min-w-0">
            <h1 className="truncate text-base sm:text-[17px] font-bold tracking-[-0.015em] leading-tight text-[#0C2340]">
              ระบบแผนที่ความเสี่ยงสาธารณภัยแห่งประเทศไทย
            </h1>
            <p className="hidden xl:block text-xs text-[#526071] leading-tight mt-0.5">
              อ้างอิงขอบเขต 77 จังหวัด กรมการปกครอง · 10 สาธารณภัย
            </p>
          </div>
        </div>

        {/* เมนูหลัก 3 มุมมองแบบแท็บขีดเส้นใต้ (ไร้ไอคอนตกแต่ง ไร้กล่องแคปซูล) */}
        <nav
          aria-label="มุมมองหลักของระบบ"
          className="order-3 lg:order-2 flex w-full lg:w-auto items-stretch gap-5 sm:gap-6 border-t border-[#E5E9EE] lg:border-t-0 overflow-x-auto no-scrollbar"
        >
          {(
            [
              { id: 'map' as const, label: 'แผนที่ความเสี่ยง', shortLabel: 'แผนที่' },
              { id: 'table' as const, label: 'ตาราง 77 จังหวัด', shortLabel: 'ตาราง 77 จว.' },
              { id: 'districts' as const, label: 'แบบบันทึก 928 อำเภอ', shortLabel: '928 อำเภอ' },
            ] as const
          ).map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex shrink-0 items-center gap-1.5 py-2.5 lg:py-4 text-sm font-semibold border-b-2 transition-colors ${
                  active
                    ? 'border-[#0C2340] text-[#0C2340]'
                    : 'border-transparent text-[#526071] hover:text-[#111827] hover:border-[#CBD3DC]'
                }`}
              >
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
                {item.id === 'districts' && sandboxEditCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-[2px] bg-[#0F766E] px-1 text-xs font-bold text-white tabular-nums">
                    {sandboxEditCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* ค้นหาจังหวัด/อำเภอ + ปุ่มเจ้าหน้าที่ */}
        <div className="order-2 lg:order-3 flex items-center gap-2 ml-auto lg:ml-0 py-1 lg:py-2">
          <div ref={searchBoxRef} className="relative w-44 sm:w-56 xl:w-64">
            <label htmlFor="global-location-search" className="sr-only">
              ค้นหาจังหวัดหรืออำเภอ เช่น เชียงใหม่ แม่สาย หาดใหญ่ เขตจตุจักร
            </label>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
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
              className="h-9 w-full rounded-[3px] border border-[#CBD3DC] bg-[#F8F7F4] pl-8 pr-7 text-xs sm:text-sm text-[#111827] placeholder:text-[#64748B] focus:bg-white focus:border-[#0C2340] transition-colors"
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
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#111827]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {dropdownOpen && query.trim().length > 0 && (
              <div
                id="global-location-listbox"
                role="listbox"
                aria-label="ผลการค้นหาจังหวัดและอำเภอ"
                className="atlas-callout absolute right-0 sm:left-0 sm:right-0 top-full z-50 mt-1 w-72 sm:w-auto max-h-80 overflow-y-auto py-1 text-[#111827]"
              >
                {searchGroups.flat.length === 0 ? (
                  <p className="px-3 py-2.5 text-xs text-[#526071]">
                    ไม่พบจังหวัดหรืออำเภอที่ตรงกับ "{query}"
                  </p>
                ) : (
                  <>
                    {searchGroups.provinces.length > 0 && (
                      <div role="group" aria-label="จังหวัด">
                        <p className="px-3 py-1 text-xs font-semibold text-[#526071] bg-[#F8F7F4] border-b border-[#E5E9EE]">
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
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                                highlighted ? 'bg-[#F1F5F9]' : 'hover:bg-[#F8F7F4]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                                  style={{ backgroundColor: item.dotColor }}
                                  aria-hidden="true"
                                />
                                <span className="truncate font-medium text-[#111827]">{item.label}</span>
                                <span className="text-xs text-[#526071] shrink-0">{item.sublabel}</span>
                              </div>
                              <span className="shrink-0 font-bold text-[#0C2340] tabular-nums text-xs">
                                {item.scoreText}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {searchGroups.districts.length > 0 && (
                      <div role="group" aria-label="อำเภอและเขต">
                        <p className="px-3 py-1 text-xs font-semibold text-[#526071] bg-[#F8F7F4] border-y border-[#E5E9EE]">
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
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                                highlighted ? 'bg-[#F1F5F9]' : 'hover:bg-[#F8F7F4]'
                              }`}
                            >
                              <span className="truncate font-medium text-[#111827]">{item.label}</span>
                              <span className="shrink-0 text-xs text-[#526071] tabular-nums">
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
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[3px] border px-3 text-xs font-semibold transition-colors ${
              authUser
                ? 'border-[#0D9488] bg-white text-[#115E59] hover:bg-[#F1F5F9]'
                : 'border-[#0C2340] bg-white text-[#0C2340] hover:bg-[#F1F5F9]'
            }`}
          >
            {authUser ? (
              <>
                <span className="h-2 w-2 rounded-[1px] bg-[#0D9488] shrink-0" aria-hidden="true" />
                <span className="hidden md:inline max-w-[135px] truncate">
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
              <>
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#526071]" aria-hidden="true" />
                <span>เจ้าหน้าที่</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
