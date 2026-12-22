// Rule data: every value the engine uses, with the document and clause it comes from.
// Clause texts checked against specs/bangkok-buildable-envelope/research/sources/*.txt.
// Swap this file to move to another plan revision (for example the 4th revision of the Bangkok plan).
import type { BuildingType } from '../types';

export type Confidence = 'primary' | 'secondary';
/** rule: a legal requirement. assumption: a design assumption of this tool. note: shown, not checked. */
export type RuleKind = 'rule' | 'assumption' | 'note';

export interface RuleDef {
  nameTh: string;
  nameEn: string;
  /** Headline value. byType overrides it for the chosen building type. */
  value: number | string | null;
  byType?: Readonly<Record<BuildingType, number | string | null>>;
  unit: string;
  doc: string;
  clause: string;
  sourceUrl: string;
  confidence: Confidence;
  kind: RuleKind;
  /** What the clause says, in one or two plain sentences. */
  summary: string;
  /** Can be switched off in preview to see what it changes in the envelope. */
  switchable?: boolean;
  /** Numbers the engine reads, so every number lives in this file. */
  params?: Readonly<Record<string, number>>;
  /** A reading of the clause this tool chose where another is possible, naming the alternative. */
  interpretation?: string;
}

/** The hotel open-space reading (validation finding W3), shared by Reg 55 ข้อ 33 and Reg 33 ข้อ 6. */
const HOTEL_OPEN_SPACE =
  'Hotel 30% is an interpretation: guests live in a hotel, and the definition of a residential building (อาคารอยู่อาศัย) ' +
  'covers temporary living. The literal reading gives 10%: Reg 55 ข้อ 1 lists โรงแรม (hotel) under public buildings ' +
  '(อาคารสาธารณะ), which ข้อ 33 (2) and Reg 33 ข้อ 6 (2) put at 10%. This tool uses the stricter 30%.';

export const DOCS = {
  plan: {
    name: 'Bangkok Comprehensive Plan B.E. 2556 (2013)',
    nameTh: 'กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. 2556',
    url: 'https://download.asa.or.th/03media/04law/cpa/mr56-bma-full.pdf',
  },
  reg55: {
    name: 'Ministerial Regulation No. 55 (B.E. 2543), Building Control Act',
    nameTh: 'กฎกระทรวง ฉบับที่ 55 (พ.ศ. 2543)',
    url: 'https://data.yotathai.org/legacy/uploads/2/8/0/3/28039899/กฎกระทรวงฉบับที่_55_พรบ.ควบคุมอาคาร_update.pdf',
  },
  reg33: {
    name: 'Ministerial Regulation No. 33 (B.E. 2535), Building Control Act, as amended',
    nameTh: 'กฎกระทรวง ฉบับที่ 33 (พ.ศ. 2535)',
    url: 'https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf',
  },
} as const;

