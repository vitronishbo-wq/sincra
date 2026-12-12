import type { AngolaProvince } from '../types/domain';
import {
  PROVINCE_IDS,
  type Commune,
  type Municipality,
  type Province,
  type ProvinceCode,
  type ProvinceId,
} from '../types/geography';

export const TERRITORIAL_SEED_ORIGIN = 'Lei n.º 14/24 (D.R. I Série)';
export const TERRITORIAL_SEED_VERSION = '2024.14.2';

export const OFFICIAL_PROVINCES_COUNT = 21;
export const OFFICIAL_MUNICIPALITIES_COUNT = 326;
export const OFFICIAL_COMMUNES_COUNT = 378;

// Catálogo oficial de sementeira das 21 Províncias de Angola (Lei n.º 14/24, de 5 de Setembro).
// Em produção, as províncias são carregadas dinamicamente de /provinces/{provinceId} no Firestore.
export const OFFICIAL_PROVINCES_SEED: readonly Province[] = [
  {
    id: 'cabinda',
    code: 'CAB',
    name: 'Cabinda',
    legacyName: 'Cabinda',
    capital: 'Cabinda',
    region: 'Norte',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo I)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'zaire',
    code: 'ZAI',
    name: 'Zaire',
    legacyName: 'Zaire',
    capital: 'Mbanza Kongo',
    region: 'Norte',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo II)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'uige',
    code: 'UIG',
    name: 'Uíge',
    legacyName: 'Uíge',
    capital: 'Uíge',
    region: 'Norte',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo III)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'bengo',
    code: 'BGO',
    name: 'Bengo',
    legacyName: 'Bengo',
    capital: 'Dande',
    region: 'Litoral Norte',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo IV)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'luanda',
    code: 'LDA',
    name: 'Luanda',
    legacyName: 'Luanda',
    capital: 'Ingombota',
    region: 'Litoral Norte',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo V)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'icolo_e_bengo',
    code: 'ICB',
    name: 'Icolo e Bengo',
    legacyName: 'Icolo e Bengo',
    capital: 'Catete',
    region: 'Litoral Norte',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo VI)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'cuanza_norte',
    code: 'CNO',
    name: 'Cuanza-Norte',
    legacyName: 'Cuanza Norte',
    capital: 'Cazengo',
    region: 'Norte Interior',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo VII)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'cuanza_sul',
    code: 'CSU',
    name: 'Cuanza-Sul',
    legacyName: 'Cuanza Sul',
    capital: 'Sumbe',
    region: 'Litoral Centro',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo VIII)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'malanje',
    code: 'MAL',
    name: 'Malanje',
    legacyName: 'Malanje',
    capital: 'Malanje',
    region: 'Norte Interior',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo IX)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'lunda_norte',
    code: 'LNO',
    name: 'Lunda-Norte',
    legacyName: 'Lunda Norte',
    capital: 'Dundo',
    region: 'Leste',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo X)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'lunda_sul',
    code: 'LSU',
    name: 'Lunda-Sul',
    legacyName: 'Lunda Sul',
    capital: 'Saurimo',
    region: 'Leste',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XI)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'moxico',
    code: 'MOX',
    name: 'Moxico',
    legacyName: 'Moxico',
    capital: 'Luena',
    region: 'Leste',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XII)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'moxico_leste',
    code: 'MLS',
    name: 'Moxico Leste',
    legacyName: 'Moxico Leste',
    capital: 'Cazombo',
    region: 'Leste Fronteira',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XIII)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'bie',
    code: 'BIE',
    name: 'Bié',
    legacyName: 'Bié',
    capital: 'Cuito',
    region: 'Planalto Central',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XIV)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'huambo',
    code: 'HUA',
    name: 'Huambo',
    legacyName: 'Huambo',
    capital: 'Huambo',
    region: 'Planalto Central',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XV)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'benguela',
    code: 'BEN',
    name: 'Benguela',
    legacyName: 'Benguela',
    capital: 'Benguela',
    region: 'Litoral Centro',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XVI)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'namibe',
    code: 'NAM',
    name: 'Namibe',
    legacyName: 'Namibe',
    capital: 'Moçâmedes',
    region: 'Litoral Sul',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XVII)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'huila',
    code: 'HUI',
    name: 'Huíla',
    legacyName: 'Huíla',
    capital: 'Lubango',
    region: 'Sul',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XVIII)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'cunene',
    code: 'CNN',
    name: 'Cunene',
    legacyName: 'Cunene',
    capital: 'Cuanhama',
    region: 'Sul Fronteira',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XIX)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'cubango',
    code: 'CUB',
    name: 'Cubango',
    legacyName: 'Cubango',
    capital: 'Menongue',
    region: 'Sudeste',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XX)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
  {
    id: 'cuando',
    code: 'CND',
    name: 'Cuando',
    legacyName: 'Cuando',
    capital: 'Mavinga',
    region: 'Sudeste Fronteira',
    diplomaReferencia: 'Lei n.º 14/24 (Anexo XXI)',
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  },
] as const;

// Alias mantido para compatibilidade como fallback local/offline caso o catálogo Firestore ainda não esteja carregado
export const PROVINCES: readonly Province[] = OFFICIAL_PROVINCES_SEED;

export const PROVINCE_BY_ID = new Map<ProvinceId, Province>(OFFICIAL_PROVINCES_SEED.map((p) => [p.id, p]));
export const PROVINCE_BY_CODE = new Map<ProvinceCode, Province>(
  OFFICIAL_PROVINCES_SEED.map((p) => [p.code, p])
);

