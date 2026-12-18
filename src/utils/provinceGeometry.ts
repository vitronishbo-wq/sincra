import { ANGOLA_PROJECTED_PROVINCES, ANGOLA_VIEWBOX } from '../data/angolaVectorMapData';
import type { Unit } from '../types/domain';
import type { ProvinceId } from '../types/geography';

/**
 * Estado cartográfico da malha vectorial (Lei n.º 14/24):
 * PROVISIONAL_DERIVED — polígonos derivados provisoriamente a partir de base pré-2024
 * agregada no cliente (sem GeoJSON oficial ADM1/ADM2 pós-2024 no repositório).
 */
export const ANGOLA_MAP_GEOMETRY_STATUS = 'PROVISIONAL_DERIVED' as const;

export interface ProvinceBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  viewBox: string;
}

export type MapPositionSource = 'GPS_VERIFIED' | 'GPS_PROVISIONAL' | 'PROVINCE_ESTIMATE';

export interface ResolvedUnitMapPosition {
  x: number;
  y: number;
  source: MapPositionSource;
}

function parsePathBounds(pathD: string, fallbackCenter: [number, number]): ProvinceBounds {
  const tokens = pathD.match(/-?\d+(?:\.\d+)?/g);
  if (!tokens || tokens.length < 4) {
    const [cx, cy] = fallbackCenter;
    return {
      minX: cx - 50,
      minY: cy - 50,
      maxX: cx + 50,
      maxY: cy + 50,
      width: 100,
      height: 100,
      viewBox: `${cx - 50} ${cy - 50} 100 100`,
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < tokens.length - 1; i += 2) {
    const x = Number(tokens[i]);
    const y = Number(tokens[i + 1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const rawW = Math.max(12, maxX - minX);
  const rawH = Math.max(12, maxY - minY);
  const padX = Math.max(rawW * 0.24, 16);
  const padY = Math.max(rawH * 0.24, 16);
  const vbW = Math.max(rawW + padX * 2, 88);
  const vbH = Math.max(rawH + padY * 2, 88);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const vbX = Math.max(-10, Math.min(510 - vbW, cx - vbW / 2));
  const vbY = Math.max(-10, Math.min(560 - vbH, cy - vbH / 2));
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: rawW,
    height: rawH,
    viewBox: `${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`,
  };
}

const BOUNDS_CACHE: Record<string, ProvinceBounds> = {};
for (const prov of ANGOLA_PROJECTED_PROVINCES) {
  BOUNDS_CACHE[prov.provinceId] = parsePathBounds(prov.pathD, prov.center);
}

export function getProvinceBounds(provinceId: ProvinceId): ProvinceBounds {
  return (
    BOUNDS_CACHE[provinceId] || {
      minX: 0,
      minY: 0,
      maxX: 500,
      maxY: 550,
      width: 500,
      height: 550,
      viewBox: '0 0 500 550',
    }
  );
}

export const ANGOLA_BBOX = { minLat: -18.0, maxLat: -4.4, minLon: 11.7, maxLon: 24.1 } as const;
const VB = ANGOLA_VIEWBOX.split(' ').map(Number);

export function isValidAngolaCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= ANGOLA_BBOX.minLat - 0.5 &&
    latitude <= ANGOLA_BBOX.maxLat + 0.5 &&
    longitude >= ANGOLA_BBOX.minLon - 0.5 &&
    longitude <= ANGOLA_BBOX.maxLon + 0.5
  );
}

/**
 * Converte coordenadas WGS84 para o espaço SVG [0..500, 0..550] sem aplicar recorte visual.
 * Pontos costeiros imediatos (ex.: Porto de Cabinda a 12.19°E) preservam a projecção fiel
 * mesmo que fiquem <1 px fora da linha costeira simplificada do polígono.
 */
export function wgs84ToSvg(latitude: number, longitude: number): [number, number] {
  const x = ((longitude - ANGOLA_BBOX.minLon) / (ANGOLA_BBOX.maxLon - ANGOLA_BBOX.minLon)) * VB[2];
  const y = ((ANGOLA_BBOX.maxLat - latitude) / (ANGOLA_BBOX.maxLat - ANGOLA_BBOX.minLat)) * VB[3];
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

/** Enquadramento visual exclusivo para marcadores SVG (evita recorte nas bordas do viewBox). */
export function clampSvgMarkerPosition(
  x: number,
  y: number,
  margin = 4
): [number, number] {
  return [
    Number(Math.max(margin, Math.min(VB[2] - margin, x)).toFixed(1)),
    Number(Math.max(margin, Math.min(VB[3] - margin, y)).toFixed(1)),
  ];
}

export function parseSvgPolygonPoints(pathD: string): Array<[number, number]> {
  const tokens = pathD.match(/-?\d+(?:\.\d+)?/g);
  if (!tokens || tokens.length < 6) return [];
  const points: Array<[number, number]> = [];
  for (let i = 0; i < tokens.length - 1; i += 2) {
    const x = Number(tokens[i]);
    const y = Number(tokens[i + 1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push([x, y]);
    }
  }
  return points;
}

export function isPointInPolygon(
  x: number,
  y: number,
  polygon: ReadonlyArray<readonly [number, number]>
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function isPointInProvincePolygon(
  x: number,
  y: number,
  provinceId: ProvinceId
): boolean {
  const projected = ANGOLA_PROJECTED_PROVINCES.find((p) => p.provinceId === provinceId);
  if (!projected) return false;
  return isPointInPolygon(x, y, parseSvgPolygonPoints(projected.pathD));
}

export function getUnitMarkerPositions(provinceId: ProvinceId, count: number): Array<[number, number]> {
  const projected = ANGOLA_PROJECTED_PROVINCES.find((p) => p.provinceId === provinceId);
  if (!projected || count <= 0) return [];
  const bounds = getProvinceBounds(provinceId);
  const [cx, cy] = projected.center;
  if (count === 1) return [[cx, cy]];
  const spreadX = Math.min(Math.max(bounds.width * 0.2, 5), 22);
  const spreadY = Math.min(Math.max(bounds.height * 0.18, 5), 18);
  const offsets: Array<[number, number]> = [
    [0, -spreadY * 0.35],
    [-spreadX * 0.75, spreadY * 0.45],
    [spreadX * 0.75, spreadY * 0.45],
    [0, spreadY * 0.85],
    [-spreadX * 0.8, -spreadY * 0.6],
    [spreadX * 0.8, -spreadY * 0.6],
  ];
  return Array.from({ length: count }, (_, idx) => {
    const [dx, dy] = offsets[idx % offsets.length];
    return [Number((cx + dx).toFixed(1)), Number((cy + dy).toFixed(1))];
  });
}

/**
 * Prioridade visual obrigatória no mapa (apenas visual — nunca autoriza permissões):
 * 1. GPS verificado (VERIFIED) -> wgs84ToSvg + clamp visual
 * 2. GPS provisório (PROVISIONAL) -> wgs84ToSvg + clamp visual
 * 3. Centro da província (PROVINCE_ESTIMATE)
 */
export function resolveUnitMapPositions(
  units: Unit[],
  provinceId: ProvinceId
): Map<string, ResolvedUnitMapPosition> {
  const result = new Map<string, ResolvedUnitMapPosition>();
  const provinceUnits = units.filter((u) => u.provinceId === provinceId);

  const fallbackUnits: Unit[] = [];
  for (const unit of provinceUnits) {
    const coords = unit.coordenadas;
    if (coords && isValidAngolaCoordinates(coords.latitude, coords.longitude)) {
      const [rawX, rawY] = wgs84ToSvg(coords.latitude, coords.longitude);
      const [x, y] = clampSvgMarkerPosition(rawX, rawY);
      result.set(unit.id, {
        x,
        y,
        source: coords.verification === 'VERIFIED' ? 'GPS_VERIFIED' : 'GPS_PROVISIONAL',
      });
    } else {
      fallbackUnits.push(unit);
    }
  }

  const fallbackCoords = getUnitMarkerPositions(provinceId, fallbackUnits.length);
  fallbackUnits.forEach((unit, idx) => {
    const projected = ANGOLA_PROJECTED_PROVINCES.find((p) => p.provinceId === provinceId);
    const [rawX, rawY] = fallbackCoords[idx] ?? projected?.center ?? [250, 275];
    const [x, y] = clampSvgMarkerPosition(rawX, rawY);
    result.set(unit.id, {
      x,
      y,
      source: 'PROVINCE_ESTIMATE',
    });
  });

  return result;
}
