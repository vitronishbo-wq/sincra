import { normalizeProvinceId, provinceIdToLegacyName } from '../data/angolaGeography';
import type {
  AngolaProvince,
  BranchType,
  Commune,
  CreateUnitInput,
  Municipality,
  Province,
  ProvinceId,
  Unit,
  UnitType,
} from '../types';
import { BRANCH_TYPES } from '../types';

export function isDualAnchoredUnitType(tipoUnidade: UnitType): boolean {
  return tipoUnidade === 'PROTECCAO_CIVIL' || tipoUnidade === 'UNIDADE_EXECUTIVA';
}

export function isMunicipalJurisdictionUnitType(tipoUnidade: UnitType): boolean {
  return (
    tipoUnidade === 'ESQUADRA' ||
    tipoUnidade === 'POSTO_POLICIAL' ||
    isDualAnchoredUnitType(tipoUnidade)
  );
}

export function requiresMunicipalityForUnitType(tipoUnidade: UnitType): boolean {
  return tipoUnidade === 'COMANDO_MUNICIPAL' || isMunicipalJurisdictionUnitType(tipoUnidade);
}

export function inferDefaultBranchType(
  tipoUnidade: UnitType,
  provided?: BranchType | null
): BranchType {
  if (provided && BRANCH_TYPES.includes(provided)) {
    if (tipoUnidade === 'PROTECCAO_CIVIL') return 'SPCB';
    if (tipoUnidade === 'ESQUADRA' || tipoUnidade === 'POSTO_POLICIAL') return 'PNA';
    return provided;
  }
  switch (tipoUnidade) {
    case 'COMANDO_NACIONAL':
    case 'COMANDO_PROVINCIAL':
    case 'COMANDO_MUNICIPAL':
      return 'DELEGACAO_MININT';
    case 'ESQUADRA':
    case 'POSTO_POLICIAL':
      return 'PNA';
    case 'PROTECCAO_CIVIL':
      return 'SPCB';
    case 'UNIDADE_EXECUTIVA':
      return 'SIC';
    case 'DIRECCAO_PROVINCIAL':
      return 'PNA';
    case 'OUTRA_UNIDADE':
    default:
      return 'OUTRO';
  }
}

export function getAllowedParentTypesForUnitType(tipoUnidade: UnitType): readonly UnitType[] {
  switch (tipoUnidade) {
    case 'COMANDO_NACIONAL':
      return [];
    case 'COMANDO_PROVINCIAL':
      return ['COMANDO_NACIONAL'];
    case 'DIRECCAO_PROVINCIAL':
      return ['COMANDO_NACIONAL', 'COMANDO_PROVINCIAL'];
    case 'COMANDO_MUNICIPAL':
      return ['COMANDO_PROVINCIAL'];
    case 'ESQUADRA':
      return ['COMANDO_MUNICIPAL'];
    case 'POSTO_POLICIAL':
      return ['ESQUADRA', 'COMANDO_MUNICIPAL'];
    case 'PROTECCAO_CIVIL':
    case 'UNIDADE_EXECUTIVA':
      return ['DIRECCAO_PROVINCIAL', 'COMANDO_MUNICIPAL'];
    case 'OUTRA_UNIDADE':
      return [
        'COMANDO_NACIONAL',
        'COMANDO_PROVINCIAL',
        'DIRECCAO_PROVINCIAL',
        'COMANDO_MUNICIPAL',
        'ESQUADRA',
        'OUTRA_UNIDADE',
      ];
  }
}

export function getActiveEsquadrasInMunicipality(
  municipalityId: string,
  existingUnits: readonly Unit[],
  excludeUnitId?: string
): Unit[] {
  if (!municipalityId) return [];
  return existingUnits.filter(
    (u) =>
      u.id !== excludeUnitId &&
      u.tipoUnidade === 'ESQUADRA' &&
      u.municipalityId === municipalityId &&
      u.estado === 'Ativa'
  );
}

