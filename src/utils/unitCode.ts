import { OFFICIAL_MUNICIPALITIES_SEED, OFFICIAL_PROVINCES_SEED } from '../data/angolaGeography';
import type { BranchType, Municipality, Province, ProvinceId, Unit, UnitType } from '../types';

export const UNIT_CODE_REGEX = /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,8}-?[0-9]{2,4}$/;

export function normalizeUnitCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function isValidUnitCode(code: string | null | undefined): boolean {
  const normalized = normalizeUnitCode(code);
  return (
    normalized.length >= 8 &&
    normalized.length <= 32 &&
    UNIT_CODE_REGEX.test(normalized)
  );
}

export function getUnitCode(
  unit: Pick<Unit, 'id' | 'codigo' | 'unitCode'> | null | undefined
): string {
  if (!unit) return '—';
  const primary = unit.unitCode?.trim();
  if (primary) return primary;
  const fallback = unit.codigo?.trim();
  if (fallback) return fallback;
  return unit.id;
}

export function formatUnitOptionLabel(
  unit: Pick<Unit, 'id' | 'nome' | 'codigo' | 'unitCode'> | null | undefined
): string {
  if (!unit) return '—';
  return `[${getUnitCode(unit)}] — ${unit.nome}`;
}

export function matchesUnitFilter(
  unit: Pick<Unit, 'id' | 'nome' | 'codigo' | 'unitCode' | 'provincia'>,
  query: string
): boolean {
  const q = query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!q) return true;
  const fields = [
    unit.unitCode ?? '',
    unit.codigo,
    unit.nome,
    unit.provincia,
    formatUnitOptionLabel(unit),
  ];
  return fields.some((f) =>
    f
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .includes(q)
  );
}

function toAlphaCode3(raw: string, fallback = 'UNK'): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return fallback;
  if (cleaned.length >= 3) return cleaned.slice(0, 3);
  return cleaned.padEnd(3, 'X');
}

export function getProvinceCode3(
  provinceId: ProvinceId,
  provinces?: readonly Province[]
): string {
  const catalog = provinces && provinces.length > 0 ? provinces : OFFICIAL_PROVINCES_SEED;
  const found = catalog.find((p) => p.id === provinceId);
  if (found?.code) {
    return toAlphaCode3(found.code, 'ANG');
  }
  return toAlphaCode3(provinceId, 'ANG');
}

export function getMunicipalityCode3(
  tipoUnidade: UnitType,
  municipalityId: string | null | undefined,
  municipalities?: readonly Municipality[]
): string {
  if (tipoUnidade === 'COMANDO_NACIONAL') {
    return 'NAC';
  }
  if (!municipalityId) {
    return 'PRV';
  }
  const catalog =
    municipalities && municipalities.length > 0 ? municipalities : OFFICIAL_MUNICIPALITIES_SEED;
  const found = catalog.find((m) => m.id === municipalityId);
  if (found?.name) {
    const tokens = found.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0 && !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E'].includes(t.toUpperCase()));
    if (tokens.length > 0) {
      return toAlphaCode3(tokens[0], 'MUN');
    }
    return toAlphaCode3(found.name, 'MUN');
  }
  const suffix = municipalityId.includes('__')
    ? municipalityId.split('__').slice(1).join('')
    : municipalityId;
  return toAlphaCode3(suffix, 'MUN');
}

export function getUnitTypeCode3(
  tipoUnidade: UnitType,
  nome = '',
  branchType?: BranchType
): string {
  if (
    (tipoUnidade === 'OUTRA_UNIDADE' || tipoUnidade === 'UNIDADE_EXECUTIVA') &&
    /\b(armaz|arrecad|paiol|arm\b)/i.test(
      nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    )
  ) {
    return 'ARM';
  }

  switch (tipoUnidade) {
    case 'COMANDO_NACIONAL':
    case 'COMANDO_PROVINCIAL':
    case 'COMANDO_MUNICIPAL':
      return 'CMD';
    case 'DIRECCAO_PROVINCIAL':
      return 'DIR';
    case 'ESQUADRA':
      return 'ESQ';
    case 'POSTO_POLICIAL':
      return 'PST';
    case 'PROTECCAO_CIVIL':
      return 'PCB';
    case 'UNIDADE_EXECUTIVA':
      if (branchType === 'SPCB') return 'PCB';
      return 'EXE';
    case 'OUTRA_UNIDADE':
    default:
      return 'UND';
  }
}

export interface GenerateOrganicUnitCodeParams {
  provinceId: ProvinceId;
  municipalityId: string | null | undefined;
  tipoUnidade: UnitType;
  nome?: string;
  branchType?: BranchType;
  existingUnits?: readonly Pick<Unit, 'id' | 'unitCode' | 'codigo'>[];
  reservedCodes?: ReadonlySet<string>;
  provinces?: readonly Province[];
  municipalities?: readonly Municipality[];
  excludeUnitId?: string;
}

export function generateOrganicUnitCode(params: GenerateOrganicUnitCodeParams): string {
  const prov3 = getProvinceCode3(params.provinceId, params.provinces);
  const mun3 = getMunicipalityCode3(
    params.tipoUnidade,
    params.municipalityId,
    params.municipalities
  );
  const type3 = getUnitTypeCode3(params.tipoUnidade, params.nome ?? '', params.branchType);
  const prefix = `${prov3}-${mun3}-${type3}`;

  const taken = new Set<string>();
  if (params.reservedCodes) {
    params.reservedCodes.forEach((code) => {
      const norm = normalizeUnitCode(code);
      if (norm) taken.add(norm);
    });
  }
  if (params.existingUnits) {
    for (const u of params.existingUnits) {
      if (params.excludeUnitId && u.id === params.excludeUnitId) continue;
      if (u.unitCode) taken.add(normalizeUnitCode(u.unitCode));
      if (u.codigo) taken.add(normalizeUnitCode(u.codigo));
    }
  }

  for (let seq = 1; seq <= 9999; seq++) {
    const seqStr = String(seq).padStart(2, '0');
    const candidate = `${prefix}${seqStr}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return `${prefix}${Date.now().toString().slice(-4)}`;
}
