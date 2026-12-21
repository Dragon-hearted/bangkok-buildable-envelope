const RAI_M2 = 1600;
const NGAN_M2 = 400;
const WAH_M2 = 4;

export interface ThaiArea {
  rai: number;
  ngan: number;
  /** Square wah, unrounded. */
  wah: number;
}

export function toThaiArea(m2: number): ThaiArea {
  // Round to 0.1 wah² first, so projection noise (2399.9999 m²) does not read as "1 ngan 100 wah²".
  const total = Math.round((m2 / WAH_M2) * 10) / 10;
  const perRai = RAI_M2 / WAH_M2;
  const perNgan = NGAN_M2 / WAH_M2;
  return {
    rai: Math.floor(total / perRai),
    ngan: Math.floor((total % perRai) / perNgan),
    wah: Math.round((total % perNgan) * 10) / 10,
  };
}

export function formatThaiArea(m2: number): string {
  const { rai, ngan, wah } = toThaiArea(m2);
  return `${rai} rai ${ngan} ngan ${wah} wah²`;
}
