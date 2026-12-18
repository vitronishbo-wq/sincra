import { useMemo, useState } from 'react';
import { ANGOLA_PROJECTED_PROVINCES, ANGOLA_VIEWBOX } from '../data/angolaVectorMapData';
import { UNIT_TYPE_LABELS, type Province, type ProvinceId, type Unit } from '../types';
import {
  getProvinceBounds,
  resolveUnitMapPositions,
  type MapPositionSource,
} from '../utils/provinceGeometry';
import { formatUnitOptionLabel } from '../utils/unitCode';

interface AngolaMapProps {
  units: Unit[];
  provinces?: readonly Province[];
  selectedProvinceId: ProvinceId | 'ALL';
  selectedUnitId: string | null;
  allowedProvinceIds: ProvinceId[] | 'ALL';
  onSelectProvince: (provinceId: ProvinceId | 'ALL') => void;
  onSelectUnit: (unit: Unit) => void;
}

function sourceBadgeLabel(source: MapPositionSource): string {
  switch (source) {
    case 'GPS_VERIFIED':
      return 'GPS Verificado';
    case 'GPS_PROVISIONAL':
      return 'GPS Provisório';
    case 'PROVINCE_ESTIMATE':
      return 'Estimativa Provincial';
  }
}

export function AngolaMap({
  units,
  provinces,
  selectedProvinceId,
  selectedUnitId,
  allowedProvinceIds,
  onSelectProvince,
  onSelectUnit,
}: AngolaMapProps) {
  const [hoveredUnitId, setHoveredUnitId] = useState<string | null>(null);

  const provinceMap = useMemo(
    () => new Map((provinces ?? []).map((p) => [p.id, p])),
    [provinces]
  );

  const isProvinceAllowed = (pid: ProvinceId) =>
    allowedProvinceIds === 'ALL' || allowedProvinceIds.includes(pid);

  const activeViewBox = useMemo(() => {
    if (selectedProvinceId === 'ALL') return ANGOLA_VIEWBOX;
    return getProvinceBounds(selectedProvinceId).viewBox;
  }, [selectedProvinceId]);

  const unitCountsByProvince = useMemo(() => {
    const map = new Map<ProvinceId, number>();
    for (const u of units) {
      map.set(u.provinceId, (map.get(u.provinceId) ?? 0) + 1);
    }
    return map;
  }, [units]);

  const unitMarkerMap = useMemo(() => {
    const allMarkers = new Map<
      string,
      { unit: Unit; x: number; y: number; source: MapPositionSource }
    >();
    const provincesToPlot =
      selectedProvinceId === 'ALL'
        ? ANGOLA_PROJECTED_PROVINCES.map((p) => p.provinceId)
        : [selectedProvinceId];

    for (const pid of provincesToPlot) {
      const resolved = resolveUnitMapPositions(units, pid);
      for (const u of units) {
        if (u.provinceId !== pid) continue;
        const pos = resolved.get(u.id);
        if (pos) {
          allMarkers.set(u.id, { unit: u, ...pos });
        }
      }
    }
    return allMarkers;
  }, [selectedProvinceId, units]);

  const hoveredMarker = hoveredUnitId ? unitMarkerMap.get(hoveredUnitId) : null;
  const isZoomed = selectedProvinceId !== 'ALL';
  const markerScale = isZoomed ? 0.55 : 1;

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      <div className="px-3 sm:px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-semibold text-[#13233D] truncate">
            Mapa Territorial de Angola ({provinces && provinces.length > 0 ? provinces.length : ANGOLA_PROJECTED_PROVINCES.length} Províncias)
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {selectedProvinceId === 'ALL'
              ? 'Vista Nacional · Seleccione uma província ou unidade'
              : `Foco Provincial: ${
                  provinceMap.get(selectedProvinceId)?.name ??
                  ANGOLA_PROJECTED_PROVINCES.find((p) => p.provinceId === selectedProvinceId)?.name ??
                  selectedProvinceId
                }`}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedProvinceId !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectProvince('ALL')}
              className="min-h-[32px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#13233D] hover:bg-slate-100"
            >
              Ver Angola
            </button>
          )}
        </div>
      </div>

      <div className="relative bg-[#EFF5FB] p-2 sm:p-3">
        <svg
          viewBox={activeViewBox}
          role="img"
          aria-label="Mapa vectorial das 21 províncias de Angola e unidades policiais"
          className="w-full h-[230px] sm:h-[310px] lg:h-[380px] select-none"
          preserveAspectRatio="xMidYMid meet"
        >
          {/* Polígonos das 21 províncias (Lei n.º 14/24) */}
          {ANGOLA_PROJECTED_PROVINCES.map((prov) => {
            const allowed = isProvinceAllowed(prov.provinceId);
            const isSelected = selectedProvinceId === prov.provinceId;
            const count = unitCountsByProvince.get(prov.provinceId) ?? 0;

            return (
              <g
                key={prov.provinceId}
                onClick={() => {
                  if (allowed) {
                    onSelectProvince(isSelected ? 'ALL' : prov.provinceId);
                  }
                }}
                className={allowed ? 'cursor-pointer' : 'cursor-not-allowed'}
              >
                <path
                  d={prov.pathD}
                  fill={
                    !allowed
                      ? '#E2E8F0'
                      : isSelected
                        ? '#CFE2FA'
                        : count > 0
                          ? prov.fillColor
                          : '#F8FAFC'
                  }
                  stroke={isSelected ? '#13294B' : allowed ? '#64748B' : '#CBD5E1'}
                  strokeWidth={isSelected ? 1.8 * markerScale : 0.9 * markerScale}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  opacity={allowed ? 1 : 0.55}
                >
                  <title>
                    {provinceMap.get(prov.provinceId)?.name ?? prov.name} ({provinceMap.get(prov.provinceId)?.code ?? prov.code}) — {count} unidade(s)
                  </title>
                </path>

                {(!isZoomed || isSelected) && (
                  <text
                    x={prov.center[0]}
                    y={prov.center[1] + (count > 0 ? 9 * markerScale : 2 * markerScale)}
                    textAnchor="middle"
                    fontSize={isZoomed ? 7.5 : 6.8}
                    fontWeight={isSelected ? 700 : 600}
                    fill={allowed ? '#13294B' : '#94A3B8'}
                    pointerEvents="none"
                  >
                    {provinceMap.get(prov.provinceId)?.code ?? prov.code}
                  </text>
                )}
              </g>
            );
          })}

          {/* Marcadores das unidades (Prioridade 1. GPS Verificado > 2. GPS Provisório > 3. Estimativa) */}
          {Array.from(unitMarkerMap.values()).map(({ unit, x, y, source }) => {
            const isSelected = unit.id === selectedUnitId;
            const radius = (isSelected ? 6.5 : 4.8) * markerScale;
            const fillColor =
              source === 'GPS_VERIFIED'
                ? '#15803D'
                : source === 'GPS_PROVISIONAL'
                  ? '#D97706'
                  : '#13294B';

            return (
              <g
                key={unit.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectUnit(unit);
                }}
                onMouseEnter={() => setHoveredUnitId(unit.id)}
                onMouseLeave={() => setHoveredUnitId((prev) => (prev === unit.id ? null : prev))}
                className="cursor-pointer"
              >
                {isSelected && (
                  <circle
                    cx={x}
                    cy={y}
                    r={radius * 1.75}
                    fill="none"
                    stroke="#1D63DC"
                    strokeWidth={1.6 * markerScale}
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={radius}
                  fill={fillColor}
                  stroke="#FFFFFF"
                  strokeWidth={1.2 * markerScale}
                  strokeDasharray={source === 'PROVINCE_ESTIMATE' ? `${2 * markerScale}` : undefined}
                >
                  <title>
                    {formatUnitOptionLabel(unit)} · {UNIT_TYPE_LABELS[unit.tipoUnidade]} ({sourceBadgeLabel(source)})
                  </title>
                </circle>
              </g>
            );
          })}
        </svg>

        {hoveredMarker && (
          <div className="pointer-events-none absolute left-3 bottom-3 max-w-[260px] rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 shadow-sm text-xs">
            <div className="font-semibold text-[#13233D] truncate">
              {formatUnitOptionLabel(hoveredMarker.unit)}
            </div>
            <div className="text-[11px] text-slate-600 truncate">
              {UNIT_TYPE_LABELS[hoveredMarker.unit.tipoUnidade]} · {hoveredMarker.unit.provincia}
            </div>
            <div className="text-[10px] font-medium text-slate-500">
              {sourceBadgeLabel(hoveredMarker.source)}
            </div>
          </div>
        )}
      </div>

      {/* Legenda compacta (3 prioridades de localização) */}
      <div className="px-3 sm:px-4 py-2 border-t border-slate-100 bg-white flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#15803D] inline-block" aria-hidden="true" />
          GPS Verificado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D97706] inline-block" aria-hidden="true" />
          GPS Provisório
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-full bg-[#13294B] border border-dashed border-white inline-block"
            aria-hidden="true"
          />
          Estimativa (Centro Provincial)
        </span>
      </div>
    </div>
  );
}
