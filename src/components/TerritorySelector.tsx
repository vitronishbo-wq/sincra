import { useMemo } from 'react';
import { OFFICIAL_PROVINCES_SEED } from '../data/angolaGeography';
import type { Commune, Municipality, Province, ProvinceId } from '../types';

interface TerritorySelectorProps {
  provinceId: ProvinceId;
  municipalityId: string | null;
  communeId: string | null;
  provinces?: Province[];
  municipalities: Municipality[];
  communes: Commune[];
  allowedProvinceIds: ProvinceId[] | 'ALL';
  disabled?: boolean;
  lockProvince?: boolean;
  lockMunicipality?: boolean;
  compactInheritedBadges?: boolean;
  onChange: (next: {
    provinceId: ProvinceId;
    municipalityId: string | null;
    communeId: string | null;
  }) => void;
}

export function TerritorySelector({
  provinceId,
  municipalityId,
  communeId,
  provinces,
  municipalities,
  communes,
  allowedProvinceIds,
  disabled = false,
  lockProvince = false,
  lockMunicipality = false,
  compactInheritedBadges = false,
  onChange,
}: TerritorySelectorProps) {
  const sourceProvinces = useMemo(
    () => (provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED),
    [provinces]
  );

  const availableProvinces = useMemo(() => {
    const activeOnly = sourceProvinces.filter(
      (p) => p.estado !== 'Inativo' || p.id === provinceId
    );
    const scoped =
      allowedProvinceIds === 'ALL'
        ? activeOnly
        : activeOnly.filter((p) => allowedProvinceIds.includes(p.id));
    return [...scoped].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  }, [allowedProvinceIds, provinceId, sourceProvinces]);

  const activeMunicipalities = useMemo(() => {
    return municipalities
      .filter((m) => m.provinceId === provinceId && (m.estado === 'Ativo' || m.id === municipalityId))
      .sort((a, b) => {
        if (a.isProvincialSeat !== b.isProvincialSeat) return a.isProvincialSeat ? -1 : 1;
        return a.name.localeCompare(b.name, 'pt');
      });
  }, [municipalities, municipalityId, provinceId]);

  const activeCommunes = useMemo(() => {
    if (!municipalityId) return [];
    return communes
      .filter((c) => c.municipalityId === municipalityId && (c.estado === 'Ativo' || c.id === communeId))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  }, [communeId, communes, municipalityId]);

  const hasSelectedMun =
    Boolean(municipalityId) && activeMunicipalities.some((m) => m.id === municipalityId);
  const hasSelectedProv = availableProvinces.some((p) => p.id === provinceId);

  const resolvedProvinceObj =
    sourceProvinces.find((p) => p.id === provinceId) ?? null;
  const resolvedMunicipalityObj = municipalityId
    ? municipalities.find((m) => m.id === municipalityId) ?? null
    : null;

  const showCompactProvBadge = compactInheritedBadges && lockProvince;
  const showCompactMunBadge = compactInheritedBadges && lockMunicipality;
  const hideDisabledEmptyCommune =
    compactInheritedBadges && lockMunicipality && (!municipalityId || activeCommunes.length === 0);

  return (
    <div className="space-y-2.5">
      {(showCompactProvBadge || showCompactMunBadge) && (
        <div className="flex flex-wrap items-center gap-2">
          {showCompactProvBadge && (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-[#13233D]">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Província (Herdado):
              </span>
              <span className="font-semibold">
                {resolvedProvinceObj
                  ? `${resolvedProvinceObj.name} (${resolvedProvinceObj.code})`
                  : provinceId}
              </span>
            </div>
          )}
          {showCompactMunBadge && (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-[#13233D]">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Município (Herdado):
              </span>
              <span className="font-semibold">
                {resolvedMunicipalityObj
                  ? resolvedMunicipalityObj.name
                  : municipalityId ?? 'Nível Provincial / Sede'}
              </span>
            </div>
          )}
        </div>
      )}

      {(!showCompactProvBadge || !showCompactMunBadge || !hideDisabledEmptyCommune) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {!showCompactProvBadge && (
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Província (Lei 14/24)
                {lockProvince && (
                  <span className="ml-1.5 text-[10px] font-semibold text-[#13294B]">· Herdado</span>
                )}
              </label>
              <select
                value={provinceId}
                disabled={disabled || lockProvince}
                onChange={(e) => {
                  const nextProv = e.target.value as ProvinceId;
                  onChange({
                    provinceId: nextProv,
                    municipalityId: null,
                    communeId: null,
                  });
                }}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-600"
              >
                {!hasSelectedProv && provinceId && (
                  <option value={provinceId}>{provinceId}</option>
                )}
                {availableProvinces.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {!showCompactMunBadge && (
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Município (Catálogo)
                {lockMunicipality && (
                  <span className="ml-1.5 text-[10px] font-semibold text-[#13294B]">· Herdado</span>
                )}
              </label>
              <select
                value={municipalityId ?? ''}
                disabled={
                  disabled ||
                  lockMunicipality ||
                  (activeMunicipalities.length === 0 && !hasSelectedMun)
                }
                onChange={(e) => {
                  const nextMun = e.target.value || null;
                  onChange({
                    provinceId,
                    municipalityId: nextMun,
                    communeId: null,
                  });
                }}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-600"
              >
                <option value="">
                  {activeMunicipalities.length === 0 ? 'Sem municípios carregados' : 'Nível Provincial / Sede'}
                </option>
                {lockMunicipality && municipalityId && !hasSelectedMun && (
                  <option value={municipalityId}>{municipalityId}</option>
                )}
                {activeMunicipalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.isProvincialSeat ? ' (Sede)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!hideDisabledEmptyCommune && (
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Comuna (Catálogo)
              </label>
              <select
                value={communeId ?? ''}
                disabled={disabled || !municipalityId || activeCommunes.length === 0}
                onChange={(e) => {
                  onChange({
                    provinceId,
                    municipalityId,
                    communeId: e.target.value || null,
                  });
                }}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-600"
              >
                <option value="">
                  {!municipalityId
                    ? 'Selecione município primeiro'
                    : activeCommunes.length === 0
                      ? 'Sem comunas registadas'
                      : 'Sede Municipal / Nenhuma'}
                </option>
                {activeCommunes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {activeMunicipalities.length === 0 && (
        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          Catálogo de municípios vazio para esta província. O Administrador Nacional pode carregar os
          dados oficiais da Lei n.º 14/24 no painel «Catálogo Territorial».
        </p>
      )}
    </div>
  );
}
