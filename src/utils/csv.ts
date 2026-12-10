import type { AnyUserRole, Asset, AuditLog, Movement, Personnel, Unit } from '../types';
import { isAuditorRole, maskMatricula, maskPersonName } from './masking';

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
  return new Map(units.map((u) => [u.id, `${u.nome} (${u.codigo})`]));
}

export function buildInventoryCsv(
  assets: Asset[],
  units: Unit[],
  role: AnyUserRole,
  canViewPii = true
): string {
  const unitMap = formatUnitsMap(units);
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
    maskPersonName(a.responsavelAtualNome, role, canViewPii),
    a.estado,
    a.syncMeta.syncStatus,
    a.observacoes,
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
    maskPersonName(m.responsavelRecebedorNome, role, canViewPii),
    isAuditorRole(role) || !canViewPii ? '—' : m.responsavelRecebedorCargo || '—',
    maskPersonName(m.registadoPorNome, role, canViewPii),
    m.docReferencia,
    m.estadoBemResultante,
    m.syncMeta.syncStatus,
    m.observacoes,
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
    maskPersonName(p.nomeCompleto, role, canViewPii),
    maskMatricula(p.numeroMatricula, role, canViewPii),
    p.cargo,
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
    maskPersonName(l.actorNome, role, canViewPii),
    l.actorRole,
    l.resumo,
    l.syncMeta.syncStatus,
  ]);

  return buildCsvContent(headers, rows);
}