export const RULES = {
  'plan-use': {
    nameTh: 'การใช้ประโยชน์ที่ดินประเภท ย.10',
    nameEn: 'Use allowed in zone ย.10',
    value: 'permitted',
    byType: { condo: 'permitted', hotel: 'permitted', office: 'permitted' },
    unit: '',
    doc: DOCS.plan.name,
    clause: 'ข้อ 17 (prohibited uses (1)-(29))',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'Zone ย.10 is very-high-density residential. Art. 17 lists the prohibited uses; condominiums are not on it, and hotels and offices are prohibited only above the sizes in (8) and (10).',
  },
  'plan-hotel-rooms': {
    nameTh: 'โรงแรมที่มีห้องพักเกิน 80 ห้อง',
    nameEn: 'Hotel over 80 rooms',
    value: 80,
    unit: 'rooms',
    doc: DOCS.plan.name,
    clause: 'ข้อ 17 (8), ข้อ 36 (2), ข้อ 37',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'A hotel with more than 80 rooms is prohibited unless it is on a public road with a right of way of at least 12 m (frontage at least 12 m, art. 36 (2)) or within 500 m of a mass-transit platform (art. 37).',
    params: { roadM: 12, frontageM: 12, stationM: 500 },
  },
  'plan-office-area': {
    nameTh: 'สำนักงานที่มีพื้นที่ประกอบการเกิน 10,000 ตารางเมตร',
    nameEn: 'Office over 10,000 m²',
    value: 10000,
    unit: 'm²',
    doc: DOCS.plan.name,
    clause: 'ข้อ 17 (10), ข้อ 36 (2), ข้อ 37',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'An office with more than 10,000 m² of business operating area (พื้นที่ประกอบการ) is prohibited unless it is on a public road with a right of way of at least 12 m (frontage at least 12 m, art. 36 (2)) or within 500 m of a mass-transit platform (art. 37).',
    params: { roadM: 12, frontageM: 12, stationM: 500 },
  },
  'plan-far': {
    nameTh: 'อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน (FAR)',
    nameEn: 'Floor area ratio (FAR)',
    value: 8,
    unit: ': 1',
    doc: DOCS.plan.name,
    clause: 'ข้อ 17 วรรคท้าย (1)',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'rule',
    summary: 'Total floor area may not exceed 8 times the plot area.',
  },
  'plan-osr': {
    nameTh: 'อัตราส่วนของที่ว่างต่อพื้นที่อาคารรวม (OSR)',
    nameEn: 'Open space ratio (OSR)',
    value: 4,
    unit: '% of total floor area',
    doc: DOCS.plan.name,
    clause: 'ข้อ 17 วรรคท้าย (2)',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'Open space must be at least 4% of the total floor area, and never below the uncovered-space minimum of the Building Control Act.',
  },
  'plan-planting': {
    nameTh: 'พื้นที่น้ำซึมผ่านได้เพื่อปลูกต้นไม้',
    nameEn: 'Permeable planting area',
    value: 50,
    unit: '% of open space',
    doc: DOCS.plan.name,
    clause: 'ข้อ 17 วรรคท้าย (2)',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'rule',
    summary: 'At least half of the open space must be permeable ground for planting.',
  },
  'plan-far-bonus': {
    nameTh: 'มาตรการเพิ่มอัตราส่วนพื้นที่อาคารรวม (FAR bonus)',
    nameEn: 'FAR bonus',
    value: 20,
    unit: '% (max, all measures)',
    doc: DOCS.plan.name,
    clause: 'ข้อ 51-57',
    sourceUrl: DOCS.plan.url,
    confidence: 'primary',
    kind: 'note',
    summary:
      'Affordable housing, public space, station parking, rainwater retention or a certified energy-saving building can add up to 20% FAR in total (art. 57). Not modelled: max FAR stays 8 (plan N7).',
  },
  'reg55-open-space': {
    nameTh: 'ที่ว่างของอาคาร',
    nameEn: 'Open space, ordinary building',
    value: 30,
    byType: { condo: 30, hotel: 30, office: 10 },
    unit: '% of the largest floor',
    doc: DOCS.reg55.name,
    clause: 'ข้อ 33',
    sourceUrl: DOCS.reg55.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'Residential and condominium buildings need open space of at least 30% of their largest floor; non-residential buildings 10%, or 30% if also used for living.',
    interpretation: HOTEL_OPEN_SPACE,
  },
  'reg33-open-space': {
    nameTh: 'ที่ว่างของอาคารสูงหรืออาคารขนาดใหญ่พิเศษ',
    nameEn: 'Open space, high-rise or extra-large building',
    value: 30,
    byType: { condo: 30, hotel: 30, office: 10 },
    unit: '% of the plot',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 6 (amended by Reg 50, B.E. 2540)',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'A high-rise or extra-large residential building needs open space of at least 30% of the plot; a non-residential one 10%, or 30% if it includes residential use.',
    interpretation: HOTEL_OPEN_SPACE,
  },
  'reg55-road-setback': {
    nameTh: 'ระยะร่นแนวอาคารจากถนนสาธารณะ',
    nameEn: 'Road setback',
    value: null,
    unit: 'm from the plot edge',
    doc: DOCS.reg55.name,
    clause: 'ข้อ 41',
    sourceUrl: DOCS.reg55.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'Road under 6 m: 3 m from the centreline. Buildings over 2 storeys or 8 m, commercial and public buildings: road under 10 m, 6 m from the centreline; 10-20 m, 1/10 of the width from the road boundary; over 20 m, 2 m from the road boundary.',
    switchable: true,
    params: {
      narrowRoadM: 6,
      narrowCentreM: 3,
      under10RoadM: 10,
      under10CentreM: 6,
      midMaxRoadM: 20,
      midFraction: 0.1,
      wideBoundaryM: 2,
    },
  },
  'reg55-height-plane': {
    nameTh: 'ความสูงอาคารไม่เกินสองเท่าของระยะราบถึงแนวเขตถนนด้านตรงข้าม',
    nameEn: '2x height plane from the far road boundary',
    value: 2,
    unit: '× horizontal distance',
    doc: DOCS.reg55.name,
    clause: 'ข้อ 44',
    sourceUrl: DOCS.reg55.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'The height at any point of the building may not exceed twice the horizontal distance from that point to the opposite boundary of the nearest public road.',
    switchable: true,
  },
  'reg55-two-roads': {
    nameTh: 'อาคารที่มุมถนนสาธารณะสองสายขนาดไม่เท่ากัน',
    nameEn: 'Corner plot on two roads of unequal width',
    value: 60,
    unit: 'm max length along the narrower road',
    doc: DOCS.reg55.name,
    clause: 'ข้อ 46',
    sourceUrl: DOCS.reg55.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'On a corner of two roads of unequal width, the 2x plane is measured to the far boundary of the wider road, and the building may be at most 60 m long along the narrower road. (ข้อ 45, a plot between two roads, is not modelled.)',
  },
  'reg55-side-setback': {
    nameTh: 'ระยะห่างผนังที่มีช่องเปิดจากเขตที่ดิน',
    nameEn: 'Side setback, walls with openings',
    value: '2 / 3',
    unit: 'm',
    doc: DOCS.reg55.name,
    clause: 'ข้อ 50 (1)-(2)',
    sourceUrl: DOCS.reg55.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'Walls with windows, doors, vents or balconies must be at least 2 m from the plot boundary for a building up to 9 m high, and 3 m for a building over 9 m and under 23 m. Solid walls may be 0.5 m (assumed not used, AS2).',
    switchable: true,
    params: { lowMaxHeightM: 9, lowSetbackM: 2, midSetbackM: 3 },
  },
  'reg33-high-rise': {
    nameTh: 'อาคารสูง',
    nameEn: 'High-rise building',
    value: 23,
    unit: 'm (ground to roof deck)',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 1',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'A building 23.00 m or more from the ground to the roof-deck floor is a high-rise and must meet Reg 33 (access, fire ring, 6 m setback, FAR 10, open space).',
  },
  'reg33-extra-large': {
    nameTh: 'อาคารขนาดใหญ่พิเศษ',
    nameEn: 'Extra-large building',
    value: 10000,
    unit: 'm² (total, or one floor)',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 1',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'A building with 10,000 m² or more in total, or on any one floor, is extra-large and must meet the same Reg 33 rules as a high-rise, whatever its height.',
  },
  'reg33-access': {
    nameTh: 'ที่ดินติดถนนสาธารณะสำหรับอาคารสูงหรืออาคารขนาดใหญ่พิเศษ',
    nameEn: 'High-rise road access',
    value: '≥ 10 m road, ≥ 12 m frontage',
    unit: '',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 2 (amended by Reg 50, B.E. 2540)',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'One side of the plot, at least 12 m long, must front a public road with a right of way of at least 10 m that runs on to another road of at least 10 m. Over 30,000 m² of floor area: 18 m roads.',
    switchable: true,
    params: {
      minRoadM: 10,
      minFrontageM: 12,
      largeGfaM2: 30000,
      largeRoadM: 18,
    },
  },
  'reg33-fire-ring': {
    nameTh: 'ถนนโดยรอบอาคารสำหรับรถดับเพลิง',
    nameEn: 'Fire-truck way around the building',
    value: 6,
    unit: 'm',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 3 (amended by Reg 50, B.E. 2540)',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'A clear way with a 6.00 m traffic surface must run around a high-rise or extra-large building. Taken as met by the 6 m setback strip (AS5).',
  },
  'reg33-setback': {
    nameTh: 'ระยะห่างอาคารสูงจากเขตที่ดินและถนนสาธารณะ',
    nameEn: 'High-rise setback',
    value: 6,
    unit: 'm',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 4 (amended by Reg 50, B.E. 2540)',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary:
      'The outermost part of a high-rise or extra-large building, above or below ground, must be at least 6.00 m from other owners’ land and from the public road.',
    switchable: true,
  },
  'reg33-far-cap': {
    nameTh: 'อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินสูงสุดของอาคารสูง',
    nameEn: 'National FAR cap for high-rise',
    value: 10,
    unit: ': 1',
    doc: DOCS.reg33.name,
    clause: 'ข้อ 5 (amended by Reg 50, B.E. 2540)',
    sourceUrl: DOCS.reg33.url,
    confidence: 'primary',
    kind: 'rule',
    summary: 'All buildings on the plot of a high-rise or extra-large building: FAR at most 10.',
  },
  'floor-height': {
    nameTh: 'ความสูงระหว่างชั้น (สมมติฐาน)',
    nameEn: 'Floor-to-floor height (assumption)',
    value: null,
    byType: { condo: 2.8, hotel: 3.2, office: 3.8 },
    unit: 'm',
    doc: 'Design assumption of this tool (plan AS3)',
    clause: 'AS3',
    sourceUrl: '',
    confidence: 'secondary',
    kind: 'assumption',
    summary: 'Typical floor-to-floor heights used for the concept designs. Not a legal rule.',
  },
  parking: {
    nameTh: 'ที่จอดรถยนต์',
    nameEn: 'Parking',
    value: '1 per unit ≥ 60 m²; 1 per 120 m² in large buildings',
    unit: '',
    doc: 'Ministerial Regulation No. 7 (B.E. 2517) and the BMA ordinance, via a journal table',
    clause: 'Clause not confirmed',
    sourceUrl: '',
    confidence: 'secondary',
    kind: 'note',
    summary:
      'Condo units of 60 m² or more need one space each; large buildings one per 120 m²; the larger applies. The rule for smaller units was not found. Shown as information only.',
  },
  eia: {
    nameTh: 'รายงานการวิเคราะห์ผลกระทบสิ่งแวดล้อม (EIA)',
    nameEn: 'Environmental impact assessment (EIA)',
    value: null,
    unit: '',
    doc: 'ONEP notification on projects requiring an EIA (draft text)',
    clause: 'Item 27, not confirmed',
    sourceUrl: '',
    confidence: 'secondary',
    kind: 'note',
    summary:
      'High-rise or extra-large buildings may need an EIA (item 27). The 80-unit / 4,000 m² condominium threshold is not confirmed. Not checked.',
  },
  'height-limits': {
    nameTh: 'การควบคุมความสูงเขตสนามบินและกรุงรัตนโกสินทร์',
    nameEn: 'Airport and Rattanakosin height limits',
    value: 'not checked',
    unit: '',
    doc: 'Height-control regulations near airports and in Rattanakosin',
    clause: 'Not checked (plan N4)',
    sourceUrl: '',
    confidence: 'secondary',
    kind: 'note',
    summary:
      'Zone ย.10-7 (Asok / Phrom Phong) lies away from both areas. No numbers were found, so these limits are not checked.',
  },
} as const satisfies Record<string, RuleDef>;

export type RuleId = keyof typeof RULES;

export const RULE_IDS = Object.keys(RULES) as RuleId[];

/** The value of a rule for a building type (byType wins over value). */
export function ruleValue(id: RuleId, type: BuildingType): number | string | null {
  const def: RuleDef = RULES[id];
  return def.byType ? def.byType[type] : def.value;
}
