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
export const TERRITORIAL_SEED_VERSION = '2024.14.1';

// Catálogo fixo oficial das 21 Províncias de Angola (Lei n.º 14/24, de 5 de Setembro)
export const PROVINCES: readonly Province[] = [
  { id: 'cabinda', code: 'CAB', name: 'Cabinda', legacyName: 'Cabinda', capital: 'Cabinda', region: 'Norte' },
  { id: 'zaire', code: 'ZAI', name: 'Zaire', legacyName: 'Zaire', capital: 'Mbanza Kongo', region: 'Norte' },
  { id: 'uige', code: 'UIG', name: 'Uíge', legacyName: 'Uíge', capital: 'Uíge', region: 'Norte' },
  { id: 'bengo', code: 'BGO', name: 'Bengo', legacyName: 'Bengo', capital: 'Dande', region: 'Litoral Norte' },
  { id: 'icolo_e_bengo', code: 'ICB', name: 'Icolo e Bengo', legacyName: 'Icolo e Bengo', capital: 'Catete', region: 'Litoral Norte' },
  { id: 'luanda', code: 'LDA', name: 'Luanda', legacyName: 'Luanda', capital: 'Ingombota', region: 'Litoral Norte' },
  { id: 'cuanza_norte', code: 'CNO', name: 'Cuanza-Norte', legacyName: 'Cuanza Norte', capital: 'Cazengo', region: 'Norte Interior' },
  { id: 'cuanza_sul', code: 'CSU', name: 'Cuanza-Sul', legacyName: 'Cuanza Sul', capital: 'Sumbe', region: 'Litoral Centro' },
  { id: 'malanje', code: 'MAL', name: 'Malanje', legacyName: 'Malanje', capital: 'Malanje', region: 'Norte Interior' },
  { id: 'lunda_norte', code: 'LNO', name: 'Lunda-Norte', legacyName: 'Lunda Norte', capital: 'Dundo', region: 'Leste' },
  { id: 'lunda_sul', code: 'LSU', name: 'Lunda-Sul', legacyName: 'Lunda Sul', capital: 'Saurimo', region: 'Leste' },
  { id: 'moxico', code: 'MOX', name: 'Moxico', legacyName: 'Moxico', capital: 'Luena', region: 'Leste' },
  { id: 'moxico_leste', code: 'MLS', name: 'Moxico Leste', legacyName: 'Moxico Leste', capital: 'Cazombo', region: 'Leste Fronteira' },
  { id: 'bie', code: 'BIE', name: 'Bié', legacyName: 'Bié', capital: 'Cuito', region: 'Planalto Central' },
  { id: 'huambo', code: 'HUA', name: 'Huambo', legacyName: 'Huambo', capital: 'Huambo', region: 'Planalto Central' },
  { id: 'benguela', code: 'BEN', name: 'Benguela', legacyName: 'Benguela', capital: 'Benguela', region: 'Litoral Centro' },
  { id: 'namibe', code: 'NAM', name: 'Namibe', legacyName: 'Namibe', capital: 'Moçâmedes', region: 'Litoral Sul' },
  { id: 'huila', code: 'HUI', name: 'Huíla', legacyName: 'Huíla', capital: 'Lubango', region: 'Sul' },
  { id: 'cunene', code: 'CNN', name: 'Cunene', legacyName: 'Cunene', capital: 'Cuanhama', region: 'Sul Fronteira' },
  { id: 'cubango', code: 'CUB', name: 'Cubango', legacyName: 'Cubango', capital: 'Menongue', region: 'Sudeste' },
  { id: 'cuando', code: 'CND', name: 'Cuando', legacyName: 'Cuando', capital: 'Mavinga', region: 'Sudeste Fronteira' },
] as const;

export const PROVINCE_BY_ID = new Map<ProvinceId, Province>(PROVINCES.map((p) => [p.id, p]));
export const PROVINCE_BY_CODE = new Map<ProvinceCode, Province>(PROVINCES.map((p) => [p.code, p]));

