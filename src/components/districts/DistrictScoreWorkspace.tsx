import { useEffect, useMemo, useState } from 'react';
import { Lock, Search, X } from 'lucide-react';
import { HAZARD_CATALOG, HAZARD_IDS } from '../../data/hazardCatalog.ts';
import {
  CAPACITY_INDICATORS,
  EXPOSURE_INDICATORS,
  VULNERABILITY_INDICATORS,
} from '../../data/indicatorCatalog.ts';
import { PROVINCE_BY_CODE, PROVINCES_RISK_DATA } from '../../data/provincesRiskData.ts';
import {
  CAPACITY_LEVEL_STYLES,
  REGION6_LABELS,
  REGION_FILTER_OPTIONS,
  RISK_LEVEL_STYLES,
} from '../../data/riskPalette.ts';
import {
  DISTRICT_BY_CODE,
  DISTRICTS_BY_PROVINCE,
  THAILAND_DISTRICTS_CATALOG,
} from '../../data/thailandDistrictsCatalog.ts';
import {
  DISTRICT_GEO_CLASS_LABELS_TH,
  VARIABLE_RUBRICS,
  type VariableKey,
} from '../../data/variableRubricCatalog.ts';
import {
  aggregateDistrictsToProvince,
  evaluateDistrictMetrics,
} from '../../domain/districtRollup.ts';
import { clampScore, computeProvinceHevc, round2, scoreToRiskLevel } from '../../domain/riskCalculator.ts';
import {
  buildFallbackDistrictCatalogSummary,
  buildFallbackProvinceDistricts,
} from '../../services/districtFallback.ts';
import {
  fetchDistrictsCatalog,
  fetchProvinceDistricts,
  fetchProvinceProgress,
  submitDistrictChange,
} from '../../services/riskApi.ts';
import type {
  AuthUser,
  DistrictCatalogSummaryItem,
  DistrictEvaluation,
  DistrictGeoClass,
  DistrictMetricsPayload,
  ProvinceProgressResponse,
  ProvinceRiskRecord,
  RegionFilterKey,
  ReportingPeriod,
} from '../../types/index.ts';
import { RiskBadge } from '../common/RiskBadge.tsx';

interface DistrictScoreWorkspaceProps {
  periods: readonly ReportingPeriod[];
  activePeriodId: string;
  provincesData: readonly ProvinceRiskRecord[];
  initialProvinceCode: string | null;
  initialDistrictCode: string | null;
  authUser: AuthUser | null;
  csrfToken: string | null;
  dbConnected: boolean;
  sandboxMetricsByDistrict: Readonly<Record<string, DistrictMetricsPayload>>;
  onUpdateSandboxDistrict: (districtCode: string, metrics: DistrictMetricsPayload | null) => void;
  onClearAllSandbox: () => void;
  onChangePeriod: (periodId: string) => void;
  onOpenOfficerLoginForDistrict: (provinceCode: string, districtCode: string) => void;
  onOpenOfficerQueue: () => void;
  onJumpToProvinceOnMap: (provinceCode: string) => void;
  onDataMutated: (selectPeriodId?: string) => Promise<void>;
  onProvinceDistrictsLoaded: (provinceCode: string, districts: readonly DistrictEvaluation[]) => void;
  onAnnounce: (msg: string) => void;
}

type EntryMode = 'sandbox' | 'officer';
type PillarTab = 'H' | 'E' | 'V' | 'C';

function cloneMetrics(m: DistrictMetricsPayload): DistrictMetricsPayload {
  return {
    hazards: { ...m.hazards },
    exposureIndicators: { ...m.exposureIndicators },
    vulnerabilityIndicators: { ...m.vulnerabilityIndicators },
    capacityIndicators: { ...m.capacityIndicators },
  };
}

function countDiffsByPillar(
  base: DistrictMetricsPayload,
  draft: DistrictMetricsPayload,
): { H: number; E: number; V: number; C: number; total: number; maxDelta: number } {
  let H = 0;
  let E = 0;
  let V = 0;
  let C = 0;
  let maxDelta = 0;

  for (const id of HAZARD_IDS) {
    const b = base.hazards[id];
    const a = draft.hazards[id];
    if (b !== null && a !== null) {
      const diff = Math.abs(a - b);
      if (diff >= 0.005) {
        H += 1;
        if (diff > maxDelta) maxDelta = diff;
      }
    }
  }
  for (const ind of EXPOSURE_INDICATORS) {
    const diff = Math.abs(draft.exposureIndicators[ind.id] - base.exposureIndicators[ind.id]);
    if (diff >= 0.005) {
      E += 1;
      if (diff > maxDelta) maxDelta = diff;
    }
  }
  for (const ind of VULNERABILITY_INDICATORS) {
    const diff = Math.abs(draft.vulnerabilityIndicators[ind.id] - base.vulnerabilityIndicators[ind.id]);
    if (diff >= 0.005) {
      V += 1;
      if (diff > maxDelta) maxDelta = diff;
    }
  }
  for (const ind of CAPACITY_INDICATORS) {
    const diff = Math.abs(draft.capacityIndicators[ind.id] - base.capacityIndicators[ind.id]);
    if (diff >= 0.005) {
      C += 1;
      if (diff > maxDelta) maxDelta = diff;
    }
  }
  return { H, E, V, C, total: H + E + V + C, maxDelta: round2(maxDelta) };
}

function hasFlatlineScores(draft: DistrictMetricsPayload): boolean {
  const vals: number[] = [];
  for (const id of HAZARD_IDS) {
    const v = draft.hazards[id];
    if (v !== null) vals.push(v);
  }
  for (const ind of EXPOSURE_INDICATORS) vals.push(draft.exposureIndicators[ind.id]);
  for (const ind of VULNERABILITY_INDICATORS) vals.push(draft.vulnerabilityIndicators[ind.id]);
  for (const ind of CAPACITY_INDICATORS) vals.push(draft.capacityIndicators[ind.id]);
  if (vals.length === 0) return false;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  return max - min < 0.05;
}

const GEO_FILTER_OPTIONS: readonly { key: 'all' | DistrictGeoClass; labelTh: string }[] = [
  { key: 'all', labelTh: 'ทุกพื้นที่' },
  { key: 'metro', labelTh: 'เขตเมือง' },
  { key: 'coastal', labelTh: 'ชายฝั่ง' },
  { key: 'mountain', labelTh: 'ภูเขา' },
  { key: 'river_basin', labelTh: 'ลุ่มน้ำ' },
  { key: 'rural', labelTh: 'ชนบท' },
];