export function slugifyTerritorialPart(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

const NORMALIZED_LOOKUP = new Map<string, ProvinceId>();
for (const p of OFFICIAL_PROVINCES_SEED) {
  NORMALIZED_LOOKUP.set(p.id, p.id);
  NORMALIZED_LOOKUP.set(p.code.toLowerCase(), p.id);
  NORMALIZED_LOOKUP.set(slugifyTerritorialPart(p.name), p.id);
  NORMALIZED_LOOKUP.set(slugifyTerritorialPart(p.legacyName), p.id);
}

export function normalizeProvinceId(
  value: string | null | undefined,
  fallback: ProvinceId = 'luanda',
  dynamicProvinces?: readonly Province[]
): ProvinceId {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const lower = trimmed.toLowerCase();
  const slug = slugifyTerritorialPart(trimmed);

  if (dynamicProvinces && dynamicProvinces.length > 0) {
    for (const p of dynamicProvinces) {
      if (
        p.id === trimmed ||
        p.id.toLowerCase() === lower ||
        p.code.toLowerCase() === lower ||
        slugifyTerritorialPart(p.name) === slug ||
        slugifyTerritorialPart(p.legacyName) === slug
      ) {
        return p.id;
      }
    }
  }

  const direct = NORMALIZED_LOOKUP.get(lower);
  if (direct) return direct;
  const slugged = NORMALIZED_LOOKUP.get(slug);
  if (slugged) return slugged;

  if (dynamicProvinces && slug) {
    return slug;
  }
  return fallback;
}

export function provinceIdToLegacyName(
  provinceId: ProvinceId,
  dynamicProvinces?: readonly Province[]
): AngolaProvince {
  const dynamicFound = dynamicProvinces?.find((p) => p.id === provinceId);
  if (dynamicFound) {
    return (dynamicFound.legacyName || dynamicFound.name) as AngolaProvince;
  }
  const found = PROVINCE_BY_ID.get(provinceId);
  return (found?.legacyName ?? 'Luanda') as AngolaProvince;
}

export function getProvinceById(
  provinceId: ProvinceId,
  dynamicProvinces?: readonly Province[]
): Province | undefined {
  const dynamicFound = dynamicProvinces?.find((p) => p.id === provinceId);
  if (dynamicFound) return dynamicFound;
  return PROVINCE_BY_ID.get(provinceId);
}

// ─── Catálogo Oficial Completo de Referência (Lei n.º 14/24, Anexos I–XXI) ───
// 21 Províncias · 326 Municípios · 378 Comunas.
// Usado exclusivamente para sementeira oficial controlada no Firestore por ADMIN_NACIONAL.
// A aplicação em produção carrega Províncias, Municípios e Comunas dinamicamente do Firestore.

const SEED_MUNICIPALITIES: Municipality[] = [];
const SEED_COMMUNES: Commune[] = [];

function addSeedMun(
  provinceId: ProvinceId,
  name: string,
  isSeat = false,
  diplomaReferencia = 'Lei n.º 14/24'
): string {
  const id = `${provinceId}__${slugifyTerritorialPart(name)}`;
  SEED_MUNICIPALITIES.push({
    id,
    provinceId,
    name,
    isProvincialSeat: isSeat,
    diplomaReferencia,
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  });
  return id;
}

function addSeedCom(
  munId: string,
  provinceId: ProvinceId,
  name: string,
  diplomaReferencia = 'Lei n.º 14/24'
): void {
  SEED_COMMUNES.push({
    id: `${munId}__${slugifyTerritorialPart(name)}`,
    municipalityId: munId,
    provinceId,
    name,
    diplomaReferencia,
    origem: TERRITORIAL_SEED_ORIGIN,
    versao: TERRITORIAL_SEED_VERSION,
    estado: 'Ativo',
  });
}

let m = '';

// ANEXO I — CABINDA (10 Municípios / 8 Comunas)
m = addSeedMun('cabinda', 'Cabinda', true);
m = addSeedMun('cabinda', 'Cacongo'); addSeedCom(m, 'cabinda', 'Lândana'); addSeedCom(m, 'cabinda', 'Dinde');
m = addSeedMun('cabinda', 'Buco Zau');
m = addSeedMun('cabinda', 'Belize'); addSeedCom(m, 'cabinda', 'Belize'); addSeedCom(m, 'cabinda', 'Luali');
m = addSeedMun('cabinda', 'Miconje');
m = addSeedMun('cabinda', 'Massabi');
m = addSeedMun('cabinda', 'Necuto'); addSeedCom(m, 'cabinda', 'Necuto'); addSeedCom(m, 'cabinda', 'Inhuca');
m = addSeedMun('cabinda', 'Tando Zinze'); addSeedCom(m, 'cabinda', 'Tando Zinze'); addSeedCom(m, 'cabinda', 'Malembo');
m = addSeedMun('cabinda', 'Liambo');
m = addSeedMun('cabinda', 'Ngoio');

// ANEXO II — ZAIRE (11 Municípios / 18 Comunas)
m = addSeedMun('zaire', 'Mbanza Kongo', true); addSeedCom(m, 'zaire', 'Mbanza Kongo'); addSeedCom(m, 'zaire', 'Madimba'); addSeedCom(m, 'zaire', 'Caluca'); addSeedCom(m, 'zaire', 'Quienze');
m = addSeedMun('zaire', 'Soyo'); addSeedCom(m, 'zaire', 'Soyo'); addSeedCom(m, 'zaire', 'Pedra de Feitiço');
m = addSeedMun('zaire', 'Nzeto'); addSeedCom(m, 'zaire', 'Nzeto'); addSeedCom(m, 'zaire', 'Musserra');
m = addSeedMun('zaire', 'Tomboco'); addSeedCom(m, 'zaire', 'Tomboco'); addSeedCom(m, 'zaire', 'Quinsimba'); addSeedCom(m, 'zaire', 'Quinzan');
m = addSeedMun('zaire', 'Cuimba'); addSeedCom(m, 'zaire', 'Cuimba'); addSeedCom(m, 'zaire', 'Buela'); addSeedCom(m, 'zaire', 'Luvaca');
m = addSeedMun('zaire', 'Nóqui');
m = addSeedMun('zaire', 'Luvo');
m = addSeedMun('zaire', 'Lufico'); addSeedCom(m, 'zaire', 'Lufico'); addSeedCom(m, 'zaire', 'Mpala');
m = addSeedMun('zaire', 'Quêlo');
m = addSeedMun('zaire', 'Serra de Canda');
m = addSeedMun('zaire', 'Quindeje'); addSeedCom(m, 'zaire', 'Quibala-Norte'); addSeedCom(m, 'zaire', 'Quindeje');

// ANEXO III — UÍGE (23 Municípios / 44 Comunas)
m = addSeedMun('uige', 'Uíge', true); addSeedCom(m, 'uige', 'Uíge'); addSeedCom(m, 'uige', 'Luanga'); addSeedCom(m, 'uige', 'Casseche'); addSeedCom(m, 'uige', 'Cancungo');
m = addSeedMun('uige', 'Dange Quitexe'); addSeedCom(m, 'uige', 'Quitexe'); addSeedCom(m, 'uige', 'Aldeia Viçosa');
m = addSeedMun('uige', 'Bungo');
m = addSeedMun('uige', 'Ambuíla');
m = addSeedMun('uige', 'Negage'); addSeedCom(m, 'uige', 'Negage'); addSeedCom(m, 'uige', 'Dimuca'); addSeedCom(m, 'uige', 'Quisseque');
m = addSeedMun('uige', 'Puri');
m = addSeedMun('uige', 'Maquela do Zombo'); addSeedCom(m, 'uige', 'Maquela do Zombo'); addSeedCom(m, 'uige', 'Quibocolo');
m = addSeedMun('uige', 'Damba'); addSeedCom(m, 'uige', 'Damba'); addSeedCom(m, 'uige', 'Petecusso'); addSeedCom(m, 'uige', 'Camatambo'); addSeedCom(m, 'uige', 'Lêmboa');
m = addSeedMun('uige', 'Sanza Pombo'); addSeedCom(m, 'uige', 'Sanza Pombo'); addSeedCom(m, 'uige', 'Uamba'); addSeedCom(m, 'uige', 'Cuilo Pombo'); addSeedCom(m, 'uige', 'Alfândega');
m = addSeedMun('uige', 'Bembe'); addSeedCom(m, 'uige', 'Bembe'); addSeedCom(m, 'uige', 'Mabai');
m = addSeedMun('uige', 'Milunga'); addSeedCom(m, 'uige', 'Milunga'); addSeedCom(m, 'uige', 'Macocola');
m = addSeedMun('uige', 'Songo'); addSeedCom(m, 'uige', 'Songo'); addSeedCom(m, 'uige', 'Quivuenga');
m = addSeedMun('uige', 'Quimbele'); addSeedCom(m, 'uige', 'Quimbele'); addSeedCom(m, 'uige', 'Icoca');
m = addSeedMun('uige', 'Cangola'); addSeedCom(m, 'uige', 'Cangola'); addSeedCom(m, 'uige', 'Bengo'); addSeedCom(m, 'uige', 'Caiongo');
m = addSeedMun('uige', 'Mucaba'); addSeedCom(m, 'uige', 'Mucaba'); addSeedCom(m, 'uige', 'Uando Mucaba');
m = addSeedMun('uige', 'Nova Esperança'); addSeedCom(m, 'uige', 'Nova Esperança'); addSeedCom(m, 'uige', 'Buenga-Sul'); addSeedCom(m, 'uige', 'Cuilo Camboso');
m = addSeedMun('uige', 'Sacandica'); addSeedCom(m, 'uige', 'Sacandica'); addSeedCom(m, 'uige', 'Cuilo Futa'); addSeedCom(m, 'uige', 'Beu');
m = addSeedMun('uige', 'Nosso');
m = addSeedMun('uige', 'Lucunga');
m = addSeedMun('uige', 'Quipedro');
m = addSeedMun('uige', 'Massau'); addSeedCom(m, 'uige', 'Massau'); addSeedCom(m, 'uige', 'Macolo');
m = addSeedMun('uige', 'Vista Alegre'); addSeedCom(m, 'uige', 'Vista Alegre'); addSeedCom(m, 'uige', 'Cambamba');
m = addSeedMun('uige', 'Alto Zaza'); addSeedCom(m, 'uige', 'Alto Zaza'); addSeedCom(m, 'uige', 'Cuango Calumbo');

// ANEXO IV — BENGO (12 Municípios / 19 Comunas)
m = addSeedMun('bengo', 'Dande', true); addSeedCom(m, 'bengo', 'Caxito'); addSeedCom(m, 'bengo', 'Mabubas'); addSeedCom(m, 'bengo', 'Quicabo');
m = addSeedMun('bengo', 'Quibaxe'); addSeedCom(m, 'bengo', 'Quibaxe'); addSeedCom(m, 'bengo', 'Paredes'); addSeedCom(m, 'bengo', 'Coxe');
m = addSeedMun('bengo', 'Muxaluando'); addSeedCom(m, 'bengo', 'Muxaluando'); addSeedCom(m, 'bengo', 'Quixico'); addSeedCom(m, 'bengo', 'Cage Mazumbo');
m = addSeedMun('bengo', 'Bula Atumba'); addSeedCom(m, 'bengo', 'Bula Atumba'); addSeedCom(m, 'bengo', 'Quiage');
m = addSeedMun('bengo', 'Ambriz'); addSeedCom(m, 'bengo', 'Ambriz'); addSeedCom(m, 'bengo', 'Bela Vista'); addSeedCom(m, 'bengo', 'Tabi');
m = addSeedMun('bengo', 'Pango Aluquém'); addSeedCom(m, 'bengo', 'Pango Aluquém'); addSeedCom(m, 'bengo', 'Cazuangongo');
m = addSeedMun('bengo', 'Barra do Dande');
m = addSeedMun('bengo', 'Piri');
m = addSeedMun('bengo', 'Quicunzo');
m = addSeedMun('bengo', 'Nambuangongo'); addSeedCom(m, 'bengo', 'Gombe'); addSeedCom(m, 'bengo', 'Canacassala'); addSeedCom(m, 'bengo', 'Zala');
m = addSeedMun('bengo', 'Úcua');
m = addSeedMun('bengo', 'Panguila');

// ANEXO V — LUANDA (16 Municípios / 13 Comunas)
m = addSeedMun('luanda', 'Ingombota', true);
m = addSeedMun('luanda', 'Cacuaco'); addSeedCom(m, 'luanda', 'Cacuaco'); addSeedCom(m, 'luanda', 'Kikolo');
m = addSeedMun('luanda', 'Cazenga'); addSeedCom(m, 'luanda', 'Cazenga'); addSeedCom(m, 'luanda', 'Kima Kieza');
m = addSeedMun('luanda', 'Viana');
m = addSeedMun('luanda', 'Belas'); addSeedCom(m, 'luanda', 'Barra do Cuanza'); addSeedCom(m, 'luanda', 'Cabolombo'); addSeedCom(m, 'luanda', 'Ramiros');
m = addSeedMun('luanda', 'Kilamba Kiaxi'); addSeedCom(m, 'luanda', 'Golfe'); addSeedCom(m, 'luanda', 'Nova Vida');
m = addSeedMun('luanda', 'Talatona'); addSeedCom(m, 'luanda', 'Benfica'); addSeedCom(m, 'luanda', 'Talatona');
m = addSeedMun('luanda', 'Mussulo');
m = addSeedMun('luanda', 'Sambizanga');
m = addSeedMun('luanda', 'Rangel');
m = addSeedMun('luanda', 'Maianga');
m = addSeedMun('luanda', 'Samba');
m = addSeedMun('luanda', 'Camama');
m = addSeedMun('luanda', 'Mulenvos');
m = addSeedMun('luanda', 'Kilamba'); addSeedCom(m, 'luanda', 'Kilamba'); addSeedCom(m, 'luanda', 'Vila Flôr');
m = addSeedMun('luanda', 'Hoji ya Henda');

// ANEXO VI — ICOLO E BENGO (7 Municípios / 11 Comunas)
m = addSeedMun('icolo_e_bengo', 'Catete', true); addSeedCom(m, 'icolo_e_bengo', 'Catete'); addSeedCom(m, 'icolo_e_bengo', 'Cassoneca'); addSeedCom(m, 'icolo_e_bengo', 'Caculo Cahango'); addSeedCom(m, 'icolo_e_bengo', 'Caxicane');
m = addSeedMun('icolo_e_bengo', 'Quiçama'); addSeedCom(m, 'icolo_e_bengo', 'Muxima'); addSeedCom(m, 'icolo_e_bengo', 'Quixinge'); addSeedCom(m, 'icolo_e_bengo', 'Demba Chio'); addSeedCom(m, 'icolo_e_bengo', 'Mumbondo');
m = addSeedMun('icolo_e_bengo', 'Calumbo');
m = addSeedMun('icolo_e_bengo', 'Cabiri');
m = addSeedMun('icolo_e_bengo', 'Cabo Ledo');
m = addSeedMun('icolo_e_bengo', 'Bom Jesus');
m = addSeedMun('icolo_e_bengo', 'Sequele'); addSeedCom(m, 'icolo_e_bengo', 'Funda'); addSeedCom(m, 'icolo_e_bengo', 'Quifangondo'); addSeedCom(m, 'icolo_e_bengo', 'Sequele');

// ANEXO VII — CUANZA-NORTE (17 Municípios / 24 Comunas)
m = addSeedMun('cuanza_norte', 'Cazengo', true); addSeedCom(m, 'cuanza_norte', 'Ndalatando'); addSeedCom(m, 'cuanza_norte', 'Caculo Camuiza');
m = addSeedMun('cuanza_norte', 'Golungo Alto'); addSeedCom(m, 'cuanza_norte', 'Golungo Alto'); addSeedCom(m, 'cuanza_norte', 'Cambondo'); addSeedCom(m, 'cuanza_norte', 'Quilombo quia Puto');
m = addSeedMun('cuanza_norte', 'Cambambe'); addSeedCom(m, 'cuanza_norte', 'Dondo'); addSeedCom(m, 'cuanza_norte', 'Dange ya Menha'); addSeedCom(m, 'cuanza_norte', 'São Pedro da Quilemba');
m = addSeedMun('cuanza_norte', 'Samba Cajú'); addSeedCom(m, 'cuanza_norte', 'Samba Cajú'); addSeedCom(m, 'cuanza_norte', 'Samba Lucala');
m = addSeedMun('cuanza_norte', 'Ambaca'); addSeedCom(m, 'cuanza_norte', 'Camabatela'); addSeedCom(m, 'cuanza_norte', 'Máua'); addSeedCom(m, 'cuanza_norte', 'Bindo');
m = addSeedMun('cuanza_norte', 'Lucala'); addSeedCom(m, 'cuanza_norte', 'Lucala'); addSeedCom(m, 'cuanza_norte', 'Quiangombe');
m = addSeedMun('cuanza_norte', 'Banga'); addSeedCom(m, 'cuanza_norte', 'Banga'); addSeedCom(m, 'cuanza_norte', 'Cariamba');
m = addSeedMun('cuanza_norte', 'Bolongongo');
m = addSeedMun('cuanza_norte', 'Quiculungo');
m = addSeedMun('cuanza_norte', 'Ngonguembo'); addSeedCom(m, 'cuanza_norte', 'Quilombo dos Dembos'); addSeedCom(m, 'cuanza_norte', 'Camame'); addSeedCom(m, 'cuanza_norte', 'Cavunga');
m = addSeedMun('cuanza_norte', 'Massangano'); addSeedCom(m, 'cuanza_norte', 'Massangano'); addSeedCom(m, 'cuanza_norte', 'Zenza do Itombe');
m = addSeedMun('cuanza_norte', 'Cêrca');
m = addSeedMun('cuanza_norte', 'Tango');
m = addSeedMun('cuanza_norte', 'Terreiro'); addSeedCom(m, 'cuanza_norte', 'Terreiro'); addSeedCom(m, 'cuanza_norte', 'Quiquiemba');
m = addSeedMun('cuanza_norte', 'Aldeia Nova');
m = addSeedMun('cuanza_norte', 'Caculo Cabaça');
m = addSeedMun('cuanza_norte', 'Luinga');

// ANEXO VIII — CUANZA-SUL (24 Municípios / 23 Comunas)
m = addSeedMun('cuanza_sul', 'Sumbe', true); addSeedCom(m, 'cuanza_sul', 'Sumbe'); addSeedCom(m, 'cuanza_sul', 'Quicombo');
m = addSeedMun('cuanza_sul', 'Calulo'); addSeedCom(m, 'cuanza_sul', 'Calulo'); addSeedCom(m, 'cuanza_sul', 'Cabuta');
m = addSeedMun('cuanza_sul', 'Gabela'); addSeedCom(m, 'cuanza_sul', 'Gabela'); addSeedCom(m, 'cuanza_sul', 'Assango');
m = addSeedMun('cuanza_sul', 'Cassongue'); addSeedCom(m, 'cuanza_sul', 'Cassongue'); addSeedCom(m, 'cuanza_sul', 'Atome'); addSeedCom(m, 'cuanza_sul', 'Dumbi');
m = addSeedMun('cuanza_sul', 'Porto Amboim'); addSeedCom(m, 'cuanza_sul', 'Porto Amboim'); addSeedCom(m, 'cuanza_sul', 'Capolo');
m = addSeedMun('cuanza_sul', 'Quibala'); addSeedCom(m, 'cuanza_sul', 'Quibala'); addSeedCom(m, 'cuanza_sul', 'Dala Cachibo');
m = addSeedMun('cuanza_sul', 'Seles'); addSeedCom(m, 'cuanza_sul', 'Seles'); addSeedCom(m, 'cuanza_sul', 'Botera');
m = addSeedMun('cuanza_sul', 'Waku Kungo');
m = addSeedMun('cuanza_sul', 'Mussende'); addSeedCom(m, 'cuanza_sul', 'Mussende'); addSeedCom(m, 'cuanza_sul', 'Quipaxi');
m = addSeedMun('cuanza_sul', 'Quilenda');
m = addSeedMun('cuanza_sul', 'Ebo'); addSeedCom(m, 'cuanza_sul', 'Ebo'); addSeedCom(m, 'cuanza_sul', 'Cassanje');
m = addSeedMun('cuanza_sul', 'Conda'); addSeedCom(m, 'cuanza_sul', 'Conda'); addSeedCom(m, 'cuanza_sul', 'Cunjo');
m = addSeedMun('cuanza_sul', 'Quirimbo');
m = addSeedMun('cuanza_sul', 'Munenga');
m = addSeedMun('cuanza_sul', 'Quissongo');
m = addSeedMun('cuanza_sul', 'Gungo');
m = addSeedMun('cuanza_sul', 'Sanga');
m = addSeedMun('cuanza_sul', 'Gangula');
m = addSeedMun('cuanza_sul', 'Pambangala');
m = addSeedMun('cuanza_sul', 'Condé');
m = addSeedMun('cuanza_sul', 'Amboiva');
m = addSeedMun('cuanza_sul', 'Lonhe'); addSeedCom(m, 'cuanza_sul', 'Lonhe'); addSeedCom(m, 'cuanza_sul', 'Cariango');
m = addSeedMun('cuanza_sul', 'Quenha');
m = addSeedMun('cuanza_sul', 'Boa Entrada');

// ANEXO IX — MALANJE (27 Municípios / 38 Comunas)
m = addSeedMun('malanje', 'Malanje', true); addSeedCom(m, 'malanje', 'Malanje'); addSeedCom(m, 'malanje', 'Lombe');
m = addSeedMun('malanje', 'Calandula'); addSeedCom(m, 'malanje', 'Calandula'); addSeedCom(m, 'malanje', 'Cota');
m = addSeedMun('malanje', 'Cacuso'); addSeedCom(m, 'malanje', 'Cacuso'); addSeedCom(m, 'malanje', 'Soqueco');
m = addSeedMun('malanje', 'Massango');
m = addSeedMun('malanje', 'Marimba'); addSeedCom(m, 'malanje', 'Marimba'); addSeedCom(m, 'malanje', 'Mangando');
m = addSeedMun('malanje', 'Quela'); addSeedCom(m, 'malanje', 'Quela'); addSeedCom(m, 'malanje', 'Bângalas');
m = addSeedMun('malanje', 'Quirima'); addSeedCom(m, 'malanje', 'Quirima'); addSeedCom(m, 'malanje', 'Sautar');
m = addSeedMun('malanje', 'Cangandala'); addSeedCom(m, 'malanje', 'Cangandala'); addSeedCom(m, 'malanje', 'Caribo'); addSeedCom(m, 'malanje', 'Culamagia');
m = addSeedMun('malanje', 'Cahombo'); addSeedCom(m, 'malanje', 'Cahombo'); addSeedCom(m, 'malanje', 'Micanda');
m = addSeedMun('malanje', 'Kunda dya Baze'); addSeedCom(m, 'malanje', 'Kunda dya Baze'); addSeedCom(m, 'malanje', 'Lemba');
m = addSeedMun('malanje', 'Cambundi Catembo'); addSeedCom(m, 'malanje', 'Cambundi Catembo'); addSeedCom(m, 'malanje', 'Dumba Cambango');
m = addSeedMun('malanje', 'Caculama'); addSeedCom(m, 'malanje', 'Caculama'); addSeedCom(m, 'malanje', 'Caxinga');
m = addSeedMun('malanje', 'Kiwaba Nzoji'); addSeedCom(m, 'malanje', 'Kiwaba Nzoji'); addSeedCom(m, 'malanje', 'Mufuma');
m = addSeedMun('malanje', 'Luquembo'); addSeedCom(m, 'malanje', 'Luquembo'); addSeedCom(m, 'malanje', 'Dombo wa Zanga');
m = addSeedMun('malanje', 'Cateco Cangola');
m = addSeedMun('malanje', 'Mbanji ya Ngola'); addSeedCom(m, 'malanje', 'Mbanji ya Ngola'); addSeedCom(m, 'malanje', 'Cabombo');
m = addSeedMun('malanje', 'Cuale');
m = addSeedMun('malanje', 'Pungu a Ndongo');
m = addSeedMun('malanje', 'Ngola Luiji'); addSeedCom(m, 'malanje', 'Ngola Luiji'); addSeedCom(m, 'malanje', 'Cambaxe');
m = addSeedMun('malanje', 'Quihuhu'); addSeedCom(m, 'malanje', 'Quihuhu'); addSeedCom(m, 'malanje', 'Quinguengue');
m = addSeedMun('malanje', 'Xandel'); addSeedCom(m, 'malanje', 'Xandel'); addSeedCom(m, 'malanje', 'Moma');
m = addSeedMun('malanje', 'Cambo Suinginge');
m = addSeedMun('malanje', 'Milando');
m = addSeedMun('malanje', 'Quitapa');
m = addSeedMun('malanje', 'Capunda'); addSeedCom(m, 'malanje', 'Capunda'); addSeedCom(m, 'malanje', 'Quimbango'); addSeedCom(m, 'malanje', 'Cunga Palanga');
m = addSeedMun('malanje', 'Muquixe');
m = addSeedMun('malanje', 'Quêssua');

// ANEXO X — LUNDA-NORTE (19 Municípios / 20 Comunas)
m = addSeedMun('lunda_norte', 'Dundo', true); addSeedCom(m, 'lunda_norte', 'Dundo'); addSeedCom(m, 'lunda_norte', 'Luachimo');
m = addSeedMun('lunda_norte', 'Cuilo'); addSeedCom(m, 'lunda_norte', 'Cuilo'); addSeedCom(m, 'lunda_norte', 'Caluango');
m = addSeedMun('lunda_norte', 'Lubalo'); addSeedCom(m, 'lunda_norte', 'Lubalo'); addSeedCom(m, 'lunda_norte', 'Muvuluoge');
m = addSeedMun('lunda_norte', 'Capenda Camulemba'); addSeedCom(m, 'lunda_norte', 'Capenda Camulemba'); addSeedCom(m, 'lunda_norte', 'Xinge');
m = addSeedMun('lunda_norte', 'Cuango');
m = addSeedMun('lunda_norte', 'Lucapa'); addSeedCom(m, 'lunda_norte', 'Lucapa'); addSeedCom(m, 'lunda_norte', 'Camissombo');
m = addSeedMun('lunda_norte', 'Cambulo'); addSeedCom(m, 'lunda_norte', 'Nzage'); addSeedCom(m, 'lunda_norte', 'Cachimo');
m = addSeedMun('lunda_norte', 'Xá Muteba');
m = addSeedMun('lunda_norte', 'Caungula');
m = addSeedMun('lunda_norte', 'Lóvua');
m = addSeedMun('lunda_norte', 'Chitato');
m = addSeedMun('lunda_norte', 'Xá Cassau'); addSeedCom(m, 'lunda_norte', 'Xá Cassau'); addSeedCom(m, 'lunda_norte', 'Capaia');
m = addSeedMun('lunda_norte', 'Camaxilo');
m = addSeedMun('lunda_norte', 'Luangue');
m = addSeedMun('lunda_norte', 'Luremo');
m = addSeedMun('lunda_norte', 'Canzar'); addSeedCom(m, 'lunda_norte', 'Canzar'); addSeedCom(m, 'lunda_norte', 'Luia');
m = addSeedMun('lunda_norte', 'Cassanje Calucala'); addSeedCom(m, 'lunda_norte', 'Cassanje Calucala'); addSeedCom(m, 'lunda_norte', 'Iongo');
m = addSeedMun('lunda_norte', 'Mussungue'); addSeedCom(m, 'lunda_norte', 'Mussungue'); addSeedCom(m, 'lunda_norte', 'Caita');
m = addSeedMun('lunda_norte', 'Cafunfo');

// ANEXO XI — LUNDA-SUL (14 Municípios / 4 Comunas)
m = addSeedMun('lunda_sul', 'Saurimo', true); addSeedCom(m, 'lunda_sul', 'Saurimo'); addSeedCom(m, 'lunda_sul', 'Mona Quimbundo');
m = addSeedMun('lunda_sul', 'Muconda');
m = addSeedMun('lunda_sul', 'Cacolo');
m = addSeedMun('lunda_sul', 'Dala');
m = addSeedMun('lunda_sul', 'Chiluage');
m = addSeedMun('lunda_sul', 'Cassai-Sul');
m = addSeedMun('lunda_sul', 'Xassengue'); addSeedCom(m, 'lunda_sul', 'Xassengue'); addSeedCom(m, 'lunda_sul', 'Cucumbi');
m = addSeedMun('lunda_sul', 'Alto Chicapa');
m = addSeedMun('lunda_sul', 'Sombo');
m = addSeedMun('lunda_sul', 'Muriege');
m = addSeedMun('lunda_sul', 'Luma Cassai');
m = addSeedMun('lunda_sul', 'Cazage');
m = addSeedMun('lunda_sul', 'Muangueji');
m = addSeedMun('lunda_sul', 'Cassengo');

// ANEXO XII — MOXICO (12 Municípios / 13 Comunas)
m = addSeedMun('moxico', 'Luena', true); addSeedCom(m, 'moxico', 'Luena'); addSeedCom(m, 'moxico', 'Cassongo');
m = addSeedMun('moxico', 'Cangamba'); addSeedCom(m, 'moxico', 'Cangamba'); addSeedCom(m, 'moxico', 'Cangombe'); addSeedCom(m, 'moxico', 'Cassamba'); addSeedCom(m, 'moxico', 'Muié');
m = addSeedMun('moxico', 'Lumbala Nguimbo'); addSeedCom(m, 'moxico', 'Lumbala Nguimbo'); addSeedCom(m, 'moxico', 'Mussuma Mitete'); addSeedCom(m, 'moxico', 'Sessa');
m = addSeedMun('moxico', 'Camanongue');
m = addSeedMun('moxico', 'Léua'); addSeedCom(m, 'moxico', 'Léua'); addSeedCom(m, 'moxico', 'Liangongo');
m = addSeedMun('moxico', 'Lutembo'); addSeedCom(m, 'moxico', 'Lutembo'); addSeedCom(m, 'moxico', 'Luvuei');
m = addSeedMun('moxico', 'Lucusse');
m = addSeedMun('moxico', 'Cangumbe');
m = addSeedMun('moxico', 'Chiúme');
m = addSeedMun('moxico', 'Alto Cuito');
m = addSeedMun('moxico', 'Ninda');
m = addSeedMun('moxico', 'Lutuai');

// ANEXO XIII — MOXICO LESTE (9 Municípios / 4 Comunas)
m = addSeedMun('moxico_leste', 'Cazombo', true); addSeedCom(m, 'moxico_leste', 'Cazombo'); addSeedCom(m, 'moxico_leste', 'Lumbala Caquengue');
m = addSeedMun('moxico_leste', 'Luau');
m = addSeedMun('moxico_leste', 'Cameia');
m = addSeedMun('moxico_leste', 'Luacano');
m = addSeedMun('moxico_leste', 'Lago Dilolo');
m = addSeedMun('moxico_leste', 'Nana Candundo');
m = addSeedMun('moxico_leste', 'Caianda');
m = addSeedMun('moxico_leste', 'Macondo'); addSeedCom(m, 'moxico_leste', 'Macondo'); addSeedCom(m, 'moxico_leste', 'Calunda');
m = addSeedMun('moxico_leste', 'Lóvua do Zambeze');

// ANEXO XIV — BIÉ (19 Municípios / 30 Comunas)
m = addSeedMun('bie', 'Cuito', true); addSeedCom(m, 'bie', 'Cuito'); addSeedCom(m, 'bie', 'Cunje');
m = addSeedMun('bie', 'Andulo'); addSeedCom(m, 'bie', 'Andulo'); addSeedCom(m, 'bie', 'Cassumbe'); addSeedCom(m, 'bie', 'Chivaúlo');
m = addSeedMun('bie', 'Camacupa'); addSeedCom(m, 'bie', 'Camacupa'); addSeedCom(m, 'bie', 'Cuanza'); addSeedCom(m, 'bie', 'Muinha');
m = addSeedMun('bie', 'Chitembo'); addSeedCom(m, 'bie', 'Chitembo'); addSeedCom(m, 'bie', 'Cachingues'); addSeedCom(m, 'bie', 'Malengue');
m = addSeedMun('bie', 'Catabola'); addSeedCom(m, 'bie', 'Catabola'); addSeedCom(m, 'bie', 'Caiuera'); addSeedCom(m, 'bie', 'Sande');
m = addSeedMun('bie', 'Chinguar'); addSeedCom(m, 'bie', 'Chinguar'); addSeedCom(m, 'bie', 'Cutato'); addSeedCom(m, 'bie', 'Cangote');
m = addSeedMun('bie', 'Cunhinga');
m = addSeedMun('bie', 'Cuemba'); addSeedCom(m, 'bie', 'Cuemba'); addSeedCom(m, 'bie', 'Munhango'); addSeedCom(m, 'bie', 'Sachinemuna');
m = addSeedMun('bie', 'Nharêa'); addSeedCom(m, 'bie', 'Nharêa'); addSeedCom(m, 'bie', 'Gamba'); addSeedCom(m, 'bie', 'Caieie');
m = addSeedMun('bie', 'Luando');
m = addSeedMun('bie', 'Ringoma');
m = addSeedMun('bie', 'Mumbué'); addSeedCom(m, 'bie', 'Mumbué'); addSeedCom(m, 'bie', 'Mutumbo'); addSeedCom(m, 'bie', 'Soma Cuanza');
m = addSeedMun('bie', 'Calucinga');
m = addSeedMun('bie', 'Chicala');
m = addSeedMun('bie', 'Chipeta'); addSeedCom(m, 'bie', 'Chipeta'); addSeedCom(m, 'bie', 'Chiuca');
m = addSeedMun('bie', 'Umpulo');
m = addSeedMun('bie', 'Lúbia'); addSeedCom(m, 'bie', 'Lúbia'); addSeedCom(m, 'bie', 'Dando');
m = addSeedMun('bie', 'Cambândua');
m = addSeedMun('bie', 'Belo Horizonte');

// ANEXO XV — HUAMBO (17 Municípios / 30 Comunas)
m = addSeedMun('huambo', 'Huambo', true); addSeedCom(m, 'huambo', 'Huambo'); addSeedCom(m, 'huambo', 'Calima');
m = addSeedMun('huambo', 'Bailundo'); addSeedCom(m, 'huambo', 'Bailundo'); addSeedCom(m, 'huambo', 'Lunge'); addSeedCom(m, 'huambo', 'Luvemba');
m = addSeedMun('huambo', 'Londuimbali'); addSeedCom(m, 'huambo', 'Londuimbali'); addSeedCom(m, 'huambo', 'Cumbira'); addSeedCom(m, 'huambo', 'Ussoque');
m = addSeedMun('huambo', 'Caála'); addSeedCom(m, 'huambo', 'Caála'); addSeedCom(m, 'huambo', 'Calenga'); addSeedCom(m, 'huambo', 'Catata');
m = addSeedMun('huambo', 'Chicala Choloanga'); addSeedCom(m, 'huambo', 'Chicala'); addSeedCom(m, 'huambo', 'Mbave');
m = addSeedMun('huambo', 'Cachiungo'); addSeedCom(m, 'huambo', 'Cachiungo'); addSeedCom(m, 'huambo', 'Chinhama');
m = addSeedMun('huambo', 'Mungo'); addSeedCom(m, 'huambo', 'Mungo'); addSeedCom(m, 'huambo', 'Cambuengo');
m = addSeedMun('huambo', 'Longonjo'); addSeedCom(m, 'huambo', 'Longonjo'); addSeedCom(m, 'huambo', 'Lépi');
m = addSeedMun('huambo', 'Ucuma'); addSeedCom(m, 'huambo', 'Ucuma'); addSeedCom(m, 'huambo', 'Cacoma'); addSeedCom(m, 'huambo', 'Mundundo');
m = addSeedMun('huambo', 'Ecunha'); addSeedCom(m, 'huambo', 'Ecunha'); addSeedCom(m, 'huambo', 'Quipeio');
m = addSeedMun('huambo', 'Chinjenje'); addSeedCom(m, 'huambo', 'Chinjenje'); addSeedCom(m, 'huambo', 'Chiaca');
m = addSeedMun('huambo', 'Bimbe'); addSeedCom(m, 'huambo', 'Bimbe'); addSeedCom(m, 'huambo', 'Hengue');
m = addSeedMun('huambo', 'Sambo'); addSeedCom(m, 'huambo', 'Sambo'); addSeedCom(m, 'huambo', 'Samboto');
m = addSeedMun('huambo', 'Galanga');
m = addSeedMun('huambo', 'Alto Hama');
m = addSeedMun('huambo', 'Chilata');
m = addSeedMun('huambo', 'Cuima');

// ANEXO XVI — BENGUELA (23 Municípios / 12 Comunas)
m = addSeedMun('benguela', 'Benguela', true);
m = addSeedMun('benguela', 'Ganda');
m = addSeedMun('benguela', 'Lobito');
m = addSeedMun('benguela', 'Catumbela');
m = addSeedMun('benguela', 'Bocoio'); addSeedCom(m, 'benguela', 'Bocoio'); addSeedCom(m, 'benguela', 'Cubal do Lumbo'); addSeedCom(m, 'benguela', 'Monte Belo');
m = addSeedMun('benguela', 'Balombo'); addSeedCom(m, 'benguela', 'Balombo'); addSeedCom(m, 'benguela', 'Maca Mombolo');
m = addSeedMun('benguela', 'Cubal');
m = addSeedMun('benguela', 'Baía Farta');
m = addSeedMun('benguela', 'Caimbambo'); addSeedCom(m, 'benguela', 'Caimbambo'); addSeedCom(m, 'benguela', 'Caiave'); addSeedCom(m, 'benguela', 'Viangombe');
m = addSeedMun('benguela', 'Chongorói'); addSeedCom(m, 'benguela', 'Chongorói'); addSeedCom(m, 'benguela', 'Camuine');
m = addSeedMun('benguela', 'Egito Praia'); addSeedCom(m, 'benguela', 'Egito Praia'); addSeedCom(m, 'benguela', 'Canjala');
m = addSeedMun('benguela', 'Chindumbo');
m = addSeedMun('benguela', 'Dombe Grande');
m = addSeedMun('benguela', 'Capupa');
m = addSeedMun('benguela', 'Biópio');
m = addSeedMun('benguela', 'Chila');
m = addSeedMun('benguela', 'Chicuma');
m = addSeedMun('benguela', 'Babaera');
m = addSeedMun('benguela', 'Iambala');
m = addSeedMun('benguela', 'Catengue');
m = addSeedMun('benguela', 'Bolonguera');
m = addSeedMun('benguela', 'Canhamela');
m = addSeedMun('benguela', 'Navegantes');

// ANEXO XVII — NAMIBE (9 Municípios / 11 Comunas)
m = addSeedMun('namibe', 'Moçâmedes', true);
m = addSeedMun('namibe', 'Tômbwa');
m = addSeedMun('namibe', 'Bibala'); addSeedCom(m, 'namibe', 'Bibala'); addSeedCom(m, 'namibe', 'Capangombe'); addSeedCom(m, 'namibe', 'Caitou'); addSeedCom(m, 'namibe', 'Lola');
m = addSeedMun('namibe', 'Virei'); addSeedCom(m, 'namibe', 'Virei'); addSeedCom(m, 'namibe', 'Cainde');
m = addSeedMun('namibe', 'Camucuio'); addSeedCom(m, 'namibe', 'Camucuio'); addSeedCom(m, 'namibe', 'Mamué'); addSeedCom(m, 'namibe', 'Chingo');
m = addSeedMun('namibe', 'Lucira'); addSeedCom(m, 'namibe', 'Lucira'); addSeedCom(m, 'namibe', 'Bentiaba');
m = addSeedMun('namibe', 'Iona');
m = addSeedMun('namibe', 'Sacomar');
m = addSeedMun('namibe', 'Cacimbas');

// ANEXO XVIII — HUÍLA (23 Municípios / 28 Comunas)
m = addSeedMun('huila', 'Lubango', true); addSeedCom(m, 'huila', 'Lubango'); addSeedCom(m, 'huila', 'Huíla');
m = addSeedMun('huila', 'Caconda'); addSeedCom(m, 'huila', 'Caconda'); addSeedCom(m, 'huila', 'Gungue'); addSeedCom(m, 'huila', 'Uaba'); addSeedCom(m, 'huila', 'Cusse');
m = addSeedMun('huila', 'Gambos'); addSeedCom(m, 'huila', 'Chiange'); addSeedCom(m, 'huila', 'Chimbemba');
m = addSeedMun('huila', 'Humpata');
m = addSeedMun('huila', 'Cuvango');
m = addSeedMun('huila', 'Quipungo');
m = addSeedMun('huila', 'Chibia'); addSeedCom(m, 'huila', 'Chibia'); addSeedCom(m, 'huila', 'Jau');
m = addSeedMun('huila', 'Quilengues'); addSeedCom(m, 'huila', 'Quilengues'); addSeedCom(m, 'huila', 'Impulo'); addSeedCom(m, 'huila', 'Dinde');
m = addSeedMun('huila', 'Caluquembe'); addSeedCom(m, 'huila', 'Caluquembe'); addSeedCom(m, 'huila', 'Calépi'); addSeedCom(m, 'huila', 'Negola');
m = addSeedMun('huila', 'Matala');
m = addSeedMun('huila', 'Jamba Mineira'); addSeedCom(m, 'huila', 'Jamba Mineira'); addSeedCom(m, 'huila', 'Cassinga');
m = addSeedMun('huila', 'Chipindo'); addSeedCom(m, 'huila', 'Chipindo'); addSeedCom(m, 'huila', 'Bambi');
m = addSeedMun('huila', 'Chicomba'); addSeedCom(m, 'huila', 'Chicomba'); addSeedCom(m, 'huila', 'Cutenda');
m = addSeedMun('huila', 'Cacula'); addSeedCom(m, 'huila', 'Cacula'); addSeedCom(m, 'huila', 'Tchicuaqueia');
m = addSeedMun('huila', 'Dongo');
m = addSeedMun('huila', 'Hoque');
m = addSeedMun('huila', 'Capelongo'); addSeedCom(m, 'huila', 'Capelongo'); addSeedCom(m, 'huila', 'Mulondo');
m = addSeedMun('huila', 'Chituto');
m = addSeedMun('huila', 'Capunda Cavilongo'); addSeedCom(m, 'huila', 'Capunda Cavilongo'); addSeedCom(m, 'huila', 'Quihita');
m = addSeedMun('huila', 'Viti Vivali');
m = addSeedMun('huila', 'Galangue');
m = addSeedMun('huila', 'Palanca');
m = addSeedMun('huila', 'Chicungo');

// ANEXO XIX — CUNENE (14 Municípios / 10 Comunas)
m = addSeedMun('cunene', 'Cuanhama', true); addSeedCom(m, 'cunene', 'Ondjiva'); addSeedCom(m, 'cunene', 'Môngua');
m = addSeedMun('cunene', 'Ombadja'); addSeedCom(m, 'cunene', 'Xangongo'); addSeedCom(m, 'cunene', 'Ombala yo Mungu');
m = addSeedMun('cunene', 'Curoca');
m = addSeedMun('cunene', 'Cahama'); addSeedCom(m, 'cunene', 'Cahama'); addSeedCom(m, 'cunene', 'Otchinjau');
m = addSeedMun('cunene', 'Cuvelai'); addSeedCom(m, 'cunene', 'Calonga'); addSeedCom(m, 'cunene', 'Cubati');
m = addSeedMun('cunene', 'Namacunde');
m = addSeedMun('cunene', 'Chiéde');
m = addSeedMun('cunene', 'Nehone');
m = addSeedMun('cunene', 'Humbe'); addSeedCom(m, 'cunene', 'Humbe'); addSeedCom(m, 'cunene', 'Mucope');
m = addSeedMun('cunene', 'Mupa');
m = addSeedMun('cunene', 'Naulila');
m = addSeedMun('cunene', 'Chitado');
m = addSeedMun('cunene', 'Cafima');
m = addSeedMun('cunene', 'Chissuata');

// ANEXO XX — CUBANGO (11 Municípios / 12 Comunas)
m = addSeedMun('cubango', 'Menongue', true);
m = addSeedMun('cubango', 'Cuchi');
m = addSeedMun('cubango', 'Calai');
m = addSeedMun('cubango', 'Nancova'); addSeedCom(m, 'cubango', 'Nancova'); addSeedCom(m, 'cubango', 'Rito');
m = addSeedMun('cubango', 'Cuangar');
m = addSeedMun('cubango', 'Savate'); addSeedCom(m, 'cubango', 'Savate'); addSeedCom(m, 'cubango', 'Bondo Caíla');
m = addSeedMun('cubango', 'Caiundo'); addSeedCom(m, 'cubango', 'Caiundo'); addSeedCom(m, 'cubango', 'Jamba Cueio');
m = addSeedMun('cubango', 'Longa'); addSeedCom(m, 'cubango', 'Longa'); addSeedCom(m, 'cubango', 'Baixo Longa');
m = addSeedMun('cubango', 'Cutato'); addSeedCom(m, 'cubango', 'Cutato'); addSeedCom(m, 'cubango', 'Vissati');
m = addSeedMun('cubango', 'Chinguanja');
m = addSeedMun('cubango', 'Mavengue'); addSeedCom(m, 'cubango', 'Mavengue'); addSeedCom(m, 'cubango', 'Maué');

// ANEXO XXI — CUANDO (9 Municípios / 6 Comunas)
m = addSeedMun('cuando', 'Mavinga', true);
m = addSeedMun('cuando', 'Cuito Cuanavale'); addSeedCom(m, 'cuando', 'Cuito Cuanavale'); addSeedCom(m, 'cuando', 'Lupire');
m = addSeedMun('cuando', 'Dirico'); addSeedCom(m, 'cuando', 'Dirico'); addSeedCom(m, 'cuando', 'Xamavera');
m = addSeedMun('cuando', 'Rivungo');
m = addSeedMun('cuando', 'Xipundo');
m = addSeedMun('cuando', 'Dima'); addSeedCom(m, 'cuando', 'Cunjamba'); addSeedCom(m, 'cuando', 'Cutuile');
m = addSeedMun('cuando', 'Luiana');
m = addSeedMun('cuando', 'Mucusso');
m = addSeedMun('cuando', 'Luengue');

export const OFFICIAL_MUNICIPALITIES_SEED: readonly Municipality[] = SEED_MUNICIPALITIES;
export const OFFICIAL_COMMUNES_SEED: readonly Commune[] = SEED_COMMUNES;

export interface OfficialCatalogSeedAudit {
  valid: boolean;
  errors: string[];
  stats: {
    provinces: number;
    municipalities: number;
    communes: number;
  };
}

export function validateOfficialCatalogSeed(
  provinces: readonly Province[] = OFFICIAL_PROVINCES_SEED,
  municipalities: readonly Municipality[] = OFFICIAL_MUNICIPALITIES_SEED,
  communes: readonly Commune[] = OFFICIAL_COMMUNES_SEED,
  options?: { enforceOfficialTotals?: boolean }
): OfficialCatalogSeedAudit {
  const errors: string[] = [];
  const enforceTotals = options?.enforceOfficialTotals ?? true;

  if (provinces.length !== OFFICIAL_PROVINCES_COUNT) {
    errors.push(
      `Número de províncias inválido: esperado ${OFFICIAL_PROVINCES_COUNT}, encontrado ${provinces.length}.`
    );
  }
  if (enforceTotals && municipalities.length !== OFFICIAL_MUNICIPALITIES_COUNT) {
    errors.push(
      `Número de municípios inválido: esperado ${OFFICIAL_MUNICIPALITIES_COUNT}, encontrado ${municipalities.length}.`
    );
  }
  if (enforceTotals && communes.length !== OFFICIAL_COMMUNES_COUNT) {
    errors.push(
      `Número de comunas inválido: esperado ${OFFICIAL_COMMUNES_COUNT}, encontrado ${communes.length}.`
    );
  }

  const provIdSet = new Set<ProvinceId>();
  const provCodeSet = new Set<string>();
  for (const p of provinces) {
    if (provIdSet.has(p.id)) errors.push(`Província duplicada: ${p.id}.`);
    if (provCodeSet.has(p.code)) errors.push(`Código de província duplicado: ${p.code}.`);
    provIdSet.add(p.id);
    provCodeSet.add(p.code);
  }
  for (const requiredId of PROVINCE_IDS) {
    if (!provIdSet.has(requiredId)) {
      errors.push(`Província oficial ausente: ${requiredId}.`);
    }
  }

  const munById = new Map<string, Municipality>();
  const munKeys = new Set<string>();
  const seatCountByProv = new Map<ProvinceId, number>();

  for (const mun of municipalities) {
    if (!provIdSet.has(mun.provinceId)) {
      errors.push(`Município ${mun.id} com província inválida: ${mun.provinceId}.`);
    }
    const expectedId = `${mun.provinceId}__${slugifyTerritorialPart(mun.name)}`;
    if (mun.id !== expectedId) {
      errors.push(`ID não determinístico no município ${mun.name}: ${mun.id} != ${expectedId}.`);
    }
    if (munById.has(mun.id)) {
      errors.push(`ID de município duplicado: ${mun.id}.`);
    }
    const normKey = `${mun.provinceId}::${slugifyTerritorialPart(mun.name)}`;
    if (munKeys.has(normKey)) {
      errors.push(`Município duplicado na província ${mun.provinceId}: ${mun.name}.`);
    }
    munKeys.add(normKey);
    munById.set(mun.id, mun);
    if (mun.isProvincialSeat) {
      seatCountByProv.set(mun.provinceId, (seatCountByProv.get(mun.provinceId) ?? 0) + 1);
    }
  }

  for (const pid of PROVINCE_IDS) {
    const seats = seatCountByProv.get(pid) ?? 0;
    if (seats !== 1) {
      errors.push(`Província ${pid} deve ter exactamente 1 sede registada (encontrado: ${seats}).`);
    }
  }

  const comIdSet = new Set<string>();
  const comKeys = new Set<string>();
  for (const com of communes) {
    if (!provIdSet.has(com.provinceId)) {
      errors.push(`Comuna ${com.id} com província inválida: ${com.provinceId}.`);
    }
    const parentMun = munById.get(com.municipalityId);
    if (!parentMun) {
      errors.push(`Comuna ${com.id} sem município pai válido: ${com.municipalityId}.`);
    } else if (parentMun.provinceId !== com.provinceId) {
      errors.push(
        `Comuna ${com.id} tem provinceId (${com.provinceId}) diferente do município (${parentMun.provinceId}).`
      );
    }
    const expectedId = `${com.municipalityId}__${slugifyTerritorialPart(com.name)}`;
    if (com.id !== expectedId) {
      errors.push(`ID não determinístico na comuna ${com.name}: ${com.id} != ${expectedId}.`);
    }
    if (comIdSet.has(com.id)) {
      errors.push(`ID de comuna duplicado: ${com.id}.`);
    }
    const normKey = `${com.municipalityId}::${slugifyTerritorialPart(com.name)}`;
    if (comKeys.has(normKey)) {
      errors.push(`Comuna duplicada no município ${com.municipalityId}: ${com.name}.`);
    }
    comIdSet.add(com.id);
    comKeys.add(normKey);
  }

  return {
    valid: errors.length === 0,
    errors,
    stats: {
      provinces: provinces.length,
      municipalities: municipalities.length,
      communes: communes.length,
    },
  };
}

export function assertValidOfficialCatalogSeed(): OfficialCatalogSeedAudit {
  const audit = validateOfficialCatalogSeed();
  if (!audit.valid) {
    throw new Error(`Auditoria da Base Lei n.º 14/24 falhou: ${audit.errors.slice(0, 5).join(' | ')}`);
  }
  return audit;
}