export function hasActiveEsquadraInMunicipality(
  municipalityId: string,
  existingUnits: readonly Unit[],
  excludeUnitId?: string
): boolean {
  return getActiveEsquadrasInMunicipality(municipalityId, existingUnits, excludeUnitId).length > 0;
}

export function computeEffectiveJurisdictionCommandId(
  unit: Pick<
    Unit,
    'id' | 'tipoUnidade' | 'unidadeSuperiorId' | 'jurisdictionCommandId' | 'delegacaoMunicipalId'
  >
): string | null {
  if (unit.tipoUnidade === 'COMANDO_MUNICIPAL') {
    return unit.id;
  }
  const explicit = unit.jurisdictionCommandId ?? unit.delegacaoMunicipalId ?? null;
  if (explicit) return explicit;
  if (unit.tipoUnidade === 'ESQUADRA' && unit.unidadeSuperiorId) {
    return unit.unidadeSuperiorId;
  }
  return null;
}

export function buildExtendedAncestorIdsForUnit(
  unit: Pick<
    Unit,
    'id' | 'ancestorIds' | 'jurisdictionCommandId' | 'delegacaoMunicipalId'
  > | null | undefined
): string[] {
  if (!unit) return [];
  const ids = [...unit.ancestorIds, unit.id];
  if (unit.jurisdictionCommandId) ids.push(unit.jurisdictionCommandId);
  if (unit.delegacaoMunicipalId) ids.push(unit.delegacaoMunicipalId);
  return Array.from(new Set(ids));
}

export interface UnitTopologyContext {
  unitId?: string;
  parentUnit?: Unit | null;
  jurisdictionCommandUnit?: Unit | null;
  existingUnits?: readonly Unit[];
  provinces?: readonly Province[];
  municipalities?: readonly Municipality[];
  communes?: readonly Commune[];
  allowLegacyCompatibility?: boolean;
}

export interface ResolvedUnitTopology {
  provinceId: ProvinceId;
  provincia: AngolaProvince;
  tipoUnidade: UnitType;
  branchType: BranchType;
  municipalityId: string | null;
  communeId: string | null;
  unidadeSuperiorId: string | null;
  ancestorIds: string[];
  jurisdictionCommandId: string | null;
  delegacaoMunicipalId: string | null;
  usedPostoWithoutEsquadraException: boolean;
}

export interface UnitTopologyValidationResult {
  valid: boolean;
  errors: string[];
  resolved: ResolvedUnitTopology;
}