export function slugifyTerritorialPart(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

const NORMALIZED_LOOKUP = new Map<string, ProvinceId>();
for (const p of PROVINCES) {
  NORMALIZED_LOOKUP.set(p.id, p.id);
  NORMALIZED_LOOKUP.set(p.code.toLowerCase(), p.id);
  NORMALIZED_LOOKUP.set(slugifyTerritorialPart(p.name), p.id);
  NORMALIZED_LOOKUP.set(slugifyTerritorialPart(p.legacyName), p.id);
}

export function normalizeProvinceId(
  value: string | null | undefined,
  fallback: ProvinceId = 'luanda'
): ProvinceId {
  if (!value) return fallback;
  const trimmed = value.trim();
  const direct = NORMALIZED_LOOKUP.get(trimmed.toLowerCase());
  if (direct) return direct;
  const slugged = NORMALIZED_LOOKUP.get(slugifyTerritorialPart(trimmed));
  return slugged ?? fallback;
}

export function provinceIdToLegacyName(provinceId: ProvinceId): AngolaProvince {
  const found = PROVINCE_BY_ID.get(provinceId);
  return (found?.legacyName ?? 'Luanda') as AngolaProvince;
}

export function getProvinceById(provinceId: ProvinceId): Province | undefined {
  return PROVINCE_BY_ID.get(provinceId);
}

// ─── Catálogo Oficial de Referência (Lei n.º 14/24, Anexos I–XI + Sedes XII–XXI) ───
// Usado exclusivamente para sementeira oficial controlada no Firestore por ADMIN_NACIONAL.
// A aplicação em produção carrega e consulta Municípios e Comunas dinamicamente do Firestore.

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

// CABINDA (Anexo I — 10 Municípios / 8 Comunas)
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

// ZAIRE (Anexo II — 11 Municípios / 18 Comunas)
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

// UÍGE (Anexo III — 23 Municípios / 44 Comunas)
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

// BENGO (Anexo IV — 12 Municípios / 19 Comunas)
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

// LUANDA (Anexo V — 16 Municípios / 13 Comunas)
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

// ICOLO E BENGO (Anexo VI — 7 Municípios / 11 Comunas)
m = addSeedMun('icolo_e_bengo', 'Catete', true); addSeedCom(m, 'icolo_e_bengo', 'Catete'); addSeedCom(m, 'icolo_e_bengo', 'Cassoneca'); addSeedCom(m, 'icolo_e_bengo', 'Caculo Cahango'); addSeedCom(m, 'icolo_e_bengo', 'Caxicane');
m = addSeedMun('icolo_e_bengo', 'Quiçama'); addSeedCom(m, 'icolo_e_bengo', 'Muxima'); addSeedCom(m, 'icolo_e_bengo', 'Quixinge'); addSeedCom(m, 'icolo_e_bengo', 'Demba Chio'); addSeedCom(m, 'icolo_e_bengo', 'Mumbondo');
m = addSeedMun('icolo_e_bengo', 'Calumbo');
m = addSeedMun('icolo_e_bengo', 'Cabiri');
m = addSeedMun('icolo_e_bengo', 'Cabo Ledo');
m = addSeedMun('icolo_e_bengo', 'Bom Jesus');
m = addSeedMun('icolo_e_bengo', 'Sequele'); addSeedCom(m, 'icolo_e_bengo', 'Funda'); addSeedCom(m, 'icolo_e_bengo', 'Quifangondo'); addSeedCom(m, 'icolo_e_bengo', 'Sequele');

// CUANZA-NORTE (Anexo VII — 17 Municípios / 24 Comunas)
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

// CUANZA-SUL (Anexo VIII — 24 Municípios / 23 Comunas)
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

// MALANJE (Anexo IX — 27 Municípios / 38 Comunas)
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

// LUNDA-NORTE (Anexo X — 19 Municípios / 20 Comunas)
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

// LUNDA-SUL (Anexo XI — 14 Municípios / 4 Comunas)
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

// SEDES PROVINCIAIS OFICIAIS (Anexos XII a XXI — registos adicionais carregados via Painel Territorial por ADMIN_NACIONAL)
addSeedMun('moxico', 'Luena', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('moxico_leste', 'Cazombo', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('bie', 'Cuito', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('huambo', 'Huambo', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('benguela', 'Benguela', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('namibe', 'Moçâmedes', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('huila', 'Lubango', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('cunene', 'Cuanhama', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('cubango', 'Menongue', true, 'Lei n.º 14/24 (Sede)');
addSeedMun('cuando', 'Mavinga', true, 'Lei n.º 14/24 (Sede)');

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
  provinces: readonly Province[] = PROVINCES,
  municipalities: readonly Municipality[] = OFFICIAL_MUNICIPALITIES_SEED,
  communes: readonly Commune[] = OFFICIAL_COMMUNES_SEED
): OfficialCatalogSeedAudit {
  const errors: string[] = [];

  if (provinces.length !== 21) {
    errors.push(`Número de províncias inválido: esperado 21, encontrado ${provinces.length}.`);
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

  for (const m of municipalities) {
    if (!provIdSet.has(m.provinceId)) {
      errors.push(`Município ${m.id} com província inválida: ${m.provinceId}.`);
    }
    const expectedId = `${m.provinceId}__${slugifyTerritorialPart(m.name)}`;
    if (m.id !== expectedId) {
      errors.push(`ID não determinístico no município ${m.name}: ${m.id} != ${expectedId}.`);
    }
    if (munById.has(m.id)) {
      errors.push(`ID de município duplicado: ${m.id}.`);
    }
    const normKey = `${m.provinceId}::${slugifyTerritorialPart(m.name)}`;
    if (munKeys.has(normKey)) {
      errors.push(`Município duplicado na província ${m.provinceId}: ${m.name}.`);
    }
    munKeys.add(normKey);
    munById.set(m.id, m);
    if (m.isProvincialSeat) {
      seatCountByProv.set(m.provinceId, (seatCountByProv.get(m.provinceId) ?? 0) + 1);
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
  for (const c of communes) {
    if (!provIdSet.has(c.provinceId)) {
      errors.push(`Comuna ${c.id} com província inválida: ${c.provinceId}.`);
    }
    const parentMun = munById.get(c.municipalityId);
    if (!parentMun) {
      errors.push(`Comuna ${c.id} sem município pai válido: ${c.municipalityId}.`);
    } else if (parentMun.provinceId !== c.provinceId) {
      errors.push(
        `Comuna ${c.id} tem provinceId (${c.provinceId}) diferente do município (${parentMun.provinceId}).`
      );
    }
    const expectedId = `${c.municipalityId}__${slugifyTerritorialPart(c.name)}`;
    if (c.id !== expectedId) {
      errors.push(`ID não determinístico na comuna ${c.name}: ${c.id} != ${expectedId}.`);
    }
    if (comIdSet.has(c.id)) {
      errors.push(`ID de comuna duplicado: ${c.id}.`);
    }
    const normKey = `${c.municipalityId}::${slugifyTerritorialPart(c.name)}`;
    if (comKeys.has(normKey)) {
      errors.push(`Comuna duplicada no município ${c.municipalityId}: ${c.name}.`);
    }
    comIdSet.add(c.id);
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