export function DistrictScoreWorkspace({
  periods,
  activePeriodId,
  provincesData,
  initialProvinceCode,
  initialDistrictCode,
  authUser,
  csrfToken,
  dbConnected,
  sandboxMetricsByDistrict,
  onUpdateSandboxDistrict,
  onClearAllSandbox,
  onChangePeriod,
  onOpenOfficerLoginForDistrict,
  onOpenOfficerQueue,
  onJumpToProvinceOnMap,
  onDataMutated,
  onProvinceDistrictsLoaded,
  onAnnounce,
}: DistrictScoreWorkspaceProps) {
  const defaultDistrictCode = useMemo(() => {
    if (initialDistrictCode && DISTRICT_BY_CODE[initialDistrictCode]) return initialDistrictCode;
    if (initialProvinceCode && DISTRICTS_BY_PROVINCE[initialProvinceCode]?.[0]) {
      return DISTRICTS_BY_PROVINCE[initialProvinceCode][0].code;
    }
    if (authUser?.districtCode && DISTRICT_BY_CODE[authUser.districtCode]) {
      return authUser.districtCode;
    }
    return '5001'; // อำเภอเมืองเชียงใหม่
  }, [initialDistrictCode, initialProvinceCode, authUser]);

  const [entryMode, setEntryMode] = useState<EntryMode>(authUser ? 'officer' : 'sandbox');
  const [selectedDistrictCode, setSelectedDistrictCode] = useState<string>(defaultDistrictCode);
  const [regionFilter, setRegionFilter] = useState<RegionFilterKey>('all');
  const [provinceFilter, setProvinceFilter] = useState<string>(
    DISTRICT_BY_CODE[defaultDistrictCode]?.provinceCode ?? 'all',
  );
  const [geoFilter, setGeoFilter] = useState<'all' | DistrictGeoClass>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'modified' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [activePillar, setActivePillar] = useState<PillarTab>('H');
  const [openRubricKey, setOpenRubricKey] = useState<VariableKey | null>(null);

  const [catalogItems, setCatalogItems] = useState<DistrictCatalogSummaryItem[]>(() =>
    buildFallbackDistrictCatalogSummary(activePeriodId),
  );
  const [provinceDistrictsMap, setProvinceDistrictsMap] = useState<
    Record<string, readonly DistrictEvaluation[]>
  >({});
  const [officerDraft, setOfficerDraft] = useState<DistrictMetricsPayload | null>(null);
  const [reasonTh, setReasonTh] = useState('');
  const [referenceDoc, setReferenceDoc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [provinceProgress, setProvinceProgress] = useState<ProvinceProgressResponse | null>(null);

  useEffect(() => {
    if (initialDistrictCode && DISTRICT_BY_CODE[initialDistrictCode]) {
      setSelectedDistrictCode(initialDistrictCode);
      setProvinceFilter(DISTRICT_BY_CODE[initialDistrictCode].provinceCode);
    } else if (initialProvinceCode && DISTRICTS_BY_PROVINCE[initialProvinceCode]?.[0]) {
      setProvinceFilter(initialProvinceCode);
      setSelectedDistrictCode(DISTRICTS_BY_PROVINCE[initialProvinceCode][0].code);
    }
  }, [initialProvinceCode, initialDistrictCode]);

  useEffect(() => {
    if (authUser) {
      setEntryMode('officer');
      if (authUser.districtCode && DISTRICT_BY_CODE[authUser.districtCode]) {
        setSelectedDistrictCode(authUser.districtCode);
        setProvinceFilter(authUser.provinceCode ?? 'all');
      } else if (authUser.provinceCode && DISTRICTS_BY_PROVINCE[authUser.provinceCode]?.[0]) {
        setProvinceFilter(authUser.provinceCode);
        setSelectedDistrictCode(DISTRICTS_BY_PROVINCE[authUser.provinceCode][0].code);
      }
    }
  }, [authUser]);

  useEffect(() => {
    let cancelled = false;
    fetchDistrictsCatalog(activePeriodId)
      .then((res) => {
        if (!cancelled && res.districts.length > 0) {
          setCatalogItems(res.districts);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCatalogItems(buildFallbackDistrictCatalogSummary(activePeriodId));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activePeriodId]);

  const selectedDistrictMeta = DISTRICT_BY_CODE[selectedDistrictCode] ?? THAILAND_DISTRICTS_CATALOG[0];
  const selectedProvinceCode = selectedDistrictMeta.provinceCode;
  const selectedProvinceBase =
    provincesData.find((p) => p.dopaCode === selectedProvinceCode) ??
    PROVINCE_BY_CODE[selectedProvinceCode];

  useEffect(() => {
    let cancelled = false;
    fetchProvinceDistricts(selectedProvinceCode, activePeriodId)
      .then((res) => {
        if (cancelled) return;
        setProvinceDistrictsMap((prev) => ({ ...prev, [selectedProvinceCode]: res.districts }));
        onProvinceDistrictsLoaded(selectedProvinceCode, res.districts);
      })
      .catch(() => {
        if (cancelled) return;
        const fb = buildFallbackProvinceDistricts(selectedProvinceCode, activePeriodId);
        setProvinceDistrictsMap((prev) => ({ ...prev, [selectedProvinceCode]: fb }));
        onProvinceDistrictsLoaded(selectedProvinceCode, fb);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProvinceCode, activePeriodId, onProvinceDistrictsLoaded]);

  useEffect(() => {
    if (!authUser || !dbConnected) {
      setProvinceProgress(null);
      return;
    }
    let cancelled = false;
    fetchProvinceProgress(activePeriodId)
      .then((res) => {
        if (!cancelled) setProvinceProgress(res);
      })
      .catch(() => {
        if (!cancelled) setProvinceProgress(null);
      });
    return () => {
      cancelled = true;
    };
  }, [authUser, dbConnected, activePeriodId]);

  const currentProvinceDistricts = useMemo(() => {
    return (
      provinceDistrictsMap[selectedProvinceCode] ??
      buildFallbackProvinceDistricts(selectedProvinceCode, activePeriodId)
    );
  }, [provinceDistrictsMap, selectedProvinceCode, activePeriodId]);

  const selectedDistrictBaselineEval = useMemo(() => {
    return (
      currentProvinceDistricts.find((d) => d.district.code === selectedDistrictMeta.code) ??
      currentProvinceDistricts[0]
    );
  }, [currentProvinceDistricts, selectedDistrictMeta.code]);

  useEffect(() => {
    if (selectedDistrictBaselineEval) {
      setOfficerDraft(cloneMetrics(selectedDistrictBaselineEval.metrics));
      setSubmitFeedback(null);
    }
  }, [selectedDistrictBaselineEval]);

  const activePeriod = useMemo(
    () => periods.find((p) => p.periodId === activePeriodId) ?? periods[periods.length - 1],
    [periods, activePeriodId],
  );

  const workingMetrics: DistrictMetricsPayload | null = useMemo(() => {
    if (!selectedDistrictBaselineEval) return null;
    if (entryMode === 'sandbox') {
      return (
        sandboxMetricsByDistrict[selectedDistrictMeta.code] ?? selectedDistrictBaselineEval.metrics
      );
    }
    return officerDraft ?? selectedDistrictBaselineEval.metrics;
  }, [
    entryMode,
    sandboxMetricsByDistrict,
    selectedDistrictMeta.code,
    selectedDistrictBaselineEval,
    officerDraft,
  ]);

  const officerCanEditSelected = useMemo(() => {
    if (entryMode !== 'officer') return true;
    if (!authUser) return false;
    if (activePeriod?.status === 'locked') return false;
    if (authUser.role === 'district_officer') {
      return (
        authUser.districtCode === selectedDistrictMeta.code &&
        authUser.provinceCode === selectedDistrictMeta.provinceCode
      );
    }
    if (authUser.role === 'province_reviewer') {
      return authUser.provinceCode === selectedDistrictMeta.provinceCode;
    }
    return authUser.role === 'ddpm_central_admin';
  }, [entryMode, authUser, activePeriod, selectedDistrictMeta]);

  const liveImpact = useMemo(() => {
    if (!selectedDistrictBaselineEval || !workingMetrics || !selectedProvinceBase) return null;

    const districtAfter = evaluateDistrictMetrics(
      selectedDistrictMeta,
      selectedProvinceBase,
      activePeriodId,
      selectedDistrictBaselineEval.version,
      workingMetrics,
      selectedDistrictBaselineEval.updatedBy,
      selectedDistrictBaselineEval.updatedAt,
    );

    const beforeRows = currentProvinceDistricts.map((row) => ({
      district: row.district,
      metrics: row.metrics,
    }));
    const afterRows = currentProvinceDistricts.map((row) => ({
      district: row.district,
      metrics:
        row.district.code === selectedDistrictMeta.code
          ? workingMetrics
          : entryMode === 'sandbox' && sandboxMetricsByDistrict[row.district.code]
            ? sandboxMetricsByDistrict[row.district.code]
            : row.metrics,
    }));

    const provBeforeRec = aggregateDistrictsToProvince(selectedProvinceBase, beforeRows);
    const provAfterRec = aggregateDistrictsToProvince(selectedProvinceBase, afterRows);
    const provBeforeBd = computeProvinceHevc(provBeforeRec, 'composite');
    const provAfterBd = computeProvinceHevc(provAfterRec, 'composite');

    const provBeforeR = provBeforeBd.ddpmScore ?? 1.0;
    const provAfterR = provAfterBd.ddpmScore ?? 1.0;
    const districtBeforeR = selectedDistrictBaselineEval.ddpmScore;
    const districtAfterR = districtAfter.ddpmScore;
    const districtBreakdown = computeProvinceHevc(
      {
        ...selectedProvinceBase,
        hazards: Object.fromEntries(
          HAZARD_IDS.map((h) => [
            h,
            {
              score: workingMetrics.hazards[h],
              applicable: workingMetrics.hazards[h] !== null,
            },
          ]),
        ) as ProvinceRiskRecord['hazards'],
        exposureIndicators: workingMetrics.exposureIndicators,
        vulnerabilityIndicators: workingMetrics.vulnerabilityIndicators,
        capacityIndicators: workingMetrics.capacityIndicators,
      },
      'composite',
    );

    const diffSummary = countDiffsByPillar(selectedDistrictBaselineEval.metrics, workingMetrics);
    const flatline = hasFlatlineScores(workingMetrics);
    const districtDeltaR = round2(districtAfterR - districtBeforeR);
    const provDeltaR = round2(provAfterR - provBeforeR);
    const requiresEvidence = diffSummary.maxDelta >= 1.5 || Math.abs(districtDeltaR) >= 0.8;
    const softJumpHint = !requiresEvidence && diffSummary.maxDelta >= 0.8;

    return {
      districtBefore: selectedDistrictBaselineEval,
      districtAfter,
      districtDeltaR,
      guardrailApplied: districtBreakdown.guardrailApplied,
      guardrailFloor: districtBreakdown.guardrailFloor,
      provBeforeR,
      provAfterR,
      provBeforeLevel: scoreToRiskLevel(provBeforeR),
      provAfterLevel: scoreToRiskLevel(provAfterR),
      provDeltaR,
      diffSummary,
      flatline,
      requiresEvidence,
      softJumpHint,
    };
  }, [
    selectedDistrictBaselineEval,
    workingMetrics,
    selectedProvinceBase,
    selectedDistrictMeta,
    activePeriodId,
    currentProvinceDistricts,
    entryMode,
    sandboxMetricsByDistrict,
  ]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogItems.filter((item) => {
      const prov = PROVINCE_BY_CODE[item.provinceCode];
      if (regionFilter !== 'all' && prov) {
        const matchReg =
          regionFilter === 'bma6' ? prov.isBma6 : prov.region6 === regionFilter;
        if (!matchReg) return false;
      }
      if (provinceFilter !== 'all' && item.provinceCode !== provinceFilter) return false;
      if (geoFilter !== 'all' && item.geoClass !== geoFilter) return false;
      if (statusFilter === 'modified') {
        const inSandbox = Boolean(sandboxMetricsByDistrict[item.code]);
        if (!inSandbox && !item.isModifiedFromBaseline) return false;
      }
      if (statusFilter === 'pending' && item.pendingCount === 0) return false;
      if (q) {
        const matchText =
          item.fullNameTh.toLowerCase().includes(q) ||
          item.nameTh.toLowerCase().includes(q) ||
          item.provinceNameTh.toLowerCase().includes(q) ||
          item.nameEn.toLowerCase().includes(q) ||
          item.code.includes(q);
        if (!matchText) return false;
      }
      return true;
    });
  }, [
    catalogItems,
    regionFilter,
    provinceFilter,
    geoFilter,
    statusFilter,
    searchQuery,
    sandboxMetricsByDistrict,
  ]);

  const sortedProvincesForDropdown = useMemo(
    () =>
      [...PROVINCES_RISK_DATA]
        .filter((p) => {
          if (regionFilter === 'all') return true;
          return regionFilter === 'bma6' ? p.isBma6 : p.region6 === regionFilter;
        })
        .sort((a, b) => a.nameTh.localeCompare(b.nameTh, 'th')),
    [regionFilter],
  );

  const coastalProvinceHasCoastalDistrict = useMemo(
    () => currentProvinceDistricts.some((d) => d.district.geoClass === 'coastal'),
    [currentProvinceDistricts],
  );

  const handleSetVariableValue = (
    group: PillarTab,
    key: VariableKey,
    rawVal: number,
  ) => {
    if (!workingMetrics || !officerCanEditSelected) return;
    const clamped = round2(clampScore(rawVal));
    const next = cloneMetrics(workingMetrics);
    if (group === 'H') {
      next.hazards[key as keyof DistrictMetricsPayload['hazards']] = clamped;
    } else if (group === 'E') {
      next.exposureIndicators[key as keyof DistrictMetricsPayload['exposureIndicators']] = clamped;
    } else if (group === 'V') {
      next.vulnerabilityIndicators[key as keyof DistrictMetricsPayload['vulnerabilityIndicators']] = clamped;
    } else {
      next.capacityIndicators[key as keyof DistrictMetricsPayload['capacityIndicators']] = clamped;
    }

    if (entryMode === 'sandbox') {
      onUpdateSandboxDistrict(selectedDistrictMeta.code, next);
    } else {
      setOfficerDraft(next);
    }
  };

  const handleResetDistrict = () => {
    if (!selectedDistrictBaselineEval) return;
    if (entryMode === 'sandbox') {
      onUpdateSandboxDistrict(selectedDistrictMeta.code, null);
    } else {
      setOfficerDraft(cloneMetrics(selectedDistrictBaselineEval.metrics));
    }
    setSubmitFeedback(null);
  };

  const handleResetCurrentPillar = () => {
    if (!selectedDistrictBaselineEval || !workingMetrics) return;
    const base = selectedDistrictBaselineEval.metrics;
    const next: DistrictMetricsPayload = {
      hazards: activePillar === 'H' ? { ...base.hazards } : { ...workingMetrics.hazards },
      exposureIndicators:
        activePillar === 'E'
          ? { ...base.exposureIndicators }
          : { ...workingMetrics.exposureIndicators },
      vulnerabilityIndicators:
        activePillar === 'V'
          ? { ...base.vulnerabilityIndicators }
          : { ...workingMetrics.vulnerabilityIndicators },
      capacityIndicators:
        activePillar === 'C'
          ? { ...base.capacityIndicators }
          : { ...workingMetrics.capacityIndicators },
    };
    if (entryMode === 'sandbox') {
      onUpdateSandboxDistrict(selectedDistrictMeta.code, next);
    } else {
      setOfficerDraft(next);
    }
  };

  const handleCopyPreviousPeriod = async () => {
    const idx = periods.findIndex((p) => p.periodId === activePeriodId);
    if (idx <= 0) return;
    const prevPeriodId = periods[idx - 1].periodId;
    try {
      const res = await fetchProvinceDistricts(selectedProvinceCode, prevPeriodId);
      const found = res.districts.find((d) => d.district.code === selectedDistrictMeta.code);
      if (found) {
        if (entryMode === 'sandbox') {
          onUpdateSandboxDistrict(selectedDistrictMeta.code, cloneMetrics(found.metrics));
        } else {
          setOfficerDraft(cloneMetrics(found.metrics));
        }
        onAnnounce(`คัดลอกคะแนน${selectedDistrictMeta.fullNameTh}จากงวด ${periods[idx - 1].labelTh} แล้ว`);
        return;
      }
    } catch {
      // fallback จากข้อมูลในเครื่อง
    }
    const fb = buildFallbackProvinceDistricts(selectedProvinceCode, prevPeriodId).find(
      (d) => d.district.code === selectedDistrictMeta.code,
    );
    if (fb) {
      if (entryMode === 'sandbox') {
        onUpdateSandboxDistrict(selectedDistrictMeta.code, cloneMetrics(fb.metrics));
      } else {
        setOfficerDraft(cloneMetrics(fb.metrics));
      }
    }
  };

  const handleImportSandboxToOfficer = () => {
    const sb = sandboxMetricsByDistrict[selectedDistrictMeta.code];
    if (sb) {
      setOfficerDraft(cloneMetrics(sb));
      setSubmitFeedback({
        kind: 'success',
        text: `นำค่าที่ทดลองกรอกไว้ของ${selectedDistrictMeta.fullNameTh}มาใส่ในฟอร์มส่งคำขอเรียบร้อยแล้ว`,
      });
    }
  };

  const handleOfficerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || !csrfToken || !workingMetrics || !liveImpact) return;
    if (liveImpact.diffSummary.total === 0) {
      setSubmitFeedback({ kind: 'error', text: 'ยังไม่มีรายการตัวแปรที่เปลี่ยนแปลงจากค่าปัจจุบัน' });
      return;
    }
    if (liveImpact.requiresEvidence && (reasonTh.trim().length < 20 || referenceDoc.trim().length < 3)) {
      setSubmitFeedback({
        kind: 'error',
        text: 'มีการเปลี่ยนคะแนนก้าวกระโดด (ตั้งแต่ 1.50 คะแนนหรือความเสี่ยงสุทธิเปลี่ยนตั้งแต่ 0.80) กรุณาระบุเหตุผลอย่างน้อย 20 ตัวอักษรและเลขที่หนังสืออ้างอิง',
      });
      return;
    }

    setSubmitting(true);
    setSubmitFeedback(null);
    try {
      await submitDistrictChange(
        selectedDistrictMeta.code,
        {
          periodId: activePeriodId,
          metrics: workingMetrics,
          reasonTh: reasonTh.trim(),
          referenceDoc: referenceDoc.trim(),
        },
        csrfToken,
      );
      setReasonTh('');
      setReferenceDoc('');
      setSubmitFeedback({
        kind: 'success',
        text: `ส่งคำขอปรับปรุงคะแนน${selectedDistrictMeta.fullNameTh}เข้าสู่ระบบฐานข้อมูลแล้ว รอผู้ตรวจสอบ ปภ.จังหวัดอนุมัติ`,
      });
      onAnnounce(`ส่งคำขอปรับปรุงคะแนน${selectedDistrictMeta.fullNameTh}เรียบร้อยแล้ว`);
      await onDataMutated(activePeriodId);
      fetchDistrictsCatalog(activePeriodId)
        .then((res) => setCatalogItems(res.districts))
        .catch(() => {});
      fetchProvinceProgress(activePeriodId)
        .then((res) => setProvinceProgress(res))
        .catch(() => {});
    } catch (err) {
      setSubmitFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอปรับปรุงข้อมูลได้',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const sandboxCount = Object.keys(sandboxMetricsByDistrict).length;
  const provTitle =
    selectedProvinceBase?.dopaCode === '10'
      ? selectedProvinceBase.nameTh
      : `จังหวัด${selectedProvinceBase?.nameTh ?? ''}`;
  const isPrevPeriodAvailable = periods.findIndex((p) => p.periodId === activePeriodId) > 0;
  const hasSandboxForSelected = Boolean(sandboxMetricsByDistrict[selectedDistrictMeta.code]);

  // แถวตารางกรอกคะแนนราชการ: Desktop เป็นแถวเดียวกระชับ (md+) / Mobile เรียง 2 บรรทัดกดง่าย (<md)
  const renderScoreRow = (cfg: {
    group: PillarTab;
    key: VariableKey;
    titleTh: string;
    weightPct: number;
    baseVal: number | null;
    curVal: number | null;
    lockedNa?: boolean;
    extraNote?: string;
  }) => {
    const isCap = cfg.group === 'C';
    const rubric = VARIABLE_RUBRICS[cfg.key];
    const rubricOpen = openRubricKey === cfg.key;
    const diff =
      cfg.baseVal !== null && cfg.curVal !== null ? round2(cfg.curVal - cfg.baseVal) : 0;
    const isDirty = Math.abs(diff) >= 0.005;
    const isBigJump = Math.abs(diff) >= 1.5;

    const rowAccentClass = isBigJump
      ? 'border-l-[#D97706]'
      : isDirty
        ? isCap
          ? 'border-l-[#0D9488]'
          : 'border-l-[#0C2340]'
        : 'border-l-transparent';

    const deltaTextClass = isCap
      ? diff > 0
        ? 'text-[#115E59]'
        : 'text-[#B45309]'
      : diff < 0
        ? 'text-[#115E59]'
        : 'text-[#B91C1C]';

    const isLocked = cfg.lockedNa || cfg.curVal === null;

    return (
      <div
        key={cfg.key}
        className={`border-l-[3px] bg-white transition-colors ${rowAccentClass}`}
      >
        <div className="px-4 py-2.5 md:grid md:grid-cols-[minmax(0,1fr)_54px_168px_72px_54px] xl:grid-cols-[minmax(0,1fr)_54px_168px_104px_72px_54px] md:items-center md:gap-2.5">
          {/* คอลัมน์ 1: ชื่อตัวแปร น้ำหนัก และลิงก์เกณฑ์ประเมิน */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[13px] font-semibold text-[#111827] leading-snug">
                {cfg.titleTh}
              </span>
              <span className="text-xs text-[#526071] tabular-nums">{cfg.weightPct}%</span>
              {rubric && (
                <button
                  type="button"
                  onClick={() => setOpenRubricKey(rubricOpen ? null : cfg.key)}
                  aria-expanded={rubricOpen}
                  className={`text-xs font-medium underline underline-offset-2 transition-colors ${
                    rubricOpen
                      ? 'text-[#0C2340]'
                      : 'text-[#526071] hover:text-[#0C2340]'
                  }`}
                >
                  {rubricOpen ? 'ซ่อนเกณฑ์' : 'เกณฑ์'}
                </button>
              )}
            </div>
            {cfg.extraNote && (
              <p className="mt-0.5 text-xs text-[#526071] leading-snug">{cfg.extraNote}</p>
            )}
            {/* แสดงค่าฐานและผลต่างแบบย่อบนหน้าจอมือถือ */}
            {!isLocked && cfg.baseVal !== null && (
              <div className="mt-1 flex items-center gap-2 text-xs text-[#526071] tabular-nums md:hidden">
                <span>ฐาน {cfg.baseVal.toFixed(2)}</span>
                {isDirty && (
                  <span className={`font-semibold ${deltaTextClass}`}>
                    ({diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)})
                  </span>
                )}
              </div>
            )}
          </div>

          {cfg.lockedNa || cfg.curVal === null ? (
            <div className="mt-2 md:mt-0 md:col-span-4 xl:col-span-5 flex items-center justify-between md:justify-end gap-2 text-xs text-[#526071]">
              <span>N/A — จังหวัดไร้ชายฝั่งทะเลเปิด</span>
              <Lock className="h-3.5 w-3.5 text-[#526071] shrink-0" aria-hidden="true" />
            </div>
          ) : (
            <>
              {/* คอลัมน์ 2: ค่าฐาน (แสดงบน md+) */}
              <div className="hidden md:block text-right text-xs text-[#526071] tabular-nums">
                {cfg.baseVal !== null ? cfg.baseVal.toFixed(2) : '—'}
              </div>

              {/* คอลัมน์ 3: ปุ่มกด 1–5 แบบติดกัน (มือถือเต็มความกว้าง min-h 40px) */}
              <div className="mt-2.5 md:mt-0 flex items-center gap-2 md:block">
                <div
                  role="group"
                  aria-label={`เลือกคะแนนหลัก ${cfg.titleTh}`}
                  className="grid flex-1 grid-cols-5 overflow-hidden rounded-[2px] border border-[#CBD3DC] divide-x divide-[#CBD3DC] bg-white md:w-[168px]"
                >
                  {[1, 2, 3, 4, 5].map((preset) => {
                    const st = isCap
                      ? CAPACITY_LEVEL_STYLES[preset as 1 | 2 | 3 | 4 | 5]
                      : RISK_LEVEL_STYLES[preset as 1 | 2 | 3 | 4 | 5];
                    const active = Math.round(cfg.curVal!) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={!officerCanEditSelected}
                        onClick={() => handleSetVariableValue(cfg.group, cfg.key, preset)}
                        aria-pressed={active}
                        className={`min-h-[40px] md:min-h-0 md:h-8 text-xs font-semibold tabular-nums transition-colors disabled:opacity-45 ${
                          active
                            ? 'font-bold'
                            : 'bg-white text-[#334155] hover:bg-[#F1F5F9]'
                        }`}
                        style={
                          active
                            ? {
                                backgroundColor: st.badgeBg,
                                color: st.badgeText,
                              }
                            : undefined
                        }
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {/* ช่องพิมพ์ตัวเลขบนมือถือ (วางข้างปุ่ม 1-5) */}
                <input
                  type="number"
                  aria-label={`คะแนน ${cfg.titleTh}`}
                  min={1}
                  max={5}
                  step={0.05}
                  disabled={!officerCanEditSelected}
                  value={cfg.curVal}
                  onChange={(e) => {
                    const parsed = parseFloat(e.target.value);
                    if (Number.isFinite(parsed)) {
                      handleSetVariableValue(cfg.group, cfg.key, parsed);
                    }
                  }}
                  onBlur={(e) => {
                    const parsed = parseFloat(e.target.value);
                    handleSetVariableValue(
                      cfg.group,
                      cfg.key,
                      Number.isFinite(parsed) ? parsed : cfg.baseVal ?? 3.0,
                    );
                  }}
                  className="h-10 w-[72px] shrink-0 rounded-[2px] border border-[#CBD3DC] bg-white px-2 text-right text-sm font-bold text-[#0C2340] tabular-nums focus:border-[#0C2340] disabled:bg-[#F1F5F9] md:hidden"
                />
              </div>

              {/* แถบเลื่อนละเอียดบนมือถือ (บรรทัดล่าง) */}
              <div className="mt-2 md:hidden">
                <input
                  type="range"
                  aria-label={`แถบเลื่อนคะแนน ${cfg.titleTh}`}
                  min={1}
                  max={5}
                  step={0.05}
                  disabled={!officerCanEditSelected}
                  value={cfg.curVal}
                  onChange={(e) =>
                    handleSetVariableValue(cfg.group, cfg.key, parseFloat(e.target.value))
                  }
                  className={`atlas-range w-full disabled:opacity-45 ${
                    isCap ? 'atlas-range-cap' : ''
                  }`}
                />
              </div>

              {/* คอลัมน์ 4: แถบเลื่อนละเอียด (xl+) */}
              <div className="hidden xl:flex xl:items-center">
                <input
                  type="range"
                  aria-label={`แถบเลื่อนคะแนน ${cfg.titleTh}`}
                  min={1}
                  max={5}
                  step={0.05}
                  disabled={!officerCanEditSelected}
                  value={cfg.curVal}
                  onChange={(e) =>
                    handleSetVariableValue(cfg.group, cfg.key, parseFloat(e.target.value))
                  }
                  className={`atlas-range w-[104px] disabled:opacity-45 ${
                    isCap ? 'atlas-range-cap' : ''
                  }`}
                />
              </div>

              {/* คอลัมน์ 5: ช่องพิมพ์ตัวเลขแบบตารางบัญชี (md+) */}
              <div className="hidden md:block">
                <input
                  type="number"
                  aria-label={`คะแนน ${cfg.titleTh}`}
                  min={1}
                  max={5}
                  step={0.05}
                  disabled={!officerCanEditSelected}
                  value={cfg.curVal}
                  onChange={(e) => {
                    const parsed = parseFloat(e.target.value);
                    if (Number.isFinite(parsed)) {
                      handleSetVariableValue(cfg.group, cfg.key, parsed);
                    }
                  }}
                  onBlur={(e) => {
                    const parsed = parseFloat(e.target.value);
                    handleSetVariableValue(
                      cfg.group,
                      cfg.key,
                      Number.isFinite(parsed) ? parsed : cfg.baseVal ?? 3.0,
                    );
                  }}
                  className="h-8 w-[72px] rounded-[2px] border border-[#CBD3DC] bg-white px-2 text-right text-[13px] font-bold text-[#0C2340] tabular-nums focus:border-[#0C2340] disabled:bg-[#F1F5F9]"
                />
              </div>

              {/* คอลัมน์ 6: ผลต่างจากค่าฐาน (md+) */}
              <div className="hidden md:block text-right text-xs font-semibold tabular-nums">
                {isDirty ? (
                  <span className={deltaTextClass}>
                    {diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                  </span>
                ) : (
                  <span className="text-[#94A3B8]">—</span>
                )}
              </div>
            </>
          )}
        </div>

        {/* แถวเกณฑ์ประเมินแบบขยายเต็มความกว้างเมื่อกด "เกณฑ์" */}
        {rubricOpen && rubric && (
          <div className="border-t border-[#E5E9EE] bg-[#FAF9F7] px-4 py-3 text-xs leading-relaxed space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0C2340]">
                เกณฑ์แนะนำการให้คะแนน 1–5 · แหล่งข้อมูล: {rubric.agencyTh} ({rubric.rawDataTh})
              </span>
              <button
                type="button"
                onClick={() => setOpenRubricKey(null)}
                aria-label="ปิดเกณฑ์แนะนำ"
                className="inline-flex items-center gap-1 text-[#526071] hover:text-[#111827]"
              >
                <span>ปิด</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 text-[#334155]">
              <div>
                <strong className="text-[#111827]">ระดับ 1 (1.00–1.79):</strong> {rubric.level1Th}
              </div>
              <div>
                <strong className="text-[#111827]">ระดับ 3 (2.60–3.39):</strong> {rubric.level3Th}
              </div>
              <div>
                <strong className="text-[#111827]">ระดับ 5 (4.20–5.00):</strong> {rubric.level5Th}
              </div>
            </div>
            {rubric.noteTh && <p className="text-[#115E59] font-medium">{rubric.noteTh}</p>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* แถบหัวเรื่องและโหมดการทำงาน */}
      <section className="atlas-plate overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#0C2340] leading-snug">
              แบบบันทึกและประเมินคะแนนรายอำเภอทั้งประเทศ (928 อำเภอ/เขต)
            </h2>
            <p className="text-xs text-[#526071] mt-0.5">
              ครบทุกอำเภอและเขตใน 77 จังหวัด · 23 ตัวแปรหลัก (ภัยคุกคาม 10 · ความล่อแหลม 4 · ความเปราะบาง 4 · ศักยภาพ 5)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="เลือกโหมดการกรอกคะแนน"
              className="inline-flex overflow-hidden rounded-[3px] border border-[#CBD3DC] divide-x divide-[#CBD3DC] bg-white"
            >
              <button
                type="button"
                onClick={() => setEntryMode('sandbox')}
                aria-pressed={entryMode === 'sandbox'}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                  entryMode === 'sandbox'
                    ? 'bg-[#0C2340] text-white'
                    : 'bg-white text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                ทดลองคำนวณ (928 แห่ง)
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('officer')}
                aria-pressed={entryMode === 'officer'}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                  entryMode === 'officer'
                    ? 'bg-[#0C2340] text-white'
                    : 'bg-white text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                บันทึกฐานข้อมูล (เจ้าหน้าที่)
              </button>
            </div>

            {periods.length > 0 && (
              <select
                aria-label="เลือกงวดข้อมูลสำหรับกรอกคะแนน"
                value={activePeriodId}
                onChange={(e) => onChangePeriod(e.target.value)}
                className="h-8 rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 text-xs font-semibold text-[#0C2340] tabular-nums focus:border-[#0C2340]"
              >
                {periods.map((p) => (
                  <option key={p.periodId} value={p.periodId}>
                    {p.labelTh} {p.status === 'locked' ? '(ปิดงวด)' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* แถบสถานะโหมดปัจจุบัน (เส้นขอบซ้ายสีเฉพาะ ไม่ใช้พื้นหลังพาสเทล) */}
        {entryMode === 'sandbox' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E9EE] border-l-[3px] border-l-[#0D9488] bg-[#FAF9F7] px-4 sm:px-5 py-2.5 text-xs text-[#334155]">
            <p>
              <strong className="text-[#0C2340]">โหมดทดลองคำนวณ:</strong> เลือกอำเภอใดก็ได้จากทั้ง 928 แห่งเพื่อปรับคะแนนตัวแปร
              ผลลัพธ์จะอัปเดตบนแผนที่ 77 จังหวัดทันที โดยบันทึกไว้เฉพาะในเบราว์เซอร์นี้ (ยังไม่กระทบฐานข้อมูลกลาง)
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {sandboxCount > 0 && (
                <button
                  type="button"
                  onClick={onClearAllSandbox}
                  className="rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] tabular-nums"
                >
                  ล้างค่าทดลอง ({sandboxCount} แห่ง)
                </button>
              )}
              <button
                type="button"
                onClick={() => onJumpToProvinceOnMap(selectedProvinceCode)}
                className="rounded-[3px] border border-[#0C2340] bg-white px-3 py-1 text-xs font-semibold text-[#0C2340] hover:bg-[#0C2340] hover:text-white transition-colors"
              >
                ดูผลบนแผนที่
              </button>
            </div>
          </div>
        ) : !authUser ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E9EE] border-l-[3px] border-l-[#0C2340] bg-[#FAF9F7] px-4 sm:px-5 py-2.5 text-xs text-[#334155]">
            <p>
              <strong className="text-[#0C2340]">โหมดบันทึกฐานข้อมูลกลาง:</strong> ต้องยืนยันตัวตน 2 ชั้นตามเขตอำนาจอำเภอ/จังหวัด
              (รองรับบัญชีสาธิตครบทั้ง 928 อำเภอและ 77 จังหวัด)
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenOfficerLoginForDistrict(selectedProvinceCode, selectedDistrictMeta.code)
              }
              className="rounded-[3px] bg-[#0C2340] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16355B] shrink-0 transition-colors"
            >
              เข้าสู่ระบบเจ้าหน้าที่สำหรับ{selectedDistrictMeta.fullNameTh}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E9EE] border-l-[3px] border-l-[#0D9488] bg-[#FAF9F7] px-4 sm:px-5 py-2.5 text-xs text-[#334155]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                ผู้ปฏิบัติงาน: <strong className="text-[#0C2340]">{authUser.displayNameTh}</strong> ({authUser.positionTh})
              </span>
              {provinceProgress && (
                <span className="font-semibold text-[#115E59] tabular-nums">
                  ปรับปรุงแล้ว {provinceProgress.updatedDistricts}/{provinceProgress.totalDistricts} แห่ง ({provinceProgress.completionPct.toFixed(0)}%)
                  {provinceProgress.pendingDistricts > 0
                    ? ` · รอตรวจ ${provinceProgress.pendingDistricts}`
                    : ''}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenOfficerQueue}
              className="rounded-[3px] border border-[#0C2340] bg-white px-3 py-1 text-xs font-semibold text-[#0C2340] hover:bg-[#0C2340] hover:text-white transition-colors"
            >
              คิวอนุมัติและประวัติตรวจสอบ
            </button>
          </div>
        )}
      </section>

      {/* โครงสร้าง 2 คอลัมน์: ซ้ายสารบบ 928 อำเภอ | ขวาแบบบันทึก 23 ตัวแปร */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* ซ้าย: สารบบ 77 จังหวัด 928 อำเภอ/เขต */}
        <aside
          aria-label="สารบบ 928 อำเภอและเขตทั่วประเทศ"
          className="atlas-plate lg:col-span-4 xl:col-span-3 lg:sticky lg:top-[104px] flex flex-col overflow-hidden max-h-[calc(100vh-120px)]"
        >
          <div className="border-b border-[#D4DAE1] p-3 space-y-2 bg-[#FAF9F7]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#0C2340] tabular-nums">
                สารบบอำเภอ/เขต ({filteredCatalog.length} / 928)
              </span>
              {(provinceFilter !== 'all' ||
                regionFilter !== 'all' ||
                searchQuery ||
                geoFilter !== 'all' ||
                statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setRegionFilter('all');
                    setProvinceFilter('all');
                    setGeoFilter('all');
                    setStatusFilter('all');
                    setSearchQuery('');
                    setVisibleLimit(40);
                  }}
                  className="font-semibold text-[#0C2340] underline underline-offset-2"
                >
                  แสดงทั้งหมด
                </button>
              )}
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#526071]"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="ค้นหาชื่ออำเภอ เขต จังหวัด หรือรหัส 4 หลัก"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(40);
                }}
                placeholder="ค้นหาอำเภอ เขต จังหวัด รหัส..."
                className="h-8 w-full rounded-[3px] border border-[#CBD3DC] bg-white pl-8 pr-2.5 text-xs text-[#111827] placeholder:text-[#64748B] focus:border-[#0C2340]"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="กรองตามภูมิภาค"
                value={regionFilter}
                onChange={(e) => {
                  setRegionFilter(e.target.value as RegionFilterKey);
                  setProvinceFilter('all');
                  setVisibleLimit(40);
                }}
                className="h-8 rounded-[3px] border border-[#CBD3DC] bg-white px-2 text-xs text-[#111827] focus:border-[#0C2340]"
              >
                {REGION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.labelTh.replace('ทุกภูมิภาค (77 จังหวัด)', 'ทุกภาค (77 จว.)')}
                  </option>
                ))}
              </select>

              <select
                aria-label="เลือกจังหวัด"
                value={provinceFilter}
                onChange={(e) => {
                  const nextProv = e.target.value;
                  setProvinceFilter(nextProv);
                  setVisibleLimit(60);
                  if (nextProv !== 'all' && DISTRICTS_BY_PROVINCE[nextProv]?.[0]) {
                    setSelectedDistrictCode(DISTRICTS_BY_PROVINCE[nextProv][0].code);
                  }
                }}
                className="h-8 rounded-[3px] border border-[#CBD3DC] bg-white px-2 text-xs text-[#111827] focus:border-[#0C2340]"
              >
                <option value="all">ทุกจังหวัด (77)</option>
                {sortedProvincesForDropdown.map((p) => (
                  <option key={p.dopaCode} value={p.dopaCode}>
                    {p.nameTh} ({(DISTRICTS_BY_PROVINCE[p.dopaCode] ?? []).length})
                  </option>
                ))}
              </select>
            </div>

            {/* ตัวกรองลักษณะพื้นที่และรายการที่ปรับค่าแล้ว (ขอบเส้นบาง ไม่ใช้ pill) */}
            <div className="flex flex-wrap items-center gap-1">
              {GEO_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setGeoFilter(opt.key)}
                  aria-pressed={geoFilter === opt.key}
                  className={`rounded-[2px] border px-2 py-0.5 text-xs font-medium transition-colors ${
                    geoFilter === opt.key
                      ? 'border-[#0C2340] bg-[#0C2340] text-white'
                      : 'border-[#CBD3DC] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {opt.labelTh}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setStatusFilter((s) => (s === 'modified' ? 'all' : 'modified'))}
                aria-pressed={statusFilter === 'modified'}
                className={`rounded-[2px] border px-2 py-0.5 text-xs font-medium transition-colors ${
                  statusFilter === 'modified'
                    ? 'border-[#0F766E] bg-[#0F766E] text-white'
                    : 'border-[#CBD3DC] bg-white text-[#115E59] hover:bg-[#F1F5F9]'
                }`}
              >
                ปรับค่าแล้ว
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#E5E9EE]">
            {filteredCatalog.slice(0, visibleLimit).map((item) => {
              const selected = item.code === selectedDistrictMeta.code;
              const isInSandbox = Boolean(sandboxMetricsByDistrict[item.code]);
              const isAssigned =
                authUser?.role === 'district_officer' && authUser.districtCode === item.code;
              const riskStyle = RISK_LEVEL_STYLES[item.ddpmLevel];
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => setSelectedDistrictCode(item.code)}
                  className={`flex w-full items-center justify-between gap-2 border-l-[3px] px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-l-[#0C2340] bg-[#F1F5F9]'
                      : isAssigned
                        ? 'border-l-[#0D9488] bg-white hover:bg-[#F8F7F4]'
                        : 'border-l-transparent bg-white hover:bg-[#F8F7F4]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-[1px]"
                        style={{ backgroundColor: riskStyle.mapFill }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13px] font-semibold text-[#111827]">
                        {item.fullNameTh}
                      </span>
                      {isInSandbox && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#0D9488]"
                          title="ปรับค่าในโหมดทดลองแล้ว"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#526071] truncate tabular-nums">
                      {item.provinceCode === '10' ? item.provinceNameTh : `จ.${item.provinceNameTh}`} ·{' '}
                      {item.code}
                      {item.pendingCount > 0 ? ' · รอตรวจ' : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[#0C2340] tabular-nums">
                    {item.ddpmScore.toFixed(2)}
                  </span>
                </button>
              );
            })}

            {filteredCatalog.length > visibleLimit && (
              <div className="p-2.5 text-center bg-[#FAF9F7]">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + 60)}
                  className="rounded-[3px] border border-[#CBD3DC] bg-white px-3 py-1 text-xs font-semibold text-[#0C2340] hover:bg-[#F1F5F9] tabular-nums"
                >
                  แสดงเพิ่มอีก ({filteredCatalog.length - visibleLimit} แห่งที่เหลือ)
                </button>
              </div>
            )}

            {filteredCatalog.length === 0 && (
              <p className="p-6 text-center text-xs text-[#526071]">
                ไม่พบอำเภอหรือเขตตามเงื่อนไขที่เลือก
              </p>
            )}
          </div>
        </aside>

        {/* ขวา: แถบผลกระทบสด 2 ระดับ + ตารางกรอกคะแนนราชการ 23 ตัวแปร */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {liveImpact && workingMetrics && selectedDistrictBaselineEval && (
            <>
              {/* แถบสรุปผลคำนวณสด 2 ระดับ (1 แผ่นแบ่งเส้นกลาง 1px) */}
              <div className="atlas-plate overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D4DAE1] px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <h3 className="text-lg sm:text-xl font-bold text-[#0C2340] leading-tight">
                        {selectedDistrictMeta.fullNameTh}
                      </h3>
                      <span className="text-xs font-semibold text-[#526071] tabular-nums">
                        รหัส {selectedDistrictMeta.code}
                      </span>
                      <span className="text-xs text-[#526071]">
                        · {DISTRICT_GEO_CLASS_LABELS_TH[selectedDistrictMeta.geoClass]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#526071]">
                      {provTitle} ({REGION6_LABELS[selectedProvinceBase.region6]}) · รวม{' '}
                      {currentProvinceDistricts.length}{' '}
                      {selectedProvinceCode === '10' ? 'เขต' : 'อำเภอ'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {entryMode === 'officer' && officerCanEditSelected && hasSandboxForSelected && (
                      <button
                        type="button"
                        onClick={handleImportSandboxToOfficer}
                        className="rounded-[3px] border border-[#0D9488] bg-white px-2.5 py-1 text-xs font-semibold text-[#115E59] hover:bg-[#F1F5F9]"
                      >
                        ดึงค่าที่ทดลองกรอกไว้
                      </button>
                    )}
                    {isPrevPeriodAvailable && officerCanEditSelected && (
                      <button
                        type="button"
                        onClick={handleCopyPreviousPeriod}
                        className="rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9]"
                      >
                        คัดลอกงวดก่อน
                      </button>
                    )}
                    {liveImpact.diffSummary.total > 0 && officerCanEditSelected && (
                      <button
                        type="button"
                        onClick={handleResetDistrict}
                        className="rounded-[3px] border border-[#CBD3DC] bg-white px-2.5 py-1 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9]"
                      >
                        คืนค่าฐาน
                      </button>
                    )}
                  </div>
                </div>

                {/* แบ่ง 2 ช่องด้วยเส้นกั้น 1px: ซ้าย = อำเภอที่เลือก | ขวา = จังหวัดต้นสังกัด */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#D4DAE1]">
                  {/* ช่องซ้าย: คะแนนระดับอำเภอ */}
                  <div className="px-4 py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#526071]">
                        ระดับ{selectedProvinceCode === '10' ? 'เขต' : 'อำเภอ'} (เดิม → ใหม่)
                      </span>
                      <RiskBadge level={liveImpact.districtAfter.ddpmLevel} size="sm" compact />
                    </div>
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-sm text-[#526071]">
                        {liveImpact.districtBefore.ddpmScore.toFixed(2)}
                      </span>
                      <span className="text-[#94A3B8]">→</span>
                      <span className="text-2xl font-bold text-[#0C2340] leading-none">
                        {liveImpact.districtAfter.ddpmScore.toFixed(2)}
                      </span>
                      {Math.abs(liveImpact.districtDeltaR) >= 0.01 && (
                        <span
                          className={`text-xs font-bold ${
                            liveImpact.districtDeltaR < 0 ? 'text-[#115E59]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {liveImpact.districtDeltaR > 0
                            ? `+${liveImpact.districtDeltaR.toFixed(2)}`
                            : liveImpact.districtDeltaR.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-4 gap-2 border-t border-[#E5E9EE] pt-2 text-xs tabular-nums">
                      <div>
                        <span className="text-[#526071]">ภัย </span>
                        <strong className="text-[#111827]">
                          {liveImpact.districtAfter.hazardCompositeScore.toFixed(2)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#526071]">ล่อแหลม </span>
                        <strong className="text-[#111827]">
                          {liveImpact.districtAfter.exposureScore.toFixed(2)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#526071]">เปราะบาง </span>
                        <strong className="text-[#111827]">
                          {liveImpact.districtAfter.vulnerabilityScore.toFixed(2)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#115E59]">ศักยภาพ </span>
                        <strong className="text-[#115E59]">
                          {liveImpact.districtAfter.capacityScore.toFixed(2)}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* ช่องขวา: ผลรวมระดับจังหวัดต้นสังกัด */}
                  <div className="px-4 py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#526071]">
                        ผลรวมระดับจังหวัด ({provTitle})
                      </span>
                      <RiskBadge level={liveImpact.provAfterLevel} size="sm" compact />
                    </div>
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-sm text-[#526071]">
                        {liveImpact.provBeforeR.toFixed(2)}
                      </span>
                      <span className="text-[#94A3B8]">→</span>
                      <span className="text-2xl font-bold text-[#0C2340] leading-none">
                        {liveImpact.provAfterR.toFixed(2)}
                      </span>
                      {Math.abs(liveImpact.provDeltaR) >= 0.01 && (
                        <span
                          className={`text-xs font-bold ${
                            liveImpact.provDeltaR < 0 ? 'text-[#115E59]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {liveImpact.provDeltaR > 0
                            ? `+${liveImpact.provDeltaR.toFixed(2)}`
                            : liveImpact.provDeltaR.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <p className="border-t border-[#E5E9EE] pt-2 text-xs text-[#526071] leading-snug">
                      {liveImpact.provBeforeLevel !== liveImpact.provAfterLevel ? (
                        <strong className="text-[#9A3412]">
                          ระดับจังหวัดเปลี่ยน: ระดับ {liveImpact.provBeforeLevel} (
                          {RISK_LEVEL_STYLES[liveImpact.provBeforeLevel].shortLabelTh}) → ระดับ{' '}
                          {liveImpact.provAfterLevel} (
                          {RISK_LEVEL_STYLES[liveImpact.provAfterLevel].shortLabelTh})
                        </strong>
                      ) : (
                        'คำนวณรวมจากทุกอำเภอในจังหวัดด้วยเกณฑ์ถ่วงน้ำหนัก 7 รูปแบบตามลักษณะข้อมูล'
                      )}
                    </p>
                  </div>
                </div>

                {/* แถบแจ้งเตือนเชิงกฎ (เส้นขอบซ้ายสีเฉพาะ ไม่ใช้กล่องสีพาสเทล) */}
                {liveImpact.guardrailApplied && (
                  <div className="border-t border-[#E5E9EE] border-l-[3px] border-l-[#D97706] bg-white px-4 py-2 text-xs text-[#334155]">
                    <strong className="text-[#9A3412]">เกณฑ์เฝ้าระวังขั้นต่ำ:</strong> ภัยคุกคามสูงมาก ระบบคงคะแนนเฝ้าระวังขั้นต่ำไว้ที่{' '}
                    <strong className="text-[#111827] tabular-nums">
                      {liveImpact.guardrailFloor.toFixed(2)}
                    </strong>
                  </div>
                )}
                {liveImpact.requiresEvidence && (
                  <div className="border-t border-[#E5E9EE] border-l-[3px] border-l-[#D97706] bg-white px-4 py-2 text-xs text-[#334155]">
                    <strong className="text-[#9A3412]">เกณฑ์ตรวจการเปลี่ยนแปลงก้าวกระโดด:</strong> มีตัวแปรเปลี่ยนตั้งแต่ 1.50 คะแนน หรือความเสี่ยงสุทธิเปลี่ยนตั้งแต่ 0.80 หากส่งบันทึกฐานข้อมูลต้องระบุเหตุผลอย่างน้อย 20 ตัวอักษรและเลขที่หนังสืออ้างอิง
                  </div>
                )}
                {liveImpact.softJumpHint && (
                  <div className="border-t border-[#E5E9EE] border-l-[3px] border-l-[#526071] bg-white px-4 py-2 text-xs text-[#526071]">
                    มีตัวแปรเปลี่ยนตั้งแต่ 0.80 คะแนนขึ้นไป แนะนำแนบแหล่งข้อมูลอ้างอิงเพื่อความสะดวกในการตรวจสอบ
                  </div>
                )}
                {liveImpact.flatline && (
                  <div className="border-t border-[#E5E9EE] border-l-[3px] border-l-[#526071] bg-white px-4 py-2 text-xs text-[#526071]">
                    คะแนนทุกตัวแปรมีค่าใกล้เคียงกันทั้งหมด กรุณาตรวจทานความแตกต่างของแต่ละด้านก่อนยืนยัน
                  </div>
                )}

                {entryMode === 'officer' && authUser && !officerCanEditSelected && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E9EE] border-l-[3px] border-l-[#526071] bg-[#FAF9F7] px-4 py-2 text-xs text-[#334155]">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5 text-[#526071] shrink-0" aria-hidden="true" />
                      {activePeriod?.status === 'locked'
                        ? `งวด ${activePeriod.labelTh} ถูกปิดงวดแล้ว ไม่สามารถแก้ไขย้อนหลังได้`
                        : `อ่านอย่างเดียว: บัญชีของท่านมีสิทธิ์บันทึกข้อมูลเฉพาะ${
                            authUser.districtNameTh ??
                            (authUser.provinceNameTh
                              ? `จังหวัด${authUser.provinceNameTh}`
                              : 'พื้นที่ที่ได้รับมอบหมาย')
                          }`}
                    </span>
                    {authUser.districtCode && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistrictCode(authUser.districtCode!);
                          setProvinceFilter(authUser.provinceCode ?? 'all');
                        }}
                        className="shrink-0 font-semibold text-[#0C2340] underline underline-offset-2"
                      >
                        ไปยังพื้นที่รับผิดชอบของท่าน
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* ตารางกรอกคะแนนราชการ 4 หมวด (H / E / V / C) */}
              <div className="atlas-plate overflow-hidden">
                {/* แถบเลือก 4 หมวดแบบขีดเส้นใต้ */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4DAE1] px-4">
                  <div
                    className="flex flex-wrap items-center gap-5 -mb-px"
                    role="tablist"
                    aria-label="หมวดตัวแปร 4 ปัจจัยความเสี่ยง"
                  >
                    {(
                      [
                        { id: 'H' as const, label: 'ภัยคุกคาม', total: 10, dirty: liveImpact.diffSummary.H },
                        { id: 'E' as const, label: 'ความล่อแหลม', total: 4, dirty: liveImpact.diffSummary.E },
                        { id: 'V' as const, label: 'ความเปราะบาง', total: 4, dirty: liveImpact.diffSummary.V },
                        { id: 'C' as const, label: 'ศักยภาพ', total: 5, dirty: liveImpact.diffSummary.C },
                      ] as const
                    ).map((tab) => {
                      const active = activePillar === tab.id;
                      const isCap = tab.id === 'C';
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActivePillar(tab.id)}
                          className={`border-b-2 py-2.5 text-xs sm:text-[13px] transition-colors tabular-nums ${
                            active
                              ? isCap
                                ? 'border-[#0D9488] font-bold text-[#115E59]'
                                : 'border-[#0C2340] font-bold text-[#0C2340]'
                              : 'border-transparent font-medium text-[#526071] hover:text-[#111827]'
                          }`}
                        >
                          {tab.label} ({tab.total})
                          {tab.dirty > 0 && (
                            <span
                              className={`ml-1.5 text-xs font-bold ${
                                isCap ? 'text-[#0F766E]' : 'text-[#0C2340]'
                              }`}
                            >
                              · แก้ {tab.dirty}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3 py-2 text-xs tabular-nums">
                    <span className="text-[#526071]">
                      ปรับแล้ว <strong className="text-[#111827]">{liveImpact.diffSummary.total}/23</strong> รายการ
                    </span>
                    {officerCanEditSelected && liveImpact.diffSummary[activePillar] > 0 && (
                      <button
                        type="button"
                        onClick={handleResetCurrentPillar}
                        className="font-semibold text-[#0C2340] underline underline-offset-2"
                      >
                        คืนค่าหมวดนี้
                      </button>
                    )}
                  </div>
                </div>

                {/* คำอธิบายทิศทางคะแนนของหมวดที่เลือก */}
                <div
                  className={`border-b border-[#E5E9EE] bg-[#FAF9F7] px-4 py-2 text-xs ${
                    activePillar === 'C'
                      ? 'border-l-[3px] border-l-[#0D9488] text-[#115E59]'
                      : 'text-[#526071]'
                  }`}
                >
                  {activePillar === 'C'
                    ? 'หมวดศักยภาพ (โทนสีมรกต): คะแนนยิ่งสูง (เข้าใกล้ 5.00) หมายถึงความพร้อมสูงขึ้น ซึ่งจะช่วยลดความเสี่ยงสุทธิของอำเภอและจังหวัด'
                    : 'คะแนนยิ่งสูง (เข้าใกล้ 5.00) หมายถึงระดับภัย ความล่อแหลม หรือความเปราะบางสูงขึ้น คลิก "เกณฑ์" ในแต่ละรายการเพื่อดูเกณฑ์ประเมิน 1–5 และหน่วยงานอ้างอิง'}
                </div>

                {/* หัวคอลัมน์ตาราง (แสดงเฉพาะเดสก์ท็อป md+) */}
                <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_54px_168px_72px_54px] xl:grid-cols-[minmax(0,1fr)_54px_168px_104px_72px_54px] items-center gap-2.5 border-b border-[#D4DAE1] bg-[#FAF9F7] px-4 py-2 text-xs font-semibold text-[#526071]">
                  <div>ตัวแปรและน้ำหนัก</div>
                  <div className="text-right">ค่าฐาน</div>
                  <div className="text-center">ระดับคะแนน (1–5)</div>
                  <div className="hidden xl:block text-center">ปรับละเอียด</div>
                  <div className="text-right">คะแนน</div>
                  <div className="text-right">ผลต่าง</div>
                </div>

                {/* แถวรายการตัวแปร */}
                <div className="divide-y divide-[#E5E9EE]">
                  {activePillar === 'H' &&
                    HAZARD_CATALOG.map((h) => {
                      const isInlandProv = selectedProvinceBase.coastalZone === 'inland';
                      const lockedNa = h.id === 'tsunami_coastal' && isInlandProv;
                      let extraNote: string | undefined;
                      if (h.id === 'tsunami_coastal' && !isInlandProv) {
                        if (selectedDistrictMeta.geoClass === 'coastal') {
                          extraNote =
                            'อำเภอพื้นที่ชายฝั่ง — ระบบนำคะแนนนี้ไปรวมสู่คะแนนสึนามิระดับจังหวัดโดยตรง';
                        } else if (coastalProvinceHasCoastalDistrict) {
                          extraNote =
                            'อำเภอตอนในของจังหวัดชายฝั่ง — ระบบคำนวณรวมจังหวัดจากอำเภอติดชายฝั่งเป็นหลัก';
                        }
                      }
                      return renderScoreRow({
                        group: 'H',
                        key: h.id,
                        titleTh: h.nameTh,
                        weightPct: Math.round(h.weight * 100),
                        baseVal: selectedDistrictBaselineEval.metrics.hazards[h.id],
                        curVal: workingMetrics.hazards[h.id],
                        lockedNa,
                        extraNote,
                      });
                    })}

                  {activePillar === 'E' &&
                    EXPOSURE_INDICATORS.map((ind) =>
                      renderScoreRow({
                        group: 'E',
                        key: ind.id,
                        titleTh: ind.nameTh,
                        weightPct: Math.round(ind.weight * 100),
                        baseVal: selectedDistrictBaselineEval.metrics.exposureIndicators[ind.id],
                        curVal: workingMetrics.exposureIndicators[ind.id],
                      }),
                    )}

                  {activePillar === 'V' &&
                    VULNERABILITY_INDICATORS.map((ind) =>
                      renderScoreRow({
                        group: 'V',
                        key: ind.id,
                        titleTh: ind.nameTh,
                        weightPct: Math.round(ind.weight * 100),
                        baseVal:
                          selectedDistrictBaselineEval.metrics.vulnerabilityIndicators[ind.id],
                        curVal: workingMetrics.vulnerabilityIndicators[ind.id],
                      }),
                    )}

                  {activePillar === 'C' &&
                    CAPACITY_INDICATORS.map((ind) =>
                      renderScoreRow({
                        group: 'C',
                        key: ind.id,
                        titleTh: ind.nameTh,
                        weightPct: Math.round(ind.weight * 100),
                        baseVal: selectedDistrictBaselineEval.metrics.capacityIndicators[ind.id],
                        curVal: workingMetrics.capacityIndicators[ind.id],
                      }),
                    )}
                </div>

                {/* ส่วนท้ายฟอร์มส่งคำขอ (เฉพาะโหมดบันทึกฐานข้อมูลเจ้าหน้าที่ที่มีสิทธิ์) */}
                {entryMode === 'officer' && authUser && officerCanEditSelected && (
                  <form
                    onSubmit={handleOfficerSubmit}
                    className="border-t border-[#D4DAE1] bg-[#FAF9F7] p-4 space-y-3"
                  >
                    <h4 className="text-sm font-bold text-[#0C2340]">
                      ส่งคำขอปรับปรุงข้อมูล{selectedDistrictMeta.fullNameTh}เข้าสู่ฐานข้อมูล (รอบ{' '}
                      {activePeriod?.labelTh})
                    </h4>

                    {submitFeedback && (
                      <div
                        className={`border border-[#D4DAE1] border-l-[3px] bg-white px-3.5 py-2 text-xs ${
                          submitFeedback.kind === 'success'
                            ? 'border-l-[#0D9488] text-[#115E59]'
                            : 'border-l-[#DC2626] text-[#991B1B]'
                        }`}
                      >
                        {submitFeedback.text}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="ws-reason"
                          className="block text-xs font-semibold text-[#334155] mb-1"
                        >
                          เหตุผลประกอบการปรับปรุงคะแนน{' '}
                          {liveImpact.requiresEvidence
                            ? '(บังคับอย่างน้อย 20 ตัวอักษร)'
                            : '(จำเป็น)'}
                        </label>
                        <input
                          id="ws-reason"
                          type="text"
                          required
                          minLength={liveImpact.requiresEvidence ? 20 : 5}
                          maxLength={500}
                          value={reasonTh}
                          onChange={(e) => setReasonTh(e.target.value)}
                          placeholder="เช่น ขยายสัญญาณ Cell Broadcast ครบทุกตำบล และปรับข้อมูลน้ำท่วมซ้ำตามรายงาน ปภ.อำเภอ"
                          className="h-9 w-full rounded-[3px] border border-[#CBD3DC] bg-white px-3 text-sm text-[#111827] focus:border-[#0C2340]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="ws-refdoc"
                          className="block text-xs font-semibold text-[#334155] mb-1"
                        >
                          เลขที่หนังสือ/เอกสารอ้างอิง{' '}
                          {liveImpact.requiresEvidence ? '(บังคับ)' : '(ถ้ามี)'}
                        </label>
                        <input
                          id="ws-refdoc"
                          type="text"
                          required={liveImpact.requiresEvidence}
                          minLength={liveImpact.requiresEvidence ? 3 : 0}
                          maxLength={120}
                          value={referenceDoc}
                          onChange={(e) => setReferenceDoc(e.target.value)}
                          placeholder="เช่น ชม 0021.1/ว 2401"
                          className="h-9 w-full rounded-[3px] border border-[#CBD3DC] bg-white px-3 text-sm text-[#111827] focus:border-[#0C2340]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <p className="text-xs text-[#526071]">
                        คำขอจะถูกส่งให้ผู้ตรวจสอบระดับจังหวัดพิจารณาอนุมัติก่อนประกาศใช้บนแผนที่สาธารณะ
                      </p>
                      <button
                        type="submit"
                        disabled={submitting || liveImpact.diffSummary.total === 0}
                        className="rounded-[3px] bg-[#0C2340] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-45 transition-colors tabular-nums"
                      >
                        {submitting
                          ? 'กำลังส่งคำขอ...'
                          : `ส่งคำขออนุมัติ (${liveImpact.diffSummary.total} รายการ)`}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
