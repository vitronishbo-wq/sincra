import type { AnyUserRole, Asset, AuditLog, Movement, Personnel, Unit } from '../types';
import {
  REDACTED_ID,
  REDACTED_NAME,
  formatOperationalCustodianLabel,
  getPersonnelOperationalCodename,
  isAuditorRole,
  maskMatricula,
  maskPersonName,
  stripExplicitNipPatterns,
} from './masking';
import { formatUnitOptionLabel } from './unitCode';

const FORMULA_PREFIX_RE = /^[\s\u0000-\u001f]*[=+\-@\t\r]/;

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsvContent(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(';');
  const bodyLines = rows.map((row) => row.map(sanitizeCsvCell).join(';'));
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function formatUnitsMap(units: Unit[]): Map<string, string> {
  return new Map(units.map((u) => [u.id, formatUnitOptionLabel(u)]));
}

export function buildInventoryCsv(
  assets: Asset[],
  units: Unit[],
  role: AnyUserRole,
  canViewPii = true
): string {
  const unitMap = formatUnitsMap(units);
  const piiAllowed = !isAuditorRole(role) && canViewPii;
  const headers = [
    'ID',
    'Nº Série',
    'Categoria',
    'Marca',
    'Modelo',
    'Data Aquisição',
    'Unidade Responsável',
    'Responsável Atual',
    'Estado',
    'Sincronização',
    'Observações',
  ];

  const rows = assets.map((a) => [
    a.id,
    a.numeroSerie,
    a.categoria,
    a.marca,
    a.modelo,
    a.dataAquisicao,
    unitMap.get(a.unidadeId) ?? a.unidadeId,
    formatOperationalCustodianLabel(a.responsavelAtualNome, a.responsavelAtualId, role, canViewPii),
    a.estado,
    a.syncMeta.syncStatus,
    piiAllowed ? a.observacoes : stripExplicitNipPatterns(a.observacoes),
  ]);

  return buildCsvContent(headers, rows);
}

export function buildMovementsCsv(
  movements: Movement[],
  units: Unit[],
  role: AnyUserRole,
  canViewPii = true
): string {
  const unitMap = formatUnitsMap(units);
  const piiAllowed = !isAuditorRole(role) && canViewPii;
  const headers = [
    'ID',
    'Data/Hora',
    'Tipo',
    'Nº Série',
    'Unidade Origem',
    'Unidade Destino',
    'Responsável Recebedor',
    'Cargo Recebedor',
    'Registado Por',
    'Doc. Referência',
    'Estado Bem',
    'Sincronização',
    'Observações',
  ];

  const rows = movements.map((m) => [
    m.id,
    m.dataHora,
    m.tipo,
    m.bemNumeroSerie,
    unitMap.get(m.unidadeOrigemId) ?? m.unidadeOrigemId,
    unitMap.get(m.unidadeDestinoId) ?? m.unidadeDestinoId,
    formatOperationalCustodianLabel(
      m.responsavelRecebedorNome,
      m.responsavelRecebedorId,
      role,
      canViewPii
    ),
    piiAllowed ? m.responsavelRecebedorCargo || REDACTED_ID : REDACTED_ID,
    isAuditorRole(role)
      ? REDACTED_NAME
      : !canViewPii
        ? `${REDACTED_NAME} · ${getPersonnelOperationalCodename(m.registadoPorUid)}`
        : maskPersonName(m.registadoPorNome, role, canViewPii),
    piiAllowed ? m.docReferencia : stripExplicitNipPatterns(m.docReferencia),
    m.estadoBemResultante,
    m.syncMeta.syncStatus,
    piiAllowed ? m.observacoes : stripExplicitNipPatterns(m.observacoes),
  ]);

  return buildCsvContent(headers, rows);
}

export function buildPersonnelCsv(
  personnel: Personnel[],
  units: Unit[],
  role: AnyUserRole,
  canViewPii = true
): string {
  const unitMap = formatUnitsMap(units);
  const piiAllowed = !isAuditorRole(role) && canViewPii;
  const headers = [
    'ID',
    'Nome Completo',
    'Nº Matrícula',
    'Cargo/Função',
    'Unidade',
    'Estado',
    'Sincronização',
  ];

  const rows = personnel.map((p) => [
    p.id,
    isAuditorRole(role)
      ? REDACTED_NAME
      : !canViewPii
        ? getPersonnelOperationalCodename(p.id)
        : maskPersonName(p.nomeCompleto, role, canViewPii),
    maskMatricula(p.numeroMatricula, role, canViewPii),
    piiAllowed ? p.cargo : REDACTED_ID,
    unitMap.get(p.unidadeId) ?? p.unidadeId,
    p.estado,
    p.syncMeta.syncStatus,
  ]);

  return buildCsvContent(headers, rows);
}

export function buildAuditCsv(
  logs: AuditLog[],
  units: Unit[],
  role: AnyUserRole,
  canViewPii = true
): string {
  const unitMap = formatUnitsMap(units);
  const piiAllowed = !isAuditorRole(role) && canViewPii;
  const headers = [
    'ID',
    'Data/Hora',
    'Ação',
    'Entidade',
    'ID Entidade',
    'Unidade',
    'Utilizador',
    'Perfil',
    'Resumo',
    'Sincronização',
  ];

  const rows = logs.map((l) => [
    l.id,
    l.dataHora,
    l.acao,
    l.entidade,
    l.entidadeId,
    unitMap.get(l.unidadeId) ?? l.unidadeId,
    isAuditorRole(role)
      ? REDACTED_NAME
      : !canViewPii
        ? `${REDACTED_NAME} · ${getPersonnelOperationalCodename(l.actorUid)}`
        : maskPersonName(l.actorNome, role, canViewPii),
    l.actorRole,
    piiAllowed ? l.resumo : stripExplicitNipPatterns(l.resumo),
    l.syncMeta.syncStatus,
  ]);

  return buildCsvContent(headers, rows);
}