export function resolveAndValidateUnitTopology(
  input: CreateUnitInput,
  ctx: UnitTopologyContext = {}
): UnitTopologyValidationResult {
  const errors: string[] = [];
  const {
    unitId,
    parentUnit = null,
    jurisdictionCommandUnit = null,
    existingUnits,
    provinces,
    municipalities,
    communes,
    allowLegacyCompatibility = false,
  } = ctx;

  const tipoUnidade = input.tipoUnidade;
  const branchType = inferDefaultBranchType(tipoUnidade, input.branchType);

  let resolvedSupId = input.unidadeSuperiorId || null;
  if (unitId && resolvedSupId === unitId) {
    errors.push('Uma unidade não pode ser superior orgânico de si mesma.');
  }
  if (resolvedSupId && !parentUnit) {
    errors.push('Unidade superior seleccionada não foi encontrada.');
  }
  if (parentUnit && unitId && parentUnit.ancestorIds.includes(unitId)) {
    errors.push('Ciclo hierárquico detectado: a unidade superior descende desta unidade.');
  }
  if (parentUnit && parentUnit.estado === 'Inativa' && input.estado === 'Ativa') {
    errors.push('Não é possível activar ou subordinar unidade sob um superior inactivo.');
  }

  let resolvedProvinceId: ProvinceId = normalizeProvinceId(
    input.provinceId || input.provincia,
    'luanda',
    provinces
  );
  let resolvedMunicipalityId: string | null = input.municipalityId || null;
  let resolvedCommuneId: string | null = input.communeId || null;
  let resolvedJurisdictionId: string | null = null;
  let usedPostoWithoutEsquadraException = false;

  if (tipoUnidade === 'COMANDO_NACIONAL') {
    if (resolvedSupId !== null) {
      errors.push('O Comando Nacional é a raiz orgânica e não pode ter unidade superior.');
    }
    resolvedSupId = null;
    resolvedJurisdictionId = null;
  } else if (tipoUnidade === 'COMANDO_PROVINCIAL') {
    if (parentUnit && parentUnit.tipoUnidade !== 'COMANDO_NACIONAL') {
      errors.push('Comando Provincial apenas pode subordinar-se ao Comando Nacional (ou raiz).');
    }
    resolvedJurisdictionId = null;
  } else if (tipoUnidade === 'DIRECCAO_PROVINCIAL') {
    if (
      !parentUnit ||
      (parentUnit.tipoUnidade !== 'COMANDO_NACIONAL' &&
        parentUnit.tipoUnidade !== 'COMANDO_PROVINCIAL')
    ) {
      errors.push(
        'Direcção Provincial deve subordinar-se ao Comando Provincial da província ou ao Comando Nacional.'
      );
    } else if (parentUnit.tipoUnidade === 'COMANDO_PROVINCIAL') {
      if (input.provinceId && input.provinceId !== parentUnit.provinceId) {
        errors.push(
          `Direcção Provincial herda obrigatoriamente a província do Comando Provincial (${parentUnit.provincia}).`
        );
      }
      resolvedProvinceId = parentUnit.provinceId;
    }
    resolvedJurisdictionId = null;
  } else if (tipoUnidade === 'COMANDO_MUNICIPAL') {
    if (!parentUnit || parentUnit.tipoUnidade !== 'COMANDO_PROVINCIAL') {
      if (!allowLegacyCompatibility) {
        errors.push(
          'Comando / Delegação Municipal deve estar subordinado a um Comando Provincial.'
        );
      }
    } else {
      resolvedProvinceId = parentUnit.provinceId;
    }
    if (!resolvedMunicipalityId) {
      errors.push('Comando / Delegação Municipal exige a selecção do Município oficial.');
    }
    resolvedJurisdictionId = null;
  } else if (tipoUnidade === 'ESQUADRA') {
    if (!parentUnit || parentUnit.tipoUnidade !== 'COMANDO_MUNICIPAL') {
      errors.push(
        'Esquadra Policial deve estar obrigatoriamente vinculada a um Comando Municipal.'
      );
    } else {
      resolvedProvinceId = parentUnit.provinceId;
      if (!parentUnit.municipalityId) {
        errors.push(
          'O Comando Municipal superior deve ter município atribuído antes de receber Esquadras.'
        );
      } else {
        resolvedMunicipalityId = parentUnit.municipalityId;
      }
      resolvedJurisdictionId = parentUnit.id;
    }
  } else if (tipoUnidade === 'POSTO_POLICIAL') {
    if (!parentUnit) {
      errors.push(
        'Posto Policial requer vinculação a uma Esquadra Policial (ou ao Comando Municipal quando não exista Esquadra activa no município).'
      );
    } else if (parentUnit.tipoUnidade === 'ESQUADRA') {
      resolvedProvinceId = parentUnit.provinceId;
      resolvedMunicipalityId = parentUnit.municipalityId ?? resolvedMunicipalityId;
      resolvedJurisdictionId =
        parentUnit.jurisdictionCommandId ?? parentUnit.unidadeSuperiorId ?? null;
      if (!resolvedJurisdictionId) {
        errors.push('A Esquadra superior não possui Comando Municipal de jurisdição definido.');
      }
    } else if (parentUnit.tipoUnidade === 'COMANDO_MUNICIPAL') {
      resolvedProvinceId = parentUnit.provinceId;
      resolvedMunicipalityId = parentUnit.municipalityId;
      resolvedJurisdictionId = parentUnit.id;
      usedPostoWithoutEsquadraException = true;
      if (!resolvedMunicipalityId) {
        errors.push('O Comando Municipal seleccionado não tem município definido.');
      } else if (existingUnits) {
        const activeEsquadras = getActiveEsquadrasInMunicipality(
          resolvedMunicipalityId,
          existingUnits,
          unitId
        );
        if (activeEsquadras.length > 0) {
          errors.push(
            `Subordinação directa ao Comando Municipal negada: existe(m) ${activeEsquadras.length} Esquadra(s) activa(s) neste município. Vincule o Posto Policial a uma Esquadra.`
          );
        }
      }
    } else {
      errors.push(
        'Posto Policial apenas pode subordinar-se a uma Esquadra Policial ou, por excepção, ao Comando Municipal sem Esquadra activa.'
      );
    }
  } else if (isDualAnchoredUnitType(tipoUnidade)) {
    // PROTECCAO_CIVIL e UNIDADE_EXECUTIVA -> Dupla Ancoragem (Decreto Executivo n.º 487/18)
    if (
      !parentUnit ||
      (parentUnit.tipoUnidade !== 'DIRECCAO_PROVINCIAL' &&
        parentUnit.tipoUnidade !== 'COMANDO_MUNICIPAL')
    ) {
      errors.push(
        'Unidade de Protecção Civil ou Órgão Executivo exige subordinação superior a uma Direcção Provincial de especialidade ou ao Comando Municipal.'
      );
    }

    const effectiveJurUnit =
      jurisdictionCommandUnit ??
      (parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL' ? parentUnit : null);

    if (!effectiveJurUnit || effectiveJurUnit.tipoUnidade !== 'COMANDO_MUNICIPAL') {
      errors.push(
        'Dupla Ancoragem obrigatória: seleccione a Delegação / Comando Municipal de jurisdição operacional e territorial.'
      );
    } else {
      if (effectiveJurUnit.estado === 'Inativa' && input.estado === 'Ativa') {
        errors.push('A Delegação / Comando Municipal de jurisdição seleccionado está inactivo.');
      }
      if (
        parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL' &&
        effectiveJurUnit.id !== parentUnit.id
      ) {
        errors.push(
          'Quando integrada directamente no Comando Municipal, a âncora territorial deve coincidir com o mesmo Comando Municipal.'
        );
      }
      if (parentUnit && parentUnit.provinceId !== effectiveJurUnit.provinceId) {
        errors.push(
          `Incompatibilidade provincial: a Direcção/Superior (${parentUnit.provincia}) e o Comando Municipal de jurisdição (${effectiveJurUnit.provincia}) pertencem a províncias diferentes.`
        );
      }
      if (
        parentUnit?.tipoUnidade === 'DIRECCAO_PROVINCIAL' &&
        parentUnit.branchType &&
        parentUnit.branchType !== 'DELEGACAO_MININT' &&
        parentUnit.branchType !== branchType
      ) {
        errors.push(
          `Especialidade incompatível: a Direcção Provincial superior (${parentUnit.branchType}) difere do ramo técnico (${branchType}).`
        );
      }

      resolvedProvinceId = effectiveJurUnit.provinceId;
      if (!effectiveJurUnit.municipalityId) {
        errors.push('O Comando Municipal de jurisdição deve possuir município oficial associado.');
      } else {
        resolvedMunicipalityId = effectiveJurUnit.municipalityId;
      }
      resolvedJurisdictionId = effectiveJurUnit.id;
    }
  } else if (tipoUnidade === 'OUTRA_UNIDADE') {
    if (parentUnit?.tipoUnidade === 'POSTO_POLICIAL') {
      errors.push('Um Posto Policial não pode ter unidades subordinadas.');
    }
    if (parentUnit && parentUnit.tipoUnidade !== 'COMANDO_NACIONAL') {
      resolvedProvinceId = parentUnit.provinceId;
    }
    if (parentUnit?.tipoUnidade === 'COMANDO_MUNICIPAL') {
      resolvedMunicipalityId = parentUnit.municipalityId ?? resolvedMunicipalityId;
      resolvedJurisdictionId = parentUnit.id;
    } else if (jurisdictionCommandUnit) {
      if (jurisdictionCommandUnit.tipoUnidade !== 'COMANDO_MUNICIPAL') {
        errors.push('A âncora de jurisdição territorial deve ser um Comando Municipal.');
      } else if (jurisdictionCommandUnit.provinceId !== resolvedProvinceId) {
        errors.push('O Comando Municipal de jurisdição deve pertencer à mesma província.');
      } else {
        resolvedJurisdictionId = jurisdictionCommandUnit.id;
        resolvedMunicipalityId = jurisdictionCommandUnit.municipalityId ?? resolvedMunicipalityId;
      }
    }
  }

  if (provinces && provinces.length > 0) {
    const provExists = provinces.some((p) => p.id === resolvedProvinceId && p.estado !== 'Inativo');
    const provRegistered = provinces.some((p) => p.id === resolvedProvinceId);
    if (!provRegistered) {
      errors.push(`Província "${resolvedProvinceId}" não consta do catálogo territorial dinâmico.`);
    } else if (!provExists && input.estado === 'Ativa') {
      errors.push(`A província "${resolvedProvinceId}" encontra-se inactiva no catálogo oficial.`);
    }
  }

  if (resolvedMunicipalityId && municipalities && municipalities.length > 0) {
    const mun = municipalities.find((m) => m.id === resolvedMunicipalityId);
    if (!mun) {
      errors.push('Município seleccionado não encontrado no catálogo oficial.');
    } else if (mun.provinceId !== resolvedProvinceId) {
      errors.push(
        `O município ${mun.name} não pertence à província resolvida (${resolvedProvinceId}).`
      );
    } else if (mun.estado === 'Inativo' && input.estado === 'Ativa') {
      errors.push(`O município ${mun.name} está descontinuado no catálogo oficial.`);
    }
  }

  if (resolvedCommuneId) {
    if (!resolvedMunicipalityId) {
      resolvedCommuneId = null;
    } else if (communes && communes.length > 0) {
      const com = communes.find((c) => c.id === resolvedCommuneId);
      if (!com) {
        errors.push('Comuna seleccionada não encontrada no catálogo oficial.');
      } else if (com.municipalityId !== resolvedMunicipalityId) {
        // Se herdou novo município e a comuna era do antigo, limpa em reparent ou sinaliza erro na criação
        errors.push(
          `A comuna ${com.name} não pertence ao município resolvido (${resolvedMunicipalityId}).`
        );
      }
    }
  }

  const ancestorIds = parentUnit ? Array.from(new Set([...parentUnit.ancestorIds, parentUnit.id])) : [];
  const provincia = provinceIdToLegacyName(resolvedProvinceId, provinces);

  return {
    valid: errors.length === 0,
    errors,
    resolved: {
      provinceId: resolvedProvinceId,
      provincia,
      tipoUnidade,
      branchType,
      municipalityId: resolvedMunicipalityId,
      communeId: resolvedCommuneId,
      unidadeSuperiorId: resolvedSupId,
      ancestorIds,
      jurisdictionCommandId: resolvedJurisdictionId,
      delegacaoMunicipalId: resolvedJurisdictionId,
      usedPostoWithoutEsquadraException,
    },
  };
}

export function assertValidUnitTopology(
  input: CreateUnitInput,
  ctx: UnitTopologyContext = {}
): ResolvedUnitTopology {
  const result = resolveAndValidateUnitTopology(input, ctx);
  if (!result.valid) {
    throw new Error(result.errors[0] ?? 'Configuração topológica da unidade inválida.');
  }
  return result.resolved;
}

export interface SubtreeReparentItem {
  id: string;
  previous: Unit;
  next: Unit;
}

export interface SubtreeReparentPlan {
  affectedUnits: SubtreeReparentItem[];
  touchedMunicipalityIds: string[];
  postStateUnits: Unit[];
}

export function planSubtreeReparent(params: {
  unitId: string;
  newParentId: string | null;
  allUnits: readonly Unit[];
  newJurisdictionCommandId?: string | null;
  provinces?: readonly Province[];
  municipalities?: readonly Municipality[];
  communes?: readonly Commune[];
}): SubtreeReparentPlan {
  const {
    unitId,
    newParentId,
    allUnits,
    newJurisdictionCommandId,
    provinces,
    municipalities,
    communes,
  } = params;

  const workingMap = new Map<string, Unit>(allUnits.map((u) => [u.id, { ...u }]));
  const root = workingMap.get(unitId);
  if (!root) {
    throw new Error('Unidade alvo não encontrada para reorganização orgânica.');
  }
  if (newParentId === unitId) {
    throw new Error('Uma unidade não pode ser subordinada a si mesma.');
  }

  const newParent = newParentId ? workingMap.get(newParentId) ?? null : null;
  if (newParentId && !newParent) {
    throw new Error('Nova unidade superior não encontrada.');
  }
  if (newParent && newParent.ancestorIds.includes(unitId)) {
    throw new Error('Reorganização bloqueada: a nova unidade superior pertence à subárvore desta unidade.');
  }

  // Colecta descendentes ordenados por profundidade topológica (ancestrais antes de filhos)
  const descendants = allUnits
    .filter((u) => u.ancestorIds.includes(unitId))
    .sort((a, b) => a.ancestorIds.length - b.ancestorIds.length);

  const subtreeIds = new Set<string>([unitId, ...descendants.map((d) => d.id)]);
  if (newParentId && subtreeIds.has(newParentId)) {
    throw new Error('Ciclo hierárquico detectado na reorganização da subárvore.');
  }

  const touchedMunicipalities = new Set<string>();
  if (root.municipalityId) touchedMunicipalities.add(root.municipalityId);

  let rootJurisdictionUnit: Unit | null = null;
  if (isDualAnchoredUnitType(root.tipoUnidade)) {
    const jurId =
      newParent?.tipoUnidade === 'COMANDO_MUNICIPAL'
        ? newParent.id
        : newJurisdictionCommandId !== undefined
          ? newJurisdictionCommandId
          : root.jurisdictionCommandId ?? null;
    rootJurisdictionUnit = jurId ? workingMap.get(jurId) ?? null : null;
  } else if (newJurisdictionCommandId) {
    rootJurisdictionUnit = workingMap.get(newJurisdictionCommandId) ?? null;
  }

  const rootResolved = assertValidUnitTopology(
    {
      nome: root.nome,
      codigo: root.codigo,
      provincia: root.provincia,
      provinceId:
        newParent && root.tipoUnidade !== 'COMANDO_PROVINCIAL' && newParent.tipoUnidade !== 'COMANDO_NACIONAL'
          ? newParent.provinceId
          : root.provinceId,
      tipoUnidade: root.tipoUnidade,
      branchType: root.branchType,
      municipalityId:
        newParent?.tipoUnidade === 'COMANDO_MUNICIPAL' || newParent?.tipoUnidade === 'ESQUADRA'
          ? newParent.municipalityId
          : rootJurisdictionUnit?.municipalityId ?? root.municipalityId,
      communeId:
        newParent?.tipoUnidade === 'COMANDO_MUNICIPAL' || newParent?.tipoUnidade === 'ESQUADRA'
          ? newParent.municipalityId !== root.municipalityId
            ? null
            : root.communeId
          : root.communeId,
      unidadeSuperiorId: newParentId,
      jurisdictionCommandId: rootJurisdictionUnit?.id ?? null,
      delegacaoMunicipalId: rootJurisdictionUnit?.id ?? null,
      coordenadas: root.coordenadas,
      estado: root.estado,
    },
    {
      unitId: root.id,
      parentUnit: newParent,
      jurisdictionCommandUnit: rootJurisdictionUnit,
      existingUnits: Array.from(workingMap.values()),
      provinces,
      municipalities,
      communes,
    }
  );

  const updatedRoot: Unit = {
    ...root,
    provinceId: rootResolved.provinceId,
    provincia: rootResolved.provincia,
    branchType: rootResolved.branchType,
    municipalityId: rootResolved.municipalityId,
    communeId: rootResolved.communeId,
    unidadeSuperiorId: rootResolved.unidadeSuperiorId,
    ancestorIds: rootResolved.ancestorIds,
    jurisdictionCommandId: rootResolved.jurisdictionCommandId,
    delegacaoMunicipalId: rootResolved.delegacaoMunicipalId,
  };
  workingMap.set(root.id, updatedRoot);
  if (updatedRoot.municipalityId) touchedMunicipalities.add(updatedRoot.municipalityId);

  const affectedUnits: SubtreeReparentItem[] = [{ id: root.id, previous: root, next: updatedRoot }];

  for (const child of descendants) {
    if (child.municipalityId) touchedMunicipalities.add(child.municipalityId);
    const updatedParent = child.unidadeSuperiorId
      ? workingMap.get(child.unidadeSuperiorId) ?? null
      : null;
    if (!updatedParent) {
      throw new Error(`Pai orgânico da subunidade "${child.nome}" perdido durante reorganização.`);
    }

    let childJurUnit: Unit | null = null;
    if (isDualAnchoredUnitType(child.tipoUnidade)) {
      const candidateJurId =
        updatedParent.tipoUnidade === 'COMANDO_MUNICIPAL'
          ? updatedParent.id
          : child.jurisdictionCommandId ?? null;
      childJurUnit = candidateJurId ? workingMap.get(candidateJurId) ?? null : null;
    } else if (child.jurisdictionCommandId && updatedParent.tipoUnidade !== 'COMANDO_MUNICIPAL') {
      childJurUnit = workingMap.get(child.jurisdictionCommandId) ?? null;
    }

    const nextMunId =
      updatedParent.tipoUnidade === 'COMANDO_MUNICIPAL' || updatedParent.tipoUnidade === 'ESQUADRA'
        ? updatedParent.municipalityId
        : childJurUnit?.municipalityId ?? child.municipalityId;

    const childResolved = assertValidUnitTopology(
      {
        nome: child.nome,
        codigo: child.codigo,
        provincia: updatedParent.provincia,
        provinceId: updatedParent.provinceId,
        tipoUnidade: child.tipoUnidade,
        branchType: child.branchType,
        municipalityId: nextMunId,
        communeId: nextMunId !== child.municipalityId ? null : child.communeId,
        unidadeSuperiorId: child.unidadeSuperiorId,
        jurisdictionCommandId: childJurUnit?.id ?? null,
        delegacaoMunicipalId: childJurUnit?.id ?? null,
        coordenadas: child.coordenadas,
        estado: child.estado,
      },
      {
        unitId: child.id,
        parentUnit: updatedParent,
        jurisdictionCommandUnit: childJurUnit,
        existingUnits: Array.from(workingMap.values()),
        provinces,
        municipalities,
        communes,
      }
    );

    const updatedChild: Unit = {
      ...child,
      provinceId: childResolved.provinceId,
      provincia: childResolved.provincia,
      branchType: childResolved.branchType,
      municipalityId: childResolved.municipalityId,
      communeId: childResolved.communeId,
      unidadeSuperiorId: childResolved.unidadeSuperiorId,
      ancestorIds: childResolved.ancestorIds,
      jurisdictionCommandId: childResolved.jurisdictionCommandId,
      delegacaoMunicipalId: childResolved.delegacaoMunicipalId,
    };
    workingMap.set(child.id, updatedChild);
    if (updatedChild.municipalityId) touchedMunicipalities.add(updatedChild.municipalityId);
    affectedUnits.push({ id: child.id, previous: child, next: updatedChild });
  }

  return {
    affectedUnits,
    touchedMunicipalityIds: Array.from(touchedMunicipalities),
    postStateUnits: Array.from(workingMap.values()),
  };
}
